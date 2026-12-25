/* oxlint-disable promise/valid-params -- Zod's catch() takes a schema and a fallback; no promise is involved. */
// The router reads links before anything else runs, so this is part of what
// every page loads first. The small Zod keeps 60 KB out of it.
import { z } from "zod/mini";

import type { SectionId } from "@/db/schema";
import { SEARCH_LIMITS } from "@/features/catalog/api/catalog";
import type { CourseSearchInput } from "@/features/catalog/api/catalog";

const { items: MAX_ITEMS, value: MAX_VALUE } = SEARCH_LIMITS;
const DAY_MINUTES = 24 * 60;

/** A malformed value in a shared link is ignored, not an error page. */
const orUnset = <Schema extends z.core.$ZodType>(schema: Schema) =>
  z.catch(z.optional(schema), undefined);

/** The router hands every value over as a string, with lists comma-joined. */
const toList = (value: string | number | (string | number)[]) =>
  (Array.isArray(value)
    ? value.map(String)
    : String(value).split(",", MAX_ITEMS)
  )
    .map((item) => item.trim())
    .filter((item) => item !== "" && item.length <= MAX_VALUE)
    .slice(0, MAX_ITEMS);
const list = z.union([
  z.string(),
  z.number(),
  z.array(z.union([z.string(), z.number()])),
]);
const strings = orUnset(
  z.pipe(
    list,
    z.transform((value) => {
      const items = toList(value);

      return items.length > 0 ? items : undefined;
    })
  )
);
const numbers = orUnset(
  z.pipe(
    list,
    z.transform((value) => {
      const items = toList(value).map(Number).filter(Number.isInteger);

      return items.length > 0 ? items : undefined;
    })
  )
);
/** Blank means not set. As a number it would be 0, which is midnight. */
const minutes = orUnset(
  z.pipe(
    z.union([
      z.number(),
      z.pipe(z.string().check(z.trim(), z.minLength(1)), z.transform(Number)),
    ]),
    z.int().check(z.minimum(0), z.maximum(DAY_MINUTES))
  )
);
const text = (maximum: number) =>
  orUnset(
    z.coerce.string().check(z.trim(), z.minLength(1), z.maxLength(maximum))
  );
const flag = orUnset(
  z.pipe(
    z.union([z.boolean(), z.string()]),
    z.transform((value) => value === true || value === "true" || undefined)
  )
);

export const CourseSearchSchema = z.object({
  days: numbers,
  dept: strings,
  /** Leaves out what overlaps the schedule that is open. */
  fits: flag,
  from: minutes,
  level: numbers,
  /** Only courses without prerequisites. */
  noreq: flag,
  open: flag,
  page: orUnset(z.coerce.number().check(z.int(), z.minimum(2))),
  prof: text(MAX_VALUE),
  q: text(SEARCH_LIMITS.query),
  sort: orUnset(z.enum(["rating", "difficulty"])),
  term: text(MAX_VALUE),
  to: minutes,
});

export type CourseSearch = z.infer<typeof CourseSearchSchema>;

export function toSearchInput(
  search: CourseSearch,
  term: string,
  /** The sections in the open schedule, for `fits`. */
  scheduled: readonly SectionId[] = []
): CourseSearchInput {
  return {
    days: search.days ?? [],
    departments: search.dept ?? [],
    endsBefore: search.to ?? null,
    fitsAround: search.fits === true ? [...scheduled] : [],
    levels: search.level ?? [],
    noPrerequisites: search.noreq ?? false,
    openOnly: search.open ?? false,
    page: search.page ?? 1,
    professorId: search.prof ?? null,
    query: search.q ?? "",
    sort: search.sort ?? "relevance",
    startsAfter: search.from ?? null,
    term: term === "all" ? null : term,
  };
}

export function countFilters(search: CourseSearch) {
  return [
    search.days,
    search.dept,
    search.fits,
    // One pair of fields, so one filter.
    search.from ?? search.to,
    search.level,
    search.noreq,
    search.open,
    search.prof,
  ].filter((value) => value !== undefined).length;
}
