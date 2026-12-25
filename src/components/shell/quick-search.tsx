import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpenIcon, SearchIcon, UserIcon } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { quickSearchQuery } from "@/features/catalog/api/catalog";

interface Result {
  readonly detail: string;
  readonly id: string;
  readonly kind: "course" | "professor";
  readonly label: string;
}

const MIN_QUERY = 2;

export const QuickSearch = () => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query.trim());
  const { data, isError } = useQuery({
    ...quickSearchQuery(deferred),
    enabled: deferred.length >= MIN_QUERY,
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setIsOpen((open) => !open);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const results: Result[] =
    deferred.length < MIN_QUERY || !data
      ? []
      : [
          ...data.courses.map(({ code, title }) => ({
            detail: title,
            id: code,
            kind: "course" as const,
            label: code,
          })),
          ...data.professors.map(({ id, name }) => ({
            detail: "Instructor",
            id,
            kind: "professor" as const,
            label: name,
          })),
        ];

  const open = async (result: Result) => {
    setIsOpen(false);
    setQuery("");
    await (result.kind === "course"
      ? navigate({ params: { code: result.id }, to: "/courses/$code" })
      : navigate({ params: { id: result.id }, to: "/professors/$id" }));
  };

  let hint = "Type a course code, title or instructor.";

  if (isError) {
    hint = "Search isn't responding. Try again in a moment.";
  } else if (data && deferred.length >= MIN_QUERY) {
    hint = `Nothing matches “${deferred}”.`;
  }

  return (
    <>
      <Button
        aria-label="Search courses and instructors"
        className="justify-start text-muted-foreground max-sm:size-9 max-sm:px-0 max-sm:justify-center sm:w-56 lg:w-72"
        onClick={() => {
          setIsOpen(true);
        }}
        variant="outline"
      >
        <SearchIcon />
        <span className="flex-1 text-left max-sm:hidden">Search</span>
        <Kbd className="max-sm:hidden">⌘K</Kbd>
      </Button>
      <CommandDialog onOpenChange={setIsOpen} open={isOpen}>
        <CommandDialogPopup aria-label="Search">
          <Command
            filter={null}
            items={results}
            onValueChange={setQuery}
            value={query}
          >
            <CommandInput placeholder="Search courses and instructors" />
            <CommandPanel>
              {results.length === 0 ? (
                <p className="px-4 py-8 text-center text-muted-foreground text-sm">
                  {hint}
                </p>
              ) : (
                <CommandList>
                  {(item: Result) => (
                    <CommandItem
                      key={`${item.kind}:${item.id}`}
                      onClick={() => {
                        void open(item);
                      }}
                      value={item}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        {item.kind === "course" ? (
                          <BookOpenIcon className="size-4 shrink-0 opacity-60" />
                        ) : (
                          <UserIcon className="size-4 shrink-0 opacity-60" />
                        )}
                        <span className="shrink-0 font-medium">
                          {item.label}
                        </span>
                        <span className="truncate text-muted-foreground">
                          {item.detail}
                        </span>
                      </span>
                    </CommandItem>
                  )}
                </CommandList>
              )}
            </CommandPanel>
          </Command>
        </CommandDialogPopup>
      </CommandDialog>
    </>
  );
};
