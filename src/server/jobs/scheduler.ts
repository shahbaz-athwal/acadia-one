import { getDatabase } from "@/db";
import type { Database } from "@/db";
import { serverLogin } from "@/server/acadia/server-login";
import {
  getActiveRun,
  listImportRuns,
  startImportRun,
} from "@/server/admin/import-runner";
import { invalidateCatalog } from "@/server/catalog/index-data";
import { seatChecker } from "@/server/seats/live";
import { purgeUnreachableData } from "@/server/visitor/profiles";

import { nextNightlyImport } from "./nightly";

const MINUTE_MS = 60 * 1000;
const TICK_MS = 5 * MINUTE_MS;
const CLEAN_UP_MS = 24 * 60 * MINUTE_MS;
const RUNS_READ = 50;

async function importIfDue(database: Database) {
  if (getActiveRun()) {
    return;
  }

  let kind = nextNightlyImport(await listImportRuns(database, RUNS_READ));

  while (kind) {
    // The section import reads what the course import wrote.
    // oxlint-disable-next-line no-await-in-loop
    await startImportRun(database, { kind, trigger: "schedule" }).finished;
    invalidateCatalog(database);
    // oxlint-disable-next-line no-await-in-loop
    kind = nextNightlyImport(await listImportRuns(database, RUNS_READ));
  }
}

async function runSafely(job: () => Promise<unknown>) {
  try {
    await job();
  } catch (error) {
    console.error("A scheduled job failed.", error);
  }
}

let isStarted = false;

/**
 * Cleaning up our own database always runs. Everything that would sign in to
 * Acadia waits for `ACADIA_AUTOMATIC_REQUESTS`; see `ServerLogin`.
 */
export function startScheduler() {
  if (isStarted) {
    return;
  }

  isStarted = true;

  const database = getDatabase();
  let cleanedAt = 0;
  let isBusy = false;

  const tick = async () => {
    if (isBusy) {
      return;
    }

    isBusy = true;

    if (Date.now() - cleanedAt >= CLEAN_UP_MS) {
      try {
        purgeUnreachableData(database);
        cleanedAt = Date.now();
      } catch (error) {
        console.error("Cleaning up old data failed.", error);
      }
    }

    if (serverLogin.status === "automatic") {
      await runSafely(async () => {
        await importIfDue(database);
      });
      await runSafely(async () => await seatChecker.checkWatched(database));
    }

    isBusy = false;
  };

  // Without unref() the timer keeps a stopped server alive, and a deploy would
  // leave the old one running its jobs next to the new one.
  setInterval(() => {
    void tick();
  }, TICK_MS).unref();
}
