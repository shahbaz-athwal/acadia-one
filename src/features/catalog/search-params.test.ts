import { describe, expect, test } from "bun:test";

import { parseSearchWith } from "@tanstack/react-router";

import { stringifySearch } from "@/lib/search-string";

import { CourseSearchSchema } from "./search-params";

const parse = parseSearchWith((value) => value);
const rewrite = (link: string) =>
  stringifySearch(CourseSearchSchema.parse(parse(link)));

describe("course links", () => {
  test.each([
    "?dept=COMP,MATH&level=1000,2000&days=1,3",
    "?dept=COMP%2CMATH",
    "?q=calculus%2C+part+1&prof=a%26b",
    "?fits=true&noreq=true&sort=difficulty",
    "?fits=maybe&noreq=1&sort=easy",
    "?days=abc&open=1&page=0",
    `?dept=${"COMP,".repeat(300)}`,
    `?q=${"x".repeat(500)}`,
  ])("%s settles after one rewrite instead of redirecting forever", (link) => {
    const rewritten = rewrite(link);

    expect(stringifySearch(parse(rewritten))).toBe(rewritten);
    expect(rewrite(rewritten)).toBe(rewritten);
  });

  test("ignore blank filters instead of reading them as zero", () => {
    expect(rewrite("?to=&from=%20&days=1,%20,3&level=%20")).toBe("?days=1,3");
  });

  test("trim text filters and drop whitespace-only values", () => {
    expect(rewrite("?term=%20&prof=%20&q=%20%20")).toBe("");
    expect(rewrite("?q=%20calculus%20&term=%202026FA%20&prof=%20p1%20")).toBe(
      "?prof=p1&q=calculus&term=2026FA"
    );
  });

  test("cannot make the server compare against endless lists", () => {
    const { dept, q } = CourseSearchSchema.parse({
      dept: "COMP,".repeat(300),
      q: "x".repeat(500),
    });

    expect(dept).toHaveLength(40);
    expect(q).toBeUndefined();
  });

  test("keep every chosen filter", () => {
    expect(rewrite("?fits=true&noreq=true&sort=difficulty")).toBe(
      "?fits=true&noreq=true&sort=difficulty"
    );
    expect(rewrite("?dept=COMP,MATH&level=1000,2000")).toBe(
      "?dept=COMP,MATH&level=1000,2000"
    );
  });
});
