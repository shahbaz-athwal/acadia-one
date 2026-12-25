import type { filterOptionsQuery } from "@/features/catalog/api/catalog";
import type { CourseSearch } from "@/features/catalog/search-params";
import { formatDays, formatTime } from "@/lib/format";

type FilterOptions = Awaited<
  ReturnType<NonNullable<ReturnType<typeof filterOptionsQuery>["queryFn"]>>
>;

/** Each active filter in a few words, and what taking it off changes. */
export function describeFilters(
  search: CourseSearch,
  options: FilterOptions
): { readonly label: string; readonly off: Partial<CourseSearch> }[] {
  const { days, dept, fits, from, level, noreq, open, prof, to } = search;
  const labels: { label: string; off: Partial<CourseSearch> }[] = [];

  if (dept) {
    labels.push({
      label: dept
        .map(
          (code) =>
            options.departments.find(({ prefix }) => prefix === code)?.name ??
            code
        )
        .join(", "),
      off: { dept: undefined },
    });
  }

  if (prof !== undefined) {
    labels.push({
      label:
        options.professors.find(({ id }) => id === prof)?.name ?? "Instructor",
      off: { prof: undefined },
    });
  }

  if (level) {
    labels.push({
      label: `Year ${level.map((year) => (year === 5 ? "5+" : year)).join(", ")}`,
      off: { level: undefined },
    });
  }

  if (days) {
    labels.push({
      label: `Only ${formatDays(days)}`,
      off: { days: undefined },
    });
  }

  if (from !== undefined || to !== undefined) {
    const range = [
      from === undefined ? "" : `from ${formatTime(from)}`,
      to === undefined ? "" : `until ${formatTime(to)}`,
    ]
      .filter(Boolean)
      .join(" ");

    labels.push({
      label: range.charAt(0).toUpperCase() + range.slice(1),
      off: { from: undefined, to: undefined },
    });
  }

  if (fits) {
    labels.push({ label: "Fits my schedule", off: { fits: undefined } });
  }

  if (noreq) {
    labels.push({ label: "No prerequisites", off: { noreq: undefined } });
  }

  if (open) {
    labels.push({ label: "Not full", off: { open: undefined } });
  }

  return labels;
}
