import type { ProfessorId, SectionId } from "@/db/schema";
import type {
  CourseListItem,
  CourseSummary,
  InstructorChoice,
  SectionView,
} from "@/features/catalog/types";
import { isFull, sectionsOverlap } from "@/features/schedule/rules";
import { hasEnded } from "@/lib/format";

import { hasPrerequisites } from "./index-data";
import type { CatalogIndex } from "./index-data";
import {
  countTypos,
  isNickname,
  isNumber,
  normalize,
  toQueryTerms,
  toWords,
} from "./words";
import type { QueryTerm } from "./words";

export const PAGE_SIZE = 25;

export interface CourseFilters {
  readonly query: string;
  readonly term: string | null;
  readonly departments: readonly string[];
  /** 5 also stands for everything above it, the graduate courses. */
  readonly levels: readonly number[];
  /** Keep sections that meet only on these days. */
  readonly days: readonly number[];
  readonly startsAfter: number | null;
  readonly endsBefore: number | null;
  readonly professorId: ProfessorId | null;
  readonly openOnly: boolean;
  readonly noPrerequisites: boolean;
  /** Keep sections that do not overlap these. */
  readonly fitsAround: readonly SectionId[];
  readonly sort: "relevance" | "rating" | "difficulty";
  readonly page: number;
}

const GRADUATE_LEVEL = 5;
const PRIOR_REVIEWS = 5;
const PRIOR_QUALITY = 3.5;
const PRIOR_DIFFICULTY = 3;
const MAX_PEOPLE = 4;
const MAX_SUBJECTS = 3;

/** What one typed word is worth, by where it was found. */
const WORTH = {
  prefix: 12,
  number: 12,
  title: 10,
  subject: 9,
  titleStart: 8,
  professor: 8,
  subjectStart: 7,
  professorStart: 6,
  /** "psychology" is in the title and is the subject too. */
  titleAndSubject: 3,
  text: 3,
  textStart: 2,
} as const;
/** Above anything a word can be worth: the course that was asked for. */
const EXACT_CODE = 100;
/** `calc` says as much as "calculus". `art` could be the start of anything. */
const TELLING_START = 4;
/** Three digits can only be a course number, never part of a title. */
const COURSE_NUMBER_DIGITS = 3;

interface CourseWords {
  readonly number: string;
  readonly prefix: string;
  readonly subject: readonly string[];
  readonly text: readonly string[];
  readonly title: readonly string[];
}

interface SearchIndex {
  readonly byCourse: ReadonlyMap<string, CourseWords>;
  /** Typed words and what `correct` made of them, as typing repeats them. */
  readonly corrections: Map<string, string>;
  /** Every word that can be found, to tell a typo from a rare word. */
  readonly known: readonly string[];
  readonly prefixes: ReadonlySet<string>;
  /** Words of titles, subjects and names, and how many places use each. */
  readonly telling: ReadonlyMap<string, number>;
}

const indexes = new WeakMap<CatalogIndex, SearchIndex>();
const nameWords = new Map<string, readonly string[]>();

function wordsOfName(name: string) {
  const words = nameWords.get(name) ?? toWords(name);

  nameWords.set(name, words);

  return words;
}

function getSearchIndex(catalog: CatalogIndex): SearchIndex {
  const existing = indexes.get(catalog);

  if (existing) {
    return existing;
  }

  const subjects = new Map(
    catalog.departments.map(({ name, prefix }) => [prefix, toWords(name)])
  );
  const telling = new Map<string, number>();
  const known = new Set<string>();
  const byCourse = new Map<string, CourseWords>();
  const count = (words: readonly string[]) => {
    for (const word of words) {
      telling.set(word, (telling.get(word) ?? 0) + 1);
      known.add(word);
    }
  };

  for (const course of catalog.courses) {
    const [prefix = "", number = ""] = normalize(course.code).split("-");
    const words = {
      number,
      prefix,
      subject: subjects.get(course.departmentPrefix) ?? [],
      text: [...new Set(toWords(course.description ?? ""))],
      title: toWords(course.title),
    };

    count([prefix, ...words.subject, ...words.title]);

    for (const word of words.text) {
      known.add(word);
    }

    byCourse.set(course.code, words);
  }

  for (const name of catalog.professorNames.values()) {
    count(wordsOfName(name));
  }

  const index = {
    byCourse,
    corrections: new Map<string, string>(),
    known: [...known],
    prefixes: new Set(
      catalog.departments.map(({ prefix }) => normalize(prefix))
    ),
    telling,
  };

  indexes.set(catalog, index);

  return index;
}

const MIN_CORRECTABLE = 4;
/** Long enough that the start of a word is not a coincidence. */
const MIN_CORRECTABLE_START = 6;
const LONG_WORD = 8;
/**
 * Nobody searches for a course with more words than this. Each one is checked
 * against the whole catalog, so later words are left out to keep a long query
 * from keeping the server busy.
 */
const MAX_QUERY_WORDS = 8;
const MAX_REMEMBERED_CORRECTIONS = 5000;

/** The likeliest word somebody meant, when nothing contains what they typed. */
function findCorrection(index: SearchIndex, typed: string) {
  if (
    typed.length < MIN_CORRECTABLE ||
    isNumber(typed) ||
    isNickname(typed) ||
    index.known.some((word) => word.startsWith(typed))
  ) {
    return typed;
  }

  const allowed = typed.length >= LONG_WORD ? 2 : 1;
  let best = { cost: Number.POSITIVE_INFINITY, word: typed };

  for (const [word, uses] of index.telling) {
    if (
      word.length < typed.length - allowed ||
      // Too long to be a short word with one mistake.
      (typed.length < MIN_CORRECTABLE_START &&
        word.length > typed.length + allowed) ||
      word.length < MIN_CORRECTABLE ||
      isNumber(word)
    ) {
      continue;
    }

    const typos = countTypos(typed, word);
    const fewest =
      typed.length < MIN_CORRECTABLE_START
        ? typos.whole
        : Math.min(typos.whole, typos.asStart + 0.5);

    if (fewest >= allowed + 1) {
      continue;
    }

    const cost =
      fewest +
      (word.startsWith(typed.charAt(0)) ? 0 : 0.5) -
      // Only decides between equally close words.
      Math.min(uses, 100) / 1000;

    if (cost < best.cost) {
      best = { cost, word };
    }
  }

  return best.word;
}

/** Typing sends the same words again with every letter, so answers are kept. */
function correct(index: SearchIndex, typed: string) {
  const remembered = index.corrections.get(typed);

  if (remembered !== undefined) {
    return remembered;
  }

  const word = findCorrection(index, typed);

  if (index.corrections.size >= MAX_REMEMBERED_CORRECTIONS) {
    index.corrections.clear();
  }

  index.corrections.set(typed, word);

  return word;
}

interface ParsedQuery {
  /** The query as it was understood, when typos were fixed. */
  readonly corrected: string | null;
  readonly isBlank: boolean;
  readonly terms: readonly QueryTerm[];
}

function parseQuery(index: SearchIndex, query: string): ParsedQuery {
  const typed = toWords(query).slice(0, MAX_QUERY_WORDS);
  const words = typed.map((word) => correct(index, word));
  const isCorrected = words.some((word, position) => word !== typed[position]);

  return {
    corrected: isCorrected ? words.join(" ") : null,
    isBlank: query.trim() === "",
    terms: toQueryTerms(words),
  };
}

/** Words match from their start, so `art` finds "arts" but not "Descartes". */
function worth(
  words: readonly string[],
  term: QueryTerm,
  whole: number,
  start: number
) {
  let best = 0;

  for (const word of words) {
    for (const typed of term) {
      if (word === typed) {
        return whole;
      }

      // The 1 in "Calculus 1" is not the start of "19th century".
      if (!isNumber(typed) && word.startsWith(typed)) {
        best = start;
      }
    }
  }

  return best;
}

function scoreWord(
  words: CourseWords,
  professors: readonly string[],
  term: QueryTerm
) {
  const [typed = ""] = term;

  if (typed === words.prefix) {
    return WORTH.prefix;
  }

  const isTelling = typed.length >= TELLING_START;
  const title = worth(
    words.title,
    term,
    WORTH.title,
    isTelling ? WORTH.title : WORTH.titleStart
  );
  const subject = worth(
    words.subject,
    term,
    WORTH.subject,
    isTelling ? WORTH.subject : WORTH.subjectStart
  );
  const professor = worth(
    professors,
    term,
    WORTH.professor,
    WORTH.professorStart
  );
  const best = Math.max(title, subject, professor);

  return best === 0
    ? worth(words.text, term, WORTH.text, WORTH.textStart)
    : best + (title > 0 && subject > 0 ? WORTH.titleAndSubject : 0);
}

/** `after` is the word before it: `comp 11` starts a code, `calc 2` doesn't. */
function scoreNumber(
  index: SearchIndex,
  words: CourseWords,
  term: QueryTerm,
  after: string
) {
  const [typed = ""] = term;
  const isCourseNumber = typed.length >= COURSE_NUMBER_DIGITS;
  const canBeThisCourse = index.prefixes.has(after)
    ? after === words.prefix
    : isCourseNumber;

  if (canBeThisCourse && words.number.startsWith(typed)) {
    return WORTH.number;
  }

  return (
    worth(words.title, term, WORTH.title, 0) ||
    (isCourseNumber ? 0 : worth(words.text, term, WORTH.text, 0))
  );
}

/**
 * Every word has to be found somewhere. The score is their average worth, so
 * three words are not better than one. Zero means no match.
 */
function scoreWords(
  index: SearchIndex,
  words: CourseWords,
  professors: readonly string[],
  terms: readonly QueryTerm[]
) {
  const [first, second] = terms.map(([typed = ""]) => typed);
  let after = "";
  let total = 0;

  if (terms.length === 2 && first === words.prefix && second === words.number) {
    return EXACT_CODE;
  }

  for (const term of terms) {
    const [typed = ""] = term;
    const found = isNumber(typed)
      ? scoreNumber(index, words, term, after)
      : scoreWord(words, professors, term);

    if (found === 0) {
      return 0;
    }

    total += found;
    after = typed;
  }

  return terms.length === 0 ? 0 : total / terms.length;
}

function isSectionWanted(section: SectionView, filters: CourseFilters) {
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

function isCourseWanted(course: CourseSummary, filters: CourseFilters) {
  return (
    (filters.departments.length === 0 ||
      filters.departments.includes(course.departmentPrefix)) &&
    (filters.levels.length === 0 ||
      filters.levels.includes(Math.min(course.level, GRADUATE_LEVEL))) &&
    !(filters.noPrerequisites && hasPrerequisites(course))
  );
}

/**
 * Pulls thinly reviewed courses toward average, so one 5.0 is not the top.
 * Higher is better, and courses nobody reviewed come last.
 */
function rankByReviews(
  { rating: { count, difficulty, quality } }: CourseSummary,
  sort: "rating" | "difficulty"
) {
  const value = sort === "rating" ? quality : difficulty;
  const prior = sort === "rating" ? PRIOR_QUALITY : PRIOR_DIFFICULTY;

  if (value === null) {
    return Number.NEGATIVE_INFINITY;
  }

  const average =
    (count * value + PRIOR_REVIEWS * prior) / (count + PRIOR_REVIEWS);

  return sort === "rating" ? average : -average;
}

const compareNumbers = (left: number, right: number) =>
  left === right ? 0 : right - left;

interface Match {
  readonly course: CourseSummary;
  readonly score: number;
  readonly sections: SectionView[];
}

function findMatches(
  catalog: CatalogIndex,
  query: ParsedQuery,
  filters: CourseFilters
): Match[] {
  const index = getSearchIndex(catalog);
  const taken = filters.fitsAround.flatMap(
    (id) => catalog.sectionsById.get(id) ?? []
  );
  // With no section filter, courses that are not running still show up.
  const needsSection =
    filters.term !== null ||
    filters.professorId !== null ||
    filters.openOnly ||
    filters.days.length > 0 ||
    filters.startsAfter !== null ||
    filters.endsBefore !== null ||
    taken.length > 0;
  // One that is already in the schedule stays, so it can be taken out again.
  const fits = (section: SectionView) =>
    taken.every(
      (other) =>
        other.id === section.id ||
        other.termCode !== section.termCode ||
        !sectionsOverlap(other, section)
    );

  return catalog.courses.flatMap((course) => {
    if (!isCourseWanted(course, filters)) {
      return [];
    }

    const sections = course.sections.filter(
      (section) => isSectionWanted(section, filters) && fits(section)
    );

    if (needsSection && sections.length === 0) {
      return [];
    }

    const words = index.byCourse.get(course.code);
    const score = words
      ? scoreWords(
          index,
          words,
          // Only who teaches a section that passed, so filters apply to names.
          sections.flatMap(({ professors }) =>
            professors.flatMap(({ name }) => wordsOfName(name))
          ),
          query.terms
        )
      : 0;

    return query.isBlank || score > 0 ? [{ course, score, sections }] : [];
  });
}

/** Instructors whose name has every word. Those teaching now come first. */
function findPeople(
  catalog: CatalogIndex,
  terms: readonly QueryTerm[]
): InstructorChoice[] {
  if (terms.length === 0 || terms.some(([word = ""]) => word.length < 2)) {
    return [];
  }

  return [...catalog.professorNames]
    .flatMap(([id, name]) => {
      const words = wordsOfName(name);

      if (!terms.every((term) => worth(words, term, 1, 1) > 0)) {
        return [];
      }

      const isSurname = terms.some(([typed]) => typed === words.at(-1));

      return [
        {
          id,
          name,
          rank: (isSurname ? 2 : 0) + (catalog.teachingIds.has(id) ? 1 : 0),
        },
      ];
    })
    .toSorted((left, right) => right.rank - left.rank)
    .slice(0, MAX_PEOPLE)
    .map(({ id, name }) => ({ id, name }));
}

/** "psychology" is a subject before it is a word in a title. */
function findSubjects(catalog: CatalogIndex, query: readonly QueryTerm[]) {
  // For `engl 1406`, a course that no longer exists, English still helps.
  const terms = query.filter(([typed = ""]) => !isNumber(typed));

  if (terms.length === 0) {
    return [];
  }

  const matches = catalog.departments
    .map(({ name, prefix }) => {
      const words = [normalize(prefix), ...toWords(name)];

      return {
        name,
        prefix,
        score: Math.min(...terms.map((term) => worth(words, term, 2, 1))),
      };
    })
    .filter(({ score }) => score > 0)
    .toSorted((left, right) => right.score - left.score);

  return (
    matches
      // `comp` is Computer Science, so Comparative Religion only distracts.
      .filter(({ score }) => score === matches[0]?.score)
      .slice(0, MAX_SUBJECTS)
      .map(({ name, prefix }) => ({ name, prefix }))
  );
}

const NO_FILTERS = {
  days: [],
  departments: [],
  endsBefore: null,
  fitsAround: [],
  levels: [],
  noPrerequisites: false,
  openOnly: false,
  professorId: null,
  startsAfter: null,
} as const;

const toListItem = ({ course, sections }: Match): CourseListItem => ({
  code: course.code,
  credits: course.credits,
  rating: course.rating,
  sections,
  title: course.title,
});

export function searchCourses(catalog: CatalogIndex, filters: CourseFilters) {
  const query = parseQuery(getSearchIndex(catalog), filters.query);
  const matches = findMatches(catalog, query, filters);
  const { sort } = filters;

  // Labs come after the courses they belong to, since nobody picks a lab first.
  // Then first-year courses. The catalog is in code order and sorting is stable.
  matches.sort(
    (left, right) =>
      (sort === "relevance"
        ? right.score - left.score
        : compareNumbers(
            rankByReviews(left.course, sort),
            rankByReviews(right.course, sort)
          )) ||
      Number(left.course.isLab) - Number(right.course.isLab) ||
      (query.isBlank ? 0 : left.course.level - right.course.level)
  );

  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page), pageCount);

  return {
    corrected: query.corrected,
    courses: matches
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map(toListItem),
    /** Why nothing matched: what a wider search would have found. */
    elsewhere:
      matches.length > 0
        ? null
        : {
            anyTerm: findMatches(catalog, query, { ...filters, term: null })
              .length,
            withoutFilters: findMatches(catalog, query, {
              ...filters,
              ...NO_FILTERS,
            }).length,
          },
    page,
    pageCount,
    people: findPeople(catalog, query.terms),
    subjects: findSubjects(catalog, query.terms),
    total: matches.length,
  };
}

const QUICK_COURSES = 7;

/** For the search box that is on every page. It looks in every term. */
export function quickSearch(
  catalog: CatalogIndex,
  text: string,
  now = new Date()
) {
  const index = getSearchIndex(catalog);
  const query = parseQuery(index, text);
  const openTerms = new Set(
    catalog.terms.filter((term) => !hasEnded(term, now)).map(({ code }) => code)
  );
  const matches = catalog.courses
    .flatMap((course) => {
      const words = index.byCourse.get(course.code);
      // Someone typing a name wants the person, not everything they teach.
      const score = words ? scoreWords(index, words, [], query.terms) : 0;
      const isRunning = course.sections.some(({ termCode }) =>
        openTerms.has(termCode)
      );

      return score > 0 ? [{ course, isRunning, score }] : [];
    })
    .toSorted(
      (left, right) =>
        // About one place better than an equally good match that isn't running.
        right.score +
          Number(right.isRunning) -
          (left.score + Number(left.isRunning)) ||
        Number(left.course.isLab) - Number(right.course.isLab) ||
        left.course.level - right.course.level
    );

  return {
    corrected: query.corrected,
    courses: matches
      .slice(0, QUICK_COURSES)
      .map(({ course: { code, title }, isRunning }) => ({
        code,
        isRunning,
        title,
      })),
    people: findPeople(catalog, query.terms),
    subjects: findSubjects(catalog, query.terms),
  };
}
