import type { SectionId } from "@/db/schema";
import { nonBlank } from "@/lib/text";

export type PlanSyncFailure =
  | { readonly kind: "session_expired" }
  | { readonly kind: "portal_unreachable" }
  | { readonly kind: "too_many_requests" }
  | { readonly kind: "plan_changed" }
  | { readonly kind: "plan_locked" }
  | { readonly kind: "term_missing" }
  | { readonly kind: "refused"; readonly messages?: string[] }
  | { readonly kind: "unexpected_response" };

export type PlanSectionResult = {
  readonly label: string;
  readonly sectionId: SectionId;
} & (
  | { readonly status: "added"; readonly warnings: string[] }
  | { readonly status: "already_there"; readonly isRegistered: boolean }
  | { readonly status: "failed"; readonly failure: PlanSyncFailure }
  | { readonly status: "not_attempted" }
);

export function describePlanSyncFailure(failure: PlanSyncFailure): string {
  switch (failure.kind) {
    case "session_expired": {
      return "Your Acadia sign-in expired. Sign in again, then retry.";
    }
    case "portal_unreachable": {
      return "Self-Service didn't respond. Check your plan there before retrying.";
    }
    case "too_many_requests": {
      return "Self-Service asked us to slow down. Wait a few minutes, then try again.";
    }
    case "plan_changed": {
      return "Your plan was being changed somewhere else. Try again.";
    }
    case "plan_locked": {
      return "Your advisor has locked this plan. Ask them to add it or unlock it.";
    }
    case "term_missing": {
      return "This term isn't in your Self-Service plan. Add the term there first.";
    }
    case "refused": {
      return (
        nonBlank(failure.messages?.join(" ")) ??
        "Self-Service didn't accept this section and gave no reason."
      );
    }
    case "unexpected_response": {
      return "Self-Service replied in a way we don't recognise. Check your plan there.";
    }
    default: {
      return failure satisfies never;
    }
  }
}
