import { describe, expect, test } from "bun:test";

import {
  EMPTY_DRAWER_HISTORY,
  shortDetailLabel,
  transitionDrawerHistory,
} from "./detail-drawer-history";

const COMP_1123 = { code: "COMP-1123", kind: "course" } as const;
const COMP_2103 = { code: "COMP-2103", kind: "course" } as const;
const PROF_QUINN = { id: "0040908", kind: "professor" } as const;

describe("desktop drawer history", () => {
  test("pushes forward navigations and restores saved scroll positions going back", () => {
    const opened = transitionDrawerHistory(
      EMPTY_DRAWER_HISTORY,
      { historyIndex: 2, label: "COMP-1123", target: COMP_1123 },
      0
    );

    expect(opened.direction).toBe("open");
    expect(opened.scrollTop).toBe(0);
    expect(opened.state.stack).toHaveLength(0);

    const toSecond = transitionDrawerHistory(
      opened.state,
      { historyIndex: 3, label: "COMP-2103", target: COMP_2103 },
      480
    );

    expect(toSecond.direction).toBe("forward");
    expect(toSecond.scrollTop).toBe(0);
    expect(toSecond.state.stack.map(({ label }) => label)).toEqual([
      "COMP-1123",
    ]);

    const toProf = transitionDrawerHistory(
      toSecond.state,
      { historyIndex: 4, label: "Instructor", target: PROF_QUINN },
      315
    );

    expect(toProf.direction).toBe("forward");
    expect(toProf.scrollTop).toBe(0);
    expect(toProf.state.stack.map(({ label }) => label)).toEqual([
      "COMP-1123",
      "COMP-2103",
    ]);

    // Back to COMP-2103 restores 315px.
    const backToSecond = transitionDrawerHistory(
      toProf.state,
      { historyIndex: 3, label: "COMP-2103", target: COMP_2103 },
      200
    );

    expect(backToSecond.direction).toBe("back");
    expect(backToSecond.scrollTop).toBe(315);
    expect(backToSecond.state.stack.map(({ label }) => label)).toEqual([
      "COMP-1123",
    ]);

    // Back to COMP-1123 restores 480px and leaves no Back entry.
    const backToFirst = transitionDrawerHistory(
      backToSecond.state,
      { historyIndex: 2, label: "COMP-1123", target: COMP_1123 },
      100
    );

    expect(backToFirst.direction).toBe("back");
    expect(backToFirst.scrollTop).toBe(480);
    expect(backToFirst.state.stack).toHaveLength(0);
  });

  test("distinguishes a circular forward link from going back", () => {
    const opened = transitionDrawerHistory(
      EMPTY_DRAWER_HISTORY,
      { historyIndex: 1, label: "COMP-1123", target: COMP_1123 },
      0
    );
    const toSecond = transitionDrawerHistory(
      opened.state,
      { historyIndex: 2, label: "COMP-2103", target: COMP_2103 },
      520
    );
    // Clicking COMP-1123 inside COMP-2103 pushes forward (index 3), starting at top.
    const circularForward = transitionDrawerHistory(
      toSecond.state,
      { historyIndex: 3, label: "COMP-1123", target: COMP_1123 },
      180
    );

    expect(circularForward.direction).toBe("forward");
    expect(circularForward.scrollTop).toBe(0);
    expect(circularForward.state.stack.map(({ label }) => label)).toEqual([
      "COMP-1123",
      "COMP-2103",
    ]);

    // Going back from the circular entry returns to COMP-2103 at 180px.
    const back = transitionDrawerHistory(
      circularForward.state,
      { historyIndex: 2, label: "COMP-2103", target: COMP_2103 },
      40
    );

    expect(back.direction).toBe("back");
    expect(back.scrollTop).toBe(180);
    expect(back.state.stack.map(({ label }) => label)).toEqual(["COMP-1123"]);
  });

  test("preserves resolved instructor names when pushing forward and resets on close", () => {
    const opened = transitionDrawerHistory(
      EMPTY_DRAWER_HISTORY,
      { historyIndex: 1, label: "Instructor", target: PROF_QUINN },
      0
    );
    const toCourse = transitionDrawerHistory(
      opened.state,
      { historyIndex: 2, label: "COMP-1123", target: COMP_1123 },
      240,
      "Danielle Quinn"
    );

    expect(toCourse.state.stack.at(-1)?.label).toBe("Danielle Quinn");

    const closed = transitionDrawerHistory(toCourse.state, null, 90);

    expect(closed.direction).toBe("close");
    expect(closed.state).toEqual(EMPTY_DRAWER_HISTORY);
  });

  test("replaces in place without adding a Back entry", () => {
    const opened = transitionDrawerHistory(
      EMPTY_DRAWER_HISTORY,
      { historyIndex: 5, label: "COMP-1123", target: COMP_1123 },
      0
    );
    const replaced = transitionDrawerHistory(
      opened.state,
      { historyIndex: 5, label: "COMP-2103", target: COMP_2103 },
      300
    );

    expect(replaced.direction).toBe("replace");
    expect(replaced.scrollTop).toBe(0);
    expect(replaced.state.stack).toHaveLength(0);
    expect(replaced.state.current?.target).toEqual(COMP_2103);
  });

  test("builds crisp labels for Back buttons", () => {
    expect(
      shortDetailLabel(COMP_1123, "COMP-1123 Computer Programming 2")
    ).toBe("COMP-1123");
    expect(shortDetailLabel(PROF_QUINN, "Danielle Quinn")).toBe(
      "Danielle Quinn"
    );
    expect(shortDetailLabel(PROF_QUINN, "")).toBe("Instructor");
  });
});
