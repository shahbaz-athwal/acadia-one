import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";

import { eq } from "drizzle-orm";
import { err, ok, okAsync, ResultAsync } from "neverthrow";
import type { Result } from "neverthrow";

import type { Database } from "@/db";
import {
  profiles,
  rememberedLogins,
  studentRecords,
  visitorSessions,
} from "@/db/schema";
import { acadiaFailure } from "@/server/acadia/errors";
import type { AcadiaAuthError } from "@/server/acadia/errors";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { SignInGate } from "@/server/acadia/sign-in-gate";
import { createSchedule, listSchedules } from "@/server/schedule/service";
import {
  createAnonymousVisitor,
  endVisitorSession,
  findVisitor,
  purgeUnreachableData,
  SESSION_DAYS,
  SHORT_SESSION_HOURS,
} from "@/server/visitor/profiles";

import { createDatabaseFixture } from "../../../test/fixtures";
import {
  deleteStudentData,
  forgetPortalSession,
  forgetRememberedLogin,
  hasPortalSession,
  hasRememberedLogin,
  openPortal,
  readStudentRecord,
  signInStudent,
  withPortal,
} from "./sign-in";

const PASSWORD = "correct horse";
const USERNAME = "100000000s";
const previousSecret = process.env.APP_SECRET;

let database: Database;
/** What the fake Acadia accepts right now, or how it is failing. */
let accepted: string | { failsWith: "503" | "timeout" };

const authenticate = mock(
  (_username: string, password: string) =>
    // Later, so attempts sent together really do overlap.
    new ResultAsync(
      Bun.sleep(5).then((): Result<string, AcadiaAuthError> => {
        if (typeof accepted !== "string") {
          return err(
            accepted.failsWith === "503"
              ? acadiaFailure("auth", {
                  details: { status: 503 },
                  message: "",
                  type: "unexpected_auth_response",
                })
              : acadiaFailure("auth", { message: "", type: "network_failure" })
          );
        }

        return password === accepted
          ? ok("cookie=1")
          : err(
              acadiaFailure("auth", {
                message: "",
                type: "incorrect_credential",
              })
            );
      })
    )
);

// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const extractor = {
  evaluateProgram: () =>
    okAsync({
      code: "BCS",
      credits: { completed: 60, inProgress: 15, required: 120 },
      gpa: "3.5",
      minimumGpa: null,
      requirements: [],
      title: "Computer Science",
    }),
  getDegreePlan: () =>
    okAsync({ dto: {}, isProtected: false, notifications: [], terms: [] }),
  getStudentGrades: () => okAsync([]),
  getStudentPrograms: () =>
    okAsync({ firstName: "Sam", programCodes: ["BCS"] }),
} as unknown as AcadiaExtractor;

let services: Parameters<typeof signInStudent>[2];

const signIn = async (
  password = PASSWORD,
  remember = false,
  current: Parameters<typeof signInStudent>[1]["current"] = null
) =>
  await signInStudent(
    database,
    { current, password, remember, username: USERNAME },
    services
  );

beforeAll(() => {
  process.env.APP_SECRET = "test-secret-that-is-long-enough-0123456789";
});

afterAll(() => {
  if (previousSecret === undefined) {
    delete process.env.APP_SECRET;
  } else {
    process.env.APP_SECRET = previousSecret;
  }
});

beforeEach(() => {
  database = createDatabaseFixture();
  accepted = PASSWORD;
  authenticate.mockClear();
  services = {
    createExtractor: () => extractor,
    gate: new SignInGate(authenticate),
  };
});

test("signing in saves the record encrypted and keeps no password", async () => {
  const { outcome, visitor } = await signIn();

  expect(outcome).toEqual({ recordFailed: false, status: "signed_in" });
  expect(visitor).toMatchObject({ displayName: "Sam", isSignedIn: true });
  expect(visitor && readStudentRecord(database, visitor)?.record).toMatchObject(
    { programs: [{ code: "BCS" }] }
  );
  // Has a space, which sealed text never has, so chance cannot fail this.
  expect(database.select().from(studentRecords).get()?.sealed).not.toContain(
    "Computer Science"
  );
  expect(database.select().from(rememberedLogins).all()).toEqual([]);
});

test("schedules made before signing in are kept", async () => {
  const anonymous = createAnonymousVisitor(database);

  createSchedule(database, anonymous.profileId, {
    name: "Draft",
    termCode: "2027WI",
  });

  const first = await signIn(PASSWORD, false, anonymous);
  const secondDevice = createAnonymousVisitor(database);

  createSchedule(database, secondDevice.profileId, {
    name: "Phone",
    termCode: "2027WI",
  });

  const second = await signIn(PASSWORD, false, secondDevice);

  expect(second.visitor?.profileId).toBe(first.visitor?.profileId);
  expect(
    second.visitor &&
      listSchedules(database, second.visitor.profileId)
        .map(({ name }) => name)
        .toSorted()
  ).toEqual(["Draft", "Phone"]);
  // The pre-sign-in cookie must not carry over into the signed-in session.
  expect(findVisitor(database, anonymous.token)).toBeNull();
});

test("a remembered password signs back in by itself", async () => {
  const { visitor } = await signIn(PASSWORD, true);

  forgetPortalSession(visitor?.tokenHash ?? "");
  authenticate.mockClear();
  expect(await openPortal(database, visitor, services)).toMatchObject({
    status: "ready",
  });
  expect(authenticate).toHaveBeenCalledTimes(1);
  expect(database.select().from(rememberedLogins).get()?.sealed).not.toContain(
    PASSWORD
  );
});

test("a changed password is tried once, deleted, and explained", async () => {
  const { visitor } = await signIn(PASSWORD, true);

  forgetPortalSession(visitor?.tokenHash ?? "");
  accepted = "new password";
  authenticate.mockClear();

  expect(await openPortal(database, visitor, services)).toEqual({
    reason: "password_changed",
    status: "sign_in",
  });
  expect(visitor && hasRememberedLogin(database, visitor)).toBe(false);
  expect(await openPortal(database, visitor, services)).toEqual({
    reason: "session_expired",
    status: "sign_in",
  });
  expect(authenticate).toHaveBeenCalledTimes(1);
});

test("an outage does not throw away the remembered password", async () => {
  const { visitor } = await signIn(PASSWORD, true);

  forgetPortalSession(visitor?.tokenHash ?? "");
  accepted = { failsWith: "503" };
  expect(await openPortal(database, visitor, services)).toEqual({
    status: "portal_unreachable",
  });
  expect(visitor && hasRememberedLogin(database, visitor)).toBe(true);
});

test("without a remembered password the student is asked again", async () => {
  const { visitor } = await signIn();

  forgetPortalSession(visitor?.tokenHash ?? "");
  expect(await openPortal(database, visitor, services)).toEqual({
    reason: "session_expired",
    status: "sign_in",
  });
});

test("a session Acadia ended early is reopened once, or explained", async () => {
  const request = mock(
    async () =>
      await Promise.resolve(
        err(
          acadiaFailure("plan.get", {
            authenticationRequired: true,
            message: "",
            status: 200,
            type: "http_failure",
          })
        )
      )
  );
  const { visitor: remembered } = await signIn(PASSWORD, true);

  authenticate.mockClear();
  expect(await withPortal(database, remembered, request, services)).toEqual({
    reason: "session_expired",
    status: "sign_in",
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(authenticate).toHaveBeenCalledTimes(1);

  const { visitor: forgotten } = await signIn();

  authenticate.mockClear();
  await withPortal(database, forgotten, request, services);
  // The dead session is gone, so the next try cannot get stuck on it.
  expect(await openPortal(database, forgotten, services)).toEqual({
    reason: "session_expired",
    status: "sign_in",
  });
  expect(authenticate).not.toHaveBeenCalled();
});

test("a password that may have been read is not sent again", async () => {
  const { visitor } = await signIn(PASSWORD, true);

  forgetPortalSession(visitor?.tokenHash ?? "");
  accepted = { failsWith: "timeout" };
  authenticate.mockClear();

  for (const _ of [1, 2, 3]) {
    // oxlint-disable-next-line no-await-in-loop
    await openPortal(database, visitor, services);
  }

  expect(authenticate).toHaveBeenCalledTimes(1);
  expect(visitor && hasRememberedLogin(database, visitor)).toBe(false);
});

test("two tabs send a stale remembered password once between them", async () => {
  const { visitor } = await signIn(PASSWORD, true);

  forgetPortalSession(visitor?.tokenHash ?? "");
  accepted = "new password";
  authenticate.mockClear();

  const answers = await Promise.all(
    [1, 2, 3].map(async () => await openPortal(database, visitor, services))
  );

  expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
  expect(answers[0]).toEqual({ reason: "password_changed", status: "sign_in" });
  expect(authenticate).toHaveBeenCalledTimes(1);
});

test("a stale password on several devices is also sent only once", async () => {
  const devices = [
    await signIn(PASSWORD, true),
    await signIn(PASSWORD, true),
    await signIn(PASSWORD, true),
  ].map(({ visitor }) => visitor);

  for (const visitor of devices) {
    forgetPortalSession(visitor?.tokenHash ?? "");
  }

  // Each copy last worked at another time, so none is known to be as old.
  for (const [index, visitor] of devices.entries()) {
    database
      .update(rememberedLogins)
      .set({ lastUsedAt: new Date(index * 60_000) })
      .where(eq(rememberedLogins.tokenHash, visitor?.tokenHash ?? ""))
      .run();
  }

  accepted = "new password";
  authenticate.mockClear();
  await Promise.all(
    devices.map(
      async (visitor) => await openPortal(database, visitor, services)
    )
  );
  expect(authenticate).toHaveBeenCalledTimes(1);
});

test("a remembered password is out of the database while it is being tried", async () => {
  const { visitor } = await signIn(PASSWORD, true);
  const stored = () => database.select().from(rememberedLogins).get()?.sealed;
  const sealed = stored();

  forgetPortalSession(visitor?.tokenHash ?? "");

  const opening = openPortal(database, visitor, services);

  await Bun.sleep(1);
  // If the server stopped now, nothing would be left to send again.
  expect(stored()).toBe("");
  await opening;
  expect(stored()).toBe(sealed);
});

test("deleting everything during a sign-in does not bring it back", async () => {
  const { visitor } = await signIn();
  const again = signIn(PASSWORD, true, visitor);

  await Bun.sleep(1);

  if (visitor) {
    deleteStudentData(database, visitor.profileId);
  }

  expect(await again).toEqual({
    outcome: { status: "interrupted" },
    visitor: null,
  });
  expect(database.select().from(profiles).all()).toEqual([]);
  expect(database.select().from(rememberedLogins).all()).toEqual([]);
  expect(database.select().from(studentRecords).all()).toEqual([]);
});

test("a stranger's failed tries leave the student's own browser one", async () => {
  const { visitor } = await signIn();

  await Promise.all(
    Array.from(
      { length: 5 },
      async (_, index) => await signIn(`guess ${index}`)
    )
  );

  const { outcome: elsewhere } = await signIn();
  const { outcome: here } = await signIn(PASSWORD, false, visitor);

  expect(elsewhere.status).toBe("too_many_attempts");
  expect(here.status).toBe("signed_in");
});

test("deleting everything ends the student's sessions on other devices", async () => {
  const { visitor: laptop } = await signIn();
  const { visitor: phone } = await signIn();
  const request = mock(async () => await Promise.resolve(ok("grades")));

  expect(await withPortal(database, phone, request, services)).toEqual({
    status: "ok",
    value: "grades",
  });

  if (laptop) {
    deleteStudentData(database, laptop.profileId);
  }

  // `phone` still counts as signed in here: a request that was already running.
  expect(await openPortal(database, phone, services)).toEqual({
    reason: "signed_out",
    status: "sign_in",
  });
});

test("signing out while Acadia is answering shows and keeps nothing", async () => {
  const { visitor } = await signIn(PASSWORD, true);
  const signOut = () => {
    if (visitor) {
      forgetPortalSession(visitor.tokenHash);
      endVisitorSession(database, visitor);
    }
  };
  const answer = await withPortal(
    database,
    visitor,
    async () => {
      signOut();

      return await Promise.resolve(ok("grades"));
    },
    services
  );

  expect(answer).toEqual({ reason: "signed_out", status: "sign_in" });

  const { visitor: second } = await signIn(PASSWORD, true);

  forgetPortalSession(second?.tokenHash ?? "");

  const opening = openPortal(database, second, services);

  await Bun.sleep(1);

  if (second) {
    endVisitorSession(database, second);
  }

  expect(await opening).toEqual({ reason: "signed_out", status: "sign_in" });
  expect(database.select().from(rememberedLogins).all()).toEqual([]);
});

test("sign-in is off until APP_SECRET is set", async () => {
  const secret = process.env.APP_SECRET;

  delete process.env.APP_SECRET;
  const { outcome } = await signIn();

  expect(outcome).toEqual({ status: "unavailable" });
  expect(authenticate).not.toHaveBeenCalled();
  process.env.APP_SECRET = secret;
});

test("sign-in durations follow remember choice and switching updates both session and password", async () => {
  const HOUR_MS = 60 * 60 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  let now = new Date("2027-02-01T10:00:00Z");
  const timedServices = {
    createExtractor: () => extractor,
    gate: new SignInGate(authenticate),
    now: () => now,
  };

  // Start from an anonymous visitor and sign in without remembering.
  const anonymous = createAnonymousVisitor(database, now);
  const short = await signInStudent(
    database,
    {
      current: anonymous,
      password: PASSWORD,
      remember: false,
      username: USERNAME,
    },
    timedServices
  );

  expect(short.visitor?.isPersistent).toBe(false);
  expect(short.visitor?.expiresAt).toEqual(
    new Date(now.getTime() + SHORT_SESSION_HOURS * HOUR_MS)
  );
  expect(short.visitor && hasRememberedLogin(database, short.visitor)).toBe(
    false
  );

  // Switch the same browser to remembered.
  now = new Date(now.getTime() + HOUR_MS);
  const remembered = await signInStudent(
    database,
    {
      current: short.visitor,
      password: PASSWORD,
      remember: true,
      username: USERNAME,
    },
    timedServices
  );

  expect(remembered.visitor?.isPersistent).toBe(true);
  expect(remembered.visitor?.expiresAt).toEqual(
    new Date(now.getTime() + SESSION_DAYS * DAY_MS)
  );
  expect(
    remembered.visitor && hasRememberedLogin(database, remembered.visitor)
  ).toBe(true);
  expect(
    short.visitor && findVisitor(database, short.visitor.token, now)
  ).toBeNull();

  // Switch the same browser back to not remembered.
  now = new Date(now.getTime() + HOUR_MS);
  const shortAgain = await signInStudent(
    database,
    {
      current: remembered.visitor,
      password: PASSWORD,
      remember: false,
      username: USERNAME,
    },
    timedServices
  );

  expect(shortAgain.visitor?.isPersistent).toBe(false);
  expect(shortAgain.visitor?.expiresAt).toEqual(
    new Date(now.getTime() + SHORT_SESSION_HOURS * HOUR_MS)
  );
  expect(
    shortAgain.visitor && hasRememberedLogin(database, shortAgain.visitor)
  ).toBe(false);
  expect(database.select().from(rememberedLogins).all()).toEqual([]);
});

test("forgetting the remembered password turns the session into the short kind", async () => {
  const HOUR_MS = 60 * 60 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  let now = new Date("2027-02-01T10:00:00Z");
  const timedServices = {
    createExtractor: () => extractor,
    gate: new SignInGate(authenticate),
    now: () => now,
  };
  const { visitor } = await signInStudent(
    database,
    { current: null, password: PASSWORD, remember: true, username: USERNAME },
    timedServices
  );

  expect(visitor?.isPersistent).toBe(true);

  now = new Date(now.getTime() + 3 * DAY_MS);
  const shortened = visitor
    ? forgetRememberedLogin(database, visitor, now)
    : null;

  expect(shortened?.isPersistent).toBe(false);
  expect(shortened?.expiresAt).toEqual(
    new Date(now.getTime() + SHORT_SESSION_HOURS * HOUR_MS)
  );
  expect(visitor && hasRememberedLogin(database, visitor)).toBe(false);
  expect(visitor && findVisitor(database, visitor.token, now)).not.toBeNull();

  // Expires 24 hours after forgetting.
  now = new Date(now.getTime() + SHORT_SESSION_HOURS * HOUR_MS);
  expect(visitor && findVisitor(database, visitor.token, now)).toBeNull();
  expect(await openPortal(database, visitor, timedServices)).toEqual({
    reason: "signed_out",
    status: "sign_in",
  });
});

test("a short session expires after 24 hours and drops its in-memory portal session", async () => {
  const HOUR_MS = 60 * 60 * 1000;
  let now = new Date("2027-02-01T10:00:00Z");
  const timedServices = {
    createExtractor: () => extractor,
    gate: new SignInGate(authenticate),
    now: () => now,
  };
  const { visitor } = await signInStudent(
    database,
    { current: null, password: PASSWORD, remember: false, username: USERNAME },
    timedServices
  );

  expect(visitor).not.toBeNull();

  if (!visitor) {
    return;
  }

  createSchedule(database, visitor.profileId, {
    name: "Fall plan",
    termCode: "2027FA",
  });
  expect(hasPortalSession(visitor.tokenHash)).toBe(true);

  // Just before 24 hours, the session is still valid.
  now = new Date(now.getTime() + 24 * HOUR_MS - 1000);
  expect(findVisitor(database, visitor.token, now)).not.toBeNull();

  // At 24 hours, both database lookup and portal access refuse it.
  now = new Date(now.getTime() + 1000);
  expect(findVisitor(database, visitor.token, now)).toBeNull();
  expect(
    await withPortal(
      database,
      visitor,
      async () => await Promise.resolve(ok("should-not-run")),
      timedServices
    )
  ).toEqual({
    reason: "signed_out",
    status: "sign_in",
  });
  expect(hasPortalSession(visitor.tokenHash)).toBe(false);

  // Also check purgeUnreachableData cleans up an expired session and its in-memory portal entry.
  const second = await signInStudent(
    database,
    { current: null, password: PASSWORD, remember: false, username: USERNAME },
    timedServices
  );

  expect(second.visitor).not.toBeNull();
  expect(second.visitor && hasPortalSession(second.visitor.tokenHash)).toBe(
    true
  );

  now = new Date(now.getTime() + 24 * HOUR_MS);
  purgeUnreachableData(database, now);
  expect(second.visitor && hasPortalSession(second.visitor.tokenHash)).toBe(
    false
  );
  expect(
    database
      .select()
      .from(visitorSessions)
      .where(eq(visitorSessions.tokenHash, second.visitor?.tokenHash ?? ""))
      .get()
  ).toBeUndefined();

  // Signing in again restores the student's saved schedules.
  const returned = await signInStudent(
    database,
    { current: null, password: PASSWORD, remember: false, username: USERNAME },
    timedServices
  );

  expect(returned.visitor?.profileId).toBe(visitor.profileId);
  expect(
    returned.visitor &&
      listSchedules(database, returned.visitor.profileId).map(
        ({ name }) => name
      )
  ).toEqual(["Fall plan"]);
});
