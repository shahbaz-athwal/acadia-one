import { and, count, eq, ne } from "drizzle-orm";

import type { Database } from "@/db";
import { plannedCourses } from "@/db/schema";
import type { ProfileId } from "@/db/schema";
import { getCatalog } from "@/server/catalog/index-data";

/** Several degrees' worth. */
export const MAX_PLANNED_COURSES = 100;

export function planCourse(
  database: Database,
  profileId: ProfileId,
  { courseCode, termKey }: { courseCode: string; termKey: string }
): "saved" | "course_not_found" | "limit_reached" {
  if (!getCatalog(database).coursesByCode.has(courseCode)) {
    return "course_not_found";
  }

  const others = database
    .select({ count: count() })
    .from(plannedCourses)
    .where(
      and(
        eq(plannedCourses.profileId, profileId),
        ne(plannedCourses.courseCode, courseCode)
      )
    )
    .get();

  if ((others?.count ?? 0) >= MAX_PLANNED_COURSES) {
    return "limit_reached";
  }

  database
    .insert(plannedCourses)
    .values({ addedAt: new Date(), courseCode, profileId, termKey })
    .onConflictDoUpdate({
      set: { termKey },
      target: [plannedCourses.profileId, plannedCourses.courseCode],
    })
    .run();

  return "saved";
}

export function unplanCourse(
  database: Database,
  profileId: ProfileId,
  courseCode: string
) {
  database
    .delete(plannedCourses)
    .where(
      and(
        eq(plannedCourses.profileId, profileId),
        eq(plannedCourses.courseCode, courseCode)
      )
    )
    .run();
}
