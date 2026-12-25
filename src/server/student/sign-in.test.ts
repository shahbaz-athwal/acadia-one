import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";

import { eq } from "drizzle-orm";
import { err, ok, okAsync, ResultAsync } from "neverthrow";
import type { Result } from "neverthrow";

import type { Database } from "@/db";
import { profiles, rememberedLogins, studentRecords } from "@/db/schema";
import { acadiaFailure } from "@/server/acadia/errors";
import type { AcadiaAuthError } from "@/server/acadia/errors";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { SignInGate } from "@/server/acadia/sign-in-gate";
import { createSchedule, listSchedules } from "@/server/schedule/service";
import {
  createAnonymousVisitor,
  endVisitorSession,
  findVisitor,
} from "@/server/visitor/profiles";

import { createDatabaseFixture } from "../../../test/fixtures";
import {
  deleteStudentData,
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
    reason: "session_expired",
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
