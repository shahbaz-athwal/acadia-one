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
import type { IssuedVisitor, Visitor } from "./profiles";

const COOKIE_NAME = "acadia_one_session";
const DAY_SECONDS = 24 * 60 * 60;

export interface VisitorCookieOptions {
  readonly httpOnly: true;
  readonly maxAge?: number;
  readonly path: "/";
  readonly sameSite: "lax";
  readonly secure: boolean;
}

export interface CookieStore {
  readonly delete: (name: string, options: { readonly path: "/" }) => void;
  readonly get: (name: string) => string | undefined;
  readonly set: (
    name: string,
    value: string,
    options: VisitorCookieOptions
  ) => void;
}

const defaultCookies: CookieStore = {
  delete: deleteCookie,
  get: getCookie,
  set: setCookie,
};

export function visitorCookieOptions(
  visitor: Pick<IssuedVisitor, "isPersistent">,
  isProduction: boolean = process.env.NODE_ENV === "production"
): VisitorCookieOptions {
  return {
    httpOnly: true,
    ...(visitor.isPersistent ? { maxAge: SESSION_DAYS * DAY_SECONDS } : {}),
    path: "/",
    sameSite: "lax",
    secure: isProduction,
  };
}

export function writeVisitorCookie(
  visitor: Pick<IssuedVisitor, "isPersistent" | "token">,
  cookies: Pick<CookieStore, "set"> = defaultCookies
) {
  cookies.set(COOKIE_NAME, visitor.token, visitorCookieOptions(visitor));
}

export function clearVisitorCookie(
  cookies: Pick<CookieStore, "delete"> = defaultCookies
) {
  cookies.delete(COOKIE_NAME, { path: "/" });
}

/** For reads. Never creates a row, so crawlers do not fill the database. */
export function getVisitor(
  database: Database,
  cookies: Pick<CookieStore, "get"> = defaultCookies,
  now: Date = new Date()
): Visitor | null {
  const token = cookies.get(COOKIE_NAME);

  return token === undefined || token === ""
    ? null
    : findVisitor(database, token, now);
}

/** For the first write, which is when an anonymous profile becomes worth having. */
export function requireVisitor(
  database: Database,
  cookies: Pick<CookieStore, "get" | "set"> = defaultCookies,
  now: Date = new Date()
): Visitor {
  const existing = getVisitor(database, cookies, now);

  if (existing) {
    return existing;
  }

  const visitor = createAnonymousVisitor(database, now);

  writeVisitorCookie(visitor, cookies);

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
