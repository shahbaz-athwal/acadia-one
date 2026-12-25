import { SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { toastManager } from "@/components/ui/toast";
import { SEARCH_LIMITS } from "@/features/catalog/api/catalog";
import { lazyPart, LazySlot, usePreload } from "@/lib/lazy-part";

const { Part: QuickSearchDialog, preload } = lazyPart(async () => {
  const { QuickSearchDialog: component } =
    await import("./quick-search-dialog");

  return component;
});

export const QuickSearch = () => {
  const [dialog, setDialog] = useState<"unused" | "closed" | "open">("unused");

  const [query, setQuery] = useState("");
  const isOpen = dialog === "open";

  usePreload(preload);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const hasModifier = event.metaKey || event.ctrlKey;

      if (event.key.toLowerCase() === "k" && hasModifier) {
        event.preventDefault();
        setQuery("");
        setDialog(isOpen ? "closed" : "open");
      } else if (
        // People type right after the shortcut, before the dialog has focus.
        isOpen &&
        event.key.length === 1 &&
        !hasModifier &&
        !event.altKey &&
        !document.activeElement?.closest("[role=dialog]")
      ) {
        event.preventDefault();
        setQuery((current) =>
          (current + event.key).slice(0, SEARCH_LIMITS.query)
        );
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-label="Search courses and instructors"
        className="text-muted-foreground justify-start max-sm:size-9 max-sm:justify-center max-sm:px-0 sm:w-56 lg:w-72"
        onClick={() => {
          setQuery("");
          setDialog("open");
        }}
        variant="outline"
      >
        <SearchIcon />
        <span className="flex-1 text-left max-sm:hidden">Search</span>
        <Kbd className="max-sm:hidden">⌘K</Kbd>
      </Button>
      {dialog === "unused" ? null : (
        <LazySlot
          onError={() => {
            setDialog("unused");
            toastManager.add({
              description: "Check your connection and try again.",
              title: "Search didn't open",
              type: "error",
            });
          }}
        >
          <QuickSearchDialog
            isOpen={isOpen}
            onOpenChange={(next) => {
              setDialog(next ? "open" : "closed");
            }}
            onQueryChange={setQuery}
            query={query}
          />
        </LazySlot>
      )}
    </>
  );
};
