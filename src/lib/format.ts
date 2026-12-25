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

export function formatMeeting({ days, end, start }: Meeting) {
  if (start === null || end === null || days.length === 0) {
    return "Time not set";
  }

  return `${formatDays(days)} · ${formatTime(start)} – ${formatTime(end)}`;
}

export function formatPlace({ isOnline, location }: Meeting) {
  return isOnline ? "Online" : (location ?? "Room not set");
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
