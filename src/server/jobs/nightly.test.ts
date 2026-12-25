import { expect, test } from "bun:test";

import { nextNightlyImport } from "./nightly";

/** Halifax is four hours behind UTC in January. */
const at = (time: string) => new Date(`2027-01-15T${time}:00-04:00`);

const run = (
  kind: "courses" | "sectionDetails",
  time: string,
  status: "failed" | "succeeded"
) => ({ kind, startedAt: at(time), status, trigger: "schedule" }) as const;

test("a failed refresh is tried again an hour later, then moves on", () => {
  expect(nextNightlyImport([], at("03:55"))).toBeNull();
  expect(nextNightlyImport([], at("04:00"))).toBe("courses");

  const failed = [run("courses", "04:00", "failed")];

  expect(nextNightlyImport(failed, at("04:30"))).toBeNull();
  expect(nextNightlyImport(failed, at("05:00"))).toBe("courses");

  const halfway = [
    ...failed,
    run("courses", "05:00", "succeeded"),
    run("sectionDetails", "05:01", "failed"),
  ];

  expect(nextNightlyImport(halfway, at("05:30"))).toBeNull();
  expect(nextNightlyImport(halfway, at("06:05"))).toBe("sectionDetails");

  const done = [...halfway, run("sectionDetails", "06:05", "succeeded")];

  expect(nextNightlyImport(done, at("07:30"))).toBeNull();
});
