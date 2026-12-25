import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDatabase } from "@/db";
import { plannedCourses } from "@/db/schema";
import { getCatalog } from "@/server/catalog/index-data";
import {
  fetchStudentRecord,
  readStudentRecord,
  saveStudentRecord,
  withPortal,
} from "@/server/student/sign-in";
import { getVisitor, requireVisitor } from "@/server/visitor/cookie";

const HOUR_MS = 60 * 60 * 1000;

const fetchDegree = createServerFn({ method: "GET" }).handler(() => {
  const database = getDatabase();
  const visitor = getVisitor(database);

  if (!visitor) {
    return { planned: [], saved: null };
  }

  const { coursesByCode } = getCatalog(database);

  return {
    planned: database
      .select()
      .from(plannedCourses)
      .where(eq(plannedCourses.profileId, visitor.profileId))
      .orderBy(asc(plannedCourses.termKey), asc(plannedCourses.courseCode))
      .all()
      .map(({ courseCode, termKey }) => ({
        code: courseCode,
        credits: coursesByCode.get(courseCode)?.credits ?? 0,
        termKey,
        title: coursesByCode.get(courseCode)?.title ?? "",
      })),
    saved: visitor.isSignedIn ? readStudentRecord(database, visitor) : null,
  };
});

export const degreeQuery = () =>
  queryOptions({
    queryFn: async () => await fetchDegree(),
    queryKey: ["degree"],
  });

/** Which of these courses run in a term, for "what can I take next?". */
const fetchOffered = createServerFn({ method: "GET" })
  .validator(z.object({ term: z.string().max(20) }))
  .handler(({ data }) =>
    getCatalog(getDatabase())
      .courses.filter(({ sections }) =>
        sections.some(({ termCode }) => termCode === data.term)
      )
      .map(({ code, level, title }) => ({ code, level, title }))
  );

export const offeredQuery = (term: string) =>
  queryOptions({
    queryFn: async () => await fetchOffered({ data: { term } }),
    queryKey: ["offered", term],
    staleTime: HOUR_MS,
  });

export const refreshDegreeFn = createServerFn({ method: "POST" }).handler(
  async () => {
    const database = getDatabase();
    const visitor = getVisitor(database);
    const result = await withPortal(database, visitor, fetchStudentRecord);

    if (result.status === "failed" || !visitor) {
      return { status: "portal_unreachable" } as const;
    }

    if (result.status !== "ok") {
      return result;
    }

    saveStudentRecord(database, visitor, result.value);

    return { status: "refreshed" } as const;
  }
);

export const fetchProgramsFn = createServerFn({ method: "POST" }).handler(
  async () => {
    const database = getDatabase();
    const result = await withPortal(
      database,
      getVisitor(database),
      ({ extractor }) => extractor.getActivePrograms()
    );

    return result.status === "failed"
      ? ({ status: "portal_unreachable" } as const)
      : result;
  }
);

export const evaluateProgramFn = createServerFn({ method: "POST" })
  .validator(z.object({ programCode: z.string().min(1).max(60) }))
  .handler(async ({ data }) => {
    const database = getDatabase();
    const result = await withPortal(
      database,
      getVisitor(database),
      ({ extractor, studentId }) =>
        extractor.evaluateProgram(studentId, data.programCode)
    );

    return result.status === "failed"
      ? ({ status: "portal_unreachable" } as const)
      : result;
  });

export const setPlannedCourseFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      courseCode: z.string().max(20),
      /** Null removes the course from the plan. */
      termKey: z
        .string()
        .regex(/^\d{4}(?:WI|SU|FA)$/u)
        .nullable(),
    })
  )
  .handler(({ data }) => {
    const database = getDatabase();
    const { profileId } = requireVisitor(database);

    if (data.termKey === null) {
      database
        .delete(plannedCourses)
        .where(
          and(
            eq(plannedCourses.profileId, profileId),
            eq(plannedCourses.courseCode, data.courseCode)
          )
        )
        .run();

      return;
    }

    database
      .insert(plannedCourses)
      .values({
        addedAt: new Date(),
        courseCode: data.courseCode,
        profileId,
        termKey: data.termKey,
      })
      .onConflictDoUpdate({
        set: { termKey: data.termKey },
        target: [plannedCourses.profileId, plannedCourses.courseCode],
      })
      .run();
  });
