import { and, eq, inArray, isNull, min, sql } from "drizzle-orm";

import type { Database } from "@/db";
import {
  notifications,
  profiles,
  seatWatches,
  sectionSeats,
} from "@/db/schema";
import type { CourseId, ProfileId, SectionId } from "@/db/schema";
import type { SectionView } from "@/features/catalog/types";
import { isFull, sectionLabel } from "@/features/schedule/rules";
import { hasEnded } from "@/lib/format";
import type { AcadiaSection } from "@/server/acadia/endpoints/section-details/schema";
import type { AcadiaPortalError } from "@/server/acadia/errors";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { getCatalog, updateCatalogSeats } from "@/server/catalog/index-data";

export const FRESH_MS = 2 * 60 * 1000;
const MAX_WATCHES = 20;
/** Courses per round of alerts. The rest wait for the next round. */
const MAX_COURSES_PER_ROUND = 20;
/** Of those, places anybody can fill without an Acadia account. */
const PLACES_FOR_ANYONE = 5;

export type SeatExtractor = Pick<AcadiaExtractor, "getSectionDetails">;

export function saveSeats(
  database: Pick<Database, "insert">,
  acadiaSections: readonly AcadiaSection[],
  checkedAt: Date
) {
  for (const { courseId, enrollment, id } of acadiaSections) {
    const seats = { ...enrollment, checkedAt };

    database
      .insert(sectionSeats)
      .values({ ...seats, courseId, sectionId: id })
      .onConflictDoUpdate({ set: seats, target: sectionSeats.sectionId })
      .run();
  }
}

function endedTerms(database: Database, now: Date) {
  return getCatalog(database)
    .terms.filter((term) => hasEnded(term, now))
    .map(({ code }) => code);
}

/** Sections whose seats can still change. A finished term's never do. */
function currentSections(
  database: Database,
  courseId: CourseId,
  now: Date
): SectionView[] {
  const ended = new Set(endedTerms(database, now));

  return (
    getCatalog(database).coursesById.get(courseId)?.sections ?? []
  ).filter(({ termCode }) => !ended.has(termCode));
}

/** Null when it worked; on a failure the stored counts are unchanged. */
export async function refreshCourseSeats(
  database: Database,
  extractor: SeatExtractor,
  courseId: CourseId,
  now: Date = new Date()
): Promise<AcadiaPortalError | null> {
  const ids = currentSections(database, courseId, now).map(({ id }) => id);

  if (ids.length === 0) {
    return null;
  }

  const result = await extractor.getSectionDetails(courseId, ids);

  if (result.isErr()) {
    return result.error;
  }

  const received = result.value.filter(({ id }) => ids.includes(id));

  database.transaction((tx) => {
    saveSeats(tx, received, now);
  });
  updateCatalogSeats(database, received, now);

  return null;
}

/** False when there is nothing left to count, so nothing is ever asked for. */
export function hasCurrentSections(
  database: Database,
  courseId: CourseId,
  now: Date = new Date()
) {
  return currentSections(database, courseId, now).length > 0;
}

export function areSeatsFresh(
  database: Database,
  courseId: CourseId,
  now: Date = new Date()
) {
  return currentSections(database, courseId, now).every(
    ({ seats }) =>
      seats !== null && now.getTime() - seats.checkedAt.getTime() < FRESH_MS
  );
}

/** Returns whether the section is being watched afterwards. */
export function toggleSeatWatch(
  database: Database,
  profileId: ProfileId,
  sectionId: SectionId,
  {
    canAlert = true,
    now = new Date(),
  }: { readonly canAlert?: boolean; readonly now?: Date } = {}
):
  | "watching"
  | "not_watching"
  | "alerts_off"
  | "has_seats"
  | "limit_reached"
  | "section_not_found" {
  const mine = eq(seatWatches.profileId, profileId);
  const watches = database.select().from(seatWatches).where(mine).all();

  if (watches.some((watch) => watch.sectionId === sectionId)) {
    database
      .delete(seatWatches)
      .where(and(mine, eq(seatWatches.sectionId, sectionId)))
      .run();

    return "not_watching";
  }

  if (!canAlert) {
    return "alerts_off";
  }

  const section = getCatalog(database).sectionsById.get(sectionId);

  if (!section || endedTerms(database, now).includes(section.termCode)) {
    return "section_not_found";
  }

  if (!isFull(section)) {
    return "has_seats";
  }

  if (watches.length >= MAX_WATCHES) {
    return "limit_reached";
  }

  database
    .insert(seatWatches)
    .values({
      courseId: section.courseId,
      createdAt: now,
      label: sectionLabel(section),
      lastAvailable: section.seats?.available ?? null,
      profileId,
      sectionId,
      termCode: section.termCode,
    })
    .run();

  return "watching";
}

/**
 * Compares fresh counts with what each watcher last saw. An alert needs a full
 * section to open up, so a class that simply has seats never produces one, and
 * a class that stays open produces exactly one.
 */
export function notifyOpenedSeats(
  database: Database,
  now: Date = new Date()
): number {
  const watches = database.select().from(seatWatches).all();
  const seats = new Map(
    watches.length === 0
      ? []
      : database
          .select()
          .from(sectionSeats)
          .where(
            inArray(
              sectionSeats.sectionId,
              watches.map(({ sectionId }) => sectionId)
            )
          )
          .all()
          .map((row) => [row.sectionId, row.available])
  );
  let sent = 0;

  database.transaction((tx) => {
    for (const watch of watches) {
      const available = seats.get(watch.sectionId) ?? null;

      if (available === null || available === watch.lastAvailable) {
        continue;
      }

      const opened =
        available > 0 &&
        watch.lastAvailable !== null &&
        watch.lastAvailable <= 0;

      if (opened) {
        tx.insert(notifications)
          .values({
            body: `${available} ${available === 1 ? "seat" : "seats"} open. Register in Self-Service before it fills up.`,
            createdAt: now,
            href: `/courses/${watch.label.split(" ")[0]}`,
            profileId: watch.profileId,
            title: `${watch.label} has space`,
          })
          .run();
        sent += 1;
      }

      tx.update(seatWatches)
        .set({
          lastAvailable: available,
          ...(opened ? { notifiedAt: now } : {}),
        })
        .where(
          and(
            eq(seatWatches.profileId, watch.profileId),
            eq(seatWatches.sectionId, watch.sectionId)
          )
        )
        .run();
    }
  });

  return sent;
}

/** Watched courses, the ones waiting longest first. */
function watchedCourses(database: Database) {
  const rows = database
    .select({
      checkedAt: min(sectionSeats.checkedAt),
      courseId: seatWatches.courseId,
      hasStudent: sql<number>`max(${profiles.studentKey} is not null)`.mapWith(
        Boolean
      ),
    })
    .from(seatWatches)
    .innerJoin(profiles, eq(profiles.id, seatWatches.profileId))
    .leftJoin(sectionSeats, eq(sectionSeats.sectionId, seatWatches.sectionId))
    .groupBy(seatWatches.courseId)
    .all();

  return rows.toSorted(
    (left, right) =>
      (left.checkedAt?.getTime() ?? 0) - (right.checkedAt?.getTime() ?? 0)
  );
}

/**
 * Alerts for a finished or archived term, or a withdrawn section, can never
 * fire. They have no off button either, and would hold on to their places at the
 * front of every round.
 */
function dropDeadWatches(database: Database, now: Date) {
  const { sectionsById } = getCatalog(database);

  // An empty catalog means nothing has been imported, not that all is withdrawn.
  if (sectionsById.size === 0) {
    return;
  }

  const ended = new Set(endedTerms(database, now));
  const dead = database
    .selectDistinct({ id: seatWatches.sectionId })
    .from(seatWatches)
    .all()
    .map(({ id }) => id)
    .filter((id) => {
      const section = sectionsById.get(id);

      return !section || ended.has(section.termCode);
    });

  database
    .delete(seatWatches)
    .where(inArray(seatWatches.sectionId, dead))
    .run();
}

/**
 * One round. Anybody can start alerts without an account, and with a fresh
 * allowance each time, so most places go to students who have signed in.
 */
export async function checkWatchedSeats(
  database: Database,
  check: (courseId: CourseId) => Promise<unknown>,
  now: Date = new Date()
) {
  dropDeadWatches(database, now);

  const watched = watchedCourses(database);
  const forStudents = watched
    .filter(({ hasStudent }) => hasStudent)
    .slice(0, MAX_COURSES_PER_ROUND - PLACES_FOR_ANYONE);
  const round = [
    ...forStudents,
    ...watched.filter((course) => !forStudents.includes(course)),
  ].slice(0, MAX_COURSES_PER_ROUND);

  for (const { courseId } of round) {
    // Sequential, so a popular evening never bursts traffic at the portal.
    // oxlint-disable-next-line no-await-in-loop
    await check(courseId);
  }

  return notifyOpenedSeats(database, now);
}

export function listUnread(database: Database, profileId: ProfileId) {
  return database
    .select()
    .from(notifications)
    .where(
      and(eq(notifications.profileId, profileId), isNull(notifications.readAt))
    )
    .all();
}
