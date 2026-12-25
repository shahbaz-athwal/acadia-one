import type { professorRatings } from "@/db/schema";
import type { ReviewView } from "@/features/catalog/types";

type RatingRow = Pick<
  typeof professorRatings.$inferSelect,
  | "comment"
  | "difficulty"
  | "gradeReceived"
  | "id"
  | "postedAt"
  | "quality"
  | "tags"
  | "wouldTakeAgain"
>;

const NAMED_ENTITIES: Partial<Record<string, string>> = {
  amp: "&",
  apos: "'",
  eacute: "é",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

const MAX_CODE_POINT = 0x10_ff_ff;

/** Old reviews are stored the way they were written into a web page. */
function decodeEntities(text: string) {
  return text.replaceAll(
    /&(?:#x(?<hex>[0-9a-f]+)|#(?<decimal>\d+)|(?<name>[a-z]{2,8}));/giu,
    (whole, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) {
        return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
      }

      const code =
        hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);

      if (!Number.isFinite(code) || code < 1 || code > MAX_CODE_POINT) {
        return whole;
      }

      return String.fromCodePoint(code);
    }
  );
}

function cleanComment(comment: string | null) {
  const text = decodeEntities(comment ?? "").trim();

  return text === "" || /^no comments?\.?$/iu.test(text) ? null : text;
}

/**
 * The grade field also holds answers that are not grades, such as "Not sure
 * yet". Those say nothing, so they are left out.
 */
export function describeGrade(grade: string | null) {
  const answer = (grade ?? "").replaceAll("_", " ").trim().toLowerCase();

  if (/^[a-df][+-]?$/u.test(answer)) {
    return `Got ${answer.toUpperCase()}`;
  }

  if (answer === "drop/withdrawal") {
    return "Dropped it";
  }

  if (answer === "audit/no grade") {
    return "Audited it";
  }

  if (answer === "pass") {
    return "Passed";
  }

  return answer === "fail" ? "Failed" : null;
}

/** The same tag comes as "Lecture heavy" and "LECTURE HEAVY". */
function cleanTag(tag: string) {
  const text = tag.trim();

  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

export function toReview(row: RatingRow): ReviewView {
  return {
    comment: cleanComment(row.comment),
    difficulty: row.difficulty,
    grade: describeGrade(row.gradeReceived),
    id: row.id,
    postedAt: row.postedAt,
    quality: row.quality,
    tags: [...new Set(row.tags.map(cleanTag))],
    wouldTakeAgain: row.wouldTakeAgain,
  };
}
