import {
  afterEach,
  beforeEach,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";

import { eq } from "drizzle-orm";
import { okAsync } from "neverthrow";

import type { Database } from "@/db";
import { seatWatches, terms } from "@/db/schema";
import type { CourseId, ProfileId } from "@/db/schema";
import type { AcadiaSection } from "@/server/acadia/endpoints/section-details/schema";
import { getCatalog, invalidateCatalog } from "@/server/catalog/index-data";
import { createAnonymousVisitor } from "@/server/visitor/profiles";

import {
  createDatabaseFixture,
  sectionId,
  seedCatalog,
} from "../../../test/fixtures";
import {
  checkWatchedSeats,
  listUnread,
  refreshCourseSeats,
  toggleSeatWatch,
} from "./service";

let database: Database;
let profileId: ProfileId;

/** The seats every section has when the portal is asked. */
const portalWith = (available: number) => async (courseId: CourseId) =>
  await refreshCourseSeats(
    database,
    {
      getSectionDetails: (_courseId, ids) =>
        okAsync(
          ids.map(
            (id): AcadiaSection => ({
              courseId,
              courseName: "",
              enrollment: {
                available,
                capacity: 30,
                enrolled: 0,
                waitlisted: 0,
              },
              id,
              instructors: [],
              location: "",
              meetingTimes: [],
              sectionCode: "",
              sectionSearchName: "",
              term: {
                endDate: "",
                name: "",
                startDate: "",
                termCode: "2027WI",
              },
            })
          )
        ),
    },
    courseId
  );

const alerts = () => listUnread(database, profileId).map(({ title }) => title);

beforeEach(() => {
  // During the fixture's Winter 2027 term.
  setSystemTime(new Date("2027-02-01T12:00:00Z"));
  database = createDatabaseFixture();
  seedCatalog(database, [
    { available: 0, course: "COMP-1113", id: "a1" },
    { available: 0, course: "COMP-2113", id: "b1", term: "2026FA" },
  ]);
  ({ profileId } = createAnonymousVisitor(database));
});

afterEach(() => {
  setSystemTime();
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

test("a finished term is never asked about again", async () => {
  const check = mock(async () => {
    await Promise.resolve();
  });

  toggleSeatWatch(database, profileId, sectionId("a1"));
  await checkWatchedSeats(database, check);
  expect(check).toHaveBeenCalledTimes(1);

  setSystemTime(new Date("2027-06-01T12:00:00Z"));
  await checkWatchedSeats(database, check);
  expect(check).toHaveBeenCalledTimes(1);
});

test("watches in an archived term do not keep their place in the line", async () => {
  const check = mock(async () => {
    await Promise.resolve();
  });

  toggleSeatWatch(database, profileId, sectionId("a1"));
  database
    .update(terms)
    .set({ archivedAt: new Date() })
    .where(eq(terms.termCode, "2027WI"))
    .run();
  invalidateCatalog(database);
  await checkWatchedSeats(database, check);

  expect(check).not.toHaveBeenCalled();
  expect(database.select().from(seatWatches).all()).toEqual([]);
});
