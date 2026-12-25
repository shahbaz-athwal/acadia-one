import { describe, expect, test } from "bun:test";

import {
  DETAIL_SINGLE_ACTION_SELECTOR,
  DETAIL_TITLE_SELECTOR,
  observeDetailVisibility,
} from "./detail-header-visibility";
import type {
  DetailHeaderVisibility,
  DetailVisibilityElement,
  DetailVisibilityEntry,
  DetailVisibilityRect,
  DetailVisibilityViewport,
} from "./detail-header-visibility";

const EMPTY_RECT: DetailVisibilityRect = {
  bottom: 0,
  height: 0,
  left: 0,
  right: 0,
  top: 0,
  width: 0,
};

function makeFakeElement(
  rect: DetailVisibilityRect = EMPTY_RECT
): DetailVisibilityElement {
  return {
    getBoundingClientRect: () => rect,
  };
}

function createHarness(viewportRect: DetailVisibilityRect = EMPTY_RECT) {
  let titleEl: DetailVisibilityElement | null = null;
  let actionEl: DetailVisibilityElement | null = null;
  const observed = new Set<DetailVisibilityElement>();
  const updates: DetailHeaderVisibility[] = [];
  let notifyEntries:
    | ((entries: readonly DetailVisibilityEntry[]) => void)
    | null = null;
  let notifyMutate: (() => void) | null = null;

  const viewport: DetailVisibilityViewport = {
    getBoundingClientRect: () => viewportRect,
    querySelector: (selector) => {
      if (selector === DETAIL_TITLE_SELECTOR) {
        return titleEl;
      }

      if (selector === DETAIL_SINGLE_ACTION_SELECTOR) {
        return actionEl;
      }

      return null;
    },
  };

  const stop = observeDetailVisibility({
    createIntersectionObserver: (onEntries) => {
      notifyEntries = onEntries;

      return {
        disconnect: () => {
          observed.clear();
        },
        observe: (target) => {
          observed.add(target);
        },
        unobserve: (target) => {
          observed.delete(target);
        },
      };
    },
    createMutationObserver: (onMutate) => {
      notifyMutate = onMutate;

      return {
        disconnect: () => {
          notifyMutate = null;
        },
        observe: () => {
          // Recorded via mutation trigger capture.
        },
      };
    },
    onChange: (next) => {
      updates.push(next);
    },
    viewport,
  });

  return {
    intersect: (target: DetailVisibilityElement, isIntersecting: boolean) => {
      notifyEntries?.([{ isIntersecting, target }]);
    },
    observed,
    setElements: (next: {
      readonly action?: DetailVisibilityElement | null;
      readonly title?: DetailVisibilityElement | null;
    }) => {
      if ("title" in next) {
        titleEl = next.title ?? null;
      }

      if ("action" in next) {
        actionEl = next.action ?? null;
      }

      notifyMutate?.();
    },
    stop,
    updates,
  };
}

describe("observeDetailVisibility", () => {
  test("observes title and action when they mount after a loading skeleton", () => {
    const harness = createHarness();

    expect(harness.observed.size).toBe(0);
    expect(harness.updates).toEqual([]);

    const title = makeFakeElement();
    const action = makeFakeElement();

    harness.setElements({ action, title });
    expect(harness.observed.has(title)).toBe(true);
    expect(harness.observed.has(action)).toBe(true);

    harness.intersect(title, true);
    harness.intersect(action, true);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: true,
      isTitleVisible: true,
    });

    // Scroll title out while action is still in view.
    harness.intersect(title, false);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: true,
      isTitleVisible: false,
    });

    // Scroll action out too.
    harness.intersect(action, false);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: false,
      isTitleVisible: false,
    });

    harness.stop();
  });

  test("unobserves old nodes, ignores stale entries, and resets when elements disappear", () => {
    const harness = createHarness();
    const courseATitle = makeFakeElement();
    const courseAAction = makeFakeElement();

    harness.setElements({ action: courseAAction, title: courseATitle });
    harness.intersect(courseATitle, true);
    harness.intersect(courseAAction, true);

    // Move to a loading skeleton (both elements unmount).
    harness.setElements({ action: null, title: null });
    expect(harness.observed.size).toBe(0);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: false,
      isTitleVisible: false,
    });

    // Stale intersection event from course A is ignored.
    harness.intersect(courseATitle, true);
    harness.intersect(courseAAction, true);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: false,
      isTitleVisible: false,
    });

    // Move to instructor (title only) then course B (title + action).
    const instructorTitle = makeFakeElement();

    harness.setElements({ action: null, title: instructorTitle });
    harness.intersect(instructorTitle, true);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: false,
      isTitleVisible: true,
    });

    const courseBTitle = makeFakeElement();
    const courseBAction = makeFakeElement();

    harness.setElements({ action: courseBAction, title: courseBTitle });
    expect(harness.observed.has(instructorTitle)).toBe(false);
    expect(harness.observed.has(courseBTitle)).toBe(true);
    expect(harness.observed.has(courseBAction)).toBe(true);

    harness.intersect(courseBTitle, false);
    harness.intersect(courseBAction, false);
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: false,
      isTitleVisible: false,
    });

    harness.stop();
  });

  test("initializes visibility immediately from bounding rects when layout is available", () => {
    const viewportRect = {
      bottom: 800,
      height: 740,
      left: 600,
      right: 1280,
      top: 60,
      width: 680,
    };
    const harness = createHarness(viewportRect);
    const visibleTitle = makeFakeElement({
      bottom: 140,
      height: 40,
      left: 624,
      right: 1200,
      top: 100,
      width: 576,
    });
    const scrolledPastAction = makeFakeElement({
      bottom: 40,
      height: 32,
      left: 1100,
      right: 1200,
      top: 8,
      width: 100,
    });

    harness.setElements({ action: scrolledPastAction, title: visibleTitle });
    expect(harness.updates.at(-1)).toEqual({
      isSingleActionVisible: false,
      isTitleVisible: true,
    });

    harness.stop();
  });
});
