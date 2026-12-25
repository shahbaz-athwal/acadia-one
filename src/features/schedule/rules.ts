import type { SectionId } from "@/db/schema";
import type { Meeting, SectionView } from "@/features/catalog/types";

/**
 * Everything that can stop, or qualify, adding a section to a schedule. It is
 * shared by the server, which decides, and the UI, which explains, so a new
 * case fails to compile until both sides handle it.
 */
export type AddRejection =
  | { readonly kind: "schedule_not_found" }
  | { readonly kind: "section_not_found" }
  | { readonly kind: "wrong_term"; readonly sectionTermCode: string }
  | { readonly kind: "already_added" }
  | { readonly kind: "schedule_full"; readonly limit: number };

export type AddConflict =
  | {
      readonly kind: "time_conflict";
      readonly with: ConflictingSection[];
    }
  | {
      readonly kind: "same_course";
      readonly existing: ConflictingSection;
    };

export type AddWarning =
  | { readonly kind: "section_full"; readonly waitlisted: number | null }
  | { readonly kind: "time_unknown" }
  | { readonly kind: "needs_together"; readonly courseCodes: string[] };

export interface ConflictingSection {
  readonly sectionId: SectionId;
  readonly label: string;
}

export type AddSectionOutcome =
  | {
      readonly status: "added";
      readonly removed: ConflictingSection[];
      readonly warnings: AddWarning[];
    }
  | {
      readonly status: "needs_confirmation";
      readonly conflicts: AddConflict[];
    }
  | { readonly status: "rejected"; readonly reason: AddRejection };

/** What the student chose after seeing the conflicts. */
export type ConflictResolution = "keep_both" | "replace";

export const MAX_SECTIONS_PER_SCHEDULE = 25;

export function sectionLabel(
  section: Pick<SectionView, "courseCode" | "sectionCode">
) {
  return `${section.courseCode} ${section.sectionCode}`;
}

/** Back-to-back classes share a minute boundary and do not conflict. */
export function meetingsOverlap(left: Meeting, right: Meeting) {
  if (
    left.start === null ||
    left.end === null ||
    right.start === null ||
    right.end === null
  ) {
    return false;
  }

  return (
    left.start < right.end &&
    right.start < left.end &&
    left.days.some((day) => right.days.includes(day))
  );
}

export function sectionsOverlap(left: SectionView, right: SectionView) {
  return left.meetings.some((leftMeeting) =>
    right.meetings.some((rightMeeting) =>
      meetingsOverlap(leftMeeting, rightMeeting)
    )
  );
}

export function findConflicts(
  candidate: SectionView,
  existing: readonly SectionView[]
): AddConflict[] {
  const conflicts: AddConflict[] = [];
  const sameCourse = existing.find(
    (section) =>
      section.courseId === candidate.courseId && section.id !== candidate.id
  );
  // Swapping sections of one course usually overlaps too. Reporting only the
  // swap keeps the question to the one the student actually has to answer.
  const overlapping = existing.filter(
    (section) =>
      section.id !== candidate.id &&
      section.id !== sameCourse?.id &&
      sectionsOverlap(candidate, section)
  );

  if (sameCourse) {
    conflicts.push({
      existing: { label: sectionLabel(sameCourse), sectionId: sameCourse.id },
      kind: "same_course",
    });
  }

  if (overlapping.length > 0) {
    conflicts.push({
      kind: "time_conflict",
      with: overlapping.map((section) => ({
        label: sectionLabel(section),
        sectionId: section.id,
      })),
    });
  }

  return conflicts;
}

/** Ids of every section that overlaps another one in the same schedule. */
export function overlappingSectionIds(sections: readonly SectionView[]) {
  const ids = new Set<SectionId>();

  for (const [index, left] of sections.entries()) {
    for (const right of sections.slice(index + 1)) {
      if (sectionsOverlap(left, right)) {
        ids.add(left.id);
        ids.add(right.id);
      }
    }
  }

  return ids;
}

export function isFull(section: SectionView) {
  const available = section.seats?.available;

  return available !== null && available !== undefined && available <= 0;
}

export function findWarnings(
  candidate: SectionView,
  existing: readonly SectionView[],
  coursesNeededTogether: readonly string[]
): AddWarning[] {
  const warnings: AddWarning[] = [];
  const presentCodes = new Set(existing.map(({ courseCode }) => courseCode));
  const missing = coursesNeededTogether.filter(
    (code) => code !== candidate.courseCode && !presentCodes.has(code)
  );

  if (isFull(candidate)) {
    warnings.push({
      kind: "section_full",
      waitlisted: candidate.seats?.waitlisted ?? null,
    });
  }

  if (candidate.meetings.every(({ start }) => start === null)) {
    warnings.push({ kind: "time_unknown" });
  }

  if (missing.length > 0) {
    warnings.push({ courseCodes: missing, kind: "needs_together" });
  }

  return warnings;
}
