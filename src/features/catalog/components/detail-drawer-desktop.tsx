import { useQuery } from "@tanstack/react-query";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetBackdrop,
  SheetPortal,
  SheetPrimitive,
  SheetViewport,
} from "@/components/ui/sheet";
import { courseQuery, professorQuery } from "@/features/catalog/api/catalog";
import { DetailDrawerDesktopHeader } from "@/features/catalog/components/detail-drawer-desktop-header";
import {
  EMPTY_DRAWER_HISTORY,
  shortDetailLabel,
  transitionDrawerHistory,
} from "@/features/catalog/detail-drawer-history";
import type { DrawerHistoryState } from "@/features/catalog/detail-drawer-history";
import { detailTargetKey } from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";

export interface DetailDrawerPresentationProps {
  readonly children: ReactNode;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly target?: DetailTarget | null;
  readonly title: string;
}

const TRANSIENT_OVERLAY_SELECTOR =
  "[role='dialog'], [role='alertdialog'], [role='listbox'], [data-base-ui-portal]";
const INTERACTIVE_TRIGGER_SELECTOR =
  "a[href], button, [tabindex]:not([tabindex='-1'])";
const SCROLLED_SHADOW_THRESHOLD = 8;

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

function focusDrawerPopup(
  popup: HTMLDivElement | null,
  isStillOpen: () => boolean
) {
  popup?.focus({ preventScroll: true });
  queueMicrotask(() => {
    if (
      isStillOpen() &&
      popup !== null &&
      !popup.contains(document.activeElement)
    ) {
      popup.focus({ preventScroll: true });
    }
  });
}

/** Reads whether the active item's title is ready to announce on navigation. */
function useDetailAnnouncementText(
  target: DetailTarget | null,
  title: string
): string | null {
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
    return null;
  }

  if (target.kind === "course") {
    if (course.isError) {
      return "This course didn't load";
    }

    if (course.data?.status === "not_found") {
      return `There is no course ${title}`;
    }

    if (course.data?.status === "found") {
      return title;
    }

    return null;
  }

  if (professor.isError) {
    return "This instructor didn't load";
  }

  if (professor.data?.status === "not_found") {
    return "This instructor isn't here";
  }

  if (professor.data?.status === "found") {
    return title;
  }

  return null;
}

/**
 * Desktop right-hand drawer for course and instructor details (>= 768 px).
 * Kept at z-40 so toasts, tooltips and dialogs (z-50) stack above it.
 */
export const DetailDrawerDesktop = ({
  children,
  isOpen,
  onOpenChange,
  target = null,
  title,
}: DetailDrawerPresentationProps) => {
  const router = useRouter();
  const historyIndex = useRouterState({
    select: (state) => state.location.state.__TSR_index ?? 0,
  });
  const popupRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const historyRef = useRef<DrawerHistoryState>(EMPTY_DRAWER_HISTORY);
  const currentScrollTopRef = useRef(0);
  const currentShortLabelRef = useRef("");
  const pendingRestoreScrollRef = useRef<number | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const lastOutsideTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const didNavigateWhileOpenRef = useRef(false);
  const lastAnnouncedKeyRef = useRef<string | null>(null);

  const [backLabel, setBackLabel] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const targetKey = detailTargetKey(target);
  const shortLabel = target === null ? "" : shortDetailLabel(target, title);
  const settledAnnouncement = useDetailAnnouncementText(target, title);

  // Remember the last interactive element clicked on the page while the drawer
  // is closed. Safari and Firefox don't move document.activeElement to a
  // clicked <a>, so capturing it here lets closing return focus to it reliably.
  useEffect(() => {
    if (!isOpen) {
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

      document.addEventListener("click", captureTrigger, true);
      document.addEventListener("keydown", captureTrigger, true);

      return () => {
        document.removeEventListener("click", captureTrigger, true);
        document.removeEventListener("keydown", captureTrigger, true);
      };
    }

    return () => {
      // No capture listener while the drawer is open.
    };
  }, [isOpen]);

  // Keep the latest resolved short label for the current item (e.g. instructor
  // name once loaded) so pushing forward stores a meaningful Back label.
  useEffect(() => {
    currentShortLabelRef.current = shortLabel;
  }, [shortLabel]);

  // Track open/close and in-drawer navigation, reset or restore scroll, and
  // keep keyboard focus inside the drawer when links inside it unmount.
  useLayoutEffect(() => {
    if (!isOpen || target === null) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        didNavigateWhileOpenRef.current = false;
        lastAnnouncedKeyRef.current = null;
        pendingRestoreScrollRef.current = null;
        currentScrollTopRef.current = 0;
        historyRef.current = EMPTY_DRAWER_HISTORY;
        setBackLabel(null);
        setIsScrolled(false);
        setAnnouncement("");
      }

      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      openerRef.current = resolveOpenerElement(lastOutsideTriggerRef.current);
    }

    const result = transitionDrawerHistory(
      historyRef.current,
      { historyIndex, label: shortLabel, target },
      currentScrollTopRef.current,
      currentShortLabelRef.current
    );

    historyRef.current = result.state;
    setBackLabel(result.state.stack.at(-1)?.label ?? null);

    if (result.direction === "none" || result.direction === "close") {
      return;
    }

    const viewport = viewportRef.current;

    if (result.direction === "back") {
      pendingRestoreScrollRef.current = result.scrollTop;

      if (viewport !== null) {
        viewport.scrollTop = result.scrollTop;
        currentScrollTopRef.current = viewport.scrollTop;
        setIsScrolled(viewport.scrollTop > SCROLLED_SHADOW_THRESHOLD);

        if (viewport.scrollHeight - viewport.clientHeight >= result.scrollTop) {
          pendingRestoreScrollRef.current = null;
        }
      }
    } else {
      pendingRestoreScrollRef.current = null;

      if (viewport !== null) {
        viewport.scrollTop = 0;
      }

      currentScrollTopRef.current = 0;
      setIsScrolled(false);
    }

    if (result.direction !== "open") {
      didNavigateWhileOpenRef.current = true;
      lastAnnouncedKeyRef.current = null;
      focusDrawerPopup(popupRef.current, () => wasOpenRef.current);
    }
  }, [historyIndex, isOpen, shortLabel, target]);

  // Track drawer scroll position and, if a Back navigation landed on uncached
  // data, restore the saved scrollTop once content grows tall enough.
  useEffect(() => {
    const content = contentRef.current;
    const viewport = viewportRef.current;

    if (!isOpen || content === null || viewport === null) {
      return () => {
        // Nothing to observe while the drawer is closed.
      };
    }

    const cancelPendingRestore = () => {
      pendingRestoreScrollRef.current = null;
    };

    const onScroll = () => {
      const top = viewport.scrollTop;

      currentScrollTopRef.current = top;
      setIsScrolled(top > SCROLLED_SHADOW_THRESHOLD);
    };

    const observer = new ResizeObserver(() => {
      const wanted = pendingRestoreScrollRef.current;

      if (wanted === null) {
        return;
      }

      viewport.scrollTop = wanted;
      currentScrollTopRef.current = viewport.scrollTop;
      setIsScrolled(viewport.scrollTop > SCROLLED_SHADOW_THRESHOLD);

      if (viewport.scrollHeight - viewport.clientHeight >= wanted) {
        pendingRestoreScrollRef.current = null;
      }
    });

    observer.observe(content);
    viewport.addEventListener("scroll", onScroll, { passive: true });
    viewport.addEventListener("wheel", cancelPendingRestore, { passive: true });
    viewport.addEventListener("touchstart", cancelPendingRestore, {
      passive: true,
    });
    viewport.addEventListener("pointerdown", cancelPendingRestore, {
      passive: true,
    });

    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", onScroll);
      viewport.removeEventListener("wheel", cancelPendingRestore);
      viewport.removeEventListener("touchstart", cancelPendingRestore);
      viewport.removeEventListener("pointerdown", cancelPendingRestore);
    };
  }, [isOpen]);

  // Announce the new title to screen readers when navigating between items
  // inside the open drawer (initial open is already announced via SheetTitle).
  useEffect(() => {
    if (
      !isOpen ||
      !didNavigateWhileOpenRef.current ||
      targetKey === null ||
      settledAnnouncement === null ||
      lastAnnouncedKeyRef.current === targetKey
    ) {
      return;
    }

    lastAnnouncedKeyRef.current = targetKey;
    setAnnouncement((previous) =>
      previous === settledAnnouncement
        ? `${settledAnnouncement}\u00A0`
        : settledAnnouncement
    );
  }, [isOpen, settledAnnouncement, targetKey]);

  const handleBack = () => {
    router.history.back();
  };

  const handleJumpToSections = () => {
    const popup = popupRef.current;

    if (popup === null) {
      return;
    }

    const section = popup.querySelector<HTMLElement>("[data-detail-sections]");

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
  };

  return (
    <Sheet onOpenChange={onOpenChange} open={isOpen}>
      <SheetPortal>
        <SheetBackdrop className="z-40 transition-opacity duration-200 ease-out motion-reduce:transition-none" />
        <SheetViewport className="z-40" side="right">
          <SheetPrimitive.Popup
            className="bg-popover text-popover-foreground relative col-start-2 flex max-h-full min-h-0 w-[min(calc(100vw-5rem),42rem)] min-w-0 flex-col border-s shadow-lg/5 transition-[opacity,translate] duration-200 ease-out will-change-transform outline-none not-dark:bg-clip-padding data-ending-style:opacity-0 data-starting-style:opacity-0 motion-safe:data-ending-style:translate-x-6 motion-safe:data-starting-style:translate-x-6 motion-reduce:transition-none"
            data-slot="detail-drawer-desktop"
            finalFocus={() => {
              const opener = openerRef.current;

              openerRef.current = null;

              return opener?.isConnected === true ? opener : true;
            }}
            ref={popupRef}
          >
            <output aria-atomic="true" aria-live="polite" className="sr-only">
              {announcement}
            </output>
            <DetailDrawerDesktopHeader
              backLabel={backLabel}
              isScrolled={isScrolled}
              onBack={handleBack}
              onJumpToSections={handleJumpToSections}
              target={target}
              title={title}
            />
            <ScrollArea
              className="min-h-0 flex-1 [&_[data-slot=scroll-area-content]]:flex [&_[data-slot=scroll-area-content]]:min-h-full [&_[data-slot=scroll-area-content]]:flex-col"
              overscrollContain
              scrollFade
              viewportRef={viewportRef}
            >
              <div
                className="@container flex min-h-full flex-1 flex-col p-6"
                data-slot="detail-drawer-desktop-body"
                ref={contentRef}
              >
                {children}
              </div>
            </ScrollArea>
          </SheetPrimitive.Popup>
        </SheetViewport>
      </SheetPortal>
    </Sheet>
  );
};
