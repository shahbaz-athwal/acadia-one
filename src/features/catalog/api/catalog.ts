import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDatabase } from "@/db";
import { ProfessorIdSchema } from "@/db/ids";
import {
  professorDepartments,
  professorRatings,
  professors,
} from "@/db/schema";
import { getCatalog, professorRating } from "@/server/catalog/index-data";
import { SCORE, scoreCourse, searchCourses } from "@/server/catalog/search";
import { seatChecker } from "@/server/seats/live";

const REVIEW_LIMIT = 60;
const QUICK_COURSES = 7;
const QUICK_PROFESSORS = 4;
const MINUTE_MS = 60_000;

/** The page trims a link to these, so a long one still opens. */
export const SEARCH_LIMITS = { items: 40, query: 120, value: 60 } as const;

const Values = z.string().max(SEARCH_LIMITS.value);

const FiltersSchema = z.object({
  days: z.array(z.number()).max(SEARCH_LIMITS.items),
  departments: z.array(Values).max(SEARCH_LIMITS.items),
  endsBefore: z.number().nullable(),
  levels: z.array(z.number()).max(SEARCH_LIMITS.items),
  openOnly: z.boolean(),
  page: z.number(),
  professorId: ProfessorIdSchema.nullable(),
  query: z.string().max(SEARCH_LIMITS.query),
  sort: z.enum(["relevance", "rating"]),
  startsAfter: z.number().nullable(),
  term: Values.nullable(),
});

export type CourseSearchInput = z.input<typeof FiltersSchema>;

const fetchCourses = createServerFn({ method: "GET" })
  .validator(FiltersSchema)
  .handler(({ data }) => searchCourses(getCatalog(getDatabase()), data));

export const coursesQuery = (input: CourseSearchInput) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchCourses({ data: input }),
    queryKey: ["courses", input],
    staleTime: MINUTE_MS,
  });

const fetchFilterOptions = createServerFn({ method: "GET" }).handler(() => {
  const catalog = getCatalog(getDatabase());
  const teaching = new Set(
    [...catalog.sectionsById.values()].flatMap((section) =>
      section.professors.map(({ id }) => id)
    )
  );

  return {
    departments: catalog.departments,
    professors: [...teaching]
      .map((id) => ({ id, name: catalog.professorNames.get(id) ?? "" }))
      .toSorted((left, right) => left.name.localeCompare(right.name)),
    terms: catalog.terms,
  };
});

export const filterOptionsQuery = () =>
  queryOptions({
    queryFn: async () => await fetchFilterOptions(),
    queryKey: ["filter-options"],
    staleTime: 10 * MINUTE_MS,
  });

const fetchCourse = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string().max(20) }))
  .handler(({ data }) => {
    const database = getDatabase();
    const catalog = getCatalog(database);
    const course = catalog.coursesByCode.get(data.code.toUpperCase());

    if (!course) {
      // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
      throw notFound();
    }

    const reviews = database
      .select({
        comment: professorRatings.comment,
        difficulty: professorRatings.difficulty,
        grade: professorRatings.gradeReceived,
        id: professorRatings.id,
        postedAt: professorRatings.postedAt,
        professorId: professorRatings.professorId,
        professorName: professors.name,
        quality: professorRatings.quality,
        tags: professorRatings.tags,
      })
      .from(professorRatings)
      .innerJoin(professors, eq(professors.id, professorRatings.professorId))
      .where(eq(professorRatings.courseId, course.id))
      .orderBy(desc(professorRatings.postedAt))
      .limit(REVIEW_LIMIT)
      .all();
    const link = (code: string) => {
      const linked = catalog.coursesByCode.get(code);

      return linked ? { code, title: linked.title } : null;
    };

    return {
      course,
      reviews,
      /** Codes that exist, so the page never links to a retired course. */
      linkedCourses: course.requisites
        .flatMap(({ codes }) => codes)
        .flatMap((code) => link(code) ?? []),
      unlocks: catalog.courses
        .filter(({ requisites }) =>
          requisites.some(({ codes }) => codes.includes(course.code))
        )
        .map(({ code, title }) => ({ code, title })),
    };
  });

export const courseQuery = (code: string) =>
  queryOptions({
    queryFn: async () => await fetchCourse({ data: { code } }),
    queryKey: ["course", code.toUpperCase()],
    staleTime: MINUTE_MS,
  });

const refreshSeats = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string().max(20) }))
  .handler(async ({ data }) => {
    const database = getDatabase();
    const course = getCatalog(database).coursesByCode.get(data.code);

    if (!course) {
      return { isLive: false, sections: [] };
    }

    const isLive = await seatChecker.check(database, course.id);

    return {
      isLive,
      sections:
        getCatalog(database).coursesByCode.get(data.code)?.sections ?? [],
    };
  });

export const liveSeatsQuery = (code: string) =>
  queryOptions({
    queryFn: async () => await refreshSeats({ data: { code } }),
    queryKey: ["live-seats", code],
    refetchInterval: 2 * MINUTE_MS,
    staleTime: MINUTE_MS,
  });

const fetchProfessor = createServerFn({ method: "GET" })
  .validator(z.object({ id: ProfessorIdSchema }))
  .handler(({ data }) => {
    const database = getDatabase();
    const catalog = getCatalog(database);
    const row = database
      .select()
      .from(professors)
      .where(eq(professors.id, data.id))
      .get();

    if (!row) {
      // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
      throw notFound();
    }

    const prefixes = new Set(
      database
        .select({ prefix: professorDepartments.departmentPrefix })
        .from(professorDepartments)
        .where(eq(professorDepartments.professorId, data.id))
        .all()
        .map(({ prefix }) => prefix)
    );

    return {
      departments: catalog.departments
        .filter(({ prefix }) => prefixes.has(prefix))
        .map(({ name }) => name),
      id: row.id,
      name: catalog.professorNames.get(row.id) ?? row.name,
      rating: professorRating(database, data.id),
      reviews: database
        .select({
          comment: professorRatings.comment,
          courseCode: professorRatings.courseCode,
          difficulty: professorRatings.difficulty,
          grade: professorRatings.gradeReceived,
          id: professorRatings.id,
          postedAt: professorRatings.postedAt,
          quality: professorRatings.quality,
          tags: professorRatings.tags,
        })
        .from(professorRatings)
        .where(eq(professorRatings.professorId, data.id))
        .orderBy(desc(professorRatings.postedAt))
        .limit(REVIEW_LIMIT)
        .all(),
      rmpLegacyId: row.rmpLegacyId,
      sections: [...catalog.sectionsById.values()].filter((section) =>
        section.professors.some(({ id }) => id === data.id)
      ),
    };
  });

export const professorQuery = (id: string) =>
  queryOptions({
    queryFn: async () => await fetchProfessor({ data: { id } }),
    queryKey: ["professor", id],
    staleTime: MINUTE_MS,
  });

const fetchQuickSearch = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().max(120) }))
  .handler(({ data }) => {
    const catalog = getCatalog(getDatabase());
    const query = data.query.trim();

    if (query.length < 2) {
      return { courses: [], professors: [] };
    }

    const words = query.toLowerCase().split(/\s+/u);

    const professorMatches = [...catalog.professorNames]
      .filter(([, name]) =>
        words.every((word) => name.toLowerCase().includes(word))
      )
      .slice(0, QUICK_PROFESSORS)
      .map(([id, name]) => ({ id, name }));
    // Someone typing a name wants the person, not everything they teach.
    const minimum = professorMatches.length > 0 ? SCORE.professor + 1 : 1;

    return {
      courses: catalog.courses
        .map((course) => ({
          course,
          // Running courses first among equally good matches.
          score:
            scoreCourse(course, query) + (course.sections.length > 0 ? 1 : 0),
        }))
        .filter(({ score }) => score > minimum)
        .toSorted((left, right) => right.score - left.score)
        .slice(0, QUICK_COURSES)
        .map(({ course }) => ({ code: course.code, title: course.title })),
      professors: professorMatches,
    };
  });

export const quickSearchQuery = (query: string) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchQuickSearch({ data: { query } }),
    queryKey: ["quick-search", query],
    staleTime: MINUTE_MS,
  });
