import {
  deleteCookie,
  getCookie,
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
