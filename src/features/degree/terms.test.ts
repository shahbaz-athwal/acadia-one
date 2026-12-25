import { expect, test } from "bun:test";

import { followingTerms, termKeyName } from "./terms";

test("following terms roll over into the next year", () => {
  expect(followingTerms("2027WI", 4)).toEqual([
    "2027SU",
    "2027FA",
    "2028WI",
    "2028SU",
  ]);
  expect(followingTerms("2026FA", 1)).toEqual(["2027WI"]);
});

test("a term without a season has no following terms", () => {
  expect(followingTerms("2026YR", 3)).toEqual([]);
});

test("term keys read as names", () => {
  expect(termKeyName("2027FA")).toBe("Fall 2027");
});
