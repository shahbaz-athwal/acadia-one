import { MAX_DETAIL_CODE } from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";

export interface DetailLocationSnapshot {
  readonly index: number;
  readonly key: string;
  readonly label: string;
  readonly pathname: string;
  readonly targetKey: string | null;
  readonly title: string;
}

export interface DetailHistoryEntry {
  readonly index: number;
  readonly key: string;
  readonly label: string;
  readonly pathname: string;
  readonly scrollTop: number;
  readonly targetKey: string;
  readonly title: string;
}

export interface DetailHistoryState {
  /** History index of the underlying page before the drawer opened, if known. */
  readonly baseIndex: number | null;
  /** Pathname of the underlying page before the drawer opened, if known. */
  readonly basePathname: string | null;
  /** Position in `entries` of the active item, or `-1` when closed. */
  readonly currentPosition: number;
  /** Ordered entries visited during this open drawer session. */
  readonly entries: readonly DetailHistoryEntry[];
  /** Last closed location seen, used to recognise opening from an in-app page. */
  readonly lastClosed: {
    readonly index: number;
    readonly pathname: string;
  } | null;
}

export type DrawerScrollAction =
  | { readonly kind: "reset" }
  | { readonly kind: "restore"; readonly scrollTop: number };

export interface DetailHistoryTransition {
  /** True when the drawer stayed open and switched to a different item. */
  readonly didChangeContent: boolean;
  readonly nextState: DetailHistoryState;
  readonly scrollAction: DrawerScrollAction | null;
}

export type DrawerDismissAction =
  | { readonly delta: number; readonly kind: "go" }
  | { readonly kind: "navigate" };

export type CloseWatcherAction = "back" | "dismiss" | "ignore";

export const INITIAL_DETAIL_HISTORY: DetailHistoryState = {
  baseIndex: null,
  basePathname: null,
  currentPosition: -1,
  entries: [],
  lastClosed: null,
};

/** Short label for the drawer's Back button (code for courses, name for instructors). */
export function shortDetailLabel(target: DetailTarget, title: string): string {
  if (target.kind === "course") {
    return target.code.toUpperCase().slice(0, MAX_DETAIL_CODE);
  }

  return title.trim() || "Instructor";
}

function findEntryPosition(
  entries: readonly DetailHistoryEntry[],
  snapshot: DetailLocationSnapshot
): number {
  const byKey = entries.findIndex((entry) => entry.key === snapshot.key);

  if (byKey !== -1) {
    return byKey;
  }

  return entries.findIndex(
    (entry) =>
      entry.index === snapshot.index && entry.targetKey === snapshot.targetKey
  );
}

/** Updates the stored label and title of a visited entry once its query resolves. */
export function updateDetailEntryTitle(
  state: DetailHistoryState,
  key: string,
  title: string,
  label?: string
): DetailHistoryState {
  if (title === "" && (label === undefined || label === "")) {
    return state;
  }

  const position = state.entries.findIndex((entry) => entry.key === key);

  if (position === -1) {
    return state;
  }

  const existing = state.entries[position];

  if (existing === undefined) {
    return state;
  }

  const nextTitle = title || existing.title;
  const nextLabel =
    label !== undefined && label.trim() !== "" ? label.trim() : existing.label;

  if (existing.title === nextTitle && existing.label === nextLabel) {
    return state;
  }

  return {
    ...state,
    entries: state.entries.map((entry, index) =>
      index === position
        ? { ...entry, label: nextLabel, title: nextTitle }
        : entry
    ),
  };
}

function transitionOpenHistory(
  state: DetailHistoryState,
  snapshot: DetailLocationSnapshot,
  nextEntry: DetailHistoryEntry
): DetailHistoryTransition {
  const current = state.entries[state.currentPosition];

  if (
    current !== undefined &&
    current.key === snapshot.key &&
    current.targetKey === snapshot.targetKey
  ) {
    const nextState = updateDetailEntryTitle(
      state,
      snapshot.key,
      snapshot.title,
      snapshot.label
    );

    return {
      didChangeContent: false,
      nextState,
      scrollAction: null,
    };
  }

  const existingPosition = findEntryPosition(state.entries, snapshot);

  if (existingPosition !== -1) {
    const targetEntry = state.entries[existingPosition];
    const nextState = updateDetailEntryTitle(
      { ...state, currentPosition: existingPosition },
      targetEntry?.key ?? snapshot.key,
      snapshot.title,
      snapshot.label
    );

    return {
      didChangeContent: true,
      nextState,
      scrollAction: {
        kind: "restore",
        scrollTop: targetEntry?.scrollTop ?? 0,
      },
    };
  }

  if (current !== undefined && snapshot.index > current.index) {
    // Drop any forward branch that existed before the user pushed a new path.
    const prefix = state.entries.slice(0, state.currentPosition + 1);

    return {
      didChangeContent: true,
      nextState: {
        ...state,
        currentPosition: prefix.length,
        entries: [...prefix, nextEntry],
      },
      scrollAction: { kind: "reset" },
    };
  }

  if (current !== undefined && snapshot.index === current.index) {
    return {
      didChangeContent: true,
      nextState: {
        ...state,
        entries: state.entries.map((entry, index) =>
          index === state.currentPosition ? nextEntry : entry
        ),
      },
      scrollAction: { kind: "reset" },
    };
  }

  // Jumped behind the tracked session (e.g. browser back into an older visit).
  return {
    didChangeContent: true,
    nextState: {
      baseIndex: null,
      basePathname: null,
      currentPosition: 0,
      entries: [nextEntry],
      lastClosed: state.lastClosed,
    },
    scrollAction: { kind: "reset" },
  };
}

/**
 * Advances the in-drawer navigation stack when the router location changes.
 * Keeps per-entry scroll positions for Back/Forward navigation while starting
 * every newly pushed course or instructor (including circular forward links)
 * at the top.
 */
export function transitionDetailHistory(
  state: DetailHistoryState,
  snapshot: DetailLocationSnapshot
): DetailHistoryTransition {
  if (snapshot.targetKey === null) {
    return {
      didChangeContent: false,
      nextState: {
        baseIndex: null,
        basePathname: null,
        currentPosition: -1,
        entries: [],
        lastClosed: {
          index: snapshot.index,
          pathname: snapshot.pathname,
        },
      },
      scrollAction: null,
    };
  }

  const nextEntry: DetailHistoryEntry = {
    index: snapshot.index,
    key: snapshot.key,
    label: snapshot.label,
    pathname: snapshot.pathname,
    scrollTop: 0,
    targetKey: snapshot.targetKey,
    title: snapshot.title,
  };

  if (state.entries.length === 0 || state.currentPosition < 0) {
    const openedFromPage =
      state.lastClosed !== null &&
      state.lastClosed.index === snapshot.index - 1;

    return {
      didChangeContent: false,
      nextState: {
        baseIndex: openedFromPage ? state.lastClosed.index : null,
        basePathname: openedFromPage ? state.lastClosed.pathname : null,
        currentPosition: 0,
        entries: [nextEntry],
        lastClosed: state.lastClosed,
      },
      scrollAction: { kind: "reset" },
    };
  }

  return transitionOpenHistory(state, snapshot, nextEntry);
}

/** Stores the latest scroll offset for a visited drawer entry. */
export function saveDetailScroll(
  state: DetailHistoryState,
  key: string,
  scrollTop: number
): DetailHistoryState {
  const position = state.entries.findIndex((entry) => entry.key === key);

  if (position === -1) {
    return state;
  }

  const clamped = Math.max(0, Math.round(scrollTop));
  const existing = state.entries[position];

  if (existing === undefined || existing.scrollTop === clamped) {
    return state;
  }

  return {
    ...state,
    entries: state.entries.map((entry, index) =>
      index === position ? { ...entry, scrollTop: clamped } : entry
    ),
  };
}

export function getCurrentDetailEntry(
  state: DetailHistoryState
): DetailHistoryEntry | null {
  if (state.currentPosition < 0) {
    return null;
  }

  return state.entries[state.currentPosition] ?? null;
}

export function getPreviousDetailEntry(
  state: DetailHistoryState
): DetailHistoryEntry | null {
  if (state.currentPosition <= 0) {
    return null;
  }

  return state.entries[state.currentPosition - 1] ?? null;
}

/**
 * Picks how closing the entire drawer should update browser history.
 * When every step since the underlying page was a consecutive drawer push on
 * the same route, popping back keeps browser Back from reopening a closed
 * drawer. On direct links or legacy routes, navigates in place so we never
 * leave the site.
 */
export function getDrawerDismissAction(
  state: DetailHistoryState
): DrawerDismissAction {
  const current = state.entries[state.currentPosition];

  if (
    state.baseIndex === null ||
    state.basePathname === null ||
    current === undefined
  ) {
    return { kind: "navigate" };
  }

  const steps = current.index - state.baseIndex;

  if (steps < 1 || steps !== state.currentPosition + 1) {
    return { kind: "navigate" };
  }

  for (let offset = 0; offset <= state.currentPosition; offset += 1) {
    const entry = state.entries[offset];

    if (
      entry === undefined ||
      entry.index !== state.baseIndex + offset + 1 ||
      entry.pathname !== state.basePathname
    ) {
      return { kind: "navigate" };
    }
  }

  return { delta: -steps, kind: "go" };
}

/**
 * Decides what Android's CloseWatcher back gesture should do when Base UI
 * intercepts it on the mobile drawer.
 */
export function decideCloseWatcherAction({
  canGoBack,
  hasBlockingDialog,
}: {
  readonly canGoBack: boolean;
  readonly hasBlockingDialog: boolean;
}): CloseWatcherAction {
  if (hasBlockingDialog) {
    return "ignore";
  }

  if (canGoBack) {
    return "back";
  }

  return "dismiss";
}

export interface TitleAnnouncementState {
  readonly announcement: string;
  readonly hasOpened: boolean;
  readonly lastAnnounced: {
    readonly targetKey: string;
    readonly title: string;
  } | null;
}

export const INITIAL_TITLE_ANNOUNCEMENT: TitleAnnouncementState = {
  announcement: "",
  hasOpened: false,
  lastAnnounced: null,
};

/**
 * Decides whether a screen-reader live region should announce the current
 * drawer title. Initial open with a ready title is already announced via
 * `aria-labelledby` on the dialog; subsequent content swaps (or a resolved
 * title replacing a loading placeholder) are announced politely once ready.
 */
export function nextTitleAnnouncement(
  previous: TitleAnnouncementState,
  {
    isOpen,
    isTitleReady,
    targetKey,
    title,
  }: {
    readonly isOpen: boolean;
    readonly isTitleReady: boolean;
    readonly targetKey: string;
    readonly title: string;
  }
): TitleAnnouncementState {
  if (!isOpen) {
    return INITIAL_TITLE_ANNOUNCEMENT;
  }

  if (title === "") {
    return previous;
  }

  // First render after opening: `aria-labelledby` already read the initial
  // title. If it was only a loading placeholder, mark opened without
  // `lastAnnounced` so the real title is announced once it loads.
  if (!previous.hasOpened) {
    return {
      announcement: "",
      hasOpened: true,
      lastAnnounced: isTitleReady ? { targetKey, title } : null,
    };
  }

  if (!isTitleReady) {
    return previous;
  }

  if (
    previous.lastAnnounced !== null &&
    previous.lastAnnounced.targetKey === targetKey &&
    previous.lastAnnounced.title === title
  ) {
    return previous;
  }

  // Append a non-breaking space if two distinct targets share the exact same
  // text (e.g. two unknown instructors) so assistive tech still announces it.
  const announcement =
    previous.announcement === title ? `${title}\u00A0` : title;

  return {
    announcement,
    hasOpened: true,
    lastAnnounced: { targetKey, title },
  };
}
