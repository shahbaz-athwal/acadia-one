import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";

import { err, errAsync, okAsync } from "neverthrow";

import type { Database } from "@/db";
import { rememberedLogins, studentRecords } from "@/db/schema";
import { acadiaFailure } from "@/server/acadia/errors";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { createSchedule, listSchedules } from "@/server/schedule/service";
import { createAnonymousVisitor, findVisitor } from "@/server/visitor/profiles";

import { createDatabaseFixture } from "../../../test/fixtures";
import { AttemptLimiter } from "./attempts";
import {
  forgetPortalSession,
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
/** What the fake Acadia accepts right now. Null means it is down. */
let accepted: string | null;

const authenticate = mock((_username: string, password: string) => {
  if (accepted === null) {
    return errAsync(
      acadiaFailure("auth", { message: "", type: "network_failure" })
    );
  }

  return password === accepted
    ? okAsync("cookie=1")
    : errAsync(
        acadiaFailure("auth", { message: "", type: "incorrect_credential" })
      );
});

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
    authenticate,
    createExtractor: () => extractor,
    limiter: new AttemptLimiter(),
  };
});

test("signing in saves the record encrypted and keeps no password", async () => {
  const { outcome, visitor } = await signIn();

  expect(outcome).toEqual({ recordFailed: false, status: "signed_in" });
  expect(visitor).toMatchObject({ displayName: "Sam", isSignedIn: true });
  expect(visitor && readStudentRecord(database, visitor)?.record).toMatchObject(
    { programs: [{ code: "BCS" }] }
  );
  expect(database.select().from(studentRecords).get()?.sealed).not.toContain(
    "BCS"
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
  accepted = null;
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

test("wrong passwords stop reaching Acadia before it would lock the account", async () => {
  for (const attempt of [1, 2, 3]) {
    // oxlint-disable-next-line no-await-in-loop
    const { outcome } = await signIn(`wrong ${attempt}`);

    expect(outcome.status).toBe("wrong_password");
  }

  authenticate.mockClear();
  const blocked = await signIn();

  expect(blocked.outcome).toMatchObject({ status: "too_many_attempts" });
  expect(authenticate).not.toHaveBeenCalled();
});

test("sign-in is off until APP_SECRET is set", async () => {
  const secret = process.env.APP_SECRET;

  delete process.env.APP_SECRET;
  const { outcome } = await signIn();

  expect(outcome).toEqual({ status: "unavailable" });
  expect(authenticate).not.toHaveBeenCalled();
  process.env.APP_SECRET = secret;
});
