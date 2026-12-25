import type { Database } from "@/db";
import type { CourseId } from "@/db/schema";
import type { AcadiaPortalError } from "@/server/acadia/errors";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { isSessionExpired } from "@/server/acadia/fetch-client";
import { serverLogin } from "@/server/acadia/server-login";
import type { ServerLogin } from "@/server/acadia/server-login";
import { KeyedQueue } from "@/server/keyed-queue";

import {
  areSeatsFresh,
  checkWatchedSeats,
  FRESH_MS,
  hasCurrentSections,
  refreshCourseSeats,
} from "./service";

const MINUTE_MS = 60 * 1000;
const SESSION_MS = 10 * MINUTE_MS;

/**
 * The most the server's own account may send for seat counts, however many
 * people are looking: 50 at once, then 10 a minute. Sign-ins count too.
 */
const BUDGET = 50;
const BUDGET_PER_MINUTE = 10;
/** Kept back for seat alerts, so busy course pages cannot starve them. */
const RESERVED_FOR_ALERTS = 20;
const MAX_WAITING = 10;

const PAUSE_MS = MINUTE_MS;
const LONG_PAUSE_MS = 15 * MINUTE_MS;
const HTTP_TOO_MANY = 429;
const HTTP_UNAVAILABLE = 503;

/** The portal as a whole is in trouble, rather than this one course. */
function isPortalStruggling(error: AcadiaPortalError) {
  return (
    error.type === "network_failure" ||
    (error.type === "http_failure" &&
      [HTTP_TOO_MANY, HTTP_UNAVAILABLE].includes(error.status))
  );
}

/**
 * Reads live seat counts with the server's own login, one request at a time.
 * Every refusal here is quiet: the caller goes on with the stored counts.
 */
export class SeatChecker {
  private readonly login: Pick<ServerLogin, "openSession" | "status">;
  private budget = BUDGET;
  private budgetAt = Date.now();
  /** Also remembers failures, so one bad course is not asked for in a loop. */
  private readonly checked = new Map<
    CourseId,
    { readonly at: number; readonly isFresh: boolean }
  >();
  private readonly inFlight = new Map<CourseId, Promise<boolean>>();
  private pausedUntil = 0;
  private readonly queue = new KeyedQueue();
  private session: { extractor: AcadiaExtractor; expiresAt: number } | null =
    null;

  constructor(
    login: Pick<ServerLogin, "openSession" | "status"> = serverLogin
  ) {
    this.login = login;
  }

  /** Whether the stored counts of this course are fresh afterwards. */
  async check(
    database: Database,
    courseId: CourseId,
    purpose: "alerts" | "visitor" = "visitor"
  ): Promise<boolean> {
    if (
      this.login.status !== "automatic" ||
      !hasCurrentSections(database, courseId)
    ) {
      return false;
    }

    const last = this.checked.get(courseId);

    if (last && Date.now() - last.at < FRESH_MS) {
      return last.isFresh;
    }

    if (areSeatsFresh(database, courseId)) {
      return true;
    }

    const pending = this.inFlight.get(courseId);

    if (pending) {
      return await pending;
    }

    // Alerts go one at a time, so they can always join the line.
    if (purpose === "visitor" && this.queue.length("portal") >= MAX_WAITING) {
      return false;
    }

    const reserve = purpose === "alerts" ? 0 : RESERVED_FOR_ALERTS;
    const refresh = this.queue.run(
      "portal",
      async () => await this.refresh(database, courseId, reserve)
    );

    this.inFlight.set(courseId, refresh);

    try {
      return await refresh;
    } finally {
      this.inFlight.delete(courseId);
    }
  }

  /** One round of seat alerts. */
  async checkWatched(database: Database) {
    return await checkWatchedSeats(
      database,
      async (courseId) => await this.check(database, courseId, "alerts")
    );
  }

  private async refresh(
    database: Database,
    courseId: CourseId,
    reserve: number
  ) {
    for (const isLastTry of [false, true]) {
      // oxlint-disable-next-line no-await-in-loop -- the second depends on the first.
      const extractor = await this.open(reserve);

      if (!(extractor && this.spend(reserve))) {
        return false;
      }

      // oxlint-disable-next-line no-await-in-loop
      const error = await refreshCourseSeats(database, extractor, courseId);

      if (!(error && isSessionExpired(error))) {
        this.checked.set(courseId, { at: Date.now(), isFresh: !error });

        if (error && isPortalStruggling(error)) {
          this.pausedUntil = Date.now() + PAUSE_MS;
        }

        return !error;
      }

      this.session = null;

      if (isLastTry) {
        // A brand new session was refused too. Signing in again won't help.
        this.pausedUntil = Date.now() + LONG_PAUSE_MS;
      }
    }

    return false;
  }

  private async open(reserve: number): Promise<AcadiaExtractor | null> {
    const now = Date.now();

    if (now < this.pausedUntil || this.login.status !== "automatic") {
      return null;
    }

    if (this.session && this.session.expiresAt > now) {
      return this.session.extractor;
    }

    if (!this.spend(reserve)) {
      return null;
    }

    const opened = await this.login.openSession("automatic");

    if (opened.status !== "ready") {
      return null;
    }

    this.session = {
      expiresAt: Date.now() + SESSION_MS,
      extractor: opened.extractor,
    };

    return opened.extractor;
  }

  private spend(reserve: number) {
    const now = Date.now();

    this.budget = Math.min(
      BUDGET,
      this.budget + ((now - this.budgetAt) / MINUTE_MS) * BUDGET_PER_MINUTE
    );
    this.budgetAt = now;

    if (this.budget < reserve + 1) {
      return false;
    }

    this.budget -= 1;

    return true;
  }
}

export const seatChecker = new SeatChecker();
