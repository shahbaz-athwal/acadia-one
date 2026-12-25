import type { SectionView, TermView } from "@/features/catalog/types";
import { formatPlace } from "@/lib/format";

import { sectionLabel } from "./rules";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_WEEK = 7;
const MINUTES_PER_HOUR = 60;
const ICAL_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const pad = (value: number) => String(value).padStart(2, "0");

const toDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;

const toTime = (minutes: number) =>
  `${pad(Math.floor(minutes / MINUTES_PER_HOUR))}${pad(minutes % MINUTES_PER_HOUR)}00`;

const escapeText = (value: string) =>
  value
    .replaceAll(/[\\;,]/gu, String.raw`\$&`)
    .replaceAll("\n", String.raw`\n`);

/** Term dates are midnight in Halifax, so shift before reading the UTC day. */
const HALIFAX_OFFSET_MS = 4 * 60 * 60 * 1000;

export function buildCalendar(
  sections: readonly SectionView[],
  term: TermView,
  now: Date = new Date()
) {
  const start = new Date(
    term.startDate.getTime() - HALIFAX_OFFSET_MS + DAY_MS / 2
  );
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Acadia One//Schedule//EN",
    "CALSCALE:GREGORIAN",
  ];

  for (const section of sections) {
    for (const [index, meeting] of section.meetings.entries()) {
      if (
        meeting.start === null ||
        meeting.end === null ||
        meeting.days.length === 0
      ) {
        continue;
      }

      const offsets = meeting.days.map(
        (day) => (day - start.getUTCDay() + DAYS_PER_WEEK) % DAYS_PER_WEEK
      );
      // The first event has to land on a day the class really meets.
      const first = new Date(start.getTime() + Math.min(...offsets) * DAY_MS);

      lines.push(
        "BEGIN:VEVENT",
        `UID:${section.id}-${index}@acadia-one`,
        `DTSTAMP:${toDate(now)}T000000Z`,
        `DTSTART;TZID=America/Halifax:${toDate(first)}T${toTime(meeting.start)}`,
        `DTEND;TZID=America/Halifax:${toDate(first)}T${toTime(meeting.end)}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${meeting.days.map((day) => ICAL_DAYS[day]).join(",")};UNTIL=${toDate(term.endDate)}T235959Z`,
        `SUMMARY:${escapeText(`${sectionLabel(section)} ${section.courseTitle}`)}`,
        `LOCATION:${escapeText(formatPlace(meeting))}`,
        "END:VEVENT"
      );
    }
  }

  return [...lines, "END:VCALENDAR", ""].join("\r\n");
}
