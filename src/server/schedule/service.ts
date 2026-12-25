import { and, asc, eq, inArray } from "drizzle-orm";

import type { Database } from "@/db";
import { scheduleSections, schedules } from "@/db/schema";
import type { ProfileId, ScheduleId, SectionId } from "@/db/schema";
import type { SectionView } from "@/features/catalog/types";
import {
  findConflicts,
  findWarnings,
  MAX_SECTIONS_PER_SCHEDULE,
  sectionLabel,
} from "@/features/schedule/rules";
import type {
  AddSectionOutcome,
  ConflictingSection,
  ConflictResolution,
} from "@/features/schedule/rules";
import { coursesNeededTogether, getCatalog } from "@/server/catalog/index-data";
import { createToken } from "@/server/secrets";

const MAX_SCHEDULES = 40;
const SHARE_TOKEN_LENGTH = 16;

export const SCHEDULE_COLORS = [
  "blue",
  "emerald",
  "amber",
  "rose",
  "violet",
  "cyan",
  "orange",
  "lime",
] as const;

export type ScheduleColor = (typeof SCHEDULE_COLORS)[number];

/** A section Acadia has withdrawn keeps its labels but has no live details. */
export interface ScheduleEntry {
  readonly color: ScheduleColor;
  readonly label: string;
  readonly section: SectionView | null;
  readonly sectionId: SectionId;
}

export interface ScheduleView {
  readonly entries: ScheduleEntry[];
  readonly id: ScheduleId;
  readonly name: string;
  readonly shareToken: string | null;
  readonly termCode: string;
}

function toColor(value: string): ScheduleColor {
  return SCHEDULE_COLORS.find((color) => color === value) ?? "blue";
}

function loadEntries(
  database: Database,
  ids: ScheduleId[]
): Map<ScheduleId, ScheduleEntry[]> {
  const catalog = getCatalog(database);
  const entries = new Map<ScheduleId, ScheduleEntry[]>(
    ids.map((id) => [id, []])
  );

  if (ids.length === 0) {
    return entries;
  }

  for (const row of database
    .select()
    .from(scheduleSections)
    .where(inArray(scheduleSections.scheduleId, ids))
    .orderBy(asc(scheduleSections.addedAt), asc(scheduleSections.sectionId))
    .all()) {
    entries.get(row.scheduleId)?.push({
      color: toColor(row.color),
      label: sectionLabel(row),
      section: catalog.sectionsById.get(row.sectionId) ?? null,
      sectionId: row.sectionId,
    });
  }

  return entries;
}

export function listSchedules(
  database: Database,
  profileId: ProfileId
): ScheduleView[] {
  const rows = database
    .select()
    .from(schedules)
    .where(eq(schedules.profileId, profileId))
    .orderBy(asc(schedules.createdAt), asc(schedules.id))
    .all();
  const entries = loadEntries(
    database,
    rows.map(({ id }) => id)
  );

  return rows.map((row) => ({
    entries: entries.get(row.id) ?? [],
    id: row.id,
    name: row.name,
    shareToken: row.shareToken,
    termCode: row.termCode,
  }));
}

function findOwned(
  database: Database,
  profileId: ProfileId,
  scheduleId: ScheduleId
) {
  return database
    .select()
    .from(schedules)
    .where(
      and(eq(schedules.id, scheduleId), eq(schedules.profileId, profileId))
    )
    .get();
}

export function createSchedule(
  database: Database,
  profileId: ProfileId,
  {
    copyFrom,
    name,
    termCode,
  }: {
    /** The copy is for the same term, whatever `termCode` says. */
    readonly copyFrom?: ScheduleId;
    readonly name: string;
    readonly termCode: string;
  },
  now: Date = new Date()
): ScheduleId {
  return database.transaction((tx) => {
    const owned = tx
      .select({ id: schedules.id, termCode: schedules.termCode })
      .from(schedules)
      .where(eq(schedules.profileId, profileId))
      .all();
    const source = owned.find((schedule) => schedule.id === copyFrom);

    if (owned.length >= MAX_SCHEDULES) {
      throw new Error("You have too many schedules. Delete one first.");
    }

    const { id } = tx
      .insert(schedules)
      .values({
        createdAt: now,
        name,
        profileId,
        termCode: source?.termCode ?? termCode,
        updatedAt: now,
      })
      .returning({ id: schedules.id })
      .get();

    if (source) {
      const rows = tx
        .select()
        .from(scheduleSections)
        .where(eq(scheduleSections.scheduleId, source.id))
        .all();

      if (rows.length > 0) {
        tx.insert(scheduleSections)
          .values(rows.map((row) => ({ ...row, scheduleId: id })))
          .run();
      }
    }

    return id;
  });
}

interface AddSectionInput {
  readonly now?: Date;
  readonly profileId: ProfileId;
  readonly resolution?: ConflictResolution;
  readonly scheduleId: ScheduleId;
  readonly sectionId: SectionId;
}

/**
 * Expected problems are returned, never thrown, so the UI can say exactly what
 * happened. A thrown error here means a bug or an unavailable database.
 */
export function addSection(
  database: Database,
  {
    now = new Date(),
    profileId,
    resolution,
    scheduleId,
    sectionId,
  }: AddSectionInput
): AddSectionOutcome {
  const schedule = findOwned(database, profileId, scheduleId);

  if (!schedule) {
    return { reason: { kind: "schedule_not_found" }, status: "rejected" };
  }

  const catalog = getCatalog(database);
  const section = catalog.sectionsById.get(sectionId);

  if (!section) {
    return { reason: { kind: "section_not_found" }, status: "rejected" };
  }

  if (section.termCode !== schedule.termCode) {
    return {
      reason: { kind: "wrong_term", sectionTermCode: section.termCode },
      status: "rejected",
    };
  }

  const entries = loadEntries(database, [scheduleId]).get(scheduleId) ?? [];

  if (entries.some((entry) => entry.sectionId === sectionId)) {
    return { reason: { kind: "already_added" }, status: "rejected" };
  }

  const current = entries.flatMap((entry) =>
    entry.section ? [entry.section] : []
  );
  const conflicts = findConflicts(section, current);

  if (conflicts.length > 0 && resolution === undefined) {
    return { conflicts, status: "needs_confirmation" };
  }

  const removed: ConflictingSection[] =
    resolution === "replace"
      ? conflicts.flatMap((conflict) =>
          conflict.kind === "time_conflict"
            ? conflict.with
            : [conflict.existing]
        )
      : [];

  if (entries.length - removed.length >= MAX_SECTIONS_PER_SCHEDULE) {
    return {
      reason: { kind: "schedule_full", limit: MAX_SECTIONS_PER_SCHEDULE },
      status: "rejected",
    };
  }

  const removedIds = new Set(removed.map((item) => item.sectionId));
  const kept = entries.filter((entry) => !removedIds.has(entry.sectionId));
  const usedColors = new Set(kept.map(({ color }) => color));
  const color =
    SCHEDULE_COLORS.find((candidate) => !usedColors.has(candidate)) ??
    SCHEDULE_COLORS[kept.length % SCHEDULE_COLORS.length] ??
    "blue";

  const inserted = database.transaction((tx) => {
    if (removedIds.size > 0) {
      tx.delete(scheduleSections)
        .where(
          and(
            eq(scheduleSections.scheduleId, scheduleId),
            inArray(scheduleSections.sectionId, [...removedIds])
          )
        )
        .run();
    }

    // A double click can get past the check above; the key makes it harmless.
    const rows = tx
      .insert(scheduleSections)
      .values({
        addedAt: now,
        color,
        courseCode: section.courseCode,
        courseId: section.courseId,
        scheduleId,
        sectionCode: section.sectionCode,
        sectionId,
      })
      .onConflictDoNothing()
      .returning({ sectionId: scheduleSections.sectionId })
      .all();

    tx.update(schedules)
      .set({ updatedAt: now })
      .where(eq(schedules.id, scheduleId))
      .run();

    return rows.length > 0;
  });

  if (!inserted) {
    return { reason: { kind: "already_added" }, status: "rejected" };
  }

  const course = catalog.coursesById.get(section.courseId);

  return {
    removed,
    status: "added",
    warnings: findWarnings(
      section,
      kept.flatMap((entry) => (entry.section ? [entry.section] : [])),
      course ? coursesNeededTogether(course) : []
    ),
  };
}

/** Removing something already gone is a success: the result is the same. */
export function removeSection(
  database: Database,
  profileId: ProfileId,
  scheduleId: ScheduleId,
  sectionId: SectionId
) {
  if (findOwned(database, profileId, scheduleId)) {
    database
      .delete(scheduleSections)
      .where(
        and(
          eq(scheduleSections.scheduleId, scheduleId),
          eq(scheduleSections.sectionId, sectionId)
        )
      )
      .run();
  }
}

export function renameSchedule(
  database: Database,
  profileId: ProfileId,
  scheduleId: ScheduleId,
  name: string
) {
  database
    .update(schedules)
    .set({ name, updatedAt: new Date() })
    .where(
      and(eq(schedules.id, scheduleId), eq(schedules.profileId, profileId))
    )
    .run();
}

export function deleteSchedule(
  database: Database,
  profileId: ProfileId,
  scheduleId: ScheduleId
) {
  database
    .delete(schedules)
    .where(
      and(eq(schedules.id, scheduleId), eq(schedules.profileId, profileId))
    )
    .run();
}

/** Turning sharing off and on again issues a new link; the old one stays dead. */
export function setSharing(
  database: Database,
  profileId: ProfileId,
  scheduleId: ScheduleId,
  isShared: boolean
): string | null {
  const schedule = findOwned(database, profileId, scheduleId);

  if (!schedule) {
    return null;
  }

  const shareToken = isShared
    ? (schedule.shareToken ?? createToken().slice(0, SHARE_TOKEN_LENGTH))
    : null;

  database
    .update(schedules)
    .set({ shareToken })
    .where(eq(schedules.id, scheduleId))
    .run();

  return shareToken;
}

/** Exposes the timetable only: no owner name, profile id or other schedules. */
export function getSharedSchedule(database: Database, shareToken: string) {
  const row = database
    .select()
    .from(schedules)
    .where(eq(schedules.shareToken, shareToken))
    .get();

  return row
    ? {
        entries: loadEntries(database, [row.id]).get(row.id) ?? [],
        name: row.name,
        termCode: row.termCode,
      }
    : null;
}
