import type { ProfileId, SectionId } from "@/db/schema";
import type { SectionView } from "@/features/catalog/types";
import type {
  PlanSectionResult,
  PlanSyncFailure,
} from "@/features/schedule/plan-sync";
import { sectionLabel } from "@/features/schedule/rules";
import { nonBlank } from "@/lib/text";
import { toMessages } from "@/server/acadia/endpoints/degree-plan/schema";
import type {
  AddPlanSectionRequest,
  PortalDegreePlan,
  PortalPlannedCourse,
} from "@/server/acadia/endpoints/degree-plan/schema";

import type { PortalResult } from "./sign-in";

const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

type PortalReply = PortalResult<PortalDegreePlan>;
type FailedReply = Exclude<PortalReply, { status: "ok" }>;

export interface PlanPortal {
  readonly addSection: (request: AddPlanSectionRequest) => Promise<PortalReply>;
  readonly getPlan: () => Promise<PortalReply>;
}

function toFailure(reply: FailedReply): PlanSyncFailure {
  if (reply.status === "sign_in") {
    return { kind: "session_expired" };
  }

  if (reply.status === "portal_unreachable") {
    return { kind: "portal_unreachable" };
  }

  const { error } = reply;

  if (error.type === "network_failure") {
    return { kind: "portal_unreachable" };
  }

  if (error.type === "http_failure") {
    if (error.status === HTTP_CONFLICT) {
      return { kind: "plan_changed" };
    }

    if (error.status === HTTP_TOO_MANY) {
      return { kind: "too_many_requests" };
    }

    return error.status >= HTTP_SERVER_ERROR
      ? { kind: "portal_unreachable" }
      : { kind: "refused" };
  }

  return { kind: "unexpected_response" };
}

/** Failures that will hit every remaining section too, so stop right away. */
function stopsEverything({ kind }: PlanSyncFailure) {
  return (
    kind === "session_expired" ||
    kind === "portal_unreachable" ||
    kind === "too_many_requests"
  );
}

function findPlanned(
  plan: PortalDegreePlan,
  sectionId: SectionId
): PortalPlannedCourse | undefined {
  return plan.terms
    .flatMap(({ PlannedCourses }) => PlannedCourses)
    .find(
      (course) =>
        // A drop can be recorded in only one of the two places.
        course.IsDropped !== true &&
        course.AcademicHistory?.IsDropped !== true &&
        (course.Section?.Id === sectionId ||
          course.AcademicHistory?.Section?.Id === sectionId)
    );
}

function planWarnings(course: PortalPlannedCourse): string[] {
  return [
    ...new Set([
      ...toMessages(course.Warnings),
      ...toMessages(course.RequisiteWarnings),
      ...toMessages(course.CorequisiteCourseWarnings),
      ...toMessages(course.CorequisiteSectionWarnings),
      ...(course.Section?.MeetingTimeConflict === true
        ? [
            nonBlank(course.Section.MeetingTimeConflictMessage) ??
              "Overlaps with another section in your Self-Service plan.",
          ]
        : []),
      ...(course.RequiresAddAuthorizationCode === true
        ? ["You'll need an authorization code from the instructor to register."]
        : []),
    ]),
  ];
}

function blockedBeforeSending(
  plan: PortalDegreePlan,
  section: SectionView
): PlanSyncFailure | null {
  const term = plan.terms.find(({ Code }) => Code === section.termCode);

  if (plan.isProtected || term?.IsTermProtected === true) {
    return { kind: "plan_locked" };
  }

  return term ? null : { kind: "term_missing" };
}

/**
 * Adds one section and proves it landed. A 200 alone is not proof: the portal
 * answers 200 with the unchanged plan when it quietly declines, so the section
 * has to be present in the plan that comes back.
 */
async function sendSection(
  portal: PlanPortal,
  startingPlan: PortalDegreePlan,
  section: SectionView
): Promise<{ plan: PortalDegreePlan; result: PlanSectionResult }> {
  const base = { label: sectionLabel(section), sectionId: section.id };
  let plan = startingPlan;

  for (const isLastAttempt of [false, true]) {
    const existing = findPlanned(plan, section.id);

    if (existing) {
      return {
        plan,
        result: {
          ...base,
          isRegistered: existing.HasRegisteredSection ?? false,
          status: "already_there",
        },
      };
    }

    const blocked = blockedBeforeSending(plan, section);

    if (blocked) {
      return { plan, result: { ...base, failure: blocked, status: "failed" } };
    }

    // Each write needs the plan version the previous one returned.
    // oxlint-disable-next-line no-await-in-loop
    const reply = await portal.addSection({
      courseId: section.courseId,
      credits: section.credits,
      degreePlan: plan.dto,
      gradingType: "Graded",
      sectionId: section.id,
      termId: section.termCode,
    });

    if (reply.status === "ok") {
      const added = findPlanned(reply.value, section.id);

      return {
        plan: reply.value,
        result: added
          ? { ...base, status: "added", warnings: planWarnings(added) }
          : {
              ...base,
              failure: {
                kind: "refused",
                messages: reply.value.notifications,
              },
              status: "failed",
            },
      };
    }

    const failure = toFailure(reply);

    // After a stale plan, a timeout or an unreadable reply the write may or may
    // not have happened. Re-reading settles it without sending anything twice.
    const isUncertain =
      failure.kind === "plan_changed" ||
      failure.kind === "portal_unreachable" ||
      failure.kind === "unexpected_response";

    if (!isUncertain) {
      return { plan, result: { ...base, failure, status: "failed" } };
    }

    // oxlint-disable-next-line no-await-in-loop
    const fresh = await portal.getPlan();

    if (fresh.status !== "ok") {
      return {
        plan,
        result: { ...base, failure: toFailure(fresh), status: "failed" },
      };
    }

    plan = fresh.value;

    const landed = findPlanned(plan, section.id);

    if (landed) {
      return {
        plan,
        result: { ...base, status: "added", warnings: planWarnings(landed) },
      };
    }

    // Only a version conflict is safe to resend: the portal rejected it outright.
    if (failure.kind !== "plan_changed" || isLastAttempt) {
      return { plan, result: { ...base, failure, status: "failed" } };
    }
  }

  return {
    plan,
    result: { ...base, failure: { kind: "plan_changed" }, status: "failed" },
  };
}

/**
 * One at a time, because every write bumps the plan version. When the plan
 * can't even be read, that reply comes back instead: nothing was sent.
 */
export async function sendSectionsToPlan(
  portal: PlanPortal,
  sections: readonly SectionView[]
): Promise<
  | { readonly status: "sent"; readonly results: PlanSectionResult[] }
  | FailedReply
> {
  const first = await portal.getPlan();

  if (first.status !== "ok") {
    return first;
  }

  const results: PlanSectionResult[] = [];
  let plan = first.value;
  let stopped = false;

  for (const section of sections) {
    if (stopped) {
      results.push({
        label: sectionLabel(section),
        sectionId: section.id,
        status: "not_attempted",
      });
      continue;
    }

    // oxlint-disable-next-line no-await-in-loop
    const sent = await sendSection(portal, plan, section);

    ({ plan } = sent);
    results.push(sent.result);
    stopped =
      sent.result.status === "failed" && stopsEverything(sent.result.failure);
  }

  return { results, status: "sent" };
}

const sending = new Set<ProfileId>();

/**
 * One send at a time per student, over all their tabs and devices. Two at once
 * would each read a plan without the section, and both add it.
 */
export async function sendAlone<Value>(
  profileId: ProfileId,
  send: () => Promise<Value>
): Promise<Value | { readonly status: "already_sending" }> {
  if (sending.has(profileId)) {
    return { status: "already_sending" };
  }

  sending.add(profileId);

  try {
    return await send();
  } finally {
    sending.delete(profileId);
  }
}
