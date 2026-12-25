import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { createIsomorphicFn, createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDatabase } from "@/db";
import { ProfessorIdSchema, SectionIdSchema } from "@/db/ids";
import {
  professorDepartments,
  professorRatings,
  professors,
} from "@/db/schema";
import { MAX_DETAIL_CODE } from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";
import type { InstructorComparison } from "@/features/catalog/types";
import { MAX_SECTIONS_PER_SCHEDULE } from "@/features/schedule/rules";
import { hasEnded } from "@/lib/format";
import { nonBlank } from "@/lib/text";
import {
  coursesUnlockedBy,
  getCatalog,
  professorRating,
  wouldTakeAgain,
} from "@/server/catalog/index-data";
import type { CatalogIndex } from "@/server/catalog/index-data";
import { toReview } from "@/server/catalog/reviews";
import { quickSearch, searchCourses } from "@/server/catalog/search";
import { seatChecker } from "@/server/seats/live";

/** More than anybody has today, so it only guards against surprises. */
const REVIEW_LIMIT = 200;
const MINUTE_MS = 60_000;

/** The page trims a link to these, so a long one still opens. */
export const SEARCH_LIMITS = { items: 40, query: 120, value: 60 } as const;
const MAX_COURSE_CODE = 20;
/** Caps raw route params on the server; anything past the real limit is a 404. */
const MAX_RAW_PARAM = 500;

const Values = z.string().max(SEARCH_LIMITS.value);

const FiltersSchema = z.object({
  days: z.array(z.number()).max(SEARCH_LIMITS.items),
  departments: z.array(Values).max(SEARCH_LIMITS.items),
  endsBefore: z.number().nullable(),
  fitsAround: z.array(SectionIdSchema).max(MAX_SECTIONS_PER_SCHEDULE),
  levels: z.array(z.number()).max(SEARCH_LIMITS.items),
  noPrerequisites: z.boolean(),
  openOnly: z.boolean(),
  page: z.number(),
  professorId: ProfessorIdSchema.nullable(),
  query: z.string().max(SEARCH_LIMITS.query),
  sort: z.enum(["relevance", "rating", "difficulty"]),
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
  const termsByDepartment = new Map<string, Set<string>>();

  for (const course of catalog.courses) {
    const running =
      termsByDepartment.get(course.departmentPrefix) ?? new Set<string>();

    for (const { termCode } of course.sections) {
      running.add(termCode);
    }

    termsByDepartment.set(course.departmentPrefix, running);
  }

  return {
    departments: catalog.departments.map(({ name, prefix }) => ({
      name,
      prefix,
      /** Terms this subject has a section in. */
      terms: [...(termsByDepartment.get(prefix) ?? [])],
    })),
    professors: [...catalog.teachingIds]
      .map((id) => ({ id, name: catalog.professorNames.get(id) ?? "" }))
      .toSorted((left, right) => left.name.localeCompare(right.name)),
    /** Without any, "Hide full sections" would hide nothing. */
    hasSeatCounts: [...catalog.sectionsById.values()].some(
      ({ seats }) => seats !== null
    ),
    terms: catalog.terms,
  };
});

export const filterOptionsQuery = () =>
  queryOptions({
    queryFn: async () => await fetchFilterOptions(),
    queryKey: ["filter-options"],
    staleTime: 10 * MINUTE_MS,
  });

const reviewColumns = {
  comment: professorRatings.comment,
  difficulty: professorRatings.difficulty,
  gradeReceived: professorRatings.gradeReceived,
  id: professorRatings.id,
  postedAt: professorRatings.postedAt,
  quality: professorRatings.quality,
  tags: professorRatings.tags,
  wouldTakeAgain: professorRatings.wouldTakeAgain,
};

/** `comp 1113` and `COMP1113` in an address are the course they look like. */
function findCourse(catalog: CatalogIndex, code: string) {
  const [, prefix = "", number = ""] =
    /^\s*(?<prefix>[a-z]+)[\s_-]*(?<number>\w+)\s*$/iu.exec(code) ?? [];

  return (
    catalog.coursesByCode.get(code.toUpperCase()) ??
    catalog.coursesByCode.get(`${prefix}-${number}`.toUpperCase())
  );
}

const isRunning = (
  { sections }: { readonly sections: readonly { readonly termCode: string }[] },
  openTerms: ReadonlySet<string>
) => sections.some(({ termCode }) => openTerms.has(termCode));

const fetchCourse = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string().max(MAX_RAW_PARAM) }))
  .handler(({ data }) => {
    if (data.code.length > MAX_COURSE_CODE) {
      return { status: "not_found" as const };
    }

    const database = getDatabase();
    const catalog = getCatalog(database);
    const course = findCourse(catalog, data.code);

    if (!course) {
      return { status: "not_found" as const };
    }

    const openTerms = new Set(
      catalog.terms.filter((term) => !hasEnded(term)).map(({ code }) => code)
    );
    // Who can be chosen now. Finished terms only count when nobody can.
    const teaching = new Map(
      (isRunning(course, openTerms)
        ? course.sections.filter(({ termCode }) => openTerms.has(termCode))
        : course.sections
      ).flatMap(({ professors: list }) =>
        list.map(({ id, name }) => [id, name] as const)
      )
    );

    return {
      course,
      instructors: [...teaching]
        .map(([id, name]): InstructorComparison => ({
          id,
          inThisCourse: professorRating(database, id, course.id),
          name,
          overall: professorRating(database, id),
          wouldTakeAgain: wouldTakeAgain(database, id),
        }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
      reviews: database
        .select({ ...reviewColumns, professorId: professorRatings.professorId })
        .from(professorRatings)
        .where(eq(professorRatings.courseId, course.id))
        .orderBy(desc(professorRatings.postedAt))
        .limit(REVIEW_LIMIT)
        .all()
        .map(({ professorId, ...row }) => ({
          ...toReview(row),
          instructor: {
            id: professorId,
            name: catalog.professorNames.get(professorId) ?? "",
          },
        })),
      status: "found" as const,
      unlocks: coursesUnlockedBy(catalog, course.code).map((next) => ({
        code: next.code,
        title: next.title,
      })),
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
  .validator(z.object({ id: z.string().max(MAX_RAW_PARAM) }))
  .handler(({ data }) => {
    const parsedId = ProfessorIdSchema.safeParse(data.id);

    if (!parsedId.success) {
      return { status: "not_found" as const };
    }

    const professorId = parsedId.data;
    const database = getDatabase();
    const catalog = getCatalog(database);
    const row = database
      .select()
      .from(professors)
      .where(eq(professors.id, professorId))
      .get();

    if (!row) {
      return { status: "not_found" as const };
    }

    const prefixes = new Set(
      database
        .select({ prefix: professorDepartments.departmentPrefix })
        .from(professorDepartments)
        .where(eq(professorDepartments.professorId, professorId))
        .all()
        .map(({ prefix }) => prefix)
    );

    return {
      departments: catalog.departments
        .filter(({ prefix }) => prefixes.has(prefix))
        .map(({ name }) => name),
      id: row.id,
      name: catalog.professorNames.get(row.id) ?? row.name,
      rating: professorRating(database, professorId),
      reviews: database
        .select({
          ...reviewColumns,
          courseCode: professorRatings.courseCode,
          courseCodeRaw: professorRatings.courseCodeRaw,
        })
        .from(professorRatings)
        .where(eq(professorRatings.professorId, professorId))
        .orderBy(desc(professorRatings.postedAt))
        .limit(REVIEW_LIMIT)
        .all()
        .map(({ courseCode, courseCodeRaw, ...review }) => ({
          ...toReview(review),
          /** What the student typed. Old and misspelled codes lead nowhere. */
          course: nonBlank(courseCode ?? courseCodeRaw),
          isCourseKnown:
            courseCode !== null && catalog.coursesByCode.has(courseCode),
        })),
      rmpLegacyId: row.rmpLegacyId,
      sections: [...catalog.sectionsById.values()].filter((section) =>
        section.professors.some(({ id }) => id === professorId)
      ),
      status: "found" as const,
      wouldTakeAgain: wouldTakeAgain(database, professorId),
    };
  });

export const professorQuery = (id: string) =>
  queryOptions({
    queryFn: async () => await fetchProfessor({ data: { id } }),
    queryKey: ["professor", id],
    staleTime: MINUTE_MS,
  });

const setNotFoundStatus = createIsomorphicFn().server(() => {
  setResponseStatus(404);
});

/**
 * Prefetches a course or instructor during SSR for shared or legacy links,
 * returning its page title and answering 404 when the target does not exist.
 */
export async function loadDetailOnServer(
  queryClient: QueryClient,
  target: DetailTarget
): Promise<string> {
  if (target.kind === "course") {
    const result = await queryClient.query({
      ...courseQuery(target.code),
      staleTime: "static",
    });

    if (result.status === "not_found") {
      setNotFoundStatus();

      return target.code.toUpperCase().slice(0, MAX_DETAIL_CODE);
    }

    return `${result.course.code} ${result.course.title}`;
  }

  const result = await queryClient.query({
    ...professorQuery(target.id),
    staleTime: "static",
  });

  if (result.status === "not_found") {
    setNotFoundStatus();

    return "Instructor";
  }

  return result.name;
}

const fetchQuickSearch = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().max(SEARCH_LIMITS.query) }))
  .handler(({ data }) => quickSearch(getCatalog(getDatabase()), data.query));

export const quickSearchQuery = (query: string) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchQuickSearch({ data: { query } }),
    queryKey: ["quick-search", query],
    staleTime: MINUTE_MS,
  });
