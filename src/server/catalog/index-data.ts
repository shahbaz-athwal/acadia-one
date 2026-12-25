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
} from "@/features/catalog/types";
import { cleanProfessorName } from "@/lib/names";
import type { AcadiaSection } from "@/server/acadia/endpoints/section-details/schema";

const CACHE_MS = 60_000;
const COURSE_CODE_PATTERN = /\b[A-Z]{4}-\d{4}[A-Z]?\d?\b/gu;

export interface CatalogIndex {
  readonly courses: CourseSummary[];
  readonly coursesByCode: Map<string, CourseSummary>;
  readonly coursesById: Map<CourseId, CourseSummary>;
  readonly departments: { readonly prefix: string; readonly name: string }[];
  readonly professorNames: Map<ProfessorId, string>;
  readonly sectionsById: Map<SectionId, SectionView>;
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
  const mentionsSameTime = /same time/iu.test(extension);
  const mentionsPrior = /prior/iu.test(extension);

  if (mentionsSameTime && mentionsPrior) {
    return "either";
  }

  return mentionsSameTime ? "together" : "before";
}

function toRequisites(
  rows: { codes: string[]; textExtension: string }[] | null
): CourseRequisite[] {
  return (rows ?? [])
    .map((row) => {
      const text = row.codes.join(" ").trim();

      return {
        codes: [...new Set(text.match(COURSE_CODE_PATTERN))],
        text,
        timing: requisiteTiming(row.textExtension),
      };
    })
    .filter(({ text }) => text.length > 0);
}

/** Codes that must be in the same term. "X or Y" is left to the student. */
export function coursesNeededTogether(course: CourseSummary): string[] {
  return course.requisites
    .filter(
      ({ text, timing }) => timing === "together" && !/\bor\b/iu.test(text)
    )
    .flatMap(({ codes }) => codes);
}

function toMeeting(row: typeof sections.$inferSelect): Meeting {
  return {
    days: row.days,
    end: row.classEnd,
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

  for (const row of courseRows) {
    coursesById.set(row.id, {
      code: row.code,
      credits: row.credits,
      departmentPrefix: row.departmentPrefix,
      description: row.description,
      id: row.id,
      isLab: row.isLab,
      level: row.academicLevel,
      rating: ratings.get(row.id) ?? EMPTY_RATING,
      requisites: toRequisites(row.requisites),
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

export function professorRating(database: Database, id: ProfessorId) {
  const row = database
    .select({
      count: count(),
      difficulty: avg(professorRatings.difficulty),
      quality: avg(professorRatings.quality),
    })
    .from(professorRatings)
    .where(and(eq(professorRatings.professorId, id)))
    .get();

  return row ? toRating(row) : EMPTY_RATING;
}
