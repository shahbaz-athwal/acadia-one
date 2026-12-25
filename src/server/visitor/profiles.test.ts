import { expect, test } from "bun:test";

import { eq } from "drizzle-orm";

import { profiles, visitorSessions } from "@/db/schema";
import { createSchedule, listSchedules } from "@/server/schedule/service";

import { createDatabaseFixture } from "../../../test/fixtures";
import {
  createAnonymousVisitor,
  endVisitorSession,
  findVisitor,
  purgeUnreachableData,
  SESSION_DAYS,
  SHORT_SESSION_HOURS,
  shortenVisitorSession,
  signInVisitor,
} from "./profiles";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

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

test("session expiry depends on anonymous, remembered, or short sign-in", () => {
  const database = createDatabaseFixture();
  const start = new Date("2027-01-01T12:00:00Z");
  const anonymous = createAnonymousVisitor(database, start);
  const short = signInVisitor(database, {
    current: null,
    displayName: "Short",
    key: "short-student",
    now: start,
    remember: false,
  });
  const remembered = signInVisitor(database, {
    current: null,
    displayName: "Remembered",
    key: "remembered-student",
    now: start,
    remember: true,
  });

  expect(anonymous.isPersistent).toBe(true);
  expect(anonymous.expiresAt).toEqual(
    new Date(start.getTime() + SESSION_DAYS * DAY_MS)
  );
  expect(short.isPersistent).toBe(false);
  expect(short.expiresAt).toEqual(
    new Date(start.getTime() + SHORT_SESSION_HOURS * HOUR_MS)
  );
  expect(remembered.isPersistent).toBe(true);
  expect(remembered.expiresAt).toEqual(
    new Date(start.getTime() + SESSION_DAYS * DAY_MS)
  );

  const before24h = new Date(start.getTime() + 24 * HOUR_MS - 1000);
  const at24h = new Date(start.getTime() + 24 * HOUR_MS);
  const at179d = new Date(start.getTime() + 179 * DAY_MS);

  expect(findVisitor(database, short.token, before24h)).not.toBeNull();
  expect(findVisitor(database, short.token, at24h)).toBeNull();
  expect(findVisitor(database, remembered.token, at24h)).not.toBeNull();
  expect(findVisitor(database, anonymous.token, at24h)).not.toBeNull();
  expect(findVisitor(database, remembered.token, at179d)).not.toBeNull();
  expect(findVisitor(database, anonymous.token, at179d)).not.toBeNull();
});

test("shortening a remembered session caps expiry at 24 hours and never extends it", () => {
  const database = createDatabaseFixture();
  const start = new Date("2027-01-01T12:00:00Z");
  const remembered = signInVisitor(database, {
    current: null,
    displayName: "Sam",
    key: "student",
    now: start,
    remember: true,
  });
  const dayFive = new Date(start.getTime() + 5 * DAY_MS);
  const shortened = shortenVisitorSession(database, remembered, dayFive);

  expect(shortened?.isPersistent).toBe(false);
  expect(shortened?.expiresAt).toEqual(new Date(dayFive.getTime() + DAY_MS));
  expect(
    findVisitor(
      database,
      remembered.token,
      new Date(dayFive.getTime() + DAY_MS)
    )
  ).toBeNull();

  // Calling shorten again later does not extend the already-shorter expiry.
  const twelveHoursLater = new Date(dayFive.getTime() + 12 * HOUR_MS);
  const shortenedAgain = shortenVisitorSession(
    database,
    remembered,
    twelveHoursLater
  );

  expect(shortenedAgain?.expiresAt).toEqual(
    new Date(dayFive.getTime() + DAY_MS)
  );

  // Anonymous sessions are never shortened.
  const anonymous = createAnonymousVisitor(database, start);

  expect(shortenVisitorSession(database, anonymous, dayFive)).toBeNull();
  expect(
    database
      .select({ expiresAt: visitorSessions.expiresAt })
      .from(visitorSessions)
      .where(eq(visitorSessions.tokenHash, anonymous.tokenHash))
      .get()?.expiresAt
  ).toEqual(new Date(start.getTime() + SESSION_DAYS * DAY_MS));
});

test("student schedules survive a 24-hour expiry and merge new anonymous work on return", () => {
  const database = createDatabaseFixture();
  const dayOne = new Date("2027-01-01T12:00:00Z");
  const first = signInVisitor(database, {
    current: null,
    displayName: "Sam",
    key: "student",
    now: dayOne,
    remember: false,
  });

  createSchedule(database, first.profileId, {
    name: "Saved",
    termCode: "2027WI",
  });

  const dayThree = new Date(dayOne.getTime() + 2 * DAY_MS);

  purgeUnreachableData(database, dayThree);
  expect(findVisitor(database, first.token, dayThree)).toBeNull();
  expect(
    database
      .select()
      .from(visitorSessions)
      .where(eq(visitorSessions.tokenHash, first.tokenHash))
      .get()
  ).toBeUndefined();

  // While signed out, the student drafts another schedule anonymously, then signs in again.
  const anonymous = createAnonymousVisitor(database, dayThree);

  createSchedule(database, anonymous.profileId, {
    name: "New draft",
    termCode: "2027WI",
  });

  const returned = signInVisitor(database, {
    current: anonymous,
    displayName: "Sam",
    key: "student",
    now: dayThree,
    remember: false,
  });

  expect(returned.profileId).toBe(first.profileId);
  expect(
    listSchedules(database, returned.profileId)
      .map(({ name }) => name)
      .toSorted()
  ).toEqual(["New draft", "Saved"]);
});
