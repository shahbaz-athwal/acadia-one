import type { Meeting, TermView } from "@/features/catalog/types";

const MINUTES_PER_HOUR = 60;
const NOON_HOUR = 12;
const SHORT_DAYS = ["Su", "M", "T", "W", "Th", "F", "Sa"];

export const LONG_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function formatTime(minutes: number) {
  const hour = Math.floor(minutes / MINUTES_PER_HOUR);
  const minute = String(minutes % MINUTES_PER_HOUR).padStart(2, "0");

  return `${hour % NOON_HOUR || NOON_HOUR}:${minute} ${hour < NOON_HOUR ? "am" : "pm"}`;
}

export function formatDays(days: readonly number[]) {
  return days.map((day) => SHORT_DAYS[day] ?? "").join(" ");
}

export interface FormattedMeetingParts {
  readonly clock: string;
  readonly days: string | null;
  readonly suffix: string | null;
}

/** Splits a meeting into parts so the clock range can stay on one line. */
export function formatMeetingParts({
  days,
  end,
  isOnline,
  start,
}: Meeting): FormattedMeetingParts {
  if (start === null) {
    if (days.length > 0) {
      return { clock: "Time not set", days: formatDays(days), suffix: null };
    }

    return {
      clock: isOnline ? "No set times" : "Time not set",
      days: null,
      suffix: null,
    };
  }

  const clock =
    end === null
      ? formatTime(start)
      : `${formatTime(start)} – ${formatTime(end)}`;

  return {
    clock,
    days: days.length > 0 ? formatDays(days) : null,
    suffix: days.length === 0 ? "Days not set" : null,
  };
}

/** Says what is known, since Acadia often fills in only half of it. */
export function formatMeeting(meeting: Meeting) {
  const { clock, days, suffix } = formatMeetingParts(meeting);

  if (days !== null) {
    return `${days} · ${clock}`;
  }

  return suffix === null ? clock : `${clock} · ${suffix}`;
}

export function formatPlace({ isOnline, location }: Meeting) {
  return isOnline ? "Online" : (location ?? "Room not set");
}

/** One line per time. Two rooms at the same time share a line. */
export function groupMeetings(meetings: readonly Meeting[]) {
  const grouped = new Map<
    string,
    { readonly parts: FormattedMeetingParts; readonly rooms: string[] }
  >();

  for (const meeting of meetings) {
    const parts = formatMeetingParts(meeting);
    const time = formatMeeting(meeting);
    const place = formatPlace(meeting);
    const existing = grouped.get(time);

    if (existing === undefined) {
      grouped.set(time, { parts, rooms: [place] });
    } else if (!existing.rooms.includes(place)) {
      existing.rooms.push(place);
    }
  }

  return [...grouped].map(([time, { parts, rooms }]) => ({
    ...parts,
    place: rooms.join(", "),
    time,
  }));
}

/** `2027 Winter` reads better the other way round. */
export function formatTerm(name: string) {
  const match = /^(?<year>\d{4}) (?<season>\w+)$/u.exec(name)?.groups;

  return match ? `${match.season} ${match.year}` : name;
}

/** Year-round intakes have no timetable, so they are never the default. */
export function isRegularTerm({ code }: Pick<TermView, "code">) {
  return /^\d{4}(?:FA|WI|SU)$/u.test(code);
}

export function hasEnded(term: TermView, now = new Date()) {
  return term.endDate.getTime() <= now.getTime();
}

/** The term in progress, or the next one: whichever ends soonest from now. */
export function pickCurrentTerm(terms: readonly TermView[], now = new Date()) {
  const regular = terms.filter(isRegularTerm);

  return regular.find((term) => !hasEnded(term, now)) ?? regular.at(-1);
}

export function formatCredits(credits: number) {
  return `${credits} ${credits === 1 ? "credit" : "credits"}`;
}

const dateFormat = new Intl.DateTimeFormat("en-CA", {
  day: "numeric",
  month: "short",
  timeZone: "America/Halifax",
  year: "numeric",
});

export const formatDate = (date: Date) => dateFormat.format(date);

export function isOlderThan(date: Date, ageMs: number, now = new Date()) {
  return now.getTime() - date.getTime() > ageMs;
}

/** How long ago something was checked, in the words people use for it. */
export function formatAge(date: Date, now = new Date()) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);

  if (minutes < MINUTES_PER_HOUR) {
    return `${Math.max(1, minutes)} min ago`;
  }

  const hours = Math.floor(minutes / MINUTES_PER_HOUR);

  return hours < 24 ? `${hours} h ago` : `on ${formatDate(date)}`;
}
