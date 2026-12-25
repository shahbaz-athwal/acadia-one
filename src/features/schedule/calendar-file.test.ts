import { expect, test } from "bun:test";

import type { CourseId } from "@/db/schema";

import { sectionId } from "../../../test/fixtures";
import { buildCalendar } from "./calendar-file";

test("each class starts on the first day it meets and repeats until term end", () => {
  const calendar = buildCalendar(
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
          },
          { days: [], end: null, isOnline: false, location: null, start: null },
        ],
        professors: [],
        seats: null,
        sectionCode: "X1",
        termCode: "2027WI",
      },
    ],
    {
      code: "2027WI",
      endDate: new Date("2027-04-20T03:00:00Z"),
      name: "2027 Winter",
      // Monday, midnight in Halifax.
      startDate: new Date("2027-01-11T04:00:00Z"),
    }
  );

  expect(calendar).toContain(
    "DTSTART;TZID=America/Halifax:20270113T093000\r\nDTEND;TZID=America/Halifax:20270113T103000"
  );
  expect(calendar).toContain("BYDAY=WE,FR;UNTIL=20270420T235959Z");
  expect(calendar).toContain(
    String.raw`SUMMARY:COMP-1113 X1 Programming\, Part 1`
  );
  expect(calendar.match(/BEGIN:VEVENT/gu)).toHaveLength(1);
});
