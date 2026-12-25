import { expect, test } from "bun:test";

import type { CourseId } from "@/db/schema";
import type { Meeting, TermView } from "@/features/catalog/types";
import { halifaxMidnight } from "@/lib/halifax";

import { sectionId } from "../../../test/fixtures";
import { buildCalendar } from "./calendar-file";

/** As Acadia sends them: midnight in Halifax, on the first and last day. */
const FALL: TermView = {
  code: "2026FA",
  endDate: new Date("2026-12-20T04:00:00Z"),
  name: "2026 Fall",
  startDate: new Date("2026-09-09T03:00:00Z"),
};
const WINTER: TermView = {
  code: "2027WI",
  endDate: new Date("2027-04-21T03:00:00Z"),
  name: "2027 Winter",
  startDate: new Date("2027-01-11T04:00:00Z"),
};

const build = (term: TermView, meeting: Partial<Meeting>) =>
  buildCalendar(
    [
      {
        courseCode: "COMP-1113",
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        courseId: "1" as CourseId,
        courseTitle: "Programming, Part 1",
        credits: 3,
        id: sectionId("1"),
        meetings: [
          {
            days: [3, 5],
            end: 630,
            isOnline: false,
            location: "BAC 101",
            start: 570,
            ...meeting,
          },
          { days: [], end: null, isOnline: false, location: null, start: null },
        ],
        professors: [],
        seats: null,
        sectionCode: "X1",
        termCode: term.code,
      },
    ],
    term
  );

const halifaxOffset = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Halifax",
    timeZoneName: "longOffset",
  })
    .formatToParts(at)
    .find(({ type }) => type === "timeZoneName")?.value;

test("each class starts on the first day it meets", () => {
  const calendar = build(WINTER, {});

  expect(calendar).toContain(
    "DTSTART;TZID=America/Halifax:20270113T093000\r\nDTEND;TZID=America/Halifax:20270113T103000"
  );
  expect(calendar).toContain(
    String.raw`SUMMARY:COMP-1113 X1 Programming\, Part 1`
  );
  expect(calendar.match(/BEGIN:VEVENT/gu)).toHaveLength(1);
});

test("an evening class on the last day of term is kept, in either offset", () => {
  // 23:59 on the last day: four hours behind UTC in December, three in April.
  expect(build(FALL, { days: [0] })).toContain(
    "RRULE:FREQ=WEEKLY;UNTIL=20261221T035900Z;BYDAY=SU"
  );
  expect(build(WINTER, {})).toContain(
    "RRULE:FREQ=WEEKLY;UNTIL=20270422T025900Z;BYDAY=WE,FR"
  );
});

const nthSunday = (year: number, month: number, nth: number, hour: number) =>
  Date.UTC(
    year,
    month,
    1 +
      ((7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7) +
      (nth - 1) * 7,
    hour
  );

test("the time zone in the file changes when Halifax does", () => {
  const calendar = build(FALL, {});

  expect(calendar).toContain("BEGIN:VTIMEZONE\r\nTZID:America/Halifax\r\n");
  // Second Sunday of March, 02:00 at -04:00.
  expect(calendar).toContain(
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0300"
  );
  // First Sunday of November, 02:00 at -03:00.
  expect(calendar).toContain(
    "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nTZOFFSETFROM:-0300\r\nTZOFFSETTO:-0400"
  );

  for (const year of [2026, 2027, 2028, 2029, 2030]) {
    const spring = nthSunday(year, 2, 2, 6);
    const autumn = nthSunday(year, 10, 1, 5);

    expect(halifaxOffset(new Date(spring - 1))).toBe("GMT-04:00");
    expect(halifaxOffset(new Date(spring))).toBe("GMT-03:00");
    expect(halifaxOffset(new Date(autumn - 1))).toBe("GMT-03:00");
    expect(halifaxOffset(new Date(autumn))).toBe("GMT-04:00");
  }
});

test("long lines are folded at 75 bytes and unfold to the same text", () => {
  const location = `Salle à côté ${"é".repeat(80)}`;
  const calendar = build(WINTER, { location });
  const encoder = new TextEncoder();

  for (const line of calendar.split("\r\n")) {
    expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
  }

  expect(calendar.replaceAll("\r\n ", "")).toContain(`LOCATION:${location}`);
});

test("a day typed in by an admin is stored the way Acadia dates its terms", () => {
  expect(halifaxMidnight("2026-12-20")).toEqual(
    new Date("2026-12-20T04:00:00Z")
  );
  expect(halifaxMidnight("2027-04-21")).toEqual(
    new Date("2027-04-21T03:00:00Z")
  );
});
