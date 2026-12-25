import { Drawer } from "@base-ui/react/drawer";
import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DetailDrawerPresentationProps } from "@/features/catalog/components/detail-drawer-desktop";

/**
 * Mobile bottom drawer for course and instructor details.
 * Kept at z-40 so toasts and confirmation dialogs (z-50) stack above it
 * while still covering the bottom navigation bar (z-30).
 */
export const DetailDrawerMobile = ({
  children,
  isOpen,
  onOpenChange,
  title,
}: DetailDrawerPresentationProps) => (
  <Drawer.Root onOpenChange={onOpenChange} open={isOpen} swipeDirection="down">
    <Drawer.Portal>
      <Drawer.Backdrop className="fixed inset-0 z-40 bg-black/32 opacity-[calc(1-var(--drawer-swipe-progress,0))] backdrop-blur-sm transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 supports-[-webkit-touch-callout:none]:absolute" />
      <Drawer.Viewport className="fixed inset-0 z-40 flex items-end justify-center pt-12">
        <Drawer.Popup
          className="bg-popover text-popover-foreground relative flex max-h-[90dvh] min-h-0 w-full [transform:translateY(var(--drawer-swipe-movement-y,0px))] flex-col rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)] shadow-lg/5 transition-transform duration-200 ease-out will-change-transform outline-none not-dark:bg-clip-padding data-ending-style:[transform:translateY(100%)] data-starting-style:[transform:translateY(100%)] data-swiping:transition-none"
          data-slot="detail-drawer-mobile"
        >
          <Drawer.Title className="sr-only">{title}</Drawer.Title>
          <div className="relative flex shrink-0 items-center justify-center px-4 pt-3 pb-2">
            <div
              aria-hidden
              className="bg-muted-foreground/30 h-1.5 w-10 rounded-full"
            />
            <Drawer.Close
              aria-label="Close"
              className="absolute end-2 top-1.5"
              render={<Button size="icon" variant="ghost" />}
            >
              <XIcon />
            </Drawer.Close>
          </div>
          <Drawer.Content className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-6">
            {children}
          </Drawer.Content>
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  </Drawer.Root>
);
