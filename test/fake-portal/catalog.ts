import { eq, inArray } from "drizzle-orm";
import type { z } from "zod";

import type { Database } from "@/db";
import {
  courses,
  professorDepartments,
  professors,
  sectionProfessors,
  sections,
  terms,
} from "@/db/schema";
import type { CourseId, SectionId } from "@/db/schema";
import type { PostSearchCriteriaResponseSchema } from "@/server/acadia/endpoints/post-search-criteria/schema";
import type { SectionDetailsResponseSchema } from "@/server/acadia/endpoints/section-details/schema";

const CAPACITY = 30;
/** One section in this many is full, so seat alerts have something to watch. */
const FULL_EVERY = 5;

function inventSeats(sectionId: SectionId, isEverythingOpen: boolean) {
  const number = Number(sectionId) || 0;
  const isFull = !isEverythingOpen && number % FULL_EVERY === 0;
  const available = isFull ? 0 : 1 + (number % CAPACITY);

  return {
    Available: available,
    Capacity: CAPACITY,
    Enrolled: CAPACITY - available,
    Waitlisted: isFull ? 3 : 0,
  };
}

function toClock(minutes: number | null) {
  return minutes === null
    ? null
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The app's own catalog, in the portal's shape, with made-up seat counts. */
export function findSections(
  database: Database,
  ids: SectionId[],
  isEverythingOpen: boolean
): z.input<typeof SectionDetailsResponseSchema> {
  const rows = database
    .select()
    .from(sections)
    .innerJoin(courses, eq(courses.id, sections.courseId))
    .innerJoin(terms, eq(terms.termCode, sections.termCode))
    .where(inArray(sections.id, ids))
    .all();
  const instructors = database
    .select({
      id: professors.id,
      name: professors.name,
      sectionId: sectionProfessors.sectionId,
    })
    .from(sectionProfessors)
    .innerJoin(professors, eq(professors.id, sectionProfessors.professorId))
    .where(inArray(sectionProfessors.sectionId, ids))
    .all();

  // A section has one row per meeting time.
  const firstRows = new Map(
    rows.toReversed().map((row) => [row.sections.id, row])
  );

  return {
    SectionsRetrieved: {
      TermsAndSections: [...firstRows].map(([id, first]) => {
        const meetings = rows.filter((row) => row.sections.id === id);

        return {
          Sections: [
            {
              InstructorDetails: instructors
                .filter(({ sectionId }) => sectionId === id)
                .map((instructor) => ({
                  FacultyId: instructor.id,
                  FacultyName: instructor.name,
                })),
              Section: {
                ...inventSeats(id, isEverythingOpen),
                CourseId: first.courses.id,
                CourseName: first.courses.title,
                FormattedMeetingTimes: meetings.map(
                  ({ sections: meeting }) => ({
                    BuildingDisplay: meeting.buildingName ?? "",
                    Days: meeting.days,
                    DaysOfWeekDisplay: "",
                    EndTime: toClock(meeting.classEnd),
                    InstructionalMethodDisplay: "Lecture",
                    IsOnline: meeting.isOnline,
                    Room: meeting.room,
                    RoomDisplay: meeting.roomNumber ?? "",
                    ShowTBD: meeting.showTBD,
                    StartTime: toClock(meeting.classStart),
                  })
                ),
                Id: id,
                LocationDisplay: "",
                Number: first.sections.sectionCode,
                SectionNameDisplay: first.sections.sectionSearchName,
              },
            },
          ],
          Term: {
            Code: first.terms.termCode,
            Description: first.terms.name,
            EndDate: first.terms.endDate.toISOString(),
            StartDate: first.terms.startDate.toISOString(),
          },
        };
      }),
    },
  };
}

/** Enough of the course search for the admin imports, on a single page. */
export function searchCourses(
  database: Database,
  { quantityPerPage, subjects }: { quantityPerPage: number; subjects: string[] }
): z.input<typeof PostSearchCriteriaResponseSchema> {
  const sectionIds = new Map<CourseId, Set<SectionId>>();

  for (const { courseId, id } of database
    .select({ courseId: sections.courseId, id: sections.id })
    .from(sections)
    .all()) {
    sectionIds.set(courseId, (sectionIds.get(courseId) ?? new Set()).add(id));
  }

  const matches = database
    .select()
    .from(courses)
    .all()
    .filter(
      ({ departmentPrefix }) =>
        subjects.length === 0 || subjects.includes(departmentPrefix)
    );

  return {
    CourseFullModels: matches.slice(0, quantityPerPage).map((course) => ({
      CourseRequisites: (course.requisites ?? []).map((requisite) => ({
        DisplayText: requisite.codes.join(" "),
        DisplayTextExtension: requisite.textExtension,
      })),
      Description: course.description ?? "",
      Id: course.id,
      MatchingSectionIds: [...(sectionIds.get(course.id) ?? [])],
      MinimumCredits: course.credits,
      Number: course.code.slice(course.departmentPrefix.length + 1),
      SubjectCode: course.departmentPrefix,
      Title: course.title,
    })),
    CurrentPageIndex: 1,
    Faculty: database
      .selectDistinct({ Description: professors.name, Value: professors.id })
      .from(professors)
      .innerJoin(
        professorDepartments,
        eq(professorDepartments.professorId, professors.id)
      )
      .where(inArray(professorDepartments.departmentPrefix, subjects))
      .all(),
    PageSize: quantityPerPage,
    TotalItems: matches.length,
    TotalPages: 1,
  };
}
