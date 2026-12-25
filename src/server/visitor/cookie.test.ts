import { expect, test } from "bun:test";

import { eq } from "drizzle-orm";

import { visitorSessions } from "@/db/schema";

import { createDatabaseFixture } from "../../../test/fixtures";
import {
  clearVisitorCookie,
  getVisitor,
  requireVisitor,
  visitorCookieOptions,
  writeVisitorCookie,
} from "./cookie";
import type { CookieStore, VisitorCookieOptions } from "./cookie";
import {
  createAnonymousVisitor,
  SESSION_DAYS,
  shortenVisitorSession,
  signInVisitor,
} from "./profiles";

const DAY_SECONDS = 24 * 60 * 60;
const DAY_MS = DAY_SECONDS * 1000;

function createMemoryCookies() {
  let current: string | undefined;
  const writes: {
    readonly name: string;
    readonly options: VisitorCookieOptions;
    readonly value: string;
  }[] = [];
  const deletes: { readonly name: string; readonly path: string }[] = [];

  const store: CookieStore = {
    delete: (name, options) => {
      deletes.push({ name, path: options.path });
      current = undefined;
    },
    get: () => current,
    set: (name, value, options) => {
      writes.push({ name, options, value });
      current = value;
    },
  };

  return { deletes, store, writes };
}

test("short sign-in writes a session cookie with no maxAge or expires", () => {
  const database = createDatabaseFixture();
  const now = new Date("2027-01-01T12:00:00Z");
  const cookies = createMemoryCookies();
  const signedIn = signInVisitor(database, {
    current: null,
    displayName: "Sam",
    key: "student",
    now,
    remember: false,
  });

  writeVisitorCookie(signedIn, cookies.store);

  expect(cookies.writes).toHaveLength(1);
  const options = cookies.writes[0]?.options;

  expect(options).toBeDefined();
  expect(options?.maxAge).toBeUndefined();
  expect("maxAge" in (options ?? {})).toBe(false);
  expect("expires" in (options ?? {})).toBe(false);
  expect(visitorCookieOptions(signedIn, true)).toEqual({
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: true,
  });
});

test("remembered sign-in and anonymous sessions write a 180-day cookie", () => {
  const database = createDatabaseFixture();
  const now = new Date("2027-01-01T12:00:00Z");
  const cookies = createMemoryCookies();
  const anonymous = createAnonymousVisitor(database, now);
  const remembered = signInVisitor(database, {
    current: anonymous,
    displayName: "Sam",
    key: "student",
    now,
    remember: true,
  });

  writeVisitorCookie(anonymous, cookies.store);
  writeVisitorCookie(remembered, cookies.store);

  expect(cookies.writes[0]?.options.maxAge).toBe(SESSION_DAYS * DAY_SECONDS);
  expect(cookies.writes[1]?.options.maxAge).toBe(SESSION_DAYS * DAY_SECONDS);
});

test("switching sign-in choices and forgetting the password updates the cookie kind", () => {
  const database = createDatabaseFixture();
  const now = new Date("2027-01-01T12:00:00Z");
  const cookies = createMemoryCookies();

  const remembered = signInVisitor(database, {
    current: null,
    displayName: "Sam",
    key: "student",
    now,
    remember: true,
  });

  writeVisitorCookie(remembered, cookies.store);
  expect(cookies.writes.at(-1)?.options.maxAge).toBe(
    SESSION_DAYS * DAY_SECONDS
  );

  // Signing in again without the tick downgrades to a session cookie.
  const short = signInVisitor(database, {
    current: remembered,
    displayName: "Sam",
    key: "student",
    now,
    remember: false,
  });

  writeVisitorCookie(short, cookies.store);
  expect(cookies.writes.at(-1)?.options.maxAge).toBeUndefined();

  // Signing in again with the tick upgrades back to 180 days.
  const rememberedAgain = signInVisitor(database, {
    current: short,
    displayName: "Sam",
    key: "student",
    now,
    remember: true,
  });

  writeVisitorCookie(rememberedAgain, cookies.store);
  expect(cookies.writes.at(-1)?.options.maxAge).toBe(
    SESSION_DAYS * DAY_SECONDS
  );

  // Forgetting the password turns the cookie back into a session cookie.
  const shortened = shortenVisitorSession(database, rememberedAgain, now);

  expect(shortened).not.toBeNull();

  if (shortened) {
    writeVisitorCookie(shortened, cookies.store);
  }

  expect(cookies.writes.at(-1)?.options.maxAge).toBeUndefined();

  clearVisitorCookie(cookies.store);
  expect(cookies.deletes).toHaveLength(1);
});

test("a later unrelated write does not turn a short cookie into a long one", () => {
  const database = createDatabaseFixture();
  const start = new Date("2027-01-01T12:00:00Z");
  const cookies = createMemoryCookies();
  const short = signInVisitor(database, {
    current: null,
    displayName: "Sam",
    key: "student",
    now: start,
    remember: false,
  });

  writeVisitorCookie(short, cookies.store);
  expect(cookies.writes).toHaveLength(1);

  const anHourLater = new Date(start.getTime() + 60 * 60 * 1000);
  const resolved = requireVisitor(database, cookies.store, anHourLater);

  expect(resolved.profileId).toBe(short.profileId);
  expect(resolved.token).toBe(short.token);
  // No second Set-Cookie was sent, and server expiry did not move.
  expect(cookies.writes).toHaveLength(1);
  expect(
    database
      .select({ expiresAt: visitorSessions.expiresAt })
      .from(visitorSessions)
      .where(eq(visitorSessions.tokenHash, short.tokenHash))
      .get()?.expiresAt
  ).toEqual(new Date(start.getTime() + DAY_MS));

  // After 24 hours, the short session is refused and a write starts a fresh anonymous one.
  const afterExpiry = new Date(start.getTime() + DAY_MS);

  expect(getVisitor(database, cookies.store, afterExpiry)).toBeNull();

  const anonymous = requireVisitor(database, cookies.store, afterExpiry);

  expect(anonymous.isSignedIn).toBe(false);
  expect(anonymous.profileId).not.toBe(short.profileId);
  expect(cookies.writes).toHaveLength(2);
  expect(cookies.writes[1]?.options.maxAge).toBe(SESSION_DAYS * DAY_SECONDS);
});
