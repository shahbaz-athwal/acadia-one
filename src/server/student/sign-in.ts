import { and, eq, inArray, lte } from "drizzle-orm";
import { ok, safeTry } from "neverthrow";
import type { Result } from "neverthrow";
import { z } from "zod";

import type { Database } from "@/db";
import {
  profiles,
  rememberedLogins,
  studentRecords,
  visitorSessions,
} from "@/db/schema";
import type { ProfileId } from "@/db/schema";
import type { SignInOutcome, SignInReason } from "@/features/account/types";
import type { StudentRecord } from "@/features/degree/types";
import { toCourseStatuses } from "@/server/acadia/endpoints/student-record/schema";
import type { AcadiaPortalError } from "@/server/acadia/errors";
import { AcadiaExtractor } from "@/server/acadia/extractor";
import { isSessionExpired } from "@/server/acadia/fetch-client";
import { normalizeUsername, signInGate } from "@/server/acadia/sign-in-gate";
import type { SignInGate } from "@/server/acadia/sign-in-gate";
import {
  isAppSecretConfigured,
  seal,
  studentKey,
  unseal,
} from "@/server/secrets";
import {
  deleteProfile,
  findVisitor,
  onVisitorSessionsRemoved,
  shortenVisitorSession,
  shortenVisitorSessionsByHash,
  signInVisitor,
} from "@/server/visitor/profiles";
import type { IssuedVisitor, Visitor } from "@/server/visitor/profiles";

/** Self-Service signs idle users out after about 20 minutes. */
const PORTAL_SESSION_MS = 15 * 60 * 1000;

export interface PortalAccess {
  readonly extractor: AcadiaExtractor;
  readonly studentId: string;
}

interface PortalSession extends PortalAccess {
  readonly expiresAt: number;
}

/** Portal cookies act as the student, so they are never written to disk. */
const portalSessions = new Map<string, PortalSession>();

const LoginSchema = z.object({ password: z.string(), username: z.string() });

type Login = z.infer<typeof LoginSchema>;

export interface StudentServices {
  readonly createExtractor: (cookies: string) => AcadiaExtractor;
  readonly gate: SignInGate;
  readonly now?: () => Date;
}

const defaultServices: StudentServices = {
  createExtractor: (cookies) => new AcadiaExtractor(cookies),
  gate: signInGate,
};

function currentTime(services: StudentServices): Date {
  return services.now ? services.now() : new Date();
}

/** Usernames are the student number plus a letter, e.g. `100123456s`. */
function toStudentId(username: string) {
  return username.replace(/[a-z]$/iu, "");
}

function rememberPortalSession(
  tokenHash: string,
  access: PortalAccess,
  sessionExpiresAt: Date,
  now: Date
) {
  const nowMs = now.getTime();

  for (const [key, session] of portalSessions) {
    if (session.expiresAt <= nowMs) {
      portalSessions.delete(key);
    }
  }

  const expiresAt = Math.min(
    nowMs + PORTAL_SESSION_MS,
    sessionExpiresAt.getTime()
  );

  if (expiresAt > nowMs) {
    portalSessions.set(tokenHash, {
      ...access,
      expiresAt,
    });
  }
}

export function forgetPortalSession(tokenHash: string) {
  portalSessions.delete(tokenHash);
}

export function hasPortalSession(tokenHash: string) {
  return portalSessions.has(tokenHash);
}

onVisitorSessionsRemoved((tokenHashes, now) => {
  for (const tokenHash of tokenHashes) {
    portalSessions.delete(tokenHash);
  }

  const nowMs = now.getTime();

  for (const [key, session] of portalSessions) {
    if (session.expiresAt <= nowMs) {
      portalSessions.delete(key);
    }
  }
});

/** Signing out or deleting data can happen while Acadia is still answering. */
function isStillSignedIn(database: Database, visitor: Visitor, now: Date) {
  return findVisitor(database, visitor.token, now)?.isSignedIn === true;
}

/** "Delete my data", for every browser this student is signed in on. */
export function deleteStudentData(database: Database, profileId: ProfileId) {
  for (const { tokenHash } of database
    .select({ tokenHash: visitorSessions.tokenHash })
    .from(visitorSessions)
    .where(eq(visitorSessions.profileId, profileId))
    .all()) {
    forgetPortalSession(tokenHash);
  }

  deleteProfile(database, profileId);
}

/** One request at a time; the portal is slow and this runs as one student. */
export async function fetchStudentRecord({
  extractor,
  studentId,
}: PortalAccess): Promise<Result<StudentRecord, AcadiaPortalError>> {
  return await safeTry(async function* readRecord() {
    const { firstName, programCodes } =
      yield* extractor.getStudentPrograms(studentId);
    const plan = yield* extractor.getDegreePlan(studentId);
    const grades = yield* extractor.getStudentGrades(studentId);
    const programs: StudentRecord["programs"] = [];

    for (const code of programCodes) {
      programs.push(yield* extractor.evaluateProgram(studentId, code));
    }

    return ok({
      courseStatuses: toCourseStatuses(plan),
      firstName,
      grades,
      programs,
    });
  });
}

export function saveStudentRecord(
  database: Database,
  visitor: Visitor,
  record: StudentRecord,
  now: Date = new Date()
) {
  const sealed = seal(record, { purpose: "student-record" });

  database
    .insert(studentRecords)
    .values({ fetchedAt: now, profileId: visitor.profileId, sealed })
    .onConflictDoUpdate({
      set: { fetchedAt: now, sealed },
      target: studentRecords.profileId,
    })
    .run();
  database
    .update(profiles)
    .set({ displayName: record.firstName })
    .where(eq(profiles.id, visitor.profileId))
    .run();
}

export function readStudentRecord(database: Database, visitor: Visitor) {
  const row = database
    .select()
    .from(studentRecords)
    .where(eq(studentRecords.profileId, visitor.profileId))
    .get();
  const record =
    row === undefined
      ? null
      : // Sealed by this app from a validated response, so the shape is known.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        (unseal(row.sealed, {
          purpose: "student-record",
        }) as StudentRecord | null);

  return row && record ? { fetchedAt: row.fetchedAt, record } : null;
}

function isSignedInAs(database: Database, visitor: Visitor, key: string) {
  return (
    database
      .select({ key: profiles.studentKey })
      .from(profiles)
      .where(eq(profiles.id, visitor.profileId))
      .get()?.key === key
  );
}

interface SignInInput extends Login {
  /** Where the browser connects from, to limit how much one place can try. */
  readonly address?: string | null;
  readonly current: Visitor | null;
  readonly remember: boolean;
}

/** Acadia accepted the password. Reads the record and starts the session. */
async function finishSignIn(
  database: Database,
  {
    access,
    current,
    key,
    login,
    remember,
    services,
  }: {
    readonly access: PortalAccess;
    readonly current: Visitor | null;
    readonly key: string;
    readonly login: Login;
    readonly remember: boolean;
    readonly services: StudentServices;
  }
): Promise<{ outcome: SignInOutcome; visitor: IssuedVisitor | null }> {
  const fetched = await fetchStudentRecord(access);
  const record = fetched.unwrapOr(null);
  const now = currentTime(services);
  // Read again: reading the record takes a while.
  const stillHere = current && findVisitor(database, current.token, now);

  // They signed out or deleted everything meanwhile, here or on another device.
  // Going on would bring back what they were just told is gone.
  if (current?.isSignedIn === true && !stillHere) {
    return { outcome: { status: "interrupted" }, visitor: null };
  }

  const visitor = signInVisitor(database, {
    current: stillHere,
    displayName: record?.firstName ?? null,
    key,
    now,
    remember,
  });

  if (current) {
    forgetPortalSession(current.tokenHash);
  }

  rememberPortalSession(visitor.tokenHash, access, visitor.expiresAt, now);

  if (record) {
    saveStudentRecord(database, visitor, record, now);
  }

  if (remember) {
    database
      .insert(rememberedLogins)
      .values({
        createdAt: now,
        lastUsedAt: now,
        sealed: seal(login, {
          purpose: "remembered-login",
          token: visitor.token,
        }),
        tokenHash: visitor.tokenHash,
      })
      .run();
  }

  return {
    outcome: { recordFailed: record === null, status: "signed_in" },
    visitor,
  };
}

export async function signInStudent(
  database: Database,
  { address, current, password, remember, username: typed }: SignInInput,
  services: StudentServices = defaultServices
): Promise<{ outcome: SignInOutcome; visitor: IssuedVisitor | null }> {
  if (!isAppSecretConfigured()) {
    return { outcome: { status: "unavailable" }, visitor: null };
  }

  const username = normalizeUsername(typed);

  if (username === null) {
    return { outcome: { status: "invalid_username" }, visitor: null };
  }

  const key = studentKey(username);
  const attempt = await services.gate.attempt({
    address,
    from:
      current && isSignedInAs(database, current, key)
        ? "signed_in_browser"
        : "new_browser",
    takeLogin: () => ({ password, username }),
    username,
  });

  switch (attempt.status) {
    case "accepted": {
      break;
    }
    case "rejected": {
      const { triesLeft } = attempt;

      return {
        outcome: { status: "wrong_password", triesLeft },
        visitor: null,
      };
    }
    case "paused": {
      const { minutes } = attempt;

      return {
        outcome: { minutes, status: "too_many_attempts" },
        visitor: null,
      };
    }
    case "busy": {
      const { minutes } = attempt;

      return { outcome: { minutes, status: "busy" }, visitor: null };
    }
    case "unavailable":
    case "unclear":
    case "withdrawn": {
      return { outcome: { status: "portal_unreachable" }, visitor: null };
    }
    default: {
      return attempt satisfies never;
    }
  }

  return await finishSignIn(database, {
    access: {
      extractor: services.createExtractor(attempt.cookies),
      studentId: toStudentId(username),
    },
    current,
    key,
    login: { password, username },
    remember,
    services,
  });
}

export function forgetRememberedLogin(
  database: Database,
  visitor: Visitor,
  now: Date = new Date()
): IssuedVisitor | null {
  database
    .delete(rememberedLogins)
    .where(eq(rememberedLogins.tokenHash, visitor.tokenHash))
    .run();

  const shortened = shortenVisitorSession(database, visitor, now);
  const live = portalSessions.get(visitor.tokenHash);

  if (live) {
    if (!shortened) {
      portalSessions.delete(visitor.tokenHash);
    } else if (live.expiresAt > shortened.expiresAt.getTime()) {
      portalSessions.set(visitor.tokenHash, {
        ...live,
        expiresAt: shortened.expiresAt.getTime(),
      });
    }
  }

  return shortened;
}

export function hasRememberedLogin(database: Database, visitor: Visitor) {
  return (
    database
      .select({ tokenHash: rememberedLogins.tokenHash })
      .from(rememberedLogins)
      .where(eq(rememberedLogins.tokenHash, visitor.tokenHash))
      .get() !== undefined
  );
}

export type PortalAccessResult =
  | { readonly status: "ready"; readonly access: PortalAccess }
  | { readonly status: "sign_in"; readonly reason: SignInReason }
  | { readonly status: "portal_unreachable" };

/**
 * After a rejection the password must have changed since this copy last worked.
 * Copies on the student's other devices that are no newer are just as stale, and
 * trying each of them would add up.
 */
function forgetStaleLogins(
  database: Database,
  profileId: ProfileId,
  lastWorkedAt: Date,
  now: Date
) {
  const removed = database
    .delete(rememberedLogins)
    .where(
      and(
        lte(rememberedLogins.lastUsedAt, lastWorkedAt),
        inArray(
          rememberedLogins.tokenHash,
          database
            .select({ tokenHash: visitorSessions.tokenHash })
            .from(visitorSessions)
            .where(eq(visitorSessions.profileId, profileId))
        )
      )
    )
    .returning({ tokenHash: rememberedLogins.tokenHash })
    .all();

  shortenVisitorSessionsByHash(
    database,
    removed.map(({ tokenHash }) => tokenHash),
    now
  );
}

/** Two tabs waking up together share one sign-in and its answer. */
const openings = new Map<string, Promise<PortalAccessResult>>();

/**
 * Signs in with the remembered password, which gets exactly one try. It is
 * blanked before it is sent and only put back when Acadia accepted it or clearly
 * never read it. So no crash, second tab or timeout can send a stale password
 * again and again towards a lockout.
 */
async function reopenPortal(
  database: Database,
  visitor: Visitor,
  services: StudentServices
): Promise<PortalAccessResult> {
  const { createExtractor, gate } = services;
  const mine = eq(rememberedLogins.tokenHash, visitor.tokenHash);
  const row = database.select().from(rememberedLogins).where(mine).get();

  if (!row) {
    return { reason: "session_expired", status: "sign_in" };
  }

  const stored = LoginSchema.safeParse(
    unseal(row.sealed, { purpose: "remembered-login", token: visitor.token })
  );
  const username = stored.success
    ? normalizeUsername(stored.data.username)
    : null;

  if (!stored.success || username === null) {
    forgetRememberedLogin(database, visitor, currentTime(services));

    return { reason: "session_expired", status: "sign_in" };
  }

  const restore = (lastUsedAt: Date) => {
    // An update, so a password forgotten in the meantime stays forgotten.
    database
      .update(rememberedLogins)
      .set({ lastUsedAt, sealed: row.sealed })
      .where(mine)
      .run();
  };
  const attempt = await gate.attempt({
    from: "remembered",
    onAnswer: ({ status }) => {
      const now = currentTime(services);

      if (status === "accepted") {
        restore(now);
      } else if (status === "unavailable") {
        restore(row.lastUsedAt);
      } else if (status === "unclear") {
        forgetRememberedLogin(database, visitor, now);
      } else if (status === "rejected") {
        forgetStaleLogins(database, visitor.profileId, row.lastUsedAt, now);
      }
    },
    takeLogin: () => {
      const taken = database
        .update(rememberedLogins)
        .set({ sealed: "" })
        .where(and(mine, eq(rememberedLogins.sealed, row.sealed)))
        .returning({ tokenHash: rememberedLogins.tokenHash })
        .all();

      return taken.length > 0 ? stored.data : null;
    },
    username,
  });

  const now = currentTime(services);
  const liveVisitor = findVisitor(database, visitor.token, now);

  if (liveVisitor?.isSignedIn !== true) {
    forgetPortalSession(visitor.tokenHash);

    return { reason: "signed_out", status: "sign_in" };
  }

  switch (attempt.status) {
    case "accepted": {
      const access: PortalAccess = {
        extractor: createExtractor(attempt.cookies),
        studentId: toStudentId(username),
      };

      rememberPortalSession(
        visitor.tokenHash,
        access,
        liveVisitor.expiresAt,
        now
      );

      return { access, status: "ready" };
    }
    case "unavailable":
    case "unclear": {
      return { status: "portal_unreachable" };
    }
    case "rejected": {
      return { reason: "password_changed", status: "sign_in" };
    }
    // Not sent. The student can still type it: a signed-in browser has a try
    // left that nobody else can use up.
    case "busy":
    case "paused":
    case "withdrawn": {
      return { reason: "session_expired", status: "sign_in" };
    }
    default: {
      return attempt satisfies never;
    }
  }
}

/** Gets a working portal session, with the remembered password if needed. */
export async function openPortal(
  database: Database,
  visitor: Visitor | null,
  services: StudentServices = defaultServices
): Promise<PortalAccessResult> {
  if (visitor?.isSignedIn !== true) {
    return { reason: "signed_out", status: "sign_in" };
  }

  const now = currentTime(services);
  const liveVisitor = findVisitor(database, visitor.token, now);

  if (liveVisitor?.isSignedIn !== true) {
    forgetPortalSession(visitor.tokenHash);

    return { reason: "signed_out", status: "sign_in" };
  }

  const { tokenHash } = visitor;
  const live = portalSessions.get(tokenHash);

  if (
    live &&
    live.expiresAt > now.getTime() &&
    live.expiresAt <= liveVisitor.expiresAt.getTime()
  ) {
    return { access: live, status: "ready" };
  }

  if (live) {
    forgetPortalSession(tokenHash);
  }

  const pending = openings.get(tokenHash);

  if (pending) {
    return await pending;
  }

  const opening = reopenPortal(database, liveVisitor, services);

  openings.set(tokenHash, opening);

  try {
    return await opening;
  } finally {
    openings.delete(tokenHash);
  }
}

export type PortalResult<Value> =
  | { readonly status: "ok"; readonly value: Value }
  | { readonly status: "failed"; readonly error: AcadiaPortalError }
  | Exclude<PortalAccessResult, { status: "ready" }>;

/**
 * Every signed-in request goes through here. Acadia can end a session earlier
 * than expected, and then the request was refused, not half done. So the dead
 * session is dropped and the request is repeated once on a new one, if there is
 * a remembered password or another tab has signed in meanwhile.
 */
export async function withPortal<Value>(
  database: Database,
  visitor: Visitor | null,
  request: (
    access: PortalAccess
  ) => PromiseLike<Result<Value, AcadiaPortalError>>,
  services: StudentServices = defaultServices
): Promise<PortalResult<Value>> {
  for (const isLastTry of [false, true]) {
    // oxlint-disable-next-line no-await-in-loop -- the second depends on the first.
    const portal = await openPortal(database, visitor, services);

    if (portal.status !== "ready" || !visitor) {
      return portal.status === "ready"
        ? { reason: "signed_out", status: "sign_in" }
        : portal;
    }

    // oxlint-disable-next-line no-await-in-loop
    const result = await request(portal.access);

    if (!isStillSignedIn(database, visitor, currentTime(services))) {
      forgetPortalSession(visitor.tokenHash);

      return { reason: "signed_out", status: "sign_in" };
    }

    if (result.isOk()) {
      return { status: "ok", value: result.value };
    }

    if (!isSessionExpired(result.error)) {
      return { error: result.error, status: "failed" };
    }

    // Unless another request already replaced it with a working one.
    if (
      portalSessions.get(visitor.tokenHash)?.extractor ===
      portal.access.extractor
    ) {
      forgetPortalSession(visitor.tokenHash);
    }

    if (isLastTry) {
      break;
    }
  }

  return { reason: "session_expired", status: "sign_in" };
}
