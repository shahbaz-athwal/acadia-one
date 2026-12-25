import { beforeEach, expect, test } from "bun:test";

import { okAsync } from "neverthrow";

import type { Database } from "@/db";
import type { CourseId, ProfileId } from "@/db/schema";
import type { AcadiaSection } from "@/server/acadia/endpoints/section-details/schema";
import { getCatalog } from "@/server/catalog/index-data";
import { createAnonymousVisitor } from "@/server/visitor/profiles";

import {
  createDatabaseFixture,
  sectionId,
  seedCatalog,
} from "../../../test/fixtures";
import { checkWatchedSeats, listUnread, toggleSeatWatch } from "./service";

let database: Database;
let profileId: ProfileId;

const portalWith = (available: number) => ({
  getSectionDetails: (courseId: CourseId, ids: AcadiaSection["id"][]) =>
    okAsync(
      ids.map(
        (id): AcadiaSection => ({
          courseId,
          courseName: "",
          enrollment: { available, capacity: 30, enrolled: 0, waitlisted: 0 },
          id,
          instructors: [],
          location: "",
          meetingTimes: [],
          sectionCode: "",
          sectionSearchName: "",
          term: { endDate: "", name: "", startDate: "", termCode: "2027WI" },
        })
      )
    ),
});

const alerts = () => listUnread(database, profileId).map(({ title }) => title);

beforeEach(() => {
  database = createDatabaseFixture();
  seedCatalog(database, [{ available: 0, course: "COMP-1113", id: "a1" }]);
  ({ profileId } = createAnonymousVisitor(database));
});

test("alerts once when a full section opens, and again if it refills", async () => {
  expect(toggleSeatWatch(database, profileId, sectionId("a1"))).toBe(
    "watching"
  );

  await checkWatchedSeats(database, portalWith(0));
  expect(alerts()).toEqual([]);

  await checkWatchedSeats(database, portalWith(2));
  await checkWatchedSeats(database, portalWith(1));
  expect(alerts()).toEqual(["COMP-1113 A1 has space"]);

  await checkWatchedSeats(database, portalWith(0));
  await checkWatchedSeats(database, portalWith(3));
  expect(alerts()).toHaveLength(2);
});

test("fresh counts show up in the catalog straight away", async () => {
  getCatalog(database);
  toggleSeatWatch(database, profileId, sectionId("a1"));
  await checkWatchedSeats(database, portalWith(7));

  expect(
    getCatalog(database).sectionsById.get(sectionId("a1"))?.seats?.available
  ).toBe(7);
});

test("watching twice stops watching", async () => {
  toggleSeatWatch(database, profileId, sectionId("a1"));
  expect(toggleSeatWatch(database, profileId, sectionId("a1"))).toBe(
    "not_watching"
  );
  await checkWatchedSeats(database, portalWith(2));
  expect(alerts()).toEqual([]);
});
