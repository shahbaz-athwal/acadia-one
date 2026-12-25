import { beforeEach, expect, test } from "bun:test";

import { eq } from "drizzle-orm";

import type { Database } from "@/db";
import {
  courses as coursesTable,
  professors,
  sectionProfessors,
  sections as sectionsTable,
} from "@/db/schema";
import type { ProfessorId } from "@/db/schema";

import {
  createDatabaseFixture,
  sectionId,
  seedCatalog,
} from "../../../test/fixtures";
import { getCatalog, invalidateCatalog } from "./index-data";
import { searchCourses } from "./search";
import type { CourseFilters } from "./search";

const NINE = 9 * 60;
const TEN = 10 * 60;
const TWO = 14 * 60;
const THREE = 15 * 60;

let database: Database;

beforeEach(() => {
  database = createDatabaseFixture();
  seedCatalog(database, [
    { course: "COMP-1110L", days: [5], end: THREE, id: "lab", start: TWO },
    {
      available: 0,
      course: "COMP-1113",
      days: [1, 3],
      end: TEN,
      id: "a",
      start: NINE,
    },
    {
      available: 4,
      course: "COMP-1113",
      days: [2, 4],
      end: THREE,
      id: "b",
      start: TWO,
    },
    { available: 2, course: "COMP-3343", id: "c" },
    { available: 0, course: "COMP-3343", id: "old", term: "2026FA" },
    {
      course: "COMP-2113",
      days: [1],
      end: TEN,
      id: "d",
      start: NINE,
      term: "2026FA",
    },
  ]);
});

function find(filters: Partial<CourseFilters>) {
  const { courses } = searchCourses(getCatalog(database), {
    days: [],
    departments: [],
    endsBefore: null,
    fitsAround: [],
    levels: [],
    noPrerequisites: false,
    openOnly: false,
    page: 1,
    professorId: null,
    query: "",
    sort: "relevance",
    startsAfter: null,
    term: null,
    ...filters,
  });

  return courses.map(({ code, sections }) => [
    code,
    ...sections.map(({ id }) => String(id)),
  ]);
}

test("a course code is found however it is typed", () => {
  for (const query of ["comp 1113", "COMP1113", "comp-1113", "1113"]) {
    expect(find({ query }).at(0)?.at(0)).toBe("COMP-1113");
  }
});

test("labs come after lectures, but can still be searched for", () => {
  expect(find({ query: "comp 11" }).map(([code]) => code)).toEqual([
    "COMP-1113",
    "COMP-1110L",
  ]);
  expect(find({ query: "comp 1110l" }).at(0)?.at(0)).toBe("COMP-1110L");
});

test("instructor names match", () => {
  expect(find({ query: "lovelace" })).toHaveLength(4);
});

test("filters keep only the sections that fit", () => {
  expect(find({ openOnly: true, query: "1113" })).toEqual([["COMP-1113", "b"]]);
  expect(find({ days: [1, 3], term: "2027WI" })).toEqual([["COMP-1113", "a"]]);
  expect(find({ startsAfter: TWO, term: "2027WI" })).toEqual([
    ["COMP-1113", "b"],
    ["COMP-1110L", "lab"],
  ]);
  expect(find({ days: [1], term: "2026FA" })).toEqual([["COMP-2113", "d"]]);
});

test("nothing matching is an empty first page", () => {
  expect(find({ page: 9, query: "zoology" })).toEqual([]);
});

test("punctuation alone matches nothing", () => {
  for (const query of ["-", "??", " - . "]) {
    expect(find({ query })).toEqual([]);
  }
});

test("an instructor only counts in the term being searched", () => {
  database
    .insert(professors)
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    .values({ id: "p2" as ProfessorId, name: "Dr. Grace Hopper" })
    .run();
  database
    .insert(sectionProfessors)
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    .values({ professorId: "p2" as ProfessorId, sectionId: sectionId("old") })
    .run();
  expect(find({ query: "hopper", term: "2026FA" })).toEqual([
    ["COMP-3343", "old"],
  ]);
  expect(find({ query: "hopper", term: "2027WI" })).toEqual([]);
});

test("a class with no end time is not known to end before anything", () => {
  database.update(sectionsTable).set({ classEnd: null }).run();
  expect(find({ endsBefore: THREE, term: "2027WI" })).toEqual([]);
});

test("classes that overlap the schedule are left out, but not its own", () => {
  // "a" is Monday and Wednesday from nine to ten.
  const found = find({ fitsAround: [sectionId("a")], query: "1113" });

  expect(found).toEqual([["COMP-1113", "a", "b"]]);
  // "d" is at the same time as "a", in another term.
  expect(find({ fitsAround: [sectionId("a")], query: "2113" })).toEqual([
    ["COMP-2113", "d"],
  ]);

  database
    .update(sectionsTable)
    .set({ classEnd: TEN, classStart: NINE, days: [3] })
    .where(eq(sectionsTable.id, sectionId("c")))
    .run();
  invalidateCatalog(database);
  expect(
    find({ fitsAround: [sectionId("a")], query: "3343", term: "2027WI" })
  ).toEqual([]);
});

function setCourse(
  code: string,
  values: Partial<typeof coursesTable.$inferInsert>
) {
  database
    .update(coursesTable)
    .set(values)
    .where(eq(coursesTable.code, code))
    .run();
}

test("a prerequisite counts wherever Acadia wrote it down", () => {
  setCourse("COMP-3343", {
    requisites: [
      { codes: ["COMP-1113"], textExtension: "- Must be completed prior" },
    ],
  });
  setCourse("COMP-2113", { description: "More. Prerequisite(s): COMP 1113." });
  // Neither of these stops anybody from taking the course.
  setCourse("COMP-1113", {
    description: "Start here. Prerequisite: None.",
    requisites: [
      {
        codes: ["COMP-1110L"],
        textExtension: "- Must be taken at the same time",
      },
    ],
  });

  expect(find({ noPrerequisites: true }).map(([code]) => code)).toEqual([
    "COMP-1113",
    "COMP-1110L",
  ]);
});

test("level 5 is every graduate course", () => {
  database.update(coursesTable).set({ academicLevel: 6 }).run();
  expect(find({ levels: [5] })).toHaveLength(4);
  expect(find({ levels: [4] })).toEqual([]);
});
