/* oxlint-disable promise/valid-params -- Zod's catch() takes a schema and a fallback; no promise is involved. */
// Part of the student layout route, so keep this on zod/mini to avoid pulling
// full Zod into every page's initial load.
import { z } from "zod/mini";

export type DetailTarget =
  | { readonly code: string; readonly kind: "course" }
  | { readonly id: string; readonly kind: "professor" };

/** Display cap for an unknown course code in headings and titles. */
export const MAX_DETAIL_CODE = 20;
const MAX_DETAIL_VALUE = 80;

const LEGACY_COURSE = /^\/courses\/(?<code>[^/?#]+)$/u;
const LEGACY_PROFESSOR = /^\/professors\/(?<id>[^/?#]+)$/u;

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return null;
  }
}

/** Reads `course:COMP-1123` or `professor:<id>` from the `detail` parameter. */
export function parseDetailParam(
  value: string | undefined
): DetailTarget | null {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.startsWith("course:")) {
    const code = trimmed.slice("course:".length).trim();

    return code.length > 0 && code.length <= MAX_DETAIL_VALUE
      ? { code, kind: "course" }
      : null;
  }

  if (trimmed.startsWith("professor:")) {
    const id = trimmed.slice("professor:".length).trim();

    return id.length > 0 && id.length <= MAX_DETAIL_VALUE
      ? { id, kind: "professor" }
      : null;
  }

  return null;
}

export function formatDetailParam(target: DetailTarget): string {
  return target.kind === "course"
    ? `course:${target.code}`
    : `professor:${target.id}`;
}

export function detailTargetKey(target: DetailTarget | null): string | null {
  return target === null ? null : formatDetailParam(target);
}

/**
 * Recognises legacy `/courses/<code>` and `/professors/<id>` paths (such as
 * saved seat-alert links) so clicking them opens the drawer in place.
 */
export function parseLegacyDetailHref(href: string): DetailTarget | null {
  const path = href.split(/[?#]/u, 1)[0] ?? "";
  const course = LEGACY_COURSE.exec(path)?.groups?.code;

  if (course !== undefined) {
    const code = decodeSegment(course);

    return code !== null && code.length > 0 && code.length <= MAX_DETAIL_VALUE
      ? { code, kind: "course" }
      : null;
  }

  const professor = LEGACY_PROFESSOR.exec(path)?.groups?.id;

  if (professor !== undefined) {
    const id = decodeSegment(professor);

    return id !== null && id.length > 0 && id.length <= MAX_DETAIL_VALUE
      ? { id, kind: "professor" }
      : null;
  }

  return null;
}

export const DetailSearchSchema = z.object({
  detail: z.catch(
    z.optional(
      z.pipe(
        z.string(),
        z.transform((value) => {
          const target = parseDetailParam(value);

          return target === null ? undefined : formatDetailParam(target);
        })
      )
    ),
    undefined
  ),
});

export type DetailSearch = z.infer<typeof DetailSearchSchema>;

/** Lets a shared drawer link set the SSR document title over the page under it. */
export function pageTitle(
  matches: readonly { readonly loaderData?: unknown }[],
  fallback: string
): string {
  for (const match of matches) {
    const data = match.loaderData;

    if (
      typeof data === "object" &&
      data !== null &&
      "detailTitle" in data &&
      typeof data.detailTitle === "string"
    ) {
      return `${data.detailTitle} · Acadia One`;
    }
  }

  return fallback;
}
