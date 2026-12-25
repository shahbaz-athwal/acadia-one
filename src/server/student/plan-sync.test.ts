import { expect, test } from "bun:test";

import type { CourseId, ProfileId } from "@/db/schema";
import type { SectionView } from "@/features/catalog/types";
import type { PortalDegreePlan } from "@/server/acadia/endpoints/degree-plan/schema";
import { acadiaFailure } from "@/server/acadia/errors";

import { sectionId } from "../../../test/fixtures";
import { sendAlone, sendSectionsToPlan } from "./plan-sync";
import type { PlanPortal } from "./plan-sync";

const section = (id: string): SectionView => ({
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  courseId: id as CourseId,
  courseCode: "COMP-1113",
  courseTitle: "Test",
  credits: 3,
  id: sectionId(id),
  meetings: [],
  professors: [],
  seats: null,
  sectionCode: id,
  termCode: "2027WI",
});

type Reply = Awaited<ReturnType<PlanPortal["getPlan"]>>;

const http = (status: number): Reply => ({
  error: acadiaFailure("plan.add_section", {
    authenticationRequired: false,
    message: "",
    status,
    type: "http_failure",
  }),
  status: "failed",
});
const network: Reply = {
  error: acadiaFailure("plan.add_section", {
    message: "",
    type: "network_failure",
  }),
  status: "failed",
};
const expired: Reply = { reason: "session_expired", status: "sign_in" };

/** Stands in for Self-Service. Nothing in this file can reach the network. */
class FakePortal {
  planned: string[] = [];
  version = 1;
  sends = 0;
  isProtected = false;
  hasTerm = true;
  ignoreAdds = false;
  notifications: string[] = [];
  warnings: string[] = [];
  /** Sections still in the plan, but dropped according to their history. */
  dropped: string[] = [];
  /** Consumed one per add. `lands` means the write happened despite the error. */
  failures: { reply: Reply; lands?: boolean }[] = [];
  planReply: Reply | null = null;

  private plan(): PortalDegreePlan {
    return {
      dto: { Version: this.version },
      isProtected: this.isProtected,
      notifications: this.notifications,
      terms: this.hasTerm
        ? [
            {
              Code: "2027WI",
              PlannedCourses: [
                ...this.dropped.map((Id) => ({
                  AcademicHistory: { IsDropped: true, Section: { Id } },
                })),
                ...this.planned.map((Id) => ({
                  Section: { Id },
                  Warnings: this.warnings,
                })),
              ],
            },
          ]
        : [],
    };
  }

  getPlan = async () =>
    await Promise.resolve(
      this.planReply ?? ({ status: "ok", value: this.plan() } as const)
    );

  addSection = async (request: {
    sectionId: string;
    degreePlan: Record<string, unknown>;
  }) => {
    this.sends += 1;
    const failure = this.failures.shift();

    if (!failure && request.degreePlan.Version !== this.version) {
      return await Promise.resolve(http(409));
    }

    if ((!failure || failure.lands === true) && !this.ignoreAdds) {
      this.planned.push(request.sectionId);
      this.version += 1;
    }

    return await Promise.resolve(
      failure?.reply ?? ({ status: "ok", value: this.plan() } as const)
    );
  };
}

async function send(portal: FakePortal, sections: SectionView[]) {
  const outcome = await sendSectionsToPlan(portal, sections);

  return outcome.status === "sent" ? outcome.results : outcome;
}

test("sends sections one by one with the latest plan version", async () => {
  const portal = new FakePortal();
  const results = await send(portal, [section("1"), section("2")]);

  expect(results).toMatchObject([{ status: "added" }, { status: "added" }]);
  expect(portal.planned).toEqual(["1", "2"]);
});

test("does not send a section that is already in the plan", async () => {
  const portal = new FakePortal();

  portal.planned = ["1"];
  expect(await send(portal, [section("1")])).toMatchObject([
    { status: "already_there" },
  ]);
  expect(portal.sends).toBe(0);
});

test("a 200 that did not add the section is reported as refused", async () => {
  const portal = new FakePortal();

  portal.ignoreAdds = true;
  portal.notifications = ["Course is not repeatable."];
  expect(await send(portal, [section("1")])).toMatchObject([
    {
      failure: { kind: "refused", messages: ["Course is not repeatable."] },
      status: "failed",
    },
  ]);
});

test("a stale plan is re-read and retried once", async () => {
  const portal = new FakePortal();

  portal.failures = [{ reply: http(409) }];
  expect(await send(portal, [section("1")])).toMatchObject([
    { status: "added" },
  ]);
  expect(portal.sends).toBe(2);

  const busy = new FakePortal();

  busy.failures = [{ reply: http(409) }, { reply: http(409) }];
  expect(await send(busy, [section("1")])).toMatchObject([
    { failure: { kind: "plan_changed" } },
  ]);
  expect(busy.sends).toBe(2);
});

test("a timeout that did land counts as added, never sent twice", async () => {
  const portal = new FakePortal();

  portal.failures = [{ reply: network, lands: true }];
  expect(await send(portal, [section("1")])).toMatchObject([
    { status: "added" },
  ]);
  expect(portal.sends).toBe(1);
  expect(portal.planned).toEqual(["1"]);
});

test("an outage or expired session stops the remaining sections", async () => {
  for (const [reply, kind] of [
    [network, "portal_unreachable"],
    [http(503), "portal_unreachable"],
    [expired, "session_expired"],
  ] as const) {
    const portal = new FakePortal();

    portal.failures = [{ reply }];
    expect(
      // oxlint-disable-next-line no-await-in-loop
      await send(portal, [section("1"), section("2")])
    ).toMatchObject([{ failure: { kind } }, { status: "not_attempted" }]);
    expect(portal.sends).toBe(1);
  }
});

test("nothing is sent when the plan cannot be read", async () => {
  const portal = new FakePortal();

  portal.planReply = expired;
  expect(await send(portal, [section("1")])).toEqual(expired);
  expect(portal.sends).toBe(0);
});

test("one refused section does not block the others", async () => {
  const portal = new FakePortal();

  portal.failures = [{ reply: http(400) }];
  expect(await send(portal, [section("1"), section("2")])).toMatchObject([
    { failure: { kind: "refused" } },
    { status: "added" },
  ]);
});

test("a locked plan or missing term is caught before sending", async () => {
  const locked = new FakePortal();

  locked.isProtected = true;
  expect(await send(locked, [section("1")])).toMatchObject([
    { failure: { kind: "plan_locked" } },
  ]);

  const missing = new FakePortal();

  missing.hasTerm = false;
  expect(await send(missing, [section("1")])).toMatchObject([
    { failure: { kind: "term_missing" } },
  ]);
  expect(locked.sends + missing.sends).toBe(0);
});

test("portal warnings come back with the added section", async () => {
  const portal = new FakePortal();

  portal.warnings = ["COMP-2100L is required."];
  expect(await send(portal, [section("1")])).toMatchObject([
    { status: "added", warnings: ["COMP-2100L is required."] },
  ]);
});

test("a section dropped only in its history is sent again", async () => {
  const portal = new FakePortal();

  portal.dropped = ["1"];
  expect(await send(portal, [section("1")])).toMatchObject([
    { status: "added" },
  ]);
  expect(portal.sends).toBe(1);
});

test("being told to slow down stops the rest and is explained", async () => {
  const portal = new FakePortal();

  portal.failures = [{ reply: http(429) }];
  expect(
    await send(portal, [section("1"), section("2"), section("3")])
  ).toMatchObject([
    { failure: { kind: "too_many_requests" }, status: "failed" },
    { status: "not_attempted" },
    { status: "not_attempted" },
  ]);
  expect(portal.sends).toBe(1);
});

test("two tabs cannot send the same plan at once", async () => {
  const portal = new FakePortal();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const profileId = "p" as ProfileId;
  const sendFromTab = async () =>
    await sendAlone(
      profileId,
      async () => await sendSectionsToPlan(portal, [section("1")])
    );
  const [first, second] = await Promise.all([sendFromTab(), sendFromTab()]);

  expect(first).toMatchObject({ status: "sent" });
  expect(second).toEqual({ status: "already_sending" });
  expect(portal.planned).toEqual(["1"]);
  // Not stuck afterwards.
  expect(await sendFromTab()).toMatchObject({
    results: [{ status: "already_there" }],
  });
});
