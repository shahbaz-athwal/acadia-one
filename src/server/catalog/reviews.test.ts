import { expect, test } from "bun:test";

import { describeGrade, toReview } from "./reviews";

const commentOf = (comment: string | null) =>
  toReview({
    comment,
    difficulty: 3,
    gradeReceived: null,
    id: "r1",
    postedAt: new Date(0),
    quality: 4,
    tags: [],
    wouldTakeAgain: null,
  }).comment;

test("only grades are shown as grades", () => {
  expect(describeGrade("A+")).toBe("Got A+");
  expect(describeGrade("Drop/Withdrawal")).toBe("Dropped it");
  expect(describeGrade("Fail")).toBe("Failed");

  for (const answer of [
    "Not sure yet",
    "Not_Sure_Yet",
    "Rather not say",
    "Incomplete",
    "N/A",
    "",
    null,
  ]) {
    expect(describeGrade(answer)).toBeNull();
  }
});

test("review entities decode decimal, hex, high code points and emoji halves", () => {
  expect(commentOf("Don&#x27;t skip &amp; don&#39;t miss &eacute;")).toBe(
    "Don't skip & don't miss é"
  );
  expect(commentOf("Great &#128514; and &#x1F602;")).toBe("Great 😂 and 😂");
  expect(commentOf("Surrogate halves &#55357;&#56834;")).toBe(
    "Surrogate halves 😂"
  );
});

test("invalid review entities stay as they are", () => {
  expect(
    commentOf("Keep &#0; &#x0; &#1114112; &#x110000; &#99999999; &unknown;")
  ).toBe("Keep &#0; &#x0; &#1114112; &#x110000; &#99999999; &unknown;");
});
