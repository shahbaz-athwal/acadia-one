// oxlint-disable typescript/no-unsafe-type-assertion
import { beforeAll, expect, test } from "bun:test";

import type { Database } from "@/db";
import {
  courses,
  departments,
  professors,
  sectionProfessors,
  sections,
  terms,
} from "@/db/schema";
import type { CourseId, ProfessorId } from "@/db/schema";

import { createDatabaseFixture, sectionId } from "../../../test/fixtures";
import { getCatalog } from "./index-data";
import { quickSearch, searchCourses } from "./search";

/** Real titles, picked because they get in each other's way. */
const COURSES = [
  ["APSC-1113", "Statics", ""],
  ["ART-2013", "Drawing 1", "Drawing in the history of art."],
  ["COMP-1110L", "COMP 1113 Laboratory", ""],
  ["COMP-1113", "Computer Programming 1", "Topics include algorithms."],
  ["COMP-3343", "Data Communications", "Programming with sockets in Java."],
  ["CREL-2113", "Comparative Religion", ""],
  ["ENGL-1413", "Writing and Reading 1", ""],
  ["HIST-3253", "Japan since 1868", "The arts of the 19th century."],
  ["KINE-3683", "Psychology of Sport", "Psychology applied to sport."],
  ["MATH-1013", "Introductory Calculus 1", ""],
  ["MATH-1023", "Introductory Calculus 2", ""],
  ["MATH-2213", "Applied Statistics 1", ""],
  ["PSYC-1013", "Introductory Psychology 1", ""],
  ["PSYC-2103", "Social Psychology", ""],
  ["PSYC-2903", "Psychology of Gender", ""],
] as const;
const SUBJECTS = {
  APSC: "Applied Science",
  ART: "Art",
  COMP: "Computer Science",
  CREL: "Comparative Religion",
  ENGL: "English",
  HIST: "History",
  KINE: "Kinesiology",
  MATH: "Mathematics",
  PSYC: "Psychology",
};

let database: Database;

beforeAll(() => {
  database = createDatabaseFixture();
  database
    .insert(terms)
    .values({
      endDate: new Date("2027-04-20"),
      name: "2027 Winter",
      startDate: new Date("2027-01-05"),
      termCode: "2027WI",
    })
    .run();
  // Migrations seed departments of their own.
  database.delete(departments).run();
  database
    .insert(departments)
    .values(
      Object.entries(SUBJECTS).map(([prefix, name]) => ({
        facultyUrl: "",
        name,
        prefix,
      }))
    )
    .run();
  database
    .insert(professors)
    .values([
      { id: "trudel" as ProfessorId, name: "Dr. Andre Trudel" },
      { id: "benjamin" as ProfessorId, name: "Dr. Amitabh Benjamin" },
    ])
    .run();

  for (const [code, title, description] of COURSES) {
    const [departmentPrefix = "", number = ""] = code.split("-");

    database
      .insert(courses)
      .values({
        academicLevel: Number(number.charAt(0)),
        code,
        credits: 3,
        departmentPrefix,
        description,
        id: code as CourseId,
        isLab: code.endsWith("L"),
        requisites: [],
        title,
      })
      .run();
    database
      .insert(sections)
      .values({
        classEnd: null,
        classStart: null,
        courseId: code as CourseId,
        days: [],
        id: sectionId(code),
        isOnline: false,
        sectionCode: "WI01",
        sectionSearchName: `${code}-WI01`,
        showTBD: true,
        termCode: "2027WI",
      })
      .run();
    database
      .insert(sectionProfessors)
      .values({
        professorId: (departmentPrefix === "COMP"
          ? "trudel"
          : "benjamin") as ProfessorId,
        sectionId: sectionId(code),
      })
      .run();
  }
});

function search(query: string) {
  return searchCourses(getCatalog(database), {
    days: [],
    departments: [],
    endsBefore: null,
    fitsAround: [],
    levels: [],
    noPrerequisites: false,
    openOnly: false,
    page: 1,
    professorId: null,
    query,
    sort: "relevance",
    startsAfter: null,
    term: "2027WI",
  });
}

test.each([
  ["psychology", "PSYC-1013"],
  ["intro psych", "PSYC-1013"],
  ["psychology of gender", "PSYC-2903"],
  ["calc 2", "MATH-1023"],
  ["Calculus II", "MATH-1023"],
  ["comp1113", "COMP-1113"],
  ["COMP 1113", "COMP-1113"],
  ["programming", "COMP-1113"],
  ["cs", "COMP-1113"],
  ["stats", "MATH-2213"],
  ["java", "COMP-3343"],
  // Typos.
  ["phsychology", "PSYC-1013"],
  ["psycology", "PSYC-1013"],
  ["calclus 2", "MATH-1023"],
  ["statistcs", "MATH-2213"],
  ["trudle", "COMP-1113"],
])("%s puts %s first, on the page and in the quick search", (query, code) => {
  expect(search(query).courses.at(0)?.code).toBe(code);

  // The quick search shows a name as a person instead.
  if (query !== "trudle") {
    expect(quickSearch(getCatalog(database), query).courses.at(0)?.code).toBe(
      code
    );
  }
});

test("the whole subject comes before courses that only mention it", () => {
  const codes = search("psychology").courses.map(({ code }) => code);

  expect(codes).toEqual(["PSYC-1013", "PSYC-2103", "PSYC-2903", "KINE-3683"]);
});

test("another subject's course with the same number is left out", () => {
  expect(search("comp 1113").courses.map(({ code }) => code)).toEqual([
    "COMP-1113",
    "COMP-1110L",
  ]);
});

test("a rare word is not mistaken for a typo, and a typo is owned up to", () => {
  expect(search("java").corrected).toBeNull();
  expect(search("phsychology").corrected).toBe("psychology");
});

test("a last name finds the person", () => {
  expect(quickSearch(getCatalog(database), "trudel").people).toEqual([
    { id: "trudel" as ProfessorId, name: "Andre Trudel" },
  ]);
  expect(search("benjamin").people).toHaveLength(1);
});

test("a course that is gone still leads to its subject", () => {
  const { courses: found, subjects } = search("engl1406");

  expect(found).toEqual([]);
  expect(subjects).toEqual([{ name: "English", prefix: "ENGL" }]);
});
