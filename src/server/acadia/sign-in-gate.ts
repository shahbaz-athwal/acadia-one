import { KeyedQueue } from "@/server/keyed-queue";

import {
  authenticateAcadiaStudent,
  FOLLOW_AUTH_REDIRECT_OPERATION,
} from "./auth";
import type { AcadiaAuthError } from "./errors";

const MINUTE_MS = 60 * 1000;

/**
 * Account lockouts count bad passwords until there has been a quiet period. So
 * a student's count here only resets after this long without a failure, rather
 * than letting old failures drop off one by one while new ones keep coming.
 */
const QUIET_MS = 30 * MINUTE_MS;

/**
 * How many failures a student's account may already have had before each kind of
 * try is refused. Nobody can use the last one except a browser that is already
 * signed in as that student, so a stranger who only knows the username cannot
 * keep the student out of a browser they use.
 */
const FAILURES_ALLOWED = {
  new_browser: 2,
  /** Copies on several devices can be equally stale, so never a second one. */
  remembered: 1,
  server: 2,
  signed_in_browser: 3,
} as const;

/** Failed tries from browsers we don't know, over every username together. */
const SHARED_WINDOW_MS = 15 * MINUTE_MS;
const MAX_SHARED = 60;
/** Generous, because everyone on campus can share one address. */
const MAX_PER_ADDRESS = 20;
const MAX_WAITING = 5;

const HTTP_SERVER_ERROR = 500;
const HTTP_UNAVAILABLE = 503;

export interface AcadiaLogin {
  readonly password: string;
  readonly username: string;
}

export type SignInAttempt =
  | { readonly status: "accepted"; readonly cookies: string }
  | { readonly status: "rejected"; readonly triesLeft: number }
  /** No clear answer, so Acadia may have counted it as a wrong password. */
  | { readonly status: "unclear" }
  /** Acadia is in trouble, and this cannot count as a wrong password. */
  | { readonly status: "unavailable" }
  /** Refused here, to keep Acadia from locking this account. */
  | { readonly status: "paused"; readonly minutes: number }
  /** Refused here, because too many tries failed over all accounts. */
  | { readonly status: "busy"; readonly minutes: number }
  /** `takeLogin` had nothing to send by the time its turn came. */
  | { readonly status: "withdrawn" };

interface SharedTry {
  readonly address: string | null;
  readonly at: number;
}

interface AttemptInput {
  /** Where the browser connects from. Only used for `new_browser`. */
  readonly address?: string | null;
  readonly from: keyof typeof FAILURES_ALLOWED;
  /**
   * Called before the next attempt for this student may start. Anything that
   * has to stop that one, such as deleting a stale password, belongs here.
   */
  readonly onAnswer?: (attempt: SignInAttempt) => void;
  /** Called when it is this attempt's turn and it is about to be sent. */
  readonly takeLogin: () => AcadiaLogin | null;
  readonly username: string;
}

/**
 * The one spelling of a username. Acadia may treat `S@acadiau.ca` and `s` as the
 * same account, and then every other spelling would be a way around the limits.
 */
export function normalizeUsername(username: string): string | null {
  const name = username
    .trim()
    .toLowerCase()
    .replace(/@acadiau\.ca$/u, "");

  return /^[a-z\d._-]{1,40}$/u.test(name) ? name : null;
}

/** Whether this cannot have counted as a wrong password at Acadia. */
function isNoFailedTry(error: AcadiaAuthError) {
  const status =
    error.type === "unexpected_auth_response"
      ? (error.details?.status ?? null)
      : null;

  // Acadia only redirects after accepting the password. What broke is the page
  // behind it.
  if (error.operation === FOLLOW_AUTH_REDIRECT_OPERATION) {
    return (
      error.type === "network_failure" ||
      (status !== null && status >= HTTP_SERVER_ERROR)
    );
  }

  return (
    (error.type === "network_failure" && error.neverSent === true) ||
    status === HTTP_UNAVAILABLE
  );
}

const minutesUntil = (at: number, now: number) =>
  Math.max(1, Math.ceil((at - now) / MINUTE_MS));

/**
 * Every password this app sends to Acadia goes through here, whoever it belongs
 * to, so the app can never be the reason an account gets locked. One attempt at
 * a time per student: the next one sees how the last one ended.
 *
 * In memory, because there is one server process. Only failures add entries,
 * and those are capped, so it cannot grow without bound.
 */
export class SignInGate {
  private readonly authenticate: typeof authenticateAcadiaStudent;
  private readonly failures = new Map<
    string,
    { count: number; lastAt: number }
  >();
  private readonly queue = new KeyedQueue();
  private shared: SharedTry[] = [];

  constructor(
    authenticate: typeof authenticateAcadiaStudent = authenticateAcadiaStudent
  ) {
    this.authenticate = authenticate;
  }

  async attempt(input: AttemptInput): Promise<SignInAttempt> {
    // The letter after a student number is not a different account to guess at.
    const student = input.username.replace(/^(?<number>\d+)[a-z]$/u, "$1");

    if (
      input.from === "new_browser" &&
      this.queue.length(student) >= MAX_WAITING
    ) {
      return { minutes: 1, status: "busy" };
    }

    return await this.queue.run(student, async () => {
      const attempt = await this.send(student, input);

      input.onAnswer?.(attempt);

      return attempt;
    });
  }

  private async send(
    student: string,
    { address = null, from, takeLogin }: AttemptInput
  ): Promise<SignInAttempt> {
    const failures = this.recentFailures(student);

    if (failures.count >= FAILURES_ALLOWED[from]) {
      return {
        minutes: minutesUntil(failures.lastAt + QUIET_MS, Date.now()),
        status: "paused",
      };
    }

    const isStranger = from === "new_browser";
    const busyFor = isStranger ? this.sharedWait(address) : null;

    if (busyFor !== null) {
      return { minutes: busyFor, status: "busy" };
    }

    const login = takeLogin();

    if (!login) {
      return { status: "withdrawn" };
    }

    // Counted before it is sent, or many at once would all pass the check.
    const entry = { address, at: Date.now() };

    if (isStranger) {
      this.shared.push(entry);
    }

    const result = await this.authenticate(login.username, login.password);

    if (result.isOk()) {
      this.forgetShared(entry);
      this.failures.delete(student);

      return { cookies: result.value, status: "accepted" };
    }

    if (isNoFailedTry(result.error)) {
      this.forgetShared(entry);

      return { status: "unavailable" };
    }

    const count = failures.count + 1;

    this.failures.set(student, { count, lastAt: Date.now() });

    return result.error.type === "incorrect_credential"
      ? {
          status: "rejected",
          triesLeft: Math.max(0, FAILURES_ALLOWED[from] - count),
        }
      : { status: "unclear" };
  }

  private forgetShared(entry: SharedTry) {
    this.shared = this.shared.filter((other) => other !== entry);
  }

  private recentFailures(student: string) {
    const now = Date.now();

    for (const [key, { lastAt }] of this.failures) {
      if (now - lastAt >= QUIET_MS) {
        this.failures.delete(key);
      }
    }

    return this.failures.get(student) ?? { count: 0, lastAt: 0 };
  }

  /** Minutes until an unknown browser may try again, or null when it may now. */
  private sharedWait(address: string | null): number | null {
    const now = Date.now();

    this.shared = this.shared.filter(({ at }) => now - at < SHARED_WINDOW_MS);

    // Unknown addresses count as one, or hiding it would avoid the limit.
    const sameAddress = this.shared.filter(
      (entry) => entry.address === address
    );
    const oldest =
      this.shared.length >= MAX_SHARED
        ? this.shared.at(0)
        : sameAddress.at(-MAX_PER_ADDRESS);

    return oldest === undefined
      ? null
      : minutesUntil(oldest.at + SHARED_WINDOW_MS, now);
  }
}

export const signInGate = new SignInGate();
