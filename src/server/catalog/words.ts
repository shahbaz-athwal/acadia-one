/** How typed text and catalog text are turned into comparable words. */

const STOP_WORDS = new Set(
  "a an and at for from in of on or the to with".split(" ")
);

/** `Statistics II` and `Statistics 2` are the same course to a student. */
const NUMERALS = new Map([
  ["i", "1"],
  ["ii", "2"],
  ["iii", "3"],
  ["iv", "4"],
]);

/** Short names students use that no title starts with. */
const NICKNAMES = new Map([
  ["compsci", ["computer", "science"]],
  ["cs", ["computer", "science"]],
  ["ochem", ["organic", "chemistry"]],
  ["orgo", ["organic", "chemistry"]],
  ["polisci", ["political", "science"]],
  ["stats", ["statistics"]],
]);

export const isNickname = (word: string) => NICKNAMES.has(word);

export function normalize(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/[\p{Diacritic}'’]/gu, "");
}

export function toWords(value: string): string[] {
  return (
    normalize(value)
      // `engl1406` and the catalog's own `Students2`, but not `50f3`.
      .replaceAll(/(?<=\p{L}{2})(?=\p{N})/gu, " ")
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((word) => NUMERALS.get(word) ?? word)
  );
}

/** Each entry has to be found, in any one of its spellings. */
export type QueryTerm = readonly string[];

export function toQueryTerms(words: readonly string[]): QueryTerm[] {
  const telling = words.filter((word) => !STOP_WORDS.has(word));

  return (telling.length > 0 ? telling : words).flatMap((word) =>
    (NICKNAMES.get(word) ?? [word]).map((full) =>
      full === word ? [word] : [word, full]
    )
  );
}

export const isNumber = (word: string) => /^\d/u.test(word);

/**
 * How many letters are wrong in `typed`, when it is meant to be `word` or, as
 * people see results while still typing, the start of it. Two swapped
 * neighbours count as one mistake.
 */
export function countTypos(typed: string, word: string) {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: word.length + 1 }, (_, index) => index);

  for (let row = 1; row <= typed.length; row += 1) {
    const current = [row];

    for (let column = 1; column <= word.length; column += 1) {
      const isSame = typed[row - 1] === word[column - 1];
      let cost = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + (isSame ? 0 : 1)
      );

      if (
        row > 1 &&
        column > 1 &&
        typed[row - 1] === word[column - 2] &&
        typed[row - 2] === word[column - 1]
      ) {
        cost = Math.min(cost, (beforePrevious[column - 2] ?? 0) + 1);
      }

      current.push(cost);
    }

    beforePrevious = previous;
    previous = current;
  }

  return { asStart: Math.min(...previous), whole: previous.at(-1) ?? 0 };
}
