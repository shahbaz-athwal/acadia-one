import { and, eq, inArray, isNull } from "drizzle-orm";

import type { Database } from "@/db";
import {
  notifications,
  seatWatches,
  sections,
  sectionSeats,
} from "@/db/schema";
import type { CourseId, ProfileId, SectionId } from "@/db/schema";
import { sectionLabel } from "@/features/schedule/rules";
import type { AcadiaSection } from "@/server/acadia/endpoints/section-details/schema";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { getCatalog, invalidateCatalog } from "@/server/catalog/index-data";

const FRESH_MS = 2 * 60 * 1000;
const MAX_WATCHES = 20;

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

/** False when the portal could not be read; stored counts are then unchanged. */
export async function refreshCourseSeats(
  database: Database,
  extractor: SeatExtractor,
  courseId: CourseId,
  now: Date = new Date()
): Promise<boolean> {
  const rows = database
    .selectDistinct({ id: sections.id })
    .from(sections)
    .where(eq(sections.courseId, courseId))
    .all();

  if (rows.length === 0) {
    return true;
  }

  const result = await extractor.getSectionDetails(
    courseId,
    rows.map(({ id }) => id)
  );

  if (result.isErr()) {
    return false;
  }

  database.transaction((tx) => {
    saveSeats(tx, result.value, now);
  });
  invalidateCatalog(database);

  return true;
}

export function areSeatsFresh(
  database: Database,
  courseId: CourseId,
  now: number = Date.now()
) {
  const course = getCatalog(database).coursesById.get(courseId);

  return (course?.sections ?? []).every(
    ({ seats }) => seats !== null && now - seats.checkedAt.getTime() < FRESH_MS
  );
}

/** Returns whether the section is being watched afterwards. */
export function toggleSeatWatch(
  database: Database,
  profileId: ProfileId,
  sectionId: SectionId,
  now: Date = new Date()
): "watching" | "not_watching" | "limit_reached" | "section_not_found" {
  const mine = eq(seatWatches.profileId, profileId);
  const watches = database.select().from(seatWatches).where(mine).all();

  if (watches.some((watch) => watch.sectionId === sectionId)) {
    database
      .delete(seatWatches)
      .where(and(mine, eq(seatWatches.sectionId, sectionId)))
      .run();

    return "not_watching";
  }

  const section = getCatalog(database).sectionsById.get(sectionId);

  if (!section) {
    return "section_not_found";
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

export async function checkWatchedSeats(
  database: Database,
  extractor: SeatExtractor
) {
  const watched = database
    .selectDistinct({ courseId: seatWatches.courseId })
    .from(seatWatches)
    .all();

  for (const { courseId } of watched) {
    // Sequential, so a popular evening never bursts traffic at the portal.
    // oxlint-disable-next-line no-await-in-loop
    await refreshCourseSeats(database, extractor, courseId);
  }

  return notifyOpenedSeats(database);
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
