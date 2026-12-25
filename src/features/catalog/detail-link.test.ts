import { describe, expect, test } from "bun:test";

import { parseSearchWith } from "@tanstack/react-router";

import { CourseSearchSchema } from "@/features/catalog/search-params";
import { stringifySearch } from "@/lib/search-string";

import {
  DetailSearchSchema,
  formatDetailParam,
  pageTitle,
  parseDetailParam,
  parseLegacyDetailHref,
} from "./detail-link";

const parse = parseSearchWith((value) => value);
const rewriteCombined = (link: string) => {
  const raw = parse(link);

  return stringifySearch({
    ...CourseSearchSchema.parse(raw),
    ...DetailSearchSchema.parse(raw),
  });
};

describe("drawer address", () => {
  test("reads and writes course and instructor targets", () => {
    const course = { code: "COMP-1123", kind: "course" } as const;
    const professor = { id: "prof-42", kind: "professor" } as const;

    expect(formatDetailParam(course)).toBe("course:COMP-1123");
    expect(parseDetailParam(formatDetailParam(course))).toEqual(course);

    expect(formatDetailParam(professor)).toBe("professor:prof-42");
    expect(parseDetailParam(formatDetailParam(professor))).toEqual(professor);
  });

  test("ignores blank, unknown, or overlong detail parameters", () => {
    expect(parseDetailParam(undefined)).toBeNull();
    expect(parseDetailParam("")).toBeNull();
    expect(parseDetailParam("   ")).toBeNull();
    expect(parseDetailParam("course:")).toBeNull();
    expect(parseDetailParam("professor:   ")).toBeNull();
    expect(parseDetailParam("schedule:123")).toBeNull();
    expect(parseDetailParam(`course:${"A".repeat(81)}`)).toBeNull();
  });

  test.each([
    "?detail=course:COMP-1123",
    "?detail=course%3ACOMP-1123",
    "?detail=professor:prof-42",
    "?dept=COMP,MATH&detail=course:COMP-1123",
    "?dept=COMP%2CMATH&detail=%20course:COMP-1123%20",
    "?detail=course:comp%201113",
    "?detail=",
    "?detail=course:",
    "?detail=bogus",
  ])("%s settles after one rewrite without redirect loops", (link) => {
    const rewritten = rewriteCombined(link);

    expect(stringifySearch(parse(rewritten))).toBe(rewritten);
    expect(rewriteCombined(rewritten)).toBe(rewritten);
  });

  test("keeps clean colons and filters together", () => {
    expect(rewriteCombined("?dept=COMP,MATH&detail=course:COMP-1123")).toBe(
      "?dept=COMP,MATH&detail=course:COMP-1123"
    );
    expect(rewriteCombined("?dept=COMP,MATH&detail=bogus")).toBe(
      "?dept=COMP,MATH"
    );
  });
});

describe("old course and instructor links", () => {
  test("parses legacy course and professor paths, ignoring query strings", () => {
    expect(parseLegacyDetailHref("/courses/COMP-1123")).toEqual({
      code: "COMP-1123",
      kind: "course",
    });
    expect(
      parseLegacyDetailHref("/courses/COMP-1123?dept=COMP,MATH#sections")
    ).toEqual({
      code: "COMP-1123",
      kind: "course",
    });
    expect(parseLegacyDetailHref("/courses/comp%201113")).toEqual({
      code: "comp 1113",
      kind: "course",
    });
    expect(parseLegacyDetailHref("/professors/prof-99")).toEqual({
      id: "prof-99",
      kind: "professor",
    });
    expect(parseLegacyDetailHref("/professors/prof-99?term=2026FA")).toEqual({
      id: "prof-99",
      kind: "professor",
    });
  });

  test("returns null for non-detail or malformed paths", () => {
    expect(parseLegacyDetailHref("/courses")).toBeNull();
    expect(parseLegacyDetailHref("/courses/")).toBeNull();
    expect(parseLegacyDetailHref("/courses/COMP-1123/extra")).toBeNull();
    expect(parseLegacyDetailHref("/schedule")).toBeNull();
    expect(parseLegacyDetailHref("/courses/%E0%A4%A")).toBeNull();
  });

  test("prefers the server-loaded drawer title when present", () => {
    expect(
      pageTitle(
        [{ loaderData: { detailTitle: "COMP-1123 Computer Programming 2" } }],
        "Courses · Acadia One"
      )
    ).toBe("COMP-1123 Computer Programming 2 · Acadia One");
    expect(
      pageTitle(
        [{ loaderData: { detailTitle: undefined } }],
        "Courses · Acadia One"
      )
    ).toBe("Courses · Acadia One");
  });
});
