import { and, eq, exists, gt, isNull, lt, not, or, sql } from "drizzle-orm";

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

const DAY_MS = 24 * 60 * 60 * 1000;

export const SESSION_DAYS = 180;

export interface Visitor {
  readonly displayName: string | null;
  readonly isSignedIn: boolean;
  readonly profileId: ProfileId;
  readonly token: string;
  readonly tokenHash: string;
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
        isSignedIn: row.studentKey !== null,
        profileId: row.profileId,
        token,
        tokenHash,
      }
    : null;
}

function insertSession(database: Database, profileId: ProfileId, now: Date) {
  const token = createToken();

  database
    .insert(visitorSessions)
    .values({
      createdAt: now,
      expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY_MS),
      profileId,
      tokenHash: hashToken(token),
    })
    .run();

  return token;
}

export function createAnonymousVisitor(
  database: Database,
  now: Date = new Date()
): Visitor {
  const profile = database
    .insert(profiles)
    .values({ createdAt: now, lastSeenAt: now })
    .returning({ id: profiles.id })
    .get();
  const token = insertSession(database, profile.id, now);

  return {
    displayName: null,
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
  }: {
    readonly current: Visitor | null;
    readonly displayName: string | null;
    readonly key: string;
    readonly now?: Date;
  }
): Visitor {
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

    const token = insertSession(tx, profileId, now);

    return {
      displayName,
      isSignedIn: true,
      profileId,
      token,
      tokenHash: hashToken(token),
    };
  });
}

/** Cascades to the remembered password, which is keyed on the session. */
export function endVisitorSession(database: Database, visitor: Visitor) {
  database
    .delete(visitorSessions)
    .where(eq(visitorSessions.tokenHash, visitor.tokenHash))
    .run();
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
  database
    .delete(visitorSessions)
    .where(lt(visitorSessions.expiresAt, now))
    .run();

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
