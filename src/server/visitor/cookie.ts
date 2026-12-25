import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestIP,
  setCookie,
} from "@tanstack/react-start/server";

import type { Database } from "@/db";
import { nonBlank } from "@/lib/text";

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
 *
 * A browser can write anything in `X-Forwarded-For`, and each proxy adds one
 * entry at the end. So it is only read when `TRUSTED_PROXIES` says how many
 * proxies of ours are in front, and only the entry the first of them added.
 */
export function getVisitorAddress(): string | null {
  const proxies = Number(process.env.TRUSTED_PROXIES ?? "");
  const forwarded =
    Number.isInteger(proxies) && proxies > 0
      ? getRequestHeader("x-forwarded-for")?.split(",").at(-proxies)?.trim()
      : undefined;

  return nonBlank(forwarded) ?? getRequestIP() ?? null;
}
