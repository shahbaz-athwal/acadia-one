import { Drawer } from "@base-ui/react/drawer";
import type { DrawerRoot } from "@base-ui/react/drawer";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { ChevronLeftIcon, XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { Button } from "@/components/ui/button";
import type { DetailDrawerPresentationProps } from "@/features/catalog/components/detail-drawer-desktop";
import { DetailDrawerMobileFooter } from "@/features/catalog/components/detail-drawer-mobile-footer";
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
} from "@/features/catalog/detail-history";
import type {
  DetailHistoryEntry,
  DetailHistoryState,
  TitleAnnouncementState,
} from "@/features/catalog/detail-history";
import { detailTargetKey } from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";
import { cn } from "@/lib/utils";

const HEADER_TITLE_SCROLL_THRESHOLD = 48;
const SCROLL_RESTORE_WINDOW_MS = 800;

interface SavedClosedPage {
  readonly index: number;
  readonly pathname: string;
  readonly scrollX: number;
  readonly scrollY: number;
}

export interface DetailDrawerMobileProps extends DetailDrawerPresentationProps {
  readonly isTitleReady: boolean;
  readonly lastClosedPageRef: RefObject<SavedClosedPage | null>;
  readonly target: DetailTarget;
}

/**
 * Records the last closed route and window scroll offset before the drawer
 * opens so mobile Back/Close can return cleanly without jumping the page.
 */
export function useLastClosedDetailPage(
  isOpen: boolean
): RefObject<SavedClosedPage | null> {
  const location = useRouterState({
    select: (state) => ({
      index: state.location.state.__TSR_index ?? 0,
      pathname: state.location.pathname,
    }),
  });
  const savedRef = useRef<SavedClosedPage | null>(null);

  useLayoutEffect(() => {
    if (isOpen) {
      return () => {
        // Frozen while the drawer is open so scroll-lock cannot overwrite it.
      };
    }

    const capture = () => {
      savedRef.current = {
        index: location.index,
        pathname: location.pathname,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      };
    };

    capture();
    window.addEventListener("scroll", capture, { passive: true });

    return () => {
      window.removeEventListener("scroll", capture);
    };
  }, [isOpen, location.index, location.pathname]);

  return savedRef;
}

/**
 * Mobile bottom drawer for course and instructor details.
 * Kept at z-40 so toasts and confirmation dialogs (z-50) stack above it
 * while still covering the bottom navigation bar (z-30).
 */
export const DetailDrawerMobile = ({
  children,
  isOpen,
  isTitleReady,
  lastClosedPageRef,
  onOpenChange,
  target,
  title,
}: DetailDrawerMobileProps) => {
  const router = useRouter();
  const location = useRouterState({
    select: (state) => ({
      index: state.location.state.__TSR_index ?? 0,
      key:
        state.location.state.__TSR_key ??
        state.location.state.key ??
        state.location.href,
      pathname: state.location.pathname,
    }),
  });
  const targetKey = detailTargetKey(target) ?? "";

  const popupRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef(title);
  const historyRef = useRef<DetailHistoryState>(INITIAL_DETAIL_HISTORY);
  const activeKeyRef = useRef<string>(location.key);
  const pageScrollRef = useRef<SavedClosedPage | null>(null);
  const wasOpenRef = useRef(false);
  const cancelPendingRestoreRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    titleRef.current = title;
  }, [title]);

  const [previousEntry, setPreviousEntry] = useState<DetailHistoryEntry | null>(
    null
  );
  const [isScrolled, setIsScrolled] = useState(false);
  const [dismissingKey, setDismissingKey] = useState<string | null>(null);
  const [announcementState, setAnnouncementState] =
    useState<TitleAnnouncementState>(INITIAL_TITLE_ANNOUNCEMENT);

  // Clear optimistic dismiss once the URL has closed or moved to a new entry.
  if (dismissingKey !== null && (!isOpen || dismissingKey !== location.key)) {
    setDismissingKey(null);
  }

  const effectiveOpen = isOpen && dismissingKey !== location.key;

  // Keep screen-reader live region announcements in sync with content swaps.
  const nextAnnouncement = nextTitleAnnouncement(announcementState, {
    isOpen,
    isTitleReady,
    targetKey,
    title,
  });

  if (nextAnnouncement !== announcementState) {
    setAnnouncementState(nextAnnouncement);
  }

  // Keep the active history entry's stored title up to date once loaded.
  useEffect(() => {
    if (!isOpen || !isTitleReady || title === "") {
      return;
    }

    historyRef.current = updateDetailEntryTitle(
      historyRef.current,
      location.key,
      title
    );
    setPreviousEntry(getPreviousDetailEntry(historyRef.current));
  }, [isOpen, isTitleReady, location.key, title]);

  // Preserve the underlying page's scroll position when closing back to the
  // same route (guards against router popstate jumping to 0 when uncached).
  useLayoutEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      pageScrollRef.current = lastClosedPageRef.current ?? {
        index: location.index,
        pathname: location.pathname,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      };
    }

    if (!isOpen && wasOpenRef.current) {
      const saved = pageScrollRef.current;

      if (saved !== null && saved.pathname === location.pathname) {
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

        wasOpenRef.current = false;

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
  }, [isOpen, lastClosedPageRef, location.index, location.pathname]);

  // Track in-drawer navigation stack, reset/restore scroll, and keep keyboard
  // focus inside the drawer when swapping courses or instructors.
  useLayoutEffect(() => {
    cancelPendingRestoreRef.current?.();
    cancelPendingRestoreRef.current = null;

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
      pathname: location.pathname,
      targetKey: isOpen ? targetKey : null,
      title: titleRef.current,
    });

    historyRef.current = transition.nextState;
    activeKeyRef.current = location.key;
    setPreviousEntry(getPreviousDetailEntry(transition.nextState));

    if (!isOpen) {
      setIsScrolled(false);

      return () => {
        cancelPendingRestoreRef.current?.();
        cancelPendingRestoreRef.current = null;
      };
    }

    const container = contentRef.current;

    if (transition.scrollAction !== null && container !== null) {
      const desiredScrollTop =
        transition.scrollAction.kind === "restore"
          ? transition.scrollAction.scrollTop
          : 0;

      let isCancelled = false;
      const applyScroll = () => {
        if (isCancelled) {
          return;
        }

        container.scrollTop = desiredScrollTop;
        setIsScrolled(container.scrollTop > HEADER_TITLE_SCROLL_THRESHOLD);
      };

      applyScroll();

      const frameId = window.requestAnimationFrame(applyScroll);
      let observer: ResizeObserver | null = null;
      let stopTimerId: number | null = null;

      const cancel = () => {
        isCancelled = true;
        window.cancelAnimationFrame(frameId);
        observer?.disconnect();

        if (stopTimerId !== null) {
          window.clearTimeout(stopTimerId);
        }

        container.removeEventListener("touchstart", cancel);
        container.removeEventListener("wheel", cancel);
        container.removeEventListener("pointerdown", cancel);
      };

      if (desiredScrollTop > 0 && typeof ResizeObserver === "function") {
        observer = new ResizeObserver(applyScroll);
        observer.observe(container);

        if (container.firstElementChild !== null) {
          observer.observe(container.firstElementChild);
        }

        stopTimerId = window.setTimeout(cancel, SCROLL_RESTORE_WINDOW_MS);
      }

      container.addEventListener("touchstart", cancel, {
        once: true,
        passive: true,
      });
      container.addEventListener("wheel", cancel, {
        once: true,
        passive: true,
      });
      container.addEventListener("pointerdown", cancel, {
        once: true,
        passive: true,
      });
      cancelPendingRestoreRef.current = cancel;
    }

    if (transition.didChangeContent) {
      const focusFrameId = window.requestAnimationFrame(() => {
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
      });

      return () => {
        window.cancelAnimationFrame(focusFrameId);
        cancelPendingRestoreRef.current?.();
        cancelPendingRestoreRef.current = null;
      };
    }

    return () => {
      cancelPendingRestoreRef.current?.();
      cancelPendingRestoreRef.current = null;
    };
  }, [
    isOpen,
    lastClosedPageRef,
    location.index,
    location.key,
    location.pathname,
    targetKey,
  ]);

  const dismissDrawer = () => {
    // Flip Base UI's controlled `open` synchronously so swipe-dismiss completes
    // smoothly instead of snapping back while the async route update finishes.
    setDismissingKey(location.key);

    const action = getDrawerDismissAction(historyRef.current);

    if (action.kind === "go") {
      router.history.go(action.delta);

      return;
    }

    onOpenChange(false);
  };

  const handleDrawerOpenChange = (
    nextOpen: boolean,
    eventDetails: DrawerRoot.ChangeEventDetails
  ) => {
    if (nextOpen) {
      return;
    }

    if (eventDetails.reason === "close-watcher") {
      const hasBlockingDialog =
        document.querySelector(
          '[data-slot="dialog-popup"],[data-slot="alert-dialog-popup"]'
        ) !== null;
      const decision = decideCloseWatcherAction({
        canGoBack: getPreviousDetailEntry(historyRef.current) !== null,
        hasBlockingDialog,
      });

      if (decision === "ignore") {
        eventDetails.cancel();

        return;
      }

      if (decision === "back") {
        eventDetails.cancel();
        router.history.back();

        return;
      }
    }

    dismissDrawer();
  };

  const handleBack = () => {
    router.history.back();
  };

  const handleJumpToSections = () => {
    const container = contentRef.current;
    const sectionsHeading = container?.querySelector("[data-course-sections]");

    if (sectionsHeading instanceof HTMLElement) {
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;

      sectionsHeading.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  };

  return (
    <Drawer.Root
      onOpenChange={handleDrawerOpenChange}
      open={effectiveOpen}
      swipeDirection="down"
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-40 touch-none bg-black/32 opacity-[calc(1-var(--drawer-swipe-progress,0))] backdrop-blur-sm transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 supports-[-webkit-touch-callout:none]:absolute motion-reduce:duration-100" />
        <Drawer.Viewport className="fixed inset-0 z-40 flex h-dvh items-end justify-center overscroll-none pt-[calc(env(safe-area-inset-top)+1.5rem)]">
          <Drawer.Popup
            className="bg-popover text-popover-foreground after:bg-popover relative flex h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-1.5rem))] max-h-full min-h-0 w-full [transform:translateY(var(--drawer-swipe-movement-y,0px))] flex-col rounded-t-2xl border-t shadow-lg/5 transition-transform duration-200 ease-out will-change-transform outline-none not-dark:bg-clip-padding after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[50dvh] after:content-[''] data-swipe-dismiss:duration-[calc(200ms*var(--drawer-swipe-strength,1))] data-swiping:transition-none motion-safe:data-ending-style:[transform:translateY(100%)] motion-safe:data-starting-style:[transform:translateY(100%)] motion-reduce:transition-opacity motion-reduce:duration-100 motion-reduce:data-ending-style:opacity-0 motion-reduce:data-starting-style:opacity-0"
            data-slot="detail-drawer-mobile"
            ref={popupRef}
          >
            <Drawer.Title className="sr-only">{title}</Drawer.Title>
            <div
              aria-atomic="true"
              aria-live="polite"
              className="sr-only"
              data-slot="detail-drawer-announcement"
            >
              {announcementState.announcement}
            </div>
            <div
              className={cn(
                "relative flex shrink-0 touch-none items-center gap-2 border-b ps-[max(0.5rem,env(safe-area-inset-left))] pe-[max(0.5rem,env(safe-area-inset-right))] pt-3.5 pb-1 transition-colors select-none [@media(max-height:480px)]:pt-2.5",
                isScrolled ? "border-border" : "border-transparent"
              )}
              data-slot="detail-drawer-mobile-header"
            >
              <div
                aria-hidden
                className="bg-muted-foreground/30 pointer-events-none absolute top-2 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full"
              />
              {previousEntry === null ? (
                <div aria-hidden className="w-11 shrink-0" />
              ) : (
                <Button
                  aria-label={
                    previousEntry.title === ""
                      ? "Back"
                      : `Back to ${previousEntry.title}`
                  }
                  className="min-h-11 shrink-0 gap-1 px-2.5"
                  onClick={handleBack}
                  size="sm"
                  variant="ghost"
                >
                  <ChevronLeftIcon className="size-5" />
                  <span>Back</span>
                </Button>
              )}
              <p
                aria-hidden
                className={cn(
                  "min-w-0 flex-1 truncate text-center text-sm font-medium transition-opacity duration-150 motion-reduce:transition-none",
                  isScrolled ? "opacity-100" : "opacity-0"
                )}
              >
                {title}
              </p>
              <Drawer.Close
                aria-label="Close"
                className="size-11 shrink-0"
                render={<Button size="icon-xl" variant="ghost" />}
              >
                <XIcon />
              </Drawer.Close>
            </div>
            <Drawer.Content
              className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pt-2 pb-[max(--spacing(8),calc(--spacing(6)+env(safe-area-inset-bottom)))] [&_a[data-slot=button]]:min-h-11 [&_button[data-slot=button]]:min-h-11"
              onScroll={(event) => {
                const { scrollTop } = event.currentTarget;

                setIsScrolled(scrollTop > HEADER_TITLE_SCROLL_THRESHOLD);
                historyRef.current = saveDetailScroll(
                  historyRef.current,
                  activeKeyRef.current,
                  scrollTop
                );
              }}
              ref={contentRef}
            >
              {children}
            </Drawer.Content>
            <DetailDrawerMobileFooter
              onJumpToSections={handleJumpToSections}
              target={target}
            />
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
