import type { AddConflict, AddRejection, AddWarning } from "./rules";

const list = new Intl.ListFormat("en-CA", { type: "conjunction" });

export function describeRejection(reason: AddRejection): {
  title: string;
  description: string;
} {
  switch (reason.kind) {
    case "schedule_not_found": {
      return {
        description:
          "It may have been deleted in another tab. Reload the page.",
        title: "This schedule no longer exists",
      };
    }
    case "section_not_found": {
      return {
        description: "Acadia has removed it. Pick another section.",
        title: "This section is no longer offered",
      };
    }
    case "wrong_term": {
      return {
        description: "Switch to a schedule for that term, then add it again.",
        title: "This section is in a different term",
      };
    }
    case "already_added": {
      return {
        description: "Nothing was changed.",
        title: "This section is already in your schedule",
      };
    }
    case "schedule_full": {
      return {
        description: `A schedule holds up to ${reason.limit} sections. Remove one first.`,
        title: "This schedule is full",
      };
    }
    default: {
      return reason satisfies never;
    }
  }
}

export function describeConflict(conflict: AddConflict): string {
  switch (conflict.kind) {
    case "time_conflict": {
      return `Overlaps with ${list.format(conflict.with.map(({ label }) => label))}.`;
    }
    case "same_course": {
      return `You already have ${conflict.existing.label} from this course.`;
    }
    default: {
      return conflict satisfies never;
    }
  }
}

export function describeWarning(warning: AddWarning): string {
  switch (warning.kind) {
    case "section_full": {
      return (warning.waitlisted ?? 0) > 0
        ? `This section is full, with ${warning.waitlisted} on the waitlist.`
        : "This section is full.";
    }
    case "time_unknown": {
      return "Acadia hasn't set a time, so it can't be checked for conflicts.";
    }
    case "needs_together": {
      return `Must be taken with ${list.format(warning.courseCodes)}.`;
    }
    default: {
      return warning satisfies never;
    }
  }
}
