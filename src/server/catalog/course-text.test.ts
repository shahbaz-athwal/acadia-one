import { expect, test } from "bun:test";

import {
  courseCodesIn,
  splitAtCourseCodes,
  splitDescription,
} from "./course-text";

const CODES = new Set([
  "BIOL-2813",
  "BIOL-2853",
  "COMP-1113",
  "COMP-1893",
  "MATH-1013",
]);

const codesIn = (text: string) =>
  courseCodesIn(splitAtCourseCodes(text, CODES));

test("course codes are found however Acadia writes them", () => {
  expect(codesIn("Math 1013 or COMP-1113")).toEqual(["MATH-1013", "COMP-1113"]);
  expect(codesIn("BIOL 2813, 2853")).toEqual(["BIOL-2813", "BIOL-2853"]);
  expect(codesIn("COMP 1113 and 1893")).toEqual(["COMP-1113", "COMP-1893"]);
});

test("numbers that are not courses stay text", () => {
  expect(codesIn("Mathematics 12 or 60h of COMP by 2027")).toEqual([]);
  expect(codesIn("COMP 9999")).toEqual([]);
  expect(codesIn("COMP 1113 with at least 60h, taken since 2853")).toEqual([
    "COMP-1113",
  ]);
});

test("nothing of the text is lost", () => {
  const text = "One of BIOL 2813, 2853 (C-) or permission.";

  expect(
    splitAtCourseCodes(text, CODES)
      .map((part) => part.text)
      .join("")
  ).toBe(text);
});

test("prerequisites are taken out of descriptions", () => {
  expect(
    splitDescription(
      "About computers. Prerequisite(s): Math 12.\r\nAntirequisite: COMP 1893"
    )
  ).toEqual({
    about: "About computers.",
    notes: [
      { kind: "before", text: "Math 12." },
      { kind: "exclusive", text: "COMP 1893" },
    ],
  });
  expect(splitDescription("Prereq or Coreq: Math 12").notes[0]?.kind).toBe(
    "either"
  );
});

test("a description that only mentions a prerequisite stays whole", () => {
  const text = "There is no prerequisite for this course.";

  expect(splitDescription(text)).toEqual({ about: text, notes: [] });
  expect(splitDescription(" ")).toEqual({ about: null, notes: [] });
});

test("a Note sentence after a requirement stays with the description", () => {
  expect(
    splitDescription(
      "Calculus 1. Prerequisite(s): Math 12. Antirequisites(s): MATH 1613. Note: MATH 1013 A0 is a two-semester section."
    )
  ).toEqual({
    about: "Calculus 1. Note: MATH 1013 A0 is a two-semester section.",
    notes: [
      { kind: "before", text: "Math 12." },
      { kind: "exclusive", text: "MATH 1613." },
    ],
  });

  expect(
    splitDescription(
      "French review. Antirequisite(s): FRAN 1213, 1223. Note: Cannot also take FRAN 1013."
    )
  ).toEqual({
    about: "French review. Note: Cannot also take FRAN 1013.",
    notes: [{ kind: "exclusive", text: "FRAN 1213, 1223." }],
  });
});
