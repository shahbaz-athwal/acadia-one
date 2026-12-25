import {
  detailTargetKey,
  MAX_DETAIL_CODE,
} from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";

export interface DrawerHistoryEntry {
  readonly historyIndex: number;
  readonly key: string;
  readonly label: string;
  readonly scrollTop: number;
  readonly target: DetailTarget;
}

export interface DrawerHistoryState {
  readonly current: DrawerHistoryEntry | null;
  readonly stack: readonly DrawerHistoryEntry[];
}

export interface DrawerNavigationResult {
  readonly direction:
    | "back"
    | "close"
    | "forward"
    | "none"
    | "open"
    | "replace";
  readonly scrollTop: number;
  readonly state: DrawerHistoryState;
}

export const EMPTY_DRAWER_HISTORY: DrawerHistoryState = {
  current: null,
  stack: [],
};

/** Short label for the drawer's Back button (code for courses, name for instructors). */
export function shortDetailLabel(target: DetailTarget, title: string): string {
  if (target.kind === "course") {
    return target.code.toUpperCase().slice(0, MAX_DETAIL_CODE);
  }

  return title.trim() || "Instructor";
}

function findBackMatch(
  stack: readonly DrawerHistoryEntry[],
  historyIndex: number,
  key: string
): number {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const entry = stack[index];

    if (entry?.historyIndex === historyIndex && entry.key === key) {
      return index;
    }
  }

  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const entry = stack[index];

    if (
      entry !== undefined &&
      entry.historyIndex <= historyIndex &&
      entry.key === key
    ) {
      return index;
    }
  }

  return -1;
}

/**
 * Tracks in-drawer navigation and per-entry scroll positions for one open
 * drawer session. Uses the router's history index so going back to an earlier
 * item restores its scroll position, while clicking a circular link forward
 * still starts at the top and keeps Back pointing to the page just left.
 */
export function transitionDrawerHistory(
  state: DrawerHistoryState,
  next: {
    readonly historyIndex: number;
    readonly label: string;
    readonly target: DetailTarget;
  } | null,
  currentScrollTop: number,
  currentLabel?: string
): DrawerNavigationResult {
  if (next === null) {
    if (state.current === null && state.stack.length === 0) {
      return { direction: "none", scrollTop: 0, state };
    }

    return {
      direction: "close",
      scrollTop: 0,
      state: EMPTY_DRAWER_HISTORY,
    };
  }

  const nextKey = detailTargetKey(next.target) ?? "";

  if (state.current === null) {
    return {
      direction: "open",
      scrollTop: 0,
      state: {
        current: {
          historyIndex: next.historyIndex,
          key: nextKey,
          label: next.label,
          scrollTop: 0,
          target: next.target,
        },
        stack: [],
      },
    };
  }

  if (
    state.current.key === nextKey &&
    state.current.historyIndex === next.historyIndex
  ) {
    const updatedLabel = next.label || state.current.label;

    if (updatedLabel === state.current.label) {
      return { direction: "none", scrollTop: currentScrollTop, state };
    }

    return {
      direction: "none",
      scrollTop: currentScrollTop,
      state: {
        ...state,
        current: { ...state.current, label: updatedLabel },
      },
    };
  }

  if (next.historyIndex < state.current.historyIndex) {
    const matchIndex = findBackMatch(state.stack, next.historyIndex, nextKey);

    if (matchIndex >= 0) {
      const matched = state.stack[matchIndex];

      if (matched !== undefined) {
        return {
          direction: "back",
          scrollTop: matched.scrollTop,
          state: {
            current: {
              ...matched,
              label: next.label || matched.label,
            },
            stack: state.stack.slice(0, matchIndex),
          },
        };
      }
    }

    return {
      direction: "back",
      scrollTop: 0,
      state: {
        current: {
          historyIndex: next.historyIndex,
          key: nextKey,
          label: next.label,
          scrollTop: 0,
          target: next.target,
        },
        stack: state.stack.filter(
          (entry) => entry.historyIndex < next.historyIndex
        ),
      },
    };
  }

  if (next.historyIndex > state.current.historyIndex) {
    const trimmedLabel = currentLabel?.trim() ?? "";
    const outgoing: DrawerHistoryEntry = {
      ...state.current,
      label: trimmedLabel === "" ? state.current.label : trimmedLabel,
      scrollTop: Math.max(0, Math.round(currentScrollTop)),
    };

    return {
      direction: "forward",
      scrollTop: 0,
      state: {
        current: {
          historyIndex: next.historyIndex,
          key: nextKey,
          label: next.label,
          scrollTop: 0,
          target: next.target,
        },
        stack: [...state.stack, outgoing],
      },
    };
  }

  return {
    direction: "replace",
    scrollTop: 0,
    state: {
      current: {
        historyIndex: next.historyIndex,
        key: nextKey,
        label: next.label,
        scrollTop: 0,
        target: next.target,
      },
      stack: state.stack,
    },
  };
}
