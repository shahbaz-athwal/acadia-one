import type { importRuns, ImportRunKind } from "@/db/schema";

const HOUR_MS = 60 * 60 * 1000;
/** Halifax hours. Quiet for the portal, with room to try again. */
const FIRST_HOUR = 4;
const LAST_HOUR = 7;

const halifaxTime = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  month: "2-digit",
  timeZone: "America/Halifax",
  year: "numeric",
});

function inHalifax(date: Date) {
  const parts = Object.fromEntries(
    halifaxTime.formatToParts(date).map(({ type, value }) => [type, value])
  );

  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

type Run = Pick<
  typeof importRuns.$inferSelect,
  "kind" | "startedAt" | "status" | "trigger"
>;

/**
 * What the nightly refresh should run next, or null when it is done or has to
 * wait. It reads the recorded runs rather than a flag in memory, so a failure or
 * a restart leads to another try, an hour later. The section import carries on
 * where the last one stopped.
 */
export function nextNightlyImport(
  runs: readonly Run[],
  now: Date = new Date()
): ImportRunKind | null {
  const { day, hour } = inHalifax(now);

  if (hour < FIRST_HOUR || hour > LAST_HOUR) {
    return null;
  }

  const tonight = runs.filter(
    ({ startedAt, trigger }) =>
      trigger === "schedule" && inHalifax(startedAt).day === day
  );
  const hasSucceeded = (kind: ImportRunKind) =>
    tonight.some((run) => run.kind === kind && run.status === "succeeded");
  const kind = (["courses", "sectionDetails"] as const).find(
    (step) => !hasSucceeded(step)
  );
  const triedRecently = tonight.some(
    (run) =>
      run.kind === kind && now.getTime() - run.startedAt.getTime() < HOUR_MS
  );

  return kind === undefined || triedRecently ? null : kind;
}
