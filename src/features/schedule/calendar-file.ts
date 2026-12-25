import type { SectionView, TermView } from "@/features/catalog/types";
import { formatPlace } from "@/lib/format";

import { sectionLabel } from "./rules";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAYS_PER_WEEK = 7;
const MINUTES_PER_HOUR = 60;
const ICAL_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const TIME_ZONE = "America/Halifax";
/** RFC 5545, 3.1: lines hold at most 75 bytes, not counting the line break. */
const MAX_LINE_BYTES = 75;

/**
 * RFC 5545, 3.6.5: a file that names a time zone has to define it, and Outlook
 * guesses when it is missing. Clocks change on the second Sunday of March and
 * the first Sunday of November; a test compares this with the real time zone,
 * so it fails if Nova Scotia ever stops changing them.
 */
const HALIFAX = [
  "BEGIN:VTIMEZONE",
  `TZID:${TIME_ZONE}`,
  "BEGIN:DAYLIGHT",
  "DTSTART:20070311T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "TZOFFSETFROM:-0400",
  "TZOFFSETTO:-0300",
  "TZNAME:ADT",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "DTSTART:20071104T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "TZOFFSETFROM:-0300",
  "TZOFFSETTO:-0400",
  "TZNAME:AST",
  "END:STANDARD",
  "END:VTIMEZONE",
];

const pad = (value: number) => String(value).padStart(2, "0");

const toDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;

const toTime = (minutes: number) =>
  `${pad(Math.floor(minutes / MINUTES_PER_HOUR))}${pad(minutes % MINUTES_PER_HOUR)}00`;

const toUtc = (date: Date) =>
  `${toDate(date)}T${toTime(date.getUTCHours() * MINUTES_PER_HOUR + date.getUTCMinutes())}Z`;

const escapeText = (value: string) =>
  value
    .replaceAll(/[\\;,]/gu, String.raw`\$&`)
    .replaceAll(/\r?\n/gu, String.raw`\n`);

/** Continuation lines start with a space, which counts toward their length. */
function foldLine(line: string) {
  const encoder = new TextEncoder();
  let folded = "";
  let bytes = 0;

  for (const character of line) {
    const size = encoder.encode(character).length;

    if (bytes + size > MAX_LINE_BYTES) {
      folded += "\r\n ";
      bytes = 1;
    }

    folded += character;
    bytes += size;
  }

  return folded;
}

const halifaxClock = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: TIME_ZONE,
  year: "numeric",
});

/** What a Halifax clock shows, held in the UTC fields of a date. */
function toHalifaxClock(date: Date) {
  const { day, hour, minute, month, year } = Object.fromEntries(
    halifaxClock.formatToParts(date).map(({ type, value }) => [type, value])
  );

  return new Date(`${year}-${month}-${day}T${hour}:${minute}:00Z`);
}

/** The moment a Halifax clock shows this. Never used near a clock change. */
function fromHalifaxClock(clock: Date) {
  const offset = clock.getTime() - toHalifaxClock(clock).getTime();

  return new Date(clock.getTime() + offset);
}

/** Midnight at the start of the Halifax day, as a clock date. */
function halifaxDay(date: Date) {
  const clock = toHalifaxClock(date);

  return new Date(clock.getTime() - (clock.getTime() % DAY_MS));
}

export function buildCalendar(
  sections: readonly SectionView[],
  term: TermView,
  now: Date = new Date()
) {
  const start = halifaxDay(term.startDate);
  const lastMinute = new Date(
    halifaxDay(term.endDate).getTime() + DAY_MS - MINUTE_MS
  );
  // RFC 5545, 3.3.10: with a time zone on DTSTART, UNTIL has to be in UTC. In
  // Halifax the last day of term ends the next morning in UTC, so an evening
  // class that day would be lost if this only used the date.
  const until = toUtc(fromHalifaxClock(lastMinute));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Acadia One//Schedule//EN",
    "CALSCALE:GREGORIAN",
    ...HALIFAX,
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
        `DTSTAMP:${toUtc(now)}`,
        `DTSTART;TZID=${TIME_ZONE}:${toDate(first)}T${toTime(meeting.start)}`,
        `DTEND;TZID=${TIME_ZONE}:${toDate(first)}T${toTime(meeting.end)}`,
        `RRULE:FREQ=WEEKLY;UNTIL=${until};BYDAY=${meeting.days.map((day) => ICAL_DAYS[day]).join(",")}`,
        `SUMMARY:${escapeText(`${sectionLabel(section)} ${section.courseTitle}`)}`,
        `LOCATION:${escapeText(formatPlace(meeting))}`,
        "END:VEVENT"
      );
    }
  }

  return [...lines.map(foldLine), "END:VCALENDAR", ""].join("\r\n");
}
