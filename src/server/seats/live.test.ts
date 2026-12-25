import {
  afterEach,
  beforeEach,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";

import { errAsync, okAsync } from "neverthrow";

import type { Database } from "@/db";
import type { CourseId } from "@/db/schema";
import { acadiaFailure } from "@/server/acadia/errors";
import type { AcadiaAuthError } from "@/server/acadia/errors";
import type { AcadiaExtractor } from "@/server/acadia/extractor";
import { ServerLogin } from "@/server/acadia/server-login";
import { SignInGate } from "@/server/acadia/sign-in-gate";

import { createDatabaseFixture, seedCatalog } from "../../../test/fixtures";
import { SeatChecker } from "./live";

const NAMES = [
  "ACADIA_ADMIN_PASSWORD",
  "ACADIA_ADMIN_USERNAME",
  "ACADIA_AUTOMATIC_REQUESTS",
] as const;
const before = NAMES.map((name) => [name, process.env[name]] as const);
const setEnvironment = (
  name: (typeof NAMES)[number],
  value: string | undefined
) => {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, name);
  } else {
    Reflect.set(process.env, name, value);
  }
};
const COURSES = 80;
const MINUTE_MS = 60_000;

let database: Database;
let answer: "rejected" | "timeout";

const authenticate = mock(() =>
  errAsync<string, AcadiaAuthError>(
    answer === "rejected"
      ? acadiaFailure("auth", { message: "", type: "incorrect_credential" })
      : acadiaFailure("auth", { message: "", type: "network_failure" })
  )
);

// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const courseId = (index: number) => `COMP-${1000 + index}` as CourseId;

const openEveryCourse = async (checker: SeatChecker) => {
  for (let index = 0; index < COURSES; index += 1) {
    // oxlint-disable-next-line no-await-in-loop
    await checker.check(database, courseId(index));
  }
};

beforeEach(() => {
  setSystemTime(new Date("2027-02-01T12:00:00Z"));
  database = createDatabaseFixture();
  seedCatalog(
    database,
    Array.from({ length: COURSES }, (_, index) => ({
      available: 5,
      course: courseId(index),
      id: `s${index}`,
    }))
  );
  setEnvironment("ACADIA_ADMIN_USERNAME", "100000000s");
  setEnvironment("ACADIA_ADMIN_PASSWORD", "not-real");
  setEnvironment("ACADIA_AUTOMATIC_REQUESTS", "enabled");
  answer = "rejected";
  authenticate.mockClear();
});

afterEach(() => {
  setSystemTime();

  for (const [name, value] of before) {
    setEnvironment(name, value);
  }
});

test("having the login is not enough: nothing signs in while the switch is off", async () => {
  setEnvironment("ACADIA_AUTOMATIC_REQUESTS", undefined);

  const login = new ServerLogin(new SignInGate(authenticate));
  const checker = new SeatChecker(login);

  await openEveryCourse(checker);
  await checker.checkWatched(database);
  await login.openSession("automatic");
  expect(authenticate).not.toHaveBeenCalled();

  // An import an admin starts is a person's decision, so it still works.
  await login.openSession("admin");
  expect(authenticate).toHaveBeenCalledTimes(1);
});

test("a rejected server login is tried once, then waits for a person", async () => {
  const login = new ServerLogin(new SignInGate(authenticate));
  const checker = new SeatChecker(login);

  await Promise.all([
    login.openSession("automatic"),
    login.openSession("automatic"),
    openEveryCourse(checker),
  ]);
  setSystemTime(new Date(Date.now() + 24 * 60 * MINUTE_MS));
  await openEveryCourse(checker);
  await login.openSession("automatic");

  expect(authenticate).toHaveBeenCalledTimes(1);
  expect(login.status).toBe("rejected");
  expect(login.rejectedAt).not.toBeNull();
});

test("a timeout is not a rejection: it only waits", async () => {
  answer = "timeout";

  const login = new ServerLogin(new SignInGate(authenticate));

  await login.openSession("automatic");
  await login.openSession("automatic");
  expect(authenticate).toHaveBeenCalledTimes(1);
  expect(login.status).toBe("automatic");

  setSystemTime(new Date(Date.now() + 16 * MINUTE_MS));
  await login.openSession("automatic");
  expect(authenticate).toHaveBeenCalledTimes(2);
});

test("all visitors together stay within one overall limit", async () => {
  const getSectionDetails = mock(() => okAsync([]));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const extractor = { getSectionDetails } as unknown as AcadiaExtractor;
  const openSession = mock(
    async () => await Promise.resolve({ extractor, status: "ready" } as const)
  );
  const checker = new SeatChecker({ openSession, status: "automatic" });
  const sent = () =>
    getSectionDetails.mock.calls.length + openSession.mock.calls.length;

  await openEveryCourse(checker);
  // 20 of the 50 are kept for seat alerts.
  expect(sent()).toBe(30);

  setSystemTime(new Date(Date.now() + 3 * MINUTE_MS));
  await openEveryCourse(checker);
  expect(sent()).toBe(60);
});

test("busy course pages do not hold up seat alerts", async () => {
  const getSectionDetails = mock((_courseId: CourseId) => okAsync([]));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const extractor = { getSectionDetails } as unknown as AcadiaExtractor;
  const checker = new SeatChecker({
    openSession: async () =>
      await Promise.resolve({ extractor, status: "ready" } as const),
    status: "automatic",
  });
  const visitors = Array.from(
    { length: 40 },
    async (_, index) => await checker.check(database, courseId(index))
  );
  const alert = checker.check(database, courseId(70), "alerts");

  await Promise.all(visitors);
  expect(await alert).toBe(true);
  expect(getSectionDetails.mock.calls.map(([id]) => id)).toContain(
    courseId(70)
  );
});
