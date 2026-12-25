import type { ProfessorId } from "@/db/schema";
import type { CourseSummary, SectionView } from "@/features/catalog/types";
import { isFull } from "@/features/schedule/rules";

import type { CatalogIndex } from "./index-data";

export const PAGE_SIZE = 25;

export interface CourseFilters {
  readonly query: string;
  readonly term: string | null;
  readonly departments: readonly string[];
  readonly levels: readonly number[];
  /** Keep sections that meet only on these days. */
  readonly days: readonly number[];
  readonly startsAfter: number | null;
  readonly endsBefore: number | null;
  readonly professorId: ProfessorId | null;
  readonly openOnly: boolean;
  readonly sort: "relevance" | "rating";
  readonly page: number;
}

const PRIOR_REVIEWS = 5;
const PRIOR_QUALITY = 3.5;
export const SCORE = {
  code: 100,
  codePrefix: 80,
  codePart: 60,
  titleStart: 50,
  title: 40,
  professor: 30,
  description: 10,
} as const;

/** `comp 1113`, `COMP1113` and `comp-1113` are all the same search. */
function normalize(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/\p{Diacritic}/gu, "");
}

function compactCode(value: string) {
  return normalize(value).replaceAll(/[\s-]/gu, "");
}

/** `sections` are the ones that count, so a filter also applies to names. */
export function scoreCourse(
  course: CourseSummary,
  query: string,
  sections: readonly SectionView[] = course.sections
): number {
  const wanted = normalize(query).trim();

  if (wanted === "") {
    return 1;
  }

  const words = wanted.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  // Only punctuation. Nothing below would rule anything out.
  if (words.length === 0) {
    return 0;
  }

  const code = compactCode(course.code);
  const compact = compactCode(wanted);

  if (code === compact) {
    return SCORE.code;
  }

  if (code.startsWith(compact)) {
    return SCORE.codePrefix;
  }

  if (/^\d{3,}/u.test(compact) && code.includes(compact)) {
    return SCORE.codePart;
  }

  const title = normalize(course.title);

  if (title.startsWith(wanted)) {
    return SCORE.titleStart;
  }

  // Words match from their start, so `art` finds "arts" but not "Descartes".
  const matchesAll = (text: string) => {
    const tokens = text.split(/[^\p{L}\p{N}]+/u);

    return words.every((word) =>
      tokens.some((token) => token.startsWith(word))
    );
  };

  if (matchesAll(title)) {
    return SCORE.title;
  }

  if (
    sections.some(({ professors }) =>
      professors.some(({ name }) => matchesAll(normalize(name)))
    )
  ) {
    return SCORE.professor;
  }

  return matchesAll(`${title} ${normalize(course.description ?? "")}`)
    ? SCORE.description
    : 0;
}

function sectionMatches(section: SectionView, filters: CourseFilters) {
  if (filters.term !== null && section.termCode !== filters.term) {
    return false;
  }

  if (
    filters.professorId !== null &&
    !section.professors.some(({ id }) => id === filters.professorId)
  ) {
    return false;
  }

  if (filters.openOnly && isFull(section)) {
    return false;
  }

  const filtersByTime =
    filters.days.length > 0 ||
    filters.startsAfter !== null ||
    filters.endsBefore !== null;

  if (!filtersByTime) {
    return true;
  }

  const scheduled = section.meetings.filter(
    ({ days, start }) => start !== null && days.length > 0
  );

  return (
    scheduled.length > 0 &&
    scheduled.every(
      ({ days, end, start }) =>
        (filters.days.length === 0 ||
          days.every((day) => filters.days.includes(day))) &&
        (filters.startsAfter === null || (start ?? 0) >= filters.startsAfter) &&
        (filters.endsBefore === null ||
          (end !== null && end <= filters.endsBefore))
    )
  );
}

/** Pulls thinly reviewed courses toward average, so one 5.0 is not the top. */
function ratingRank({ rating: { count, quality } }: CourseSummary) {
  return quality === null
    ? 0
    : (count * quality + PRIOR_REVIEWS * PRIOR_QUALITY) /
        (count + PRIOR_REVIEWS);
}

export function searchCourses(catalog: CatalogIndex, filters: CourseFilters) {
  // With no section filter, courses that are not running still show up.
  const needsSection =
    filters.term !== null ||
    filters.professorId !== null ||
    filters.openOnly ||
    filters.days.length > 0 ||
    filters.startsAfter !== null ||
    filters.endsBefore !== null;
  const matches: { course: CourseSummary; score: number }[] = [];

  for (const course of catalog.courses) {
    if (
      (filters.departments.length > 0 &&
        !filters.departments.includes(course.departmentPrefix)) ||
      (filters.levels.length > 0 && !filters.levels.includes(course.level))
    ) {
      continue;
    }

    const sections = course.sections.filter((section) =>
      sectionMatches(section, filters)
    );

    if (needsSection && sections.length === 0) {
      continue;
    }

    const score = scoreCourse(course, filters.query, sections);

    if (score === 0) {
      continue;
    }

    matches.push({ course: { ...course, sections }, score });
  }

  // The catalog is already in code order and sorting is stable. Labs come after
  // the courses they belong to, since nobody picks a lab first.
  matches.sort(
    (left, right) =>
      (filters.sort === "rating"
        ? ratingRank(right.course) - ratingRank(left.course)
        : right.score - left.score) ||
      Number(left.course.isLab) - Number(right.course.isLab)
  );

  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page), pageCount);

  return {
    courses: matches
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map(({ course }) => course),
    page,
    pageCount,
    total: matches.length,
  };
}
