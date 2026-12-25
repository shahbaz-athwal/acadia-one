import {
  afterEach,
  beforeEach,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";

import { err, ResultAsync } from "neverthrow";

import { acadiaFailure } from "./errors";
import { normalizeUsername, SignInGate } from "./sign-in-gate";

const MINUTE_MS = 60_000;
const START = new Date("2027-01-15T12:00:00Z");

let running = 0;
let mostAtOnce = 0;
let gate: SignInGate;

/** Takes a moment and rejects everything. */
const authenticate = mock((_username: string, _password: string) => {
  const reject = async () => {
    running += 1;
    mostAtOnce = Math.max(mostAtOnce, running);
    await Bun.sleep(1);
    running -= 1;

    return err(
      acadiaFailure("auth", { message: "", type: "incorrect_credential" })
    );
  };

  return new ResultAsync(reject());
});

const guess = async (username: string, address: string | null = null) =>
  await gate.attempt({
    address,
    from: "new_browser",
    takeLogin: () => ({ password: "guess", username }),
    username,
  });

const later = (minutes: number) => {
  setSystemTime(new Date(Date.now() + minutes * MINUTE_MS));
};

beforeEach(() => {
  setSystemTime(START);
  authenticate.mockClear();
  mostAtOnce = 0;
  gate = new SignInGate(authenticate);
});

afterEach(() => {
  setSystemTime();
});

test("many tries at once reach Acadia one by one, and only two of them", async () => {
  const answers = await Promise.all(
    Array.from({ length: 50 }, async () => await guess("100000000s"))
  );

  expect(mostAtOnce).toBe(1);
  expect(authenticate).toHaveBeenCalledTimes(2);
  expect(answers.filter(({ status }) => status === "rejected")).toHaveLength(2);
});

test("other spellings of a username are the same student", async () => {
  expect(normalizeUsername(" 100000000S@AcadiaU.ca ")).toBe("100000000s");
  expect(normalizeUsername("ACADIA\\100000000s")).toBeNull();

  await guess("100000000s");
  await guess("100000000");
  await guess("100000000t");
  expect(authenticate).toHaveBeenCalledTimes(2);
});

test("steady guessing never adds up to more than two without a quiet half hour", async () => {
  const sentAt: number[] = [];

  for (let minute = 0; minute < 24 * 60; minute += 5) {
    const before = authenticate.mock.calls.length;

    // oxlint-disable-next-line no-await-in-loop
    await guess("100000000s");

    if (authenticate.mock.calls.length > before) {
      sentAt.push(minute);
    }

    later(5);
  }

  // Acadia counts failures until it has seen none for a while. Replay that.
  let count = 0;
  let last = Number.NEGATIVE_INFINITY;

  for (const minute of sentAt) {
    count = minute - last >= 30 ? 1 : count + 1;
    last = minute;
    expect(count).toBeLessThanOrEqual(2);
  }

  expect(sentAt.length).toBeGreaterThan(2);
});

test("guessing over many usernames is limited per address and overall", async () => {
  const spray = async (address: string, first: number) =>
    await Promise.all(
      Array.from(
        { length: 100 },
        async (_, index) =>
          await guess(`${100_000_000 + first + index}s`, address)
      )
    );

  await spray("192.0.2.1", 0);
  expect(authenticate).toHaveBeenCalledTimes(20);

  await spray("192.0.2.2", 100);
  await spray("192.0.2.3", 200);
  await spray("192.0.2.4", 300);
  expect(authenticate).toHaveBeenCalledTimes(60);
  expect(await guess("200000000s", "192.0.2.5")).toMatchObject({
    status: "busy",
  });

  later(15);
  expect(await guess("200000000s", "192.0.2.5")).toMatchObject({
    status: "rejected",
  });
});
