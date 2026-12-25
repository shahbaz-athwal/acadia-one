import { eq } from "drizzle-orm";
import { ok, safeTry } from "neverthrow";
import type { Result } from "neverthrow";
import { z } from "zod";

import type { Database } from "@/db";
import { profiles, rememberedLogins, studentRecords } from "@/db/schema";
import type { SignInOutcome, SignInReason } from "@/features/account/types";
import type { StudentRecord } from "@/features/degree/types";
import { authenticateAcadiaStudent } from "@/server/acadia/auth";
import { toCourseStatuses } from "@/server/acadia/endpoints/student-record/schema";
import type { AcadiaPortalError } from "@/server/acadia/errors";
import { AcadiaExtractor } from "@/server/acadia/extractor";
import { isSessionExpired } from "@/server/acadia/fetch-client";
import {
  isAppSecretConfigured,
  seal,
  studentKey,
  unseal,
} from "@/server/secrets";
import { signInVisitor } from "@/server/visitor/profiles";
import type { Visitor } from "@/server/visitor/profiles";

import { AttemptLimiter } from "./attempts";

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

const limiter = new AttemptLimiter();

const LoginSchema = z.object({ password: z.string(), username: z.string() });

type Login = z.infer<typeof LoginSchema>;

export interface StudentServices {
  readonly authenticate: typeof authenticateAcadiaStudent;
  readonly createExtractor: (cookies: string) => AcadiaExtractor;
  readonly limiter: AttemptLimiter;
}

const defaultServices: StudentServices = {
  authenticate: authenticateAcadiaStudent,
  createExtractor: (cookies) => new AcadiaExtractor(cookies),
  limiter,
};

/** Usernames are the student number plus a letter, e.g. `100123456s`. */
function toStudentId(username: string) {
  return username.trim().replace(/[a-z]$/iu, "");
}

function rememberPortalSession(tokenHash: string, access: PortalAccess) {
  const now = Date.now();

  for (const [key, session] of portalSessions) {
    if (session.expiresAt <= now) {
      portalSessions.delete(key);
    }
  }

  portalSessions.set(tokenHash, {
    ...access,
    expiresAt: now + PORTAL_SESSION_MS,
  });
}

export function forgetPortalSession(tokenHash: string) {
  portalSessions.delete(tokenHash);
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

export async function signInStudent(
  database: Database,
  {
    current,
    password,
    remember,
    username,
  }: Login & { readonly current: Visitor | null; readonly remember: boolean },
  services: StudentServices = defaultServices
): Promise<{ outcome: SignInOutcome; visitor: Visitor | null }> {
  if (!isAppSecretConfigured()) {
    return { outcome: { status: "unavailable" }, visitor: null };
  }

  const key = studentKey(username);
  const minutes = services.limiter.blockedFor(key);

  if (minutes !== null) {
    return {
      outcome: { minutes, status: "too_many_attempts" },
      visitor: null,
    };
  }

  const authenticated = await services.authenticate(username.trim(), password);

  if (authenticated.isErr()) {
    if (authenticated.error.type === "incorrect_credential") {
      services.limiter.recordFailure(key);

      return { outcome: { status: "wrong_password" }, visitor: null };
    }

    return { outcome: { status: "portal_unreachable" }, visitor: null };
  }

  services.limiter.clear(key);

  const access: PortalAccess = {
    extractor: services.createExtractor(authenticated.value),
    studentId: toStudentId(username),
  };
  const fetched = await fetchStudentRecord(access);
  const record = fetched.unwrapOr(null);
  const visitor = signInVisitor(database, {
    current,
    displayName: record?.firstName ?? null,
    key,
  });

  if (current) {
    forgetPortalSession(current.tokenHash);
  }

  rememberPortalSession(visitor.tokenHash, access);

  if (record) {
    saveStudentRecord(database, visitor, record);
  }

  if (remember) {
    const now = new Date();

    database
      .insert(rememberedLogins)
      .values({
        createdAt: now,
        lastUsedAt: now,
        sealed: seal(
          { password, username: username.trim() },
          { purpose: "remembered-login", token: visitor.token }
        ),
        tokenHash: visitor.tokenHash,
      })
      .run();
  }

  return {
    outcome: { recordFailed: record === null, status: "signed_in" },
    visitor,
  };
}

export function forgetRememberedLogin(database: Database, visitor: Visitor) {
  database
    .delete(rememberedLogins)
    .where(eq(rememberedLogins.tokenHash, visitor.tokenHash))
    .run();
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
 * Gets a working portal session, signing in with the remembered password when
 * there is one. That password gets exactly one try: a rejection means it was
 * changed, so it is deleted at once rather than retried towards a lockout.
 */
export async function openPortal(
  database: Database,
  visitor: Visitor | null,
  services: StudentServices = defaultServices
): Promise<PortalAccessResult> {
  if (visitor?.isSignedIn !== true) {
    return { reason: "signed_out", status: "sign_in" };
  }

  const live = portalSessions.get(visitor.tokenHash);

  if (live && live.expiresAt > Date.now()) {
    return { access: live, status: "ready" };
  }

  const row = database
    .select()
    .from(rememberedLogins)
    .where(eq(rememberedLogins.tokenHash, visitor.tokenHash))
    .get();

  if (!row) {
    return { reason: "session_expired", status: "sign_in" };
  }

  const login = LoginSchema.safeParse(
    unseal(row.sealed, { purpose: "remembered-login", token: visitor.token })
  );

  if (!login.success) {
    forgetRememberedLogin(database, visitor);

    return { reason: "session_expired", status: "sign_in" };
  }

  const { password, username } = login.data;
  const authenticated = await services.authenticate(username, password);

  if (authenticated.isErr()) {
    if (authenticated.error.type !== "incorrect_credential") {
      return { status: "portal_unreachable" };
    }

    services.limiter.recordFailure(studentKey(username));
    forgetRememberedLogin(database, visitor);

    return { reason: "password_changed", status: "sign_in" };
  }

  const access: PortalAccess = {
    extractor: services.createExtractor(authenticated.value),
    studentId: toStudentId(username),
  };

  rememberPortalSession(visitor.tokenHash, access);
  database
    .update(rememberedLogins)
    .set({ lastUsedAt: new Date() })
    .where(eq(rememberedLogins.tokenHash, visitor.tokenHash))
    .run();

  return { access, status: "ready" };
}

export type PortalResult<Value> =
  | { readonly status: "ok"; readonly value: Value }
  | { readonly status: "failed"; readonly error: AcadiaPortalError }
  | Exclude<PortalAccessResult, { status: "ready" }>;

/**
 * Every signed-in request goes through here. Acadia can end a session earlier
 * than expected, and then the request was refused, not half done. So the dead
 * session is dropped, and a remembered password gets to open a new one and
 * repeat the request once.
 */
export async function withPortal<Value>(
  database: Database,
  visitor: Visitor | null,
  request: (
    access: PortalAccess
  ) => PromiseLike<Result<Value, AcadiaPortalError>>,
  services: StudentServices = defaultServices
): Promise<PortalResult<Value>> {
  const attempt = async (): Promise<PortalResult<Value>> => {
    const portal = await openPortal(database, visitor, services);

    if (portal.status !== "ready") {
      return portal;
    }

    const result = await request(portal.access);

    if (result.isOk()) {
      return { status: "ok", value: result.value };
    }

    if (!(visitor && isSessionExpired(result.error))) {
      return { error: result.error, status: "failed" };
    }

    forgetPortalSession(visitor.tokenHash);

    return { reason: "session_expired", status: "sign_in" };
  };
  const first = await attempt();
  const canReopen =
    first.status === "sign_in" &&
    first.reason === "session_expired" &&
    visitor !== null &&
    hasRememberedLogin(database, visitor);

  return canReopen ? await attempt() : first;
}
