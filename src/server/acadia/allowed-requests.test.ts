import { afterEach, expect, test } from "bun:test";

import {
  assertPortalRequestAllowed,
  ForbiddenPortalRequestError,
} from "./allowed-requests";

const PLANNING = "/student/Planning/DegreePlans";

afterEach(() => {
  delete process.env.ACADIA_PLAN_SYNC;
});

test("reads are allowed", () => {
  expect(() => {
    assertPortalRequestAllowed("GET", `${PLANNING}/Current?studentId=1`);
  }).not.toThrow();
});

test("registration changes are refused even with plan sync on", () => {
  process.env.ACADIA_PLAN_SYNC = "enabled";

  for (const action of [
    "RegisterSections",
    "CompleteRegistration",
    "RemoveSection",
    "RemoveCourse",
    "ClearPlannedCourses",
    "SendToAdvisorForRequestReview",
  ]) {
    expect(() => {
      assertPortalRequestAllowed("POST", `${PLANNING}/${action}`);
    }).toThrow(ForbiddenPortalRequestError);
  }
});

test("adding to the plan is refused unless it is switched on", () => {
  const add = () => {
    assertPortalRequestAllowed("POST", `${PLANNING}/AddSection`);
  };

  expect(add).toThrow(ForbiddenPortalRequestError);

  process.env.ACADIA_PLAN_SYNC = "true";
  expect(add).toThrow(ForbiddenPortalRequestError);

  process.env.ACADIA_PLAN_SYNC = "enabled";
  expect(add).not.toThrow();
});
