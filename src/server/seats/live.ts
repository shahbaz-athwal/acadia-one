import type { Database } from "@/db";
import type { CourseId } from "@/db/schema";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import {
  areAcadiaCredentialsConfigured,
  createServiceExtractor,
} from "@/server/admin/import-runner";

import { areSeatsFresh, refreshCourseSeats } from "./service";

const SESSION_MS = 10 * 60 * 1000;
/** After a failed sign-in, wait rather than hammer the service account. */
const COOLDOWN_MS = 15 * 60 * 1000;

let session: { extractor: AcadiaExtractor; expiresAt: number } | undefined;
let opening: Promise<AcadiaExtractor | null> | undefined;
let coolDownUntil = 0;

async function open(): Promise<AcadiaExtractor | null> {
  try {
    const extractor = await createServiceExtractor();

    session = { expiresAt: Date.now() + SESSION_MS, extractor };

    return extractor;
  } catch (error) {
    coolDownUntil = Date.now() + COOLDOWN_MS;
    console.error("Seat counts are paused: could not sign in.", error);

    return null;
  } finally {
    opening = undefined;
  }
}

/** The shared read-only session for public data. Null when unavailable. */
export async function getServiceExtractor() {
  if (session && session.expiresAt > Date.now()) {
    return session.extractor;
  }

  if (!areAcadiaCredentialsConfigured() || Date.now() < coolDownUntil) {
    return null;
  }

  opening ??= open();

  return await opening;
}

const inFlight = new Map<CourseId, Promise<boolean>>();

/**
 * Refreshes one course when somebody opens it. Everyone looking at the same
 * course within two minutes shares a single portal request.
 */
export async function ensureFreshSeats(database: Database, courseId: CourseId) {
  if (areSeatsFresh(database, courseId)) {
    return true;
  }

  const pending = inFlight.get(courseId);

  if (pending) {
    return await pending;
  }

  const refresh = (async () => {
    const extractor = await getServiceExtractor();

    if (!extractor) {
      return false;
    }

    const refreshed = await refreshCourseSeats(database, extractor, courseId);

    if (!refreshed) {
      session = undefined;
    }

    return refreshed;
  })();

  inFlight.set(courseId, refresh);

  try {
    return await refresh;
  } finally {
    inFlight.delete(courseId);
  }
}
