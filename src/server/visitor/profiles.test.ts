import { expect, test } from "bun:test";

import { profiles } from "@/db/schema";
import { createSchedule } from "@/server/schedule/service";

import { createDatabaseFixture } from "../../../test/fixtures";
import {
  createAnonymousVisitor,
  endVisitorSession,
  purgeUnreachableData,
  signInVisitor,
} from "./profiles";

test("cleaning up only removes what nobody can get back to", () => {
  const database = createDatabaseFixture();
  const longAgo = new Date("2027-01-01T12:00:00Z");
  const now = new Date("2027-01-05T12:00:00Z");
  const empty = createAnonymousVisitor(database, longAgo);
  const justArrived = createAnonymousVisitor(database, now);
  const withSchedule = createAnonymousVisitor(database, longAgo);
  const student = signInVisitor(database, {
    current: null,
    displayName: "Sam",
    key: "student",
    now: longAgo,
  });
  const left = () =>
    database
      .select({ id: profiles.id })
      .from(profiles)
      .all()
      .map(({ id }) => id)
      .toSorted();

  createSchedule(database, withSchedule.profileId, {
    name: "Mine",
    termCode: "2027WI",
  });
  endVisitorSession(database, student);
  purgeUnreachableData(database, now);

  expect(left()).not.toContain(empty.profileId);
  expect(left()).toEqual(
    [
      justArrived.profileId,
      student.profileId,
      withSchedule.profileId,
    ].toSorted()
  );

  // Its cookie has expired by now, so the schedule cannot be opened any more.
  purgeUnreachableData(database, new Date("2028-01-05T12:00:00Z"));
  expect(left()).toEqual([student.profileId]);
});
