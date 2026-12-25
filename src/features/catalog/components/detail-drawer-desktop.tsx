import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetBackdrop,
  SheetPortal,
  SheetPrimitive,
  SheetViewport,
} from "@/components/ui/sheet";
import { DetailDrawerDesktopHeader } from "@/features/catalog/components/detail-drawer-desktop-header";
import {
  scrollToDetailSections,
  useDrawerScrollBehavior,
} from "@/features/catalog/components/use-detail-drawer";
import type { DetailDrawerPresentationProps } from "@/features/catalog/components/use-detail-drawer";
import { observeDetailVisibility } from "@/features/catalog/detail-header-visibility";

const SCROLLED_SHADOW_THRESHOLD = 8;

/**
 * Desktop right-hand drawer for course and instructor details (>= 768 px).
 * Kept at z-40 so toasts, tooltips and dialogs (z-50) stack above it.
 */
export const DetailDrawerDesktop = ({
  announcement,
  backLabel,
  children,
  consumedScrollRequestIdRef,
  currentScrollTopRef,
  getFinalFocus,
  isOpen,
  onBack,
  onDismiss,
  onScrollChange,
  scrollRequest,
  target,
  title,
}: DetailDrawerPresentationProps) => {
  const popupRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const onScrollChangeRef = useRef(onScrollChange);
  const [isViewportMounted, setIsViewportMounted] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isTitleVisible, setIsTitleVisible] = useState(false);
  const [isSingleActionVisible, setIsSingleActionVisible] = useState(false);

  const setViewportRef = (node: HTMLDivElement | null) => {
    viewportRef.current = node;
    setIsViewportMounted(node !== null);
  };

  useEffect(() => {
    onScrollChangeRef.current = onScrollChange;
  }, [onScrollChange]);

  useDrawerScrollBehavior({
    consumedScrollRequestIdRef,
    contentRef,
    currentScrollTopRef,
    isContainerMounted: isViewportMounted,
    isOpen,
    onScrolledChange: setIsScrolled,
    popupRef,
    scrollContainerRef: viewportRef,
    scrollRequest,
    scrollThreshold: SCROLLED_SHADOW_THRESHOLD,
  });

  useLayoutEffect(() => {
    const viewport = viewportRef.current;

    if (!isViewportMounted || viewport === null) {
      setIsTitleVisible(false);
      setIsSingleActionVisible(false);

      return () => {
        // Reset visibility once the drawer scroll viewport unmounts.
      };
    }

    if (!isOpen) {
      return () => {
        // Keep last visibility while the closing transition runs.
      };
    }

    return observeDetailVisibility({
      onChange: (next) => {
        setIsTitleVisible(next.isTitleVisible);
        setIsSingleActionVisible(next.isSingleActionVisible);
      },
      viewport,
    });
  }, [isOpen, isViewportMounted]);

  useEffect(() => {
    const viewport = viewportRef.current;

    if (!isOpen || !isViewportMounted || viewport === null) {
      return () => {
        // No scroll listener while closed or before portal mounts.
      };
    }

    const handleScroll = () => {
      const top = viewport.scrollTop;

      onScrollChangeRef.current(top);
      setIsScrolled(top > SCROLLED_SHADOW_THRESHOLD);
    };

    viewport.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      viewport.removeEventListener("scroll", handleScroll);
    };
  }, [isOpen, isViewportMounted]);

  return (
    <Sheet
      onOpenChange={(next) => {
        if (!next) {
          onDismiss();
        }
      }}
      open={isOpen}
    >
      <SheetPortal>
        <SheetBackdrop className="z-40 transition-opacity duration-200 ease-out motion-reduce:transition-none" />
        <SheetViewport className="z-40" side="right">
          <SheetPrimitive.Popup
            className="bg-popover text-popover-foreground relative col-start-2 flex max-h-full min-h-0 w-[min(calc(100vw-5rem),42rem)] min-w-0 flex-col border-s shadow-lg/5 transition-[opacity,translate] duration-200 ease-out will-change-transform outline-none not-dark:bg-clip-padding data-ending-style:opacity-0 data-starting-style:opacity-0 motion-safe:data-ending-style:translate-x-6 motion-safe:data-starting-style:translate-x-6 motion-reduce:transition-none"
            data-slot="detail-drawer-desktop"
            finalFocus={getFinalFocus}
            initialFocus={popupRef}
            ref={popupRef}
          >
            <output
              aria-atomic="true"
              aria-live="polite"
              className="sr-only"
              data-slot="detail-drawer-announcement"
            >
              {announcement}
            </output>
            <DetailDrawerDesktopHeader
              backLabel={backLabel}
              isScrolled={isScrolled}
              isSingleActionVisible={isSingleActionVisible}
              isTitleVisible={isTitleVisible}
              onBack={onBack}
              onJumpToSections={() => {
                scrollToDetailSections(popupRef.current);
              }}
              target={target}
              title={title}
            />
            <ScrollArea
              className="min-h-0 flex-1 [&_[data-slot=scroll-area-content]]:flex [&_[data-slot=scroll-area-content]]:min-h-full [&_[data-slot=scroll-area-content]]:flex-col"
              overscrollContain
              scrollFade
              viewportRef={setViewportRef}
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
