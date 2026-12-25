import { beforeEach, expect, test } from "bun:test";

import type { Database } from "@/db";
import type { ProfileId, ScheduleId } from "@/db/schema";
import { MAX_SECTIONS_PER_SCHEDULE } from "@/features/schedule/rules";
import { createAnonymousVisitor } from "@/server/visitor/profiles";

import {
  createDatabaseFixture,
  sectionId,
  seedCatalog,
} from "../../../test/fixtures";
import {
  addSection,
  createSchedule,
  deleteSchedule,
  getSharedSchedule,
  listSchedules,
  removeSection,
  setSharing,
} from "./service";

const NINE = 9 * 60;
const TEN = 10 * 60;
const ELEVEN = 11 * 60;

let database: Database;
let profileId: ProfileId;
let scheduleId: ScheduleId;

const add = (id: string, resolution?: "keep_both" | "replace") =>
  addSection(database, {
    profileId,
    resolution,
    scheduleId,
    sectionId: sectionId(id),
  });

const ids = () =>
  listSchedules(database, profileId)[0]?.entries.map((entry) =>
    String(entry.sectionId)
  );

beforeEach(() => {
  database = createDatabaseFixture();
  seedCatalog(
    database,
    [
      { course: "COMP-1113", days: [1, 3], end: TEN, id: "a1", start: NINE },
      { course: "COMP-1113", days: [2, 4], end: TEN, id: "a2", start: NINE },
      {
        course: "COMP-2103",
        days: [3],
        end: ELEVEN,
        id: "b1",
        start: NINE + 30,
      },
      { course: "COMP-2203", days: [1], end: ELEVEN, id: "c1", start: TEN },
      { course: "COMP-2200L", id: "c1lab" },
      { available: 0, course: "COMP-3343", id: "full" },
      {
        course: "COMP-3403",
        days: [5],
        end: TEN,
        id: "fall",
        start: NINE,
        term: "2026FA",
      },
    ],
    { "COMP-2203": "COMP-2200L" }
  );
  ({ profileId } = createAnonymousVisitor(database));
  scheduleId = createSchedule(database, profileId, {
    name: "Plan A",
    termCode: "2027WI",
  });
});

test("adds a section with no problems", () => {
  expect(add("a1")).toEqual({ removed: [], status: "added", warnings: [] });
  expect(ids()).toEqual(["a1"]);
});

test("back-to-back classes are not a conflict", () => {
  add("a1");

  expect(add("c1")).toMatchObject({ status: "added" });
});

test("a time conflict asks first and changes nothing", () => {
  add("a1");

  expect(add("b1")).toEqual({
    conflicts: [
      {
        kind: "time_conflict",
        with: [{ label: "COMP-1113 A1", sectionId: sectionId("a1") }],
      },
    ],
    status: "needs_confirmation",
  });
  expect(ids()).toEqual(["a1"]);
});

test("a confirmed conflict can keep both or replace", () => {
  add("a1");
  expect(add("b1", "keep_both")).toMatchObject({ status: "added" });
  expect(ids()).toEqual(["a1", "b1"]);

  removeSection(database, profileId, scheduleId, sectionId("b1"));
  expect(add("b1", "replace")).toMatchObject({
    removed: [{ label: "COMP-1113 A1" }],
    status: "added",
  });
  expect(ids()).toEqual(["b1"]);
});

test("another section of the same course offers a swap", () => {
  add("a1");

  expect(add("a2")).toMatchObject({
    conflicts: [{ existing: { label: "COMP-1113 A1" }, kind: "same_course" }],
    status: "needs_confirmation",
  });
});

test("each rejection says why", () => {
  add("a1");

  expect(add("a1")).toMatchObject({ reason: { kind: "already_added" } });
  expect(add("gone")).toMatchObject({ reason: { kind: "section_not_found" } });
  expect(add("fall")).toMatchObject({
    reason: { kind: "wrong_term", sectionTermCode: "2026FA" },
  });

  deleteSchedule(database, profileId, scheduleId);
  expect(add("a2")).toMatchObject({ reason: { kind: "schedule_not_found" } });
});

test("full, untimed and unpaired sections are added with warnings", () => {
  expect(add("full")).toMatchObject({
    status: "added",
    warnings: [
      { kind: "section_full", waitlisted: 4 },
      { kind: "time_unknown" },
    ],
  });
  expect(add("c1")).toMatchObject({
    warnings: [{ courseCodes: ["COMP-2200L"], kind: "needs_together" }],
  });
});

test("a schedule has a size limit", () => {
  const large = createDatabaseFixture();

  seedCatalog(
    large,
    Array.from({ length: MAX_SECTIONS_PER_SCHEDULE + 1 }, (_, index) => ({
      course: `COMP-${1000 + index}`,
      id: `s${index}`,
    }))
  );

  const owner = createAnonymousVisitor(large).profileId;
  const id = createSchedule(large, owner, { name: "Big", termCode: "2027WI" });
  const outcomes = Array.from(
    { length: MAX_SECTIONS_PER_SCHEDULE + 1 },
    (_, index) =>
      addSection(large, {
        profileId: owner,
        scheduleId: id,
        sectionId: sectionId(`s${index}`),
      })
  );

  expect(outcomes.at(-2)).toMatchObject({ status: "added" });
  expect(outcomes.at(-1)).toMatchObject({ reason: { kind: "schedule_full" } });
});

test("nobody else can change a schedule", () => {
  const stranger = createAnonymousVisitor(database).profileId;

  add("a1");
  expect(
    addSection(database, {
      profileId: stranger,
      scheduleId,
      sectionId: sectionId("c1"),
    })
  ).toMatchObject({ reason: { kind: "schedule_not_found" } });
  removeSection(database, stranger, scheduleId, sectionId("a1"));
  deleteSchedule(database, stranger, scheduleId);
  expect(ids()).toEqual(["a1"]);
});

test("a share link stops working once sharing is turned off", () => {
  add("a1");
  const token = setSharing(database, profileId, scheduleId, true);

  expect(token).toBeString();
  expect(getSharedSchedule(database, token ?? "")).toMatchObject({
    name: "Plan A",
  });

  setSharing(database, profileId, scheduleId, false);
  expect(getSharedSchedule(database, token ?? "")).toBeNull();
});
