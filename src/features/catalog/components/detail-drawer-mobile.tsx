import { Drawer } from "@base-ui/react/drawer";
import type { DrawerRoot } from "@base-ui/react/drawer";
import { ChevronLeftIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { DetailDrawerMobileFooter } from "@/features/catalog/components/detail-drawer-mobile-footer";
import {
  scrollToDetailSections,
  useDrawerScrollBehavior,
} from "@/features/catalog/components/use-detail-drawer";
import type { DetailDrawerPresentationProps } from "@/features/catalog/components/use-detail-drawer";
import { cn } from "@/lib/utils";

const HEADER_TITLE_SCROLL_THRESHOLD = 48;

/**
 * Mobile bottom drawer for course and instructor details (< 768 px).
 * Kept at z-40 so toasts and confirmation dialogs (z-50) stack above it
 * while still covering the bottom navigation bar (z-30).
 */
export const DetailDrawerMobile = ({
  announcement,
  backLabel,
  children,
  consumedScrollRequestIdRef,
  currentScrollTopRef,
  getFinalFocus,
  isOpen,
  onBack,
  onCloseWatcher,
  onDismiss,
  onScrollChange,
  scrollRequest,
  target,
  title,
}: DetailDrawerPresentationProps) => {
  const popupRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [isContentMounted, setIsContentMounted] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const setContentRef = (node: HTMLDivElement | null) => {
    contentRef.current = node;
    setIsContentMounted(node !== null);
  };

  useDrawerScrollBehavior({
    consumedScrollRequestIdRef,
    currentScrollTopRef,
    isContainerMounted: isContentMounted,
    isOpen,
    onScrolledChange: setIsScrolled,
    popupRef,
    scrollContainerRef: contentRef,
    scrollRequest,
    scrollThreshold: HEADER_TITLE_SCROLL_THRESHOLD,
  });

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
      const decision = onCloseWatcher(hasBlockingDialog);

      if (decision === "ignore") {
        eventDetails.cancel();

        return;
      }

      if (decision === "back") {
        eventDetails.cancel();
        onBack();

        return;
      }
    }

    onDismiss();
  };

  return (
    <Drawer.Root
      onOpenChange={handleDrawerOpenChange}
      open={isOpen}
      swipeDirection="down"
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-40 touch-none bg-black/32 opacity-[calc(1-var(--drawer-swipe-progress,0))] backdrop-blur-sm transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 supports-[-webkit-touch-callout:none]:absolute motion-reduce:duration-100" />
        <Drawer.Viewport className="fixed inset-0 z-40 flex h-dvh items-end justify-center overscroll-none pt-[calc(env(safe-area-inset-top)+1.5rem)]">
          <Drawer.Popup
            className="bg-popover text-popover-foreground after:bg-popover relative flex h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-1.5rem))] max-h-full min-h-0 w-full [transform:translateY(var(--drawer-swipe-movement-y,0px))] flex-col rounded-t-2xl border-t shadow-lg/5 transition-transform duration-200 ease-out will-change-transform outline-none not-dark:bg-clip-padding after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[50dvh] after:content-[''] data-swipe-dismiss:duration-[calc(200ms*var(--drawer-swipe-strength,1))] data-swiping:transition-none motion-safe:data-ending-style:[transform:translateY(100%)] motion-safe:data-starting-style:[transform:translateY(100%)] motion-reduce:transition-opacity motion-reduce:duration-100 motion-reduce:data-ending-style:opacity-0 motion-reduce:data-starting-style:opacity-0"
            data-slot="detail-drawer-mobile"
            finalFocus={getFinalFocus}
            ref={popupRef}
          >
            <Drawer.Title className="sr-only">{title}</Drawer.Title>
            <output
              aria-atomic="true"
              aria-live="polite"
              className="sr-only"
              data-slot="detail-drawer-announcement"
            >
              {announcement}
            </output>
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
              {backLabel === null ? (
                <div aria-hidden className="w-11 shrink-0" />
              ) : (
                <Button
                  aria-label={`Back to ${backLabel}`}
                  className="min-h-11 shrink-0 gap-1 px-2.5"
                  onClick={onBack}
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
              className="@container flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pt-2 pb-[max(--spacing(8),calc(--spacing(6)+env(safe-area-inset-bottom)))] [&_a[data-slot=button]]:min-h-11 [&_button[data-slot=button]]:min-h-11"
              onScroll={(event) => {
                const { scrollTop } = event.currentTarget;

                setIsScrolled(scrollTop > HEADER_TITLE_SCROLL_THRESHOLD);
                onScrollChange(scrollTop);
              }}
              ref={setContentRef}
            >
              {children}
            </Drawer.Content>
            <DetailDrawerMobileFooter
              onJumpToSections={() => {
                scrollToDetailSections(contentRef.current);
              }}
              target={target}
            />
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
