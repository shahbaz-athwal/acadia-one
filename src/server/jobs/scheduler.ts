import { getDatabase } from "@/db";
import type { Database } from "@/db";
import {
  areAcadiaCredentialsConfigured,
  startImportRun,
} from "@/server/admin/import-runner";
import { invalidateCatalog } from "@/server/catalog/index-data";
import { getServiceExtractor } from "@/server/seats/live";
import { checkWatchedSeats } from "@/server/seats/service";
import { purgeExpiredSessions } from "@/server/visitor/profiles";

const MINUTE_MS = 60 * 1000;
const SEAT_CHECK_MS = 5 * MINUTE_MS;
const REFRESH_HOUR = 4;

const halifaxTime = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  month: "2-digit",
  timeZone: "America/Halifax",
  year: "numeric",
});

function halifaxNow(now: Date) {
  const parts = Object.fromEntries(
    halifaxTime.formatToParts(now).map(({ type, value }) => [type, value])
  );

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

async function refreshCatalog(database: Database) {
  for (const kind of ["courses", "sectionDetails"] as const) {
    // The section import reads what the course import wrote.
    // oxlint-disable-next-line no-await-in-loop
    await startImportRun(database, { kind, trigger: "schedule" }).finished;
  }

  invalidateCatalog(database);
}

let isStarted = false;

/** Off by default so a dev server never talks to the portal by itself. */
export function startScheduler() {
  if (isStarted || process.env.SCHEDULED_JOBS !== "enabled") {
    return;
  }

  if (!areAcadiaCredentialsConfigured()) {
    console.error("Scheduled jobs are off: Acadia credentials are not set.");

    return;
  }

  isStarted = true;

  const database = getDatabase();
  let lastRefresh = "";
  let isBusy = false;

  const tick = async () => {
    if (isBusy) {
      return;
    }

    isBusy = true;

    try {
      const { date, hour } = halifaxNow(new Date());

      if (hour === REFRESH_HOUR && lastRefresh !== date) {
        lastRefresh = date;
        purgeExpiredSessions(database);
        await refreshCatalog(database);
      }

      const extractor = await getServiceExtractor();

      if (extractor) {
        await checkWatchedSeats(database, extractor);
      }
    } catch (error) {
      console.error("A scheduled job failed.", error);
    } finally {
      isBusy = false;
    }
  };

  setInterval(() => {
    void tick();
  }, SEAT_CHECK_MS);
}
