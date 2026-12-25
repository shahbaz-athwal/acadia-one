/* oxlint-disable promise/prefer-await-to-then -- Zod's catch() sets a fallback; no promise is involved. */
import { z } from "zod";

import { SEARCH_LIMITS } from "@/features/catalog/api/catalog";
import type { CourseSearchInput } from "@/features/catalog/api/catalog";

const { items: MAX_ITEMS, value: MAX_VALUE } = SEARCH_LIMITS;

/** A malformed value in a shared link is ignored, not an error page. */
const UNSET = undefined;

/** The router hands every value over as a string, with lists comma-joined. */
const list = z
  .union([z.string(), z.number(), z.array(z.union([z.string(), z.number()]))])
  .transform((value) =>
    (Array.isArray(value)
      ? value.map(String)
      : String(value).split(",", MAX_ITEMS)
    )
      .map((item) => item.trim())
      .filter((item) => item !== "" && item.length <= MAX_VALUE)
      .slice(0, MAX_ITEMS)
  );
const strings = list
  .transform((items) => (items.length > 0 ? items : undefined))
  .optional()
  .catch(UNSET);
const numbers = list
  .transform((items) => {
    const parsed = items.map(Number).filter(Number.isInteger);

    return parsed.length > 0 ? parsed : undefined;
  })
  .optional()
  .catch(UNSET);
/** Blank means not set. As a number it would be 0, which is midnight. */
const minutes = z
  .union([z.number(), z.string().trim().min(1).transform(Number)])
  .pipe(
    z
      .int()
      .min(0)
      .max(24 * 60)
  )
  .optional()
  .catch(UNSET);
const text = (maximum: number) =>
  z.coerce.string().min(1).max(maximum).optional().catch(UNSET);

export const CourseSearchSchema = z.object({
  days: numbers,
  dept: strings,
  from: minutes,
  level: numbers,
  open: z
    .union([z.boolean(), z.string().transform((value) => value === "true")])
    .transform((value) => value || undefined)
    .optional()
    .catch(UNSET),
  page: z.coerce.number().int().min(2).optional().catch(UNSET),
  prof: text(MAX_VALUE),
  q: text(SEARCH_LIMITS.query),
  sort: z.literal("rating").optional().catch(UNSET),
  term: text(MAX_VALUE),
  to: minutes,
});

export type CourseSearch = z.infer<typeof CourseSearchSchema>;

export function toSearchInput(
  search: CourseSearch,
  term: string
): CourseSearchInput {
  return {
    days: search.days ?? [],
    departments: search.dept ?? [],
    endsBefore: search.to ?? null,
    levels: search.level ?? [],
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
    search.from,
    search.level,
    search.open,
    search.prof,
    search.to,
  ].filter((value) => value !== undefined).length;
}
