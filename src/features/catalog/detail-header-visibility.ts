export const DETAIL_TITLE_SELECTOR = "[data-detail-title]";
export const DETAIL_SINGLE_ACTION_SELECTOR = "[data-detail-section-action]";

export interface DetailHeaderVisibility {
  readonly isSingleActionVisible: boolean;
  readonly isTitleVisible: boolean;
}

export interface DetailVisibilityRect {
  readonly bottom: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly width: number;
}

export interface DetailVisibilityElement {
  getBoundingClientRect?: () => DetailVisibilityRect;
}

export interface DetailVisibilityViewport extends DetailVisibilityElement {
  querySelector: (selector: string) => DetailVisibilityElement | null;
}

export interface DetailVisibilityEntry {
  readonly isIntersecting: boolean;
  readonly target: DetailVisibilityElement;
}

export interface DetailVisibilityObserverLike {
  disconnect: () => void;
  observe: (target: DetailVisibilityElement) => void;
  unobserve: (target: DetailVisibilityElement) => void;
}

export interface DetailMutationObserverLike {
  disconnect: () => void;
  observe: (
    target: DetailVisibilityViewport,
    options?: MutationObserverInit
  ) => void;
}

export interface ObserveDetailVisibilityOptions {
  readonly createIntersectionObserver?: (
    onEntries: (entries: readonly DetailVisibilityEntry[]) => void
  ) => DetailVisibilityObserverLike;
  readonly createMutationObserver?: (
    onMutate: () => void
  ) => DetailMutationObserverLike;
  readonly onChange: (next: DetailHeaderVisibility) => void;
  readonly viewport: DetailVisibilityViewport;
}

function isIntersectingNow(
  element: DetailVisibilityElement,
  viewport: DetailVisibilityViewport
): boolean | null {
  if (
    typeof element.getBoundingClientRect !== "function" ||
    typeof viewport.getBoundingClientRect !== "function"
  ) {
    return null;
  }

  const elementRect = element.getBoundingClientRect();
  const viewportRect = viewport.getBoundingClientRect();

  if (
    (elementRect.width === 0 && elementRect.height === 0) ||
    (viewportRect.width === 0 && viewportRect.height === 0)
  ) {
    return null;
  }

  return (
    elementRect.bottom > viewportRect.top &&
    elementRect.top < viewportRect.bottom &&
    elementRect.right > viewportRect.left &&
    elementRect.left < viewportRect.right
  );
}

/**
 * Watches `[data-detail-title]` and `[data-detail-section-action]` inside the
 * desktop drawer scroll viewport as content loads, unmounts, or switches
 * between courses and instructors. Resets visibility whenever an element leaves
 * the DOM so the sticky header never shows stale state.
 */
export function observeDetailVisibility({
  createIntersectionObserver,
  createMutationObserver,
  onChange,
  viewport,
}: ObserveDetailVisibilityOptions): () => void {
  let observedTitle: DetailVisibilityElement | null = null;
  let observedAction: DetailVisibilityElement | null = null;
  let state: DetailHeaderVisibility = {
    isSingleActionVisible: false,
    isTitleVisible: false,
  };

  const emit = (next: DetailHeaderVisibility) => {
    if (
      next.isTitleVisible === state.isTitleVisible &&
      next.isSingleActionVisible === state.isSingleActionVisible
    ) {
      return;
    }

    state = next;
    onChange(state);
  };

  const handleIntersections = (entries: readonly DetailVisibilityEntry[]) => {
    let { isSingleActionVisible, isTitleVisible } = state;

    for (const entry of entries) {
      if (entry.target === observedTitle) {
        isTitleVisible = entry.isIntersecting;
      } else if (entry.target === observedAction) {
        isSingleActionVisible = entry.isIntersecting;
      }
    }

    emit({ isSingleActionVisible, isTitleVisible });
  };

  const intersectionObserver: DetailVisibilityObserverLike =
    createIntersectionObserver
      ? createIntersectionObserver(handleIntersections)
      : (() => {
          const nativeObserver = new IntersectionObserver(handleIntersections, {
            root: viewport instanceof Element ? viewport : null,
            threshold: 0.01,
          });

          return {
            disconnect: () => {
              nativeObserver.disconnect();
            },
            observe: (target) => {
              if (target instanceof Element) {
                nativeObserver.observe(target);
              }
            },
            unobserve: (target) => {
              if (target instanceof Element) {
                nativeObserver.unobserve(target);
              }
            },
          };
        })();

  const sync = () => {
    const nextTitle = viewport.querySelector(DETAIL_TITLE_SELECTOR);
    const nextAction = viewport.querySelector(DETAIL_SINGLE_ACTION_SELECTOR);
    let { isSingleActionVisible, isTitleVisible } = state;

    if (nextTitle !== observedTitle) {
      if (observedTitle !== null) {
        intersectionObserver.unobserve(observedTitle);
      }

      observedTitle = nextTitle;

      if (nextTitle === null) {
        isTitleVisible = false;
      } else {
        const immediate = isIntersectingNow(nextTitle, viewport);

        if (immediate !== null) {
          isTitleVisible = immediate;
        }

        intersectionObserver.observe(nextTitle);
      }
    }

    if (nextAction !== observedAction) {
      if (observedAction !== null) {
        intersectionObserver.unobserve(observedAction);
      }

      observedAction = nextAction;

      if (nextAction === null) {
        isSingleActionVisible = false;
      } else {
        const immediate = isIntersectingNow(nextAction, viewport);

        if (immediate !== null) {
          isSingleActionVisible = immediate;
        }

        intersectionObserver.observe(nextAction);
      }
    }

    emit({ isSingleActionVisible, isTitleVisible });
  };

  const mutationObserver: DetailMutationObserverLike = createMutationObserver
    ? createMutationObserver(sync)
    : (() => {
        const nativeObserver = new MutationObserver(sync);

        return {
          disconnect: () => {
            nativeObserver.disconnect();
          },
          observe: (target, options) => {
            if (target instanceof Node) {
              nativeObserver.observe(target, options);
            }
          },
        };
      })();

  mutationObserver.observe(viewport, {
    attributeFilter: ["data-detail-title", "data-detail-section-action"],
    attributes: true,
    childList: true,
    subtree: true,
  });

  sync();

  return () => {
    mutationObserver.disconnect();
    intersectionObserver.disconnect();
    observedTitle = null;
    observedAction = null;
  };
}
