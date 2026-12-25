import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  not,
  or,
  sql,
} from "drizzle-orm";

import type { Database } from "@/db";
import {
  notifications,
  plannedCourses,
  profiles,
  schedules,
  seatWatches,
  visitorSessions,
} from "@/db/schema";
import type { ProfileId } from "@/db/schema";
import { createToken, hashToken } from "@/server/secrets";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const SESSION_DAYS = 180;
export const SHORT_SESSION_HOURS = 24;

export interface Visitor {
  readonly displayName: string | null;
  readonly expiresAt: Date;
  readonly isSignedIn: boolean;
  readonly profileId: ProfileId;
  readonly token: string;
  readonly tokenHash: string;
}

export interface IssuedVisitor extends Visitor {
  /** True for anonymous and remembered sessions (180-day cookie); false for browser-session cookies. */
  readonly isPersistent: boolean;
}

type SessionRemovalListener = (
  tokenHashes: readonly string[],
  now: Date
) => void;

const sessionRemovalListeners = new Set<SessionRemovalListener>();

/** Lets in-memory session caches drop entries when database sessions end or expire. */
export function onVisitorSessionsRemoved(listener: SessionRemovalListener) {
  sessionRemovalListeners.add(listener);
}

function notifySessionsRemoved(tokenHashes: readonly string[], now: Date) {
  for (const listener of sessionRemovalListeners) {
    listener(tokenHashes, now);
  }
}

export function findVisitor(
  database: Database,
  token: string,
  now: Date = new Date()
): Visitor | null {
  const tokenHash = hashToken(token);
  const row = database
    .select({
      displayName: profiles.displayName,
      expiresAt: visitorSessions.expiresAt,
      profileId: profiles.id,
      studentKey: profiles.studentKey,
    })
    .from(visitorSessions)
    .innerJoin(profiles, eq(profiles.id, visitorSessions.profileId))
    .where(
      and(
        eq(visitorSessions.tokenHash, tokenHash),
        gt(visitorSessions.expiresAt, now)
      )
    )
    .get();

  return row
    ? {
        displayName: row.displayName,
        expiresAt: row.expiresAt,
        isSignedIn: row.studentKey !== null,
        profileId: row.profileId,
        token,
        tokenHash,
      }
    : null;
}

function insertSession(
  database: Database,
  profileId: ProfileId,
  now: Date,
  durationMs: number
) {
  const token = createToken();
  const expiresAt = new Date(now.getTime() + durationMs);

  database
    .insert(visitorSessions)
    .values({
      createdAt: now,
      expiresAt,
      profileId,
      tokenHash: hashToken(token),
    })
    .run();

  return { expiresAt, token };
}

export function createAnonymousVisitor(
  database: Database,
  now: Date = new Date()
): IssuedVisitor {
  const profile = database
    .insert(profiles)
    .values({ createdAt: now, lastSeenAt: now })
    .returning({ id: profiles.id })
    .get();
  const { expiresAt, token } = insertSession(
    database,
    profile.id,
    now,
    SESSION_DAYS * DAY_MS
  );

  return {
    displayName: null,
    expiresAt,
    isPersistent: true,
    isSignedIn: false,
    profileId: profile.id,
    token,
    tokenHash: hashToken(token),
  };
}

/** Moves anonymous work onto the student's own profile, then drops the shell. */
function mergeProfiles(database: Database, from: ProfileId, into: ProfileId) {
  database
    .update(schedules)
    .set({ profileId: into })
    .where(eq(schedules.profileId, from))
    .run();
  database
    .update(notifications)
    .set({ profileId: into })
    .where(eq(notifications.profileId, from))
    .run();

  for (const watch of database
    .select()
    .from(seatWatches)
    .where(eq(seatWatches.profileId, from))
    .all()) {
    database
      .insert(seatWatches)
      .values({ ...watch, profileId: into })
      .onConflictDoNothing()
      .run();
  }

  for (const planned of database
    .select()
    .from(plannedCourses)
    .where(eq(plannedCourses.profileId, from))
    .all()) {
    database
      .insert(plannedCourses)
      .values({ ...planned, profileId: into })
      .onConflictDoNothing()
      .run();
  }

  database.delete(profiles).where(eq(profiles.id, from)).run();
}

/**
 * Always issues a new token. Keeping the pre-sign-in one would let anybody who
 * planted that cookie inherit the signed-in session.
 */
export function signInVisitor(
  database: Database,
  {
    current,
    displayName,
    key,
    now = new Date(),
    remember = false,
  }: {
    readonly current: Visitor | null;
    readonly displayName: string | null;
    readonly key: string;
    readonly now?: Date;
    readonly remember?: boolean;
  }
): IssuedVisitor {
  return database.transaction((transaction) => {
    // The transaction handle has every method used here; only `$client` differs.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const tx = transaction as unknown as Database;
    const known = tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.studentKey, key))
      .get();
    const reusable = current !== null && !current.isSignedIn ? current : null;
    const profileId =
      known?.id ??
      reusable?.profileId ??
      tx
        .insert(profiles)
        .values({ createdAt: now, lastSeenAt: now })
        .returning({ id: profiles.id })
        .get().id;

    if (current) {
      tx.delete(visitorSessions)
        .where(eq(visitorSessions.tokenHash, current.tokenHash))
        .run();
    }

    if (reusable && reusable.profileId !== profileId) {
      mergeProfiles(tx, reusable.profileId, profileId);
    }

    tx.update(profiles)
      // A missing name means Self-Service didn't send it, so the last one stays.
      .set({
        displayName: displayName ?? undefined,
        lastSeenAt: now,
        studentKey: key,
      })
      .where(eq(profiles.id, profileId))
      .run();

    const durationMs = remember
      ? SESSION_DAYS * DAY_MS
      : SHORT_SESSION_HOURS * HOUR_MS;
    const { expiresAt, token } = insertSession(tx, profileId, now, durationMs);

    return {
      displayName,
      expiresAt,
      isPersistent: remember,
      isSignedIn: true,
      profileId,
      token,
      tokenHash: hashToken(token),
    };
  });
}

/**
 * Turns a remembered signed-in session into the short kind without signing the
 * student out immediately. Never extends an already shorter expiry.
 */
export function shortenVisitorSession(
  database: Database,
  visitor: Visitor,
  now: Date = new Date()
): IssuedVisitor | null {
  if (!visitor.isSignedIn) {
    return null;
  }

  const row = database
    .select({ expiresAt: visitorSessions.expiresAt })
    .from(visitorSessions)
    .where(
      and(
        eq(visitorSessions.tokenHash, visitor.tokenHash),
        gt(visitorSessions.expiresAt, now)
      )
    )
    .get();

  if (!row) {
    return null;
  }

  const cap = new Date(now.getTime() + SHORT_SESSION_HOURS * HOUR_MS);
  const expiresAt =
    row.expiresAt.getTime() <= cap.getTime() ? row.expiresAt : cap;

  if (expiresAt.getTime() < row.expiresAt.getTime()) {
    database
      .update(visitorSessions)
      .set({ expiresAt })
      .where(eq(visitorSessions.tokenHash, visitor.tokenHash))
      .run();
  }

  return {
    ...visitor,
    expiresAt,
    isPersistent: false,
  };
}

/** Caps server-side expiry for signed-in sessions whose saved password was dropped. */
export function shortenVisitorSessionsByHash(
  database: Database,
  tokenHashes: readonly string[],
  now: Date = new Date()
) {
  if (tokenHashes.length === 0) {
    return;
  }

  const cap = new Date(now.getTime() + SHORT_SESSION_HOURS * HOUR_MS);

  database
    .update(visitorSessions)
    .set({ expiresAt: cap })
    .where(
      and(
        inArray(visitorSessions.tokenHash, [...tokenHashes]),
        gt(visitorSessions.expiresAt, cap)
      )
    )
    .run();
}

/** Cascades to the remembered password, which is keyed on the session. */
export function endVisitorSession(
  database: Database,
  visitor: Visitor,
  now: Date = new Date()
) {
  database
    .delete(visitorSessions)
    .where(eq(visitorSessions.tokenHash, visitor.tokenHash))
    .run();
  notifySessionsRemoved([visitor.tokenHash], now);
}

/** "Delete my data": every user table cascades from the profile. */
export function deleteProfile(database: Database, profileId: ProfileId) {
  database.delete(profiles).where(eq(profiles.id, profileId)).run();
}

/**
 * Removes what nobody can get back to: expired sessions, anonymous profiles
 * whose cookie has expired, and anonymous profiles that hold nothing, which
 * every visitor without cookies leaves behind. Students' profiles stay, because
 * signing in again finds them.
 */
export function purgeUnreachableData(
  database: Database,
  now: Date = new Date()
) {
  const expired = database
    .delete(visitorSessions)
    .where(lte(visitorSessions.expiresAt, now))
    .returning({ tokenHash: visitorSessions.tokenHash })
    .all();

  notifySessionsRemoved(
    expired.map(({ tokenHash }) => tokenHash),
    now
  );

  const has = (
    table:
      | typeof notifications
      | typeof plannedCourses
      | typeof schedules
      | typeof seatWatches
      | typeof visitorSessions
  ) =>
    exists(
      database
        .select({ one: sql`1` })
        .from(table)
        .where(eq(table.profileId, profiles.id))
    );

  database
    .delete(profiles)
    .where(
      and(
        isNull(profiles.studentKey),
        or(
          not(has(visitorSessions)),
          and(
            // Someone may be about to add their first course.
            lt(profiles.createdAt, new Date(now.getTime() - DAY_MS)),
            not(has(schedules)),
            not(has(seatWatches)),
            not(has(plannedCourses)),
            not(has(notifications))
          )
        )
      )
    )
    .run();
}
