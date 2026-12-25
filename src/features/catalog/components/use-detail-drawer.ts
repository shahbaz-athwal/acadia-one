import { useQuery } from "@tanstack/react-query";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import { accountQuery } from "@/features/account/api/account";
import {
  courseQuery,
  filterOptionsQuery,
  liveSeatsQuery,
  professorQuery,
} from "@/features/catalog/api/catalog";
import {
  decideCloseWatcherAction,
  getDrawerDismissAction,
  getPreviousDetailEntry,
  INITIAL_DETAIL_HISTORY,
  INITIAL_TITLE_ANNOUNCEMENT,
  nextTitleAnnouncement,
  saveDetailScroll,
  shortDetailLabel,
  transitionDetailHistory,
  updateDetailEntryTitle,
} from "@/features/catalog/detail-history";
import type {
  CloseWatcherAction,
  DetailHistoryState,
  TitleAnnouncementState,
} from "@/features/catalog/detail-history";
import {
  detailTargetKey,
  MAX_DETAIL_CODE,
  parseDetailParam,
  parseLegacyDetailHref,
} from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";
import { groupByTerm } from "@/features/catalog/term-groups";
import type { SectionView } from "@/features/catalog/types";
import { schedulesQuery } from "@/features/schedule/api/schedules";
import { getActiveSchedule } from "@/features/schedule/components/use-active-schedule";
import { formatTerm } from "@/lib/format";

const TRANSIENT_OVERLAY_SELECTOR =
  "[role='dialog'], [role='alertdialog'], [role='listbox'], [data-base-ui-portal]";
const INTERACTIVE_TRIGGER_SELECTOR =
  "a[href], button, [tabindex]:not([tabindex='-1'])";
const SCROLL_RESTORE_WINDOW_MS = 800;

export interface DetailScrollRequest {
  readonly focusPopup: boolean;
  readonly id: number;
  readonly scrollTop: number;
}

export interface DetailDrawerPresentationProps {
  readonly announcement: string;
  readonly backLabel: string | null;
  readonly children: ReactNode;
  readonly consumedScrollRequestIdRef: RefObject<number | null>;
  readonly currentScrollTopRef: RefObject<number>;
  readonly getFinalFocus: () => boolean | HTMLElement;
  readonly isOpen: boolean;
  readonly onBack: () => void;
  readonly onCloseWatcher: (hasBlockingDialog: boolean) => CloseWatcherAction;
  readonly onDismiss: () => void;
  readonly onScrollChange: (scrollTop: number) => void;
  readonly scrollRequest: DetailScrollRequest | null;
  readonly target: DetailTarget | null;
  readonly title: string;
}

interface SavedClosedPage {
  readonly index: number;
  readonly pageHref: string;
  readonly pathname: string;
  readonly scrollX: number;
  readonly scrollY: number;
}

function stripDetailFromHref(pathname: string, searchStr: string): string {
  const params = new URLSearchParams(searchStr);

  params.delete("detail");

  const rest = params.toString();

  return rest === "" ? pathname : `${pathname}?${rest}`;
}

function parseDetailFromRouterLocation(location: {
  readonly pathname: string;
  readonly searchStr: string;
}): DetailTarget | null {
  const detail = new URLSearchParams(location.searchStr).get("detail");
  const fromSearch = parseDetailParam(detail ?? undefined);

  if (fromSearch !== null) {
    return fromSearch;
  }

  return parseLegacyDetailHref(location.pathname);
}

function hasActiveDetailInRouterLocation(location: {
  readonly pathname: string;
  readonly searchStr: string;
}): boolean {
  return parseDetailFromRouterLocation(location) !== null;
}

function isInsideTransientOverlay(element: Element): boolean {
  return element.closest(TRANSIENT_OVERLAY_SELECTOR) !== null;
}

function resolveOpenerElement(
  lastOutsideTrigger: HTMLElement | null
): HTMLElement | null {
  const { activeElement } = document;

  if (
    activeElement instanceof HTMLElement &&
    activeElement !== document.body &&
    !isInsideTransientOverlay(activeElement)
  ) {
    return activeElement;
  }

  if (lastOutsideTrigger?.isConnected === true) {
    return lastOutsideTrigger;
  }

  return null;
}

/** Scrolls the drawer to `[data-detail-sections]` and moves focus to its `<h2>`. */
export function scrollToDetailSections(root: HTMLElement | null) {
  if (root === null) {
    return;
  }

  const section = root.querySelector<HTMLElement>("[data-detail-sections]");

  if (section === null) {
    return;
  }

  const prefersReducedMotion = globalThis.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  section.scrollIntoView({
    behavior: prefersReducedMotion ? "auto" : "smooth",
    block: "start",
  });

  const heading = section.querySelector<HTMLElement>("h2");

  heading?.focus({ preventScroll: true });
}

export interface CachedDetailMeta {
  readonly announcementTitle: string;
  readonly courseHeader: {
    readonly code: string;
    readonly title: string;
  } | null;
  readonly isReady: boolean;
  readonly shortLabel: string;
  readonly title: string;
}

/**
 * Reads cached course/instructor metadata populated by the detail view without
 * starting fetches. Shared by `DetailDrawer`, desktop header and announcements.
 */
export function useCachedDetailMeta(
  target: DetailTarget | null
): CachedDetailMeta {
  const courseCode = target?.kind === "course" ? target.code : "";
  const professorId = target?.kind === "professor" ? target.id : "";
  const course = useQuery({
    ...courseQuery(courseCode),
    enabled: false,
  });
  const professor = useQuery({
    ...professorQuery(professorId),
    enabled: false,
  });

  if (target === null) {
    return {
      announcementTitle: "",
      courseHeader: null,
      isReady: false,
      shortLabel: "",
      title: "",
    };
  }

  if (target.kind === "course") {
    const shown = target.code.toUpperCase().slice(0, MAX_DETAIL_CODE);

    if (course.data?.status === "found") {
      const fullTitle = `${course.data.course.code} ${course.data.course.title}`;

      return {
        announcementTitle: fullTitle,
        courseHeader: {
          code: course.data.course.code,
          title: course.data.course.title,
        },
        isReady: true,
        shortLabel: shortDetailLabel(target, fullTitle),
        title: fullTitle,
      };
    }

    if (course.data?.status === "not_found") {
      return {
        announcementTitle: `There is no course ${shown}`,
        courseHeader: null,
        isReady: true,
        shortLabel: shown,
        title: shown,
      };
    }

    return {
      announcementTitle: course.isError ? "This course didn't load" : shown,
      courseHeader: null,
      isReady: course.isError,
      shortLabel: shown,
      title: shown,
    };
  }

  if (professor.data?.status === "found") {
    return {
      announcementTitle: professor.data.name,
      courseHeader: null,
      isReady: true,
      shortLabel: shortDetailLabel(target, professor.data.name),
      title: professor.data.name,
    };
  }

  if (professor.data?.status === "not_found") {
    return {
      announcementTitle: "This instructor isn't here",
      courseHeader: null,
      isReady: true,
      shortLabel: "Instructor",
      title: "Instructor",
    };
  }

  return {
    announcementTitle: professor.isError
      ? "This instructor didn't load"
      : "Instructor",
    courseHeader: null,
    isReady: professor.isError,
    shortLabel: "Instructor",
    title: "Instructor",
  };
}

export type CachedCourseAction =
  | { readonly kind: "none" }
  | {
      readonly kind: "single";
      readonly section: SectionView;
      readonly termLabel: string;
    }
  | {
      readonly addedCodes: readonly string[];
      readonly kind: "multiple";
      readonly totalOpen: number;
    };

/**
 * Reads cached open sections and schedule state for a course without starting
 * requests. Shared by the desktop sticky header and mobile sticky footer.
 */
export function useCachedCourseAction(code: string): CachedCourseAction {
  const course = useQuery({
    ...courseQuery(code),
    enabled: false,
  });
  const account = useQuery({
    ...accountQuery(),
    enabled: false,
  });
  const live = useQuery({
    ...liveSeatsQuery(code),
    enabled: false,
  });
  const options = useQuery({
    ...filterOptionsQuery(),
    enabled: false,
  });
  const schedules = useQuery({
    ...schedulesQuery(),
    enabled: false,
  });

  if (code === "" || course.data?.status !== "found") {
    return { kind: "none" };
  }

  const sections =
    account.data?.areSeatChecksOn === true && live.data?.isLive === true
      ? live.data.sections
      : course.data.course.sections;
  const openGroups = groupByTerm(options.data?.terms ?? [], sections).filter(
    (group) => !group.isPast
  );
  const openSections = openGroups.flatMap((group) => group.sections);

  if (openSections.length === 0) {
    return { kind: "none" };
  }

  if (openSections.length === 1) {
    const [onlyGroup] = openGroups;
    const [onlySection] = openSections;

    if (onlyGroup === undefined || onlySection === undefined) {
      return { kind: "none" };
    }

    return {
      kind: "single",
      section: onlySection,
      termLabel: formatTerm(onlyGroup.term.name),
    };
  }

  const allSchedules = schedules.data?.schedules ?? [];
  const addedCodes = openGroups.flatMap((group) => {
    const active = getActiveSchedule(allSchedules, group.term.code);
    const ids = new Set(active?.entries.map(({ sectionId }) => sectionId));

    return group.sections
      .filter((section) => ids.has(section.id))
      .map((section) => section.sectionCode);
  });

  return {
    addedCodes,
    kind: "multiple",
    totalOpen: openSections.length,
  };
}

/** Reads whether a cached professor has any sections to jump to. */
export function useCachedProfessorHasSections(id: string): boolean {
  const professor = useQuery({
    ...professorQuery(id),
    enabled: false,
  });

  return (
    id !== "" &&
    professor.data?.status === "found" &&
    professor.data.sections.length > 0
  );
}

/**
 * Shared drawer controller living above the desktop/mobile viewport split so
 * history, scroll positions, opener focus, double-close guards and Back/Close
 * stay intact across resizes and rotations past 768 px.
 */
export function useDetailDrawerController({
  closeDetail,
  isOpen,
  meta,
  target,
}: {
  readonly closeDetail: () => Promise<void>;
  readonly isOpen: boolean;
  readonly meta: CachedDetailMeta;
  readonly target: DetailTarget | null;
}) {
  const router = useRouter();
  const location = useRouterState({
    select: (state) => ({
      index: state.location.state.__TSR_index ?? 0,
      key:
        state.location.state.__TSR_key ??
        state.location.state.key ??
        state.location.href,
      pageHref: stripDetailFromHref(
        state.location.pathname,
        state.location.searchStr
      ),
      pathname: state.location.pathname,
      targetKey: detailTargetKey(parseDetailFromRouterLocation(state.location)),
    }),
  });
  const targetKey = detailTargetKey(target) ?? "";
  const expectedTargetKey = isOpen && targetKey !== "" ? targetKey : null;
  const isLocationSynced = location.targetKey === expectedTargetKey;

  const historyRef = useRef<DetailHistoryState>(INITIAL_DETAIL_HISTORY);
  const activeKeyRef = useRef(location.key);
  const currentScrollTopRef = useRef(0);
  const lastClosedPageRef = useRef<SavedClosedPage | null>(null);
  const pageScrollRef = useRef<SavedClosedPage | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const lastOutsideTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const dismissedKeyRef = useRef<string | null>(null);
  const backPendingKeyRef = useRef<string | null>(null);
  const scrollRequestIdRef = useRef(0);
  const consumedScrollRequestIdRef = useRef<number | null>(null);
  const metaRef = useRef(meta);

  const [backLabel, setBackLabel] = useState<string | null>(null);
  const [dismissingKey, setDismissingKey] = useState<string | null>(null);
  const [scrollRequest, setScrollRequest] =
    useState<DetailScrollRequest | null>(null);
  const [announcementState, setAnnouncementState] =
    useState<TitleAnnouncementState>(INITIAL_TITLE_ANNOUNCEMENT);

  if (dismissingKey !== null && (!isOpen || dismissingKey !== location.key)) {
    setDismissingKey(null);
  }

  const effectiveOpen = isOpen && dismissingKey !== location.key;

  const nextAnnouncement = nextTitleAnnouncement(announcementState, {
    isOpen: effectiveOpen,
    isTitleReady: meta.isReady,
    targetKey,
    title: meta.announcementTitle,
  });

  if (nextAnnouncement !== announcementState) {
    setAnnouncementState(nextAnnouncement);
  }

  useLayoutEffect(() => {
    metaRef.current = meta;
  }, [meta]);

  // Capture the last closed page scroll and clicked trigger (Safari/Firefox do
  // not focus clicked links, so we remember the trigger to return focus later).
  useEffect(() => {
    if (isOpen || !isLocationSynced) {
      return () => {
        // Frozen while the drawer is open or navigating into one.
      };
    }

    const captureScroll = () => {
      lastClosedPageRef.current = {
        index: location.index,
        pageHref: location.pageHref,
        pathname: location.pathname,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      };
    };

    const captureTrigger = (event: KeyboardEvent | MouseEvent) => {
      if (
        event instanceof KeyboardEvent &&
        event.key !== "Enter" &&
        event.key !== " "
      ) {
        return;
      }

      const eventTarget = event.target;

      if (!(eventTarget instanceof Element)) {
        return;
      }

      if (isInsideTransientOverlay(eventTarget)) {
        lastOutsideTriggerRef.current = null;

        return;
      }

      const interactive = eventTarget.closest<HTMLElement>(
        INTERACTIVE_TRIGGER_SELECTOR
      );

      if (interactive !== null) {
        lastOutsideTriggerRef.current = interactive;
      }
    };

    captureScroll();
    window.addEventListener("scroll", captureScroll, { passive: true });
    document.addEventListener("click", captureTrigger, true);
    document.addEventListener("keydown", captureTrigger, true);

    return () => {
      window.removeEventListener("scroll", captureScroll);
      document.removeEventListener("click", captureTrigger, true);
      document.removeEventListener("keydown", captureTrigger, true);
    };
  }, [
    isLocationSynced,
    isOpen,
    location.index,
    location.pageHref,
    location.pathname,
  ]);

  // Keep the active history entry's resolved title and short Back label fresh.
  useEffect(() => {
    if (!isOpen || !meta.isReady || meta.title === "") {
      return;
    }

    historyRef.current = updateDetailEntryTitle(
      historyRef.current,
      location.key,
      meta.title,
      meta.shortLabel
    );
    setBackLabel(getPreviousDetailEntry(historyRef.current)?.label ?? null);
  }, [isOpen, location.key, meta.isReady, meta.shortLabel, meta.title]);

  // Preserve the underlying page's scroll offset when closing back to the exact
  // same underlying page (ignoring navigations to different search filters),
  // and capture the opener element on open.
  useLayoutEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      openerRef.current = resolveOpenerElement(lastOutsideTriggerRef.current);
      pageScrollRef.current = lastClosedPageRef.current ?? {
        index: location.index,
        pageHref: location.pageHref,
        pathname: location.pathname,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      };
    }

    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;

      const saved = pageScrollRef.current;

      if (saved !== null && saved.pageHref === location.pageHref) {
        let isCancelled = false;
        const cancel = () => {
          isCancelled = true;
        };
        const restore = () => {
          if (isCancelled) {
            return;
          }

          if (
            Math.abs(window.scrollY - saved.scrollY) > 1 ||
            Math.abs(window.scrollX - saved.scrollX) > 1
          ) {
            window.scrollTo({
              behavior: "instant",
              left: saved.scrollX,
              top: saved.scrollY,
            });
          }
        };

        window.addEventListener("touchstart", cancel, {
          once: true,
          passive: true,
        });
        window.addEventListener("wheel", cancel, { once: true, passive: true });
        restore();

        const frameId = window.requestAnimationFrame(restore);
        const timerId = window.setTimeout(restore, 50);

        return () => {
          isCancelled = true;
          window.cancelAnimationFrame(frameId);
          window.clearTimeout(timerId);
          window.removeEventListener("touchstart", cancel);
          window.removeEventListener("wheel", cancel);
        };
      }
    }

    wasOpenRef.current = isOpen;

    return () => {
      // No pending restore to cancel.
    };
  }, [isOpen, location.index, location.pageHref, location.pathname]);

  // Advance in-drawer history on location changes and request scroll reset or
  // restoration from the active presentation.
  useLayoutEffect(() => {
    if (!isLocationSynced) {
      return;
    }

    if (dismissedKeyRef.current !== location.key || !isOpen) {
      dismissedKeyRef.current = null;
    }

    if (backPendingKeyRef.current !== location.key || !isOpen) {
      backPendingKeyRef.current = null;
    }

    const latestClosed = lastClosedPageRef.current;

    if (
      latestClosed !== null &&
      (historyRef.current.entries.length === 0 || !isOpen)
    ) {
      historyRef.current = {
        ...historyRef.current,
        lastClosed: {
          index: latestClosed.index,
          pathname: latestClosed.pathname,
        },
      };
    }

    const transition = transitionDetailHistory(historyRef.current, {
      index: location.index,
      key: location.key,
      label: metaRef.current.shortLabel,
      pathname: location.pathname,
      targetKey: isOpen && targetKey !== "" ? targetKey : null,
      title: metaRef.current.title,
    });

    historyRef.current = transition.nextState;
    activeKeyRef.current = location.key;
    setBackLabel(getPreviousDetailEntry(transition.nextState)?.label ?? null);

    if (!isOpen) {
      currentScrollTopRef.current = 0;
      setScrollRequest(null);

      return;
    }

    if (transition.scrollAction !== null) {
      const desired =
        transition.scrollAction.kind === "restore"
          ? transition.scrollAction.scrollTop
          : 0;

      currentScrollTopRef.current = desired;
      scrollRequestIdRef.current += 1;
      setScrollRequest({
        focusPopup: transition.didChangeContent,
        id: scrollRequestIdRef.current,
        scrollTop: desired,
      });
    }
  }, [
    isLocationSynced,
    isOpen,
    location.index,
    location.key,
    location.pathname,
    targetKey,
  ]);

  const handleScrollChange = (scrollTop: number) => {
    currentScrollTopRef.current = scrollTop;
    historyRef.current = saveDetailScroll(
      historyRef.current,
      activeKeyRef.current,
      scrollTop
    );
  };

  const handleBack = () => {
    if (
      !isOpen ||
      backPendingKeyRef.current === location.key ||
      dismissedKeyRef.current === location.key ||
      getPreviousDetailEntry(historyRef.current) === null
    ) {
      return;
    }

    backPendingKeyRef.current = location.key;
    router.history.back();
  };

  const handleDismiss = () => {
    // Guard against double-close races (e.g. Escape + backdrop click, rapid
    // double tap, or Back + Escape) so `history.go` never fires twice.
    if (
      !isOpen ||
      dismissedKeyRef.current === location.key ||
      backPendingKeyRef.current === location.key
    ) {
      return;
    }

    dismissedKeyRef.current = location.key;
    setDismissingKey(location.key);

    const action = getDrawerDismissAction(historyRef.current);

    if (action.kind === "go") {
      router.history.go(action.delta);

      return;
    }

    void closeDetail();
  };

  const handleCloseWatcher = (hasBlockingDialog: boolean): CloseWatcherAction =>
    decideCloseWatcherAction({
      canGoBack: getPreviousDetailEntry(historyRef.current) !== null,
      hasBlockingDialog,
    });

  // Evaluated inside Base UI's FloatingFocusManager cleanup (which runs before
  // parent layout effects), so we read live router/dismiss state rather than a
  // ref synced in a parent effect.
  const getFinalFocus = (): boolean | HTMLElement => {
    const isClosing =
      dismissedKeyRef.current !== null ||
      !hasActiveDetailInRouterLocation(router.state.location);

    if (!isClosing) {
      // Unmounting only because the viewport crossed 768 px while still open.
      return false;
    }

    const opener = openerRef.current;

    openerRef.current = null;

    return opener?.isConnected === true ? opener : true;
  };

  return {
    announcement: announcementState.announcement,
    backLabel,
    consumedScrollRequestIdRef,
    currentScrollTopRef,
    getFinalFocus,
    handleBack,
    handleCloseWatcher,
    handleDismiss,
    handleScrollChange,
    isOpen: effectiveOpen,
    scrollRequest,
  };
}

/**
 * Applies scroll reset/restoration (including ResizeObserver retry for uncached
 * async content), carries scroll position across 768 px viewport swaps, and
 * keeps keyboard focus inside the drawer when links inside it unmount.
 */
export function useDrawerScrollBehavior({
  consumedScrollRequestIdRef,
  contentRef,
  currentScrollTopRef,
  isContainerMounted,
  isOpen,
  onScrolledChange,
  popupRef,
  scrollContainerRef,
  scrollRequest,
  scrollThreshold,
}: {
  readonly consumedScrollRequestIdRef: RefObject<number | null>;
  readonly contentRef?: RefObject<HTMLDivElement | null>;
  readonly currentScrollTopRef: RefObject<number>;
  readonly isContainerMounted: boolean;
  readonly isOpen: boolean;
  readonly onScrolledChange: (isScrolled: boolean) => void;
  readonly popupRef: RefObject<HTMLDivElement | null>;
  readonly scrollContainerRef: RefObject<HTMLDivElement | null>;
  readonly scrollRequest: DetailScrollRequest | null;
  readonly scrollThreshold: number;
}) {
  const onScrolledChangeRef = useRef(onScrolledChange);

  useLayoutEffect(() => {
    onScrolledChangeRef.current = onScrolledChange;
  }, [onScrolledChange]);

  // Carry the current item's scroll position when a presentation mounts its
  // scroll container while already open (e.g. resizing across 768 px).
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;

    if (!isOpen || !isContainerMounted || container === null) {
      onScrolledChangeRef.current(false);

      return;
    }

    const savedTop = currentScrollTopRef.current;

    if (savedTop > 0) {
      container.scrollTop = savedTop;
      onScrolledChangeRef.current(container.scrollTop > scrollThreshold);
    }
  }, [
    currentScrollTopRef,
    isContainerMounted,
    isOpen,
    scrollContainerRef,
    scrollThreshold,
  ]);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;

    if (
      !isOpen ||
      !isContainerMounted ||
      scrollRequest === null ||
      container === null ||
      consumedScrollRequestIdRef.current === scrollRequest.id
    ) {
      return () => {
        // Nothing pending for this scroll container.
      };
    }

    consumedScrollRequestIdRef.current = scrollRequest.id;

    let isCancelled = false;
    let observer: ResizeObserver | null = null;
    let stopTimerId: number | null = null;
    let frameId: number | null = null;

    const cleanup = () => {
      isCancelled = true;

      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }

      observer?.disconnect();

      if (stopTimerId !== null) {
        window.clearTimeout(stopTimerId);
      }

      container.removeEventListener("touchstart", cleanup);
      container.removeEventListener("wheel", cleanup);
      container.removeEventListener("pointerdown", cleanup);
    };

    const desired = scrollRequest.scrollTop;
    const applyScroll = () => {
      if (isCancelled) {
        return;
      }

      container.scrollTop = desired;
      onScrolledChangeRef.current(container.scrollTop > scrollThreshold);

      if (
        desired > 0 &&
        container.scrollHeight - container.clientHeight >= desired
      ) {
        observer?.disconnect();
        observer = null;
      }
    };

    applyScroll();
    frameId = window.requestAnimationFrame(applyScroll);

    if (desired > 0 && typeof ResizeObserver === "function") {
      observer = new ResizeObserver(applyScroll);
      observer.observe(container);

      const inner = contentRef?.current ?? container.firstElementChild;

      if (inner !== null) {
        observer.observe(inner);
      }

      stopTimerId = window.setTimeout(cleanup, SCROLL_RESTORE_WINDOW_MS);
    }

    container.addEventListener("touchstart", cleanup, {
      once: true,
      passive: true,
    });
    container.addEventListener("wheel", cleanup, {
      once: true,
      passive: true,
    });
    container.addEventListener("pointerdown", cleanup, {
      once: true,
      passive: true,
    });

    if (scrollRequest.focusPopup) {
      const ensurePopupFocus = () => {
        if (isCancelled) {
          return;
        }

        const popup = popupRef.current;

        if (popup === null) {
          return;
        }

        const active = document.activeElement;

        if (
          active === null ||
          active === document.body ||
          !popup.contains(active)
        ) {
          popup.focus({ preventScroll: true });
        }
      };

      ensurePopupFocus();
      queueMicrotask(ensurePopupFocus);
    }

    return cleanup;
  }, [
    consumedScrollRequestIdRef,
    contentRef,
    isContainerMounted,
    isOpen,
    popupRef,
    scrollContainerRef,
    scrollRequest,
    scrollThreshold,
  ]);
}
