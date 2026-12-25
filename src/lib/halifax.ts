export const HALIFAX_TIME_ZONE = "America/Halifax";

const halifaxClock = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: HALIFAX_TIME_ZONE,
  year: "numeric",
});

/** What a Halifax clock shows, held in the UTC fields of a date. */
export function toHalifaxClock(date: Date) {
  const { day, hour, minute, month, year } = Object.fromEntries(
    halifaxClock.formatToParts(date).map(({ type, value }) => [type, value])
  );

  return new Date(`${year}-${month}-${day}T${hour}:${minute}:00Z`);
}

/** The moment a Halifax clock shows this. Never used near a clock change. */
export function fromHalifaxClock(clock: Date) {
  const offset = clock.getTime() - toHalifaxClock(clock).getTime();

  return new Date(clock.getTime() + offset);
}

/** The start of a `2027-01-05` day, which is how Acadia dates its terms. */
export function halifaxMidnight(day: string) {
  return fromHalifaxClock(new Date(`${day}T00:00:00Z`));
}
