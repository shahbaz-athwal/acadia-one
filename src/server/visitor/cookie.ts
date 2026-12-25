import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestIP,
  setCookie,
} from "@tanstack/react-start/server";

import type { Database } from "@/db";

import { createAnonymousVisitor, findVisitor, SESSION_DAYS } from "./profiles";
import type { Visitor } from "./profiles";

const COOKIE_NAME = "acadia_one_session";
const DAY_SECONDS = 24 * 60 * 60;

export function writeVisitorCookie(visitor: Visitor) {
  setCookie(COOKIE_NAME, visitor.token, {
    httpOnly: true,
    maxAge: SESSION_DAYS * DAY_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

export function clearVisitorCookie() {
  deleteCookie(COOKIE_NAME, { path: "/" });
}

/** For reads. Never creates a row, so crawlers do not fill the database. */
export function getVisitor(database: Database): Visitor | null {
  const token = getCookie(COOKIE_NAME);

  return token === undefined || token === ""
    ? null
    : findVisitor(database, token);
}

/** For the first write, which is when an anonymous profile becomes worth having. */
export function requireVisitor(database: Database): Visitor {
  const existing = getVisitor(database);

  if (existing) {
    return existing;
  }

  const visitor = createAnonymousVisitor(database);

  writeVisitorCookie(visitor);

  return visitor;
}

/**
 * Where the request came from, for limits only; it is never stored or logged.
 * The last entry is the one our own proxy added. Anything before it is whatever
 * the browser claimed.
 */
export function getVisitorAddress(): string | null {
  const forwarded =
    getRequestHeader("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";

  return forwarded === "" ? (getRequestIP() ?? null) : forwarded;
}
