import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBackdrop,
  SheetClose,
  SheetPanel,
  SheetPortal,
  SheetPrimitive,
  SheetTitle,
  SheetViewport,
} from "@/components/ui/sheet";

export interface DetailDrawerPresentationProps {
  readonly children: ReactNode;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
}

/**
 * Desktop right-hand drawer for course and instructor details.
 * Kept at z-40 so toasts and confirmation dialogs (z-50) stack above it.
 */
export const DetailDrawerDesktop = ({
  children,
  isOpen,
  onOpenChange,
  title,
}: DetailDrawerPresentationProps) => (
  <Sheet onOpenChange={onOpenChange} open={isOpen}>
    <SheetPortal>
      <SheetBackdrop className="z-40" />
      <SheetViewport className="z-40" side="right">
        <SheetPrimitive.Popup
          className="bg-popover text-popover-foreground relative col-start-2 flex max-h-full min-h-0 w-[calc(100%-(--spacing(12)))] max-w-2xl min-w-0 flex-col border-s shadow-lg/5 transition-[opacity,translate] duration-200 ease-in-out will-change-transform outline-none not-dark:bg-clip-padding data-ending-style:translate-x-8 data-ending-style:opacity-0 data-starting-style:translate-x-8 data-starting-style:opacity-0"
          data-slot="detail-drawer-desktop"
        >
          <SheetTitle className="sr-only">{title}</SheetTitle>
          <SheetClose
            aria-label="Close"
            className="absolute end-3 top-3 z-10"
            render={<Button size="icon" variant="ghost" />}
          >
            <XIcon />
          </SheetClose>
          <SheetPanel className="p-6 pt-12">{children}</SheetPanel>
        </SheetPrimitive.Popup>
      </SheetViewport>
    </SheetPortal>
  </Sheet>
);
