import { describe, expect, test } from "bun:test";

import {
  decideCloseWatcherAction,
  getCurrentDetailEntry,
  getDrawerDismissAction,
  getPreviousDetailEntry,
  INITIAL_DETAIL_HISTORY,
  INITIAL_TITLE_ANNOUNCEMENT,
  nextTitleAnnouncement,
  saveDetailScroll,
  shortDetailLabel,
  transitionDetailHistory,
  updateDetailEntryTitle,
} from "./detail-history";

const COMP_1123 = { code: "COMP-1123", kind: "course" } as const;
const PROF_QUINN = { id: "0040908", kind: "professor" } as const;

describe("in-drawer navigation history", () => {
  test("tracks course -> instructor -> back -> forward with saved scroll positions", () => {
    // Start closed on /courses at history index 0.
    const onCourses = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      label: "",
      pathname: "/courses",
      targetKey: null,
      title: "",
    });

    // Open COMP-1123 at index 1.
    const openedCourse = transitionDetailHistory(onCourses.nextState, {
      index: 1,
      key: "k1",
      label: "COMP-1123",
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
      label: "Darcy Benoit",
      pathname: "/courses",
      targetKey: "professor:prof-1",
      title: "Darcy Benoit",
    });

    expect(openedInstructor.didChangeContent).toBe(true);
    expect(openedInstructor.scrollAction).toEqual({ kind: "reset" });
    expect(getPreviousDetailEntry(openedInstructor.nextState)?.label).toBe(
      "COMP-1123"
    );
    expect(getDrawerDismissAction(openedInstructor.nextState)).toEqual({
      delta: -2,
      kind: "go",
    });

    // Scroll instructor, then go back to the course -> restores 420px.
    const scrolledInstructor = saveDetailScroll(
      openedInstructor.nextState,
      "k2",
      260
    );
    const backToCourse = transitionDetailHistory(scrolledInstructor, {
      index: 1,
      key: "k1",
      label: "COMP-1123",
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

    // Browser Forward returns to the instructor at 260px.
    const forwardToInstructor = transitionDetailHistory(
      backToCourse.nextState,
      {
        index: 2,
        key: "k2",
        label: "Darcy Benoit",
        pathname: "/courses",
        targetKey: "professor:prof-1",
        title: "Darcy Benoit",
      }
    );

    expect(forwardToInstructor.didChangeContent).toBe(true);
    expect(forwardToInstructor.scrollAction).toEqual({
      kind: "restore",
      scrollTop: 260,
    });
    expect(getPreviousDetailEntry(forwardToInstructor.nextState)?.label).toBe(
      "COMP-1123"
    );
  });

  test("distinguishes a circular forward link from going back", () => {
    let state = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      label: "",
      pathname: "/courses",
      targetKey: null,
      title: "",
    }).nextState;

    state = transitionDetailHistory(state, {
      index: 1,
      key: "k1",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    }).nextState;
    state = saveDetailScroll(state, "k1", 520);

    state = transitionDetailHistory(state, {
      index: 2,
      key: "k2",
      label: "COMP-2103",
      pathname: "/courses",
      targetKey: "course:COMP-2103",
      title: "COMP-2103",
    }).nextState;
    state = saveDetailScroll(state, "k2", 180);

    // Clicking COMP-1123 again from COMP-2103 pushes forward at index 3, starting at top.
    const circularForward = transitionDetailHistory(state, {
      index: 3,
      key: "k3",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    });

    expect(circularForward.didChangeContent).toBe(true);
    expect(circularForward.scrollAction).toEqual({ kind: "reset" });
    expect(getPreviousDetailEntry(circularForward.nextState)?.label).toBe(
      "COMP-2103"
    );
    expect(getDrawerDismissAction(circularForward.nextState)).toEqual({
      delta: -3,
      kind: "go",
    });

    // Going back from the circular entry returns to COMP-2103 at 180px.
    const back = transitionDetailHistory(circularForward.nextState, {
      index: 2,
      key: "k2",
      label: "COMP-2103",
      pathname: "/courses",
      targetKey: "course:COMP-2103",
      title: "COMP-2103",
    });

    expect(back.didChangeContent).toBe(true);
    expect(back.scrollAction).toEqual({ kind: "restore", scrollTop: 180 });
    expect(getPreviousDetailEntry(back.nextState)?.label).toBe("COMP-1123");

    // Going back again returns to the first COMP-1123 at 520px.
    const backAgain = transitionDetailHistory(back.nextState, {
      index: 1,
      key: "k1",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    });

    expect(backAgain.scrollAction).toEqual({ kind: "restore", scrollTop: 520 });
    expect(getPreviousDetailEntry(backAgain.nextState)).toBeNull();
  });

  test("starts a new branch at the top after going back and picking another item", () => {
    let state = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      label: "",
      pathname: "/courses",
      targetKey: null,
      title: "",
    }).nextState;

    state = transitionDetailHistory(state, {
      index: 1,
      key: "k1",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    }).nextState;

    state = transitionDetailHistory(state, {
      index: 2,
      key: "k2",
      label: "Prof A",
      pathname: "/courses",
      targetKey: "professor:prof-1",
      title: "Prof A",
    }).nextState;
    state = saveDetailScroll(state, "k2", 310);

    // Go back to COMP-1123, then open a different professor (new key at index 2).
    state = transitionDetailHistory(state, {
      index: 1,
      key: "k1",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    }).nextState;

    const newBranch = transitionDetailHistory(state, {
      index: 2,
      key: "k2-new",
      label: "Prof B",
      pathname: "/courses",
      targetKey: "professor:prof-2",
      title: "Prof B",
    });

    expect(newBranch.scrollAction).toEqual({ kind: "reset" });
    expect(newBranch.nextState.entries).toHaveLength(2);
    expect(newBranch.nextState.entries[1]?.targetKey).toBe("professor:prof-2");
  });

  test("replaces in place at the same history index without adding a Back entry", () => {
    const opened = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 5,
      key: "k5",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123",
    });

    const replaced = transitionDetailHistory(opened.nextState, {
      index: 5,
      key: "k5-replaced",
      label: "COMP-2103",
      pathname: "/courses",
      targetKey: "course:COMP-2103",
      title: "COMP-2103",
    });

    expect(replaced.didChangeContent).toBe(true);
    expect(replaced.scrollAction).toEqual({ kind: "reset" });
    expect(getPreviousDetailEntry(replaced.nextState)).toBeNull();
    expect(getCurrentDetailEntry(replaced.nextState)?.targetKey).toBe(
      "course:COMP-2103"
    );
  });

  test("never uses history.go to close a drawer opened from a direct link", () => {
    const direct = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 0,
      key: "k0",
      label: "COMP-1123",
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
      label: "Darcy Benoit",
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

  test("keeps updated resolved titles and labels on previous entries for the Back button", () => {
    let state = transitionDetailHistory(INITIAL_DETAIL_HISTORY, {
      index: 1,
      key: "k1",
      label: "Instructor",
      pathname: "/courses",
      targetKey: "professor:0040908",
      title: "Instructor",
    }).nextState;

    state = updateDetailEntryTitle(
      state,
      "k1",
      "Danielle Quinn",
      "Danielle Quinn"
    );
    state = transitionDetailHistory(state, {
      index: 2,
      key: "k2",
      label: "COMP-1123",
      pathname: "/courses",
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    }).nextState;

    expect(getPreviousDetailEntry(state)?.label).toBe("Danielle Quinn");
    expect(getPreviousDetailEntry(state)?.title).toBe("Danielle Quinn");
  });

  test("builds crisp short labels for Back buttons", () => {
    expect(
      shortDetailLabel(COMP_1123, "COMP-1123 Computer Programming 2")
    ).toBe("COMP-1123");
    expect(shortDetailLabel(PROF_QUINN, "Danielle Quinn")).toBe(
      "Danielle Quinn"
    );
    expect(shortDetailLabel(PROF_QUINN, "")).toBe("Instructor");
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
    const initial = nextTitleAnnouncement(INITIAL_TITLE_ANNOUNCEMENT, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(initial.announcement).toBe("");

    const loadingInstructor = nextTitleAnnouncement(initial, {
      isOpen: true,
      isTitleReady: false,
      targetKey: "professor:prof-1",
      title: "Instructor",
    });

    expect(loadingInstructor.announcement).toBe("");

    const resolvedInstructor = nextTitleAnnouncement(loadingInstructor, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "professor:prof-1",
      title: "Darcy Benoit",
    });

    expect(resolvedInstructor.announcement).toBe("Darcy Benoit");

    const backToCourse = nextTitleAnnouncement(resolvedInstructor, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });

    expect(backToCourse.announcement).toBe("COMP-1123 Computer Programming 2");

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

  test("distinguishes consecutive different targets that share the same announcement text", () => {
    const initial = nextTitleAnnouncement(INITIAL_TITLE_ANNOUNCEMENT, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "course:COMP-1123",
      title: "COMP-1123 Computer Programming 2",
    });
    const firstMissing = nextTitleAnnouncement(initial, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "professor:missing-1",
      title: "This instructor isn't here",
    });
    const secondMissing = nextTitleAnnouncement(firstMissing, {
      isOpen: true,
      isTitleReady: true,
      targetKey: "professor:missing-2",
      title: "This instructor isn't here",
    });

    expect(firstMissing.announcement).toBe("This instructor isn't here");
    expect(secondMissing.announcement).not.toBe(firstMissing.announcement);
    expect(secondMissing.announcement.trim()).toBe(
      "This instructor isn't here"
    );
  });
});
