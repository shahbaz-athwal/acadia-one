import { and, count, avg, eq, isNotNull, isNull } from "drizzle-orm";

import type { Database } from "@/db";
import {
  courses,
  departments,
  professorRatings,
  professors,
  sectionProfessors,
  sections,
  sectionSeats,
  terms,
} from "@/db/schema";
import type { CourseId, ProfessorId, SectionId } from "@/db/schema";
import type {
  CourseRequisite,
  CourseSummary,
  Meeting,
  RatingSummary,
  SeatCounts,
  SectionView,
  TermView,
  TextPart,
} from "@/features/catalog/types";
import { cleanProfessorName } from "@/lib/names";
import type { AcadiaSection } from "@/server/acadia/endpoints/section-details/schema";

import {
  courseCodesIn,
  splitAtCourseCodes,
  splitDescription,
  tidyRule,
} from "./course-text";

const CACHE_MS = 60_000;

export interface CatalogIndex {
  readonly courses: CourseSummary[];
  readonly coursesByCode: Map<string, CourseSummary>;
  readonly coursesById: Map<CourseId, CourseSummary>;
  readonly departments: { readonly prefix: string; readonly name: string }[];
  readonly professorNames: Map<ProfessorId, string>;
  readonly sectionsById: Map<SectionId, SectionView>;
  /** Instructors with a section in a term that is shown. */
  readonly teachingIds: ReadonlySet<ProfessorId>;
  readonly terms: TermView[];
}

const cache = new WeakMap<Database, { at: number; index: CatalogIndex }>();

const EMPTY_RATING: RatingSummary = {
  count: 0,
  difficulty: null,
  quality: null,
};

export function toRating(row: {
  count: number;
  difficulty: string | null;
  quality: string | null;
}): RatingSummary {
  return {
    count: row.count,
    difficulty: row.difficulty === null ? null : Number(row.difficulty),
    quality: row.quality === null ? null : Number(row.quality),
  };
}

function requisiteTiming(extension: string): CourseRequisite["timing"] {
  if (/recommended/iu.test(extension)) {
    return "recommended";
  }

  const mentionsSameTime = /same time/iu.test(extension);
  const mentionsPrior = /prior/iu.test(extension);

  if (mentionsSameTime && mentionsPrior) {
    return "either";
  }

  return mentionsSameTime ? "together" : "before";
}

function toRequisites(
  rows: { codes: string[]; textExtension: string }[] | null,
  courseCodes: ReadonlySet<string>
): CourseRequisite[] {
  return (rows ?? [])
    .map((row) => ({
      parts: splitAtCourseCodes(tidyRule(row.codes), courseCodes),
      timing: requisiteTiming(row.textExtension),
    }))
    .filter(({ parts }) => parts.length > 0);
}

/** Whether anything has to be done, or taken along, before this course. */
export function hasPrerequisites(course: CourseSummary) {
  return (
    course.requisites.some(
      ({ timing }) => timing === "before" || timing === "either"
    ) ||
    course.calendarNotes.some(
      ({ kind, parts }) =>
        (kind === "before" || kind === "either") &&
        !/^none\b/iu.test(parts[0]?.text ?? "")
    )
  );
}

/** Courses that name this one as something to take first. */
export function coursesUnlockedBy(catalog: CatalogIndex, code: string) {
  const isNeeded = (
    rules: readonly { readonly parts: TextPart[] }[]
  ): boolean =>
    rules.some(({ parts }) => parts.some((part) => part.code === code));

  return catalog.courses.filter(
    ({ calendarNotes, isLab, requisites }) =>
      !isLab &&
      (isNeeded(
        requisites.filter(
          ({ timing }) => timing === "before" || timing === "either"
        )
      ) ||
        isNeeded(
          calendarNotes.filter(
            ({ kind }) => kind === "before" || kind === "either"
          )
        ))
  );
}

/** Codes that must be in the same term. "X or Y" is left to the student. */
export function coursesNeededTogether(course: CourseSummary): string[] {
  return course.requisites
    .filter(
      ({ parts, timing }) =>
        timing === "together" &&
        !parts.some(({ text }) => /\bor\b/iu.test(text))
    )
    .flatMap(({ parts }) => courseCodesIn(parts));
}

const HALF_DAY = 12 * 60;

/** A class that ends before it starts was typed in as am instead of pm. */
function fixEnd(start: number | null, end: number | null) {
  return start !== null && end !== null && end < start && end < HALF_DAY
    ? end + HALF_DAY
    : end;
}

function toMeeting(row: typeof sections.$inferSelect): Meeting {
  return {
    days: row.days,
    end: fixEnd(row.classStart, row.classEnd),
    isOnline: row.isOnline,
    location:
      [row.buildingName, row.roomNumber].filter(Boolean).join(" ") || null,
    start: row.classStart,
  };
}

function buildIndex(database: Database): CatalogIndex {
  const termRows = database
    .select()
    .from(terms)
    .where(isNull(terms.archivedAt))
    .all();
  const activeTerms = new Set(termRows.map(({ termCode }) => termCode));
  const courseRows = database.select().from(courses).all();
  const professorRows = database
    .select({ id: professors.id, name: professors.name })
    .from(professors)
    .all();
  const professorNames = new Map(
    professorRows.map(({ id, name }) => [id, cleanProfessorName(name)])
  );
  const seatsById = new Map(
    database
      .select()
      .from(sectionSeats)
      .all()
      .map((row) => [
        row.sectionId,
        {
          available: row.available,
          capacity: row.capacity,
          checkedAt: row.checkedAt,
          waitlisted: row.waitlisted,
        },
      ])
  );
  const ratingRows = database
    .select({
      count: count(),
      courseId: professorRatings.courseId,
      difficulty: avg(professorRatings.difficulty),
      quality: avg(professorRatings.quality),
    })
    .from(professorRatings)
    .where(isNotNull(professorRatings.courseId))
    .groupBy(professorRatings.courseId)
    .all();
  const ratings = new Map(
    ratingRows.map((row) => [row.courseId, toRating(row)])
  );
  const professorsBySection = new Map<SectionId, SectionView["professors"]>();

  for (const row of database.select().from(sectionProfessors).all()) {
    const name = professorNames.get(row.professorId);

    if (name !== undefined) {
      const list = professorsBySection.get(row.sectionId) ?? [];

      list.push({ id: row.professorId, name });
      professorsBySection.set(row.sectionId, list);
    }
  }

  const coursesById = new Map<CourseId, CourseSummary>();
  const courseCodes = new Set(courseRows.map(({ code }) => code));

  for (const row of courseRows) {
    const { about, notes } = splitDescription(row.description);

    coursesById.set(row.id, {
      calendarNotes: notes.map(({ kind, text }) => ({
        kind,
        parts: splitAtCourseCodes(text, courseCodes),
      })),
      code: row.code,
      credits: row.credits,
      departmentPrefix: row.departmentPrefix,
      description: about,
      id: row.id,
      isLab: row.isLab,
      level: row.academicLevel,
      rating: ratings.get(row.id) ?? EMPTY_RATING,
      requisites: toRequisites(row.requisites, courseCodes),
      sections: [],
      title: row.title,
    });
  }

  const sectionsById = new Map<SectionId, SectionView>();

  // The table has one row per meeting, so a section spans several rows.
  for (const row of database.select().from(sections).all()) {
    const course = coursesById.get(row.courseId);

    if (!(course && activeTerms.has(row.termCode))) {
      continue;
    }

    const existing = sectionsById.get(row.id);

    if (existing) {
      existing.meetings.push(toMeeting(row));
      continue;
    }

    const section: SectionView = {
      courseCode: course.code,
      courseId: course.id,
      courseTitle: course.title,
      credits: course.credits,
      id: row.id,
      meetings: [toMeeting(row)],
      professors: professorsBySection.get(row.id) ?? [],
      seats: seatsById.get(row.id) ?? null,
      sectionCode: row.sectionCode,
      termCode: row.termCode,
    };

    sectionsById.set(row.id, section);
    course.sections.push(section);
  }

  const courseList = [...coursesById.values()].toSorted((left, right) =>
    left.code.localeCompare(right.code)
  );

  for (const course of courseList) {
    course.sections.sort((left, right) =>
      left.sectionCode.localeCompare(right.sectionCode)
    );
  }

  return {
    courses: courseList,
    coursesByCode: new Map(courseList.map((course) => [course.code, course])),
    coursesById,
    departments: database
      .select({ name: departments.name, prefix: departments.prefix })
      .from(departments)
      .orderBy(departments.name)
      .all(),
    professorNames,
    sectionsById,
    teachingIds: new Set(
      [...sectionsById.values()].flatMap((section) =>
        section.professors.map(({ id }) => id)
      )
    ),
    terms: termRows
      .map((term) => ({
        code: term.termCode,
        endDate: term.endDate,
        name: term.name,
        startDate: term.startDate,
      }))
      .toSorted(
        (left, right) => left.startDate.getTime() - right.startDate.getTime()
      ),
  };
}

/**
 * The whole catalog is about 3,000 courses, so it is read once and filtered in
 * memory. That keeps "every meeting of one section fits these filters" a plain
 * predicate rather than SQL over a JSON column.
 */
export function getCatalog(
  database: Database,
  now: number = Date.now()
): CatalogIndex {
  const cached = cache.get(database);

  if (cached && now - cached.at < CACHE_MS) {
    return cached.index;
  }

  const index = buildIndex(database);

  cache.set(database, { at: now, index });

  return index;
}

/** Call after writing catalog rows so the next read is fresh. */
export function invalidateCatalog(database: Database) {
  cache.delete(database);
}

/** Seats change by the minute, so they do not rebuild the whole catalog. */
export function updateCatalogSeats(
  database: Database,
  updated: readonly Pick<AcadiaSection, "enrollment" | "id">[],
  checkedAt: Date
) {
  const index = cache.get(database)?.index;

  for (const { enrollment, id } of updated) {
    const section = index?.sectionsById.get(id);

    if (section) {
      const { available, capacity, waitlisted } = enrollment;
      const seats: SeatCounts = { available, capacity, checkedAt, waitlisted };

      // Changes the shared object, which the course lists point at too.
      Object.assign(section, { seats });
    }
  }
}

const ratingColumns = {
  count: count(),
  difficulty: avg(professorRatings.difficulty),
  quality: avg(professorRatings.quality),
};

/** One instructor's reviews, over all their courses or for a single one. */
export function professorRating(
  database: Database,
  id: ProfessorId,
  courseId?: CourseId
) {
  const row = database
    .select(ratingColumns)
    .from(professorRatings)
    .where(
      and(
        eq(professorRatings.professorId, id),
        courseId === undefined
          ? undefined
          : eq(professorRatings.courseId, courseId)
      )
    )
    .get();

  return row ? toRating(row) : EMPTY_RATING;
}

/** One or two answers would read as "100%" or "0%", which says too much. */
const MIN_ANSWERS = 3;

/** How many out of 100 would take this instructor again. */
export function wouldTakeAgain(database: Database, id: ProfessorId) {
  const row = database
    .select({ answers: count(), share: avg(professorRatings.wouldTakeAgain) })
    .from(professorRatings)
    .where(
      and(
        eq(professorRatings.professorId, id),
        isNotNull(professorRatings.wouldTakeAgain)
      )
    )
    .get();

  return row === undefined || row.share === null || row.answers < MIN_ANSWERS
    ? null
    : Math.round(Number(row.share) * 100);
}
