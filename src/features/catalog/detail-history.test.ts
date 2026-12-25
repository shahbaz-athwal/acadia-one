import { describe, expect, test } from "bun:test";

import {
  decideCloseWatcherAction,
  getDrawerDismissAction,
  getPreviousDetailEntry,
  INITIAL_DETAIL_HISTORY,
  INITIAL_TITLE_ANNOUNCEMENT,
  nextTitleAnnouncement,
  saveDetailScroll,
  transitionDetailHistory,
  updateDetailEntryTitle,
} from "./detail-history";

describe("in-drawer navigation history", () => {
  test("tracks course -> instructor -> back with saved scroll position", () => {
    // Start closed on /courses at history index 0.
    const onCourses = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      pathname: "/courses",
      targetKey: null,
      title: "",
    });

    // Open COMP-1123 at index 1.
    const openedCourse = transitionDetailHistory(onCourses.nextState, {
      index: 1,
      key: "k1",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(openedCourse.didChangeContent).toBe(false);
    expect(openedCourse.scrollAction).toEqual({ kind: "reset" });
    expect(getPreviousDetailEntry(openedCourse.nextState)).toBeNull();
    expect(getDrawerDismissAction(openedCourse.nextState)).toEqual({
      delta: -1,
      kind: "go",
    });

    // Scroll down inside the course, then open an instructor at index 2.
    const scrolledCourse = saveDetailScroll(openedCourse.nextState, "k1", 420);
    const openedInstructor = transitionDetailHistory(scrolledCourse, {
      index: 2,
      key: "k2",
      pathname: "/courses",
      targetKey: "professor:prof-1",
      title: "Darcy Benoit",
    });

    expect(openedInstructor.didChangeContent).toBe(true);
    expect(openedInstructor.scrollAction).toEqual({ kind: "reset" });
    expect(getPreviousDetailEntry(openedInstructor.nextState)?.title).toBe(
      "COMP-1123 Computer Programming 2"
    );
    expect(getDrawerDismissAction(openedInstructor.nextState)).toEqual({
      delta: -2,
      kind: "go",
    });

    // Going back returns to the course and restores its scroll offset.
    const backToCourse = transitionDetailHistory(openedInstructor.nextState, {
      index: 1,
      key: "k1",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(backToCourse.didChangeContent).toBe(true);
    expect(backToCourse.scrollAction).toEqual({
      kind: "restore",
      scrollTop: 420,
    });
    expect(getPreviousDetailEntry(backToCourse.nextState)).toBeNull();
  });

  test("starts a new branch at the top after going back and picking another item", () => {
    let state = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      pathname: "/courses",
      targetKey: null,
      title: "",
    }).nextState;

    state = transitionDetailHistory(state, {
      index: 1,
      key: "k1",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    }).nextState;

    state = transitionDetailHistory(state, {
      index: 2,
      key: "k2",
      pathname: "/courses",
      targetKey: "professor:prof-1",
      title: "Prof A",
    }).nextState;
    state = saveDetailScroll(state, "k2", 310);

    // Go back to COMP-1123, then open a different professor (new key at index 2).
    state = transitionDetailHistory(state, {
      index: 1,
      key: "k1",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    }).nextState;

    const newBranch = transitionDetailHistory(state, {
      index: 2,
      key: "k2-new",
      pathname: "/courses",
      targetKey: "professor:prof-2",
      title: "Prof B",
    });

    expect(newBranch.scrollAction).toEqual({ kind: "reset" });
    expect(newBranch.nextState.entries).toHaveLength(2);
    expect(newBranch.nextState.entries[1]?.targetKey).toBe("professor:prof-2");
  });

  test("never uses history.go to close a drawer opened from a direct link", () => {
    const direct = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    });

    expect(getDrawerDismissAction(direct.nextState)).toEqual({
      kind: "navigate",
    });

    // Pushing deeper from a direct link still offers Back inside the drawer,
    // while dismissing the whole drawer navigates in place instead of leaving the site.
    const deeper = transitionDetailHistory(direct.nextState, {
      index: 1,
      key: "k1",
      pathname: "/courses",
      targetKey: "professor:prof-1",
      title: "Darcy Benoit",
    });

    expect(getPreviousDetailEntry(deeper.nextState)?.targetKey).toBe(
      "course:COMP-1123"
    );
    expect(getDrawerDismissAction(deeper.nextState)).toEqual({
      kind: "navigate",
    });
  });

  test("keeps updated resolved titles on previous entries for the Back button", () => {
    let state = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 1,
      key: "k1",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    }).nextState;

    state = updateDetailEntryTitle(
      state,
      "k1",
      "COMP-1123 Computer Programming 2"
    );
    state = transitionDetailHistory(state, {
      index: 2,
      key: "k2",
      pathname: "/courses",
      targetKey: "professor:prof-1",
      title: "Instructor",
    }).nextState;

    expect(getPreviousDetailEntry(state)?.title).toBe(
      "COMP-1123 Computer Programming 2"
    );
  });
});

describe("Android CloseWatcher back handling", () => {
  test("ignores back when a higher dialog is open, goes back when stacked, otherwise dismisses", () => {
    expect(
      decideCloseWatcherAction({ canGoBack: true, hasBlockingDialog: true })
    ).toBe("ignore");
    expect(
      decideCloseWatcherAction({ canGoBack: false, hasBlockingDialog: true })
    ).toBe("ignore");
    expect(
      decideCloseWatcherAction({ canGoBack: true, hasBlockingDialog: false })
    ).toBe("back");
    expect(
      decideCloseWatcherAction({ canGoBack: false, hasBlockingDialog: false })
    ).toBe("dismiss");
  });
});

describe("screen-reader title announcements", () => {
  test("skips duplicate announcement on initial open, announces swaps once resolved", () => {
    // Initial open with already-resolved title: aria-labelledby announces it.
    const initial = nextTitleAnnouncement(INITIAL_TITLE_ANNOUNCEMENT, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(initial.announcement).toBe("");

    // Navigate to an uncached instructor: placeholder is not announced.
    const loadingInstructor = nextTitleAnnouncement(initial, {
      isOpen: true,
      isTitleReady: false,
      targetKey: "professor:prof-1",
      title: "Instructor",
    });

    expect(loadingInstructor.announcement).toBe("");

    // Query resolves: instructor name is announced.
    const resolvedInstructor = nextTitleAnnouncement(loadingInstructor, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "professor:prof-1",
      title: "Darcy Benoit",
    });

    expect(resolvedInstructor.announcement).toBe("Darcy Benoit");

    // Going back to the cached course announces it immediately.
    const backToCourse = nextTitleAnnouncement(resolvedInstructor, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(backToCourse.announcement).toBe("COMP-1123 Computer Programming 2");

    // Closing resets the live region.
    const closed = nextTitleAnnouncement(backToCourse, {
      isOpen: false,
      isTitleReady: true,
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(closed).toEqual(INITIAL_TITLE_ANNOUNCEMENT);
  });

  test("announces the resolved title when initial open started on a loading placeholder", () => {
    const loading = nextTitleAnnouncement(INITIAL_TITLE_ANNOUNCEMENT, {
      isOpen: true,
      isTitleReady: false,
      targetKey: "professor:prof-1",
      title: "Instructor",
    });

    expect(loading.announcement).toBe("");

    const loaded = nextTitleAnnouncement(loading, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "professor:prof-1",
      title: "Darcy Benoit",
    });

    expect(loaded.announcement).toBe("Darcy Benoit");
  });
});
