import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  BookOpenIcon,
  LibraryIcon,
  UserIcon,
} from "lucide-react";
import { useDeferredValue, useEffect, useRef } from "react";

import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@/components/ui/command";
import {
  quickSearchQuery,
  SEARCH_LIMITS,
} from "@/features/catalog/api/catalog";
import { useDetailNavigation } from "@/features/catalog/components/detail-link";
import { cn } from "@/lib/utils";

interface Result {
  readonly detail: string;
  readonly id: string;
  readonly kind: "all" | "course" | "professor" | "subject";
  readonly label: string;
  /** A short remark at the end of the line. */
  readonly note?: string;
}

const MIN_QUERY = 2;
const MAX_QUERY = SEARCH_LIMITS.query;
const ICONS = {
  all: ArrowRightIcon,
  course: BookOpenIcon,
  professor: UserIcon,
  subject: LibraryIcon,
};

type Answer = Awaited<
  ReturnType<NonNullable<ReturnType<typeof quickSearchQuery>["queryFn"]>>
>;

function toResults(
  { corrected, courses, people, subjects }: Answer,
  query: string
): Result[] {
  const understood = corrected ?? query;
  const results: Result[] = [
    ...subjects.map(({ name, prefix }) => ({
      detail: "All courses in this subject",
      id: prefix,
      kind: "subject" as const,
      label: name,
    })),
    ...courses.map(({ code, isRunning, title }) => ({
      detail: title,
      id: code,
      kind: "course" as const,
      label: code,
      note: isRunning ? undefined : "Not running",
    })),
    ...people.map(({ id, name }) => ({
      detail: "Instructor",
      id,
      kind: "professor" as const,
      label: name,
    })),
  ];

  return courses.length === 0
    ? results
    : [
        ...results,
        {
          detail: "",
          id: understood,
          kind: "all",
          label: `All results for “${understood}”`,
        },
      ];
}

export const QuickSearchDialog = ({
  isOpen,
  onOpenChange,
  onQueryChange,
  query,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onQueryChange: (query: string) => void;
  query: string;
}) => {
  const navigate = useNavigate();
  const { openDetail } = useDetailNavigation();
  const queryClient = useQueryClient();
  const typed = query.trim();
  const latest = useRef({ isOpen, typed });
  const pendingEnter = useRef(0);
  const deferred = useDeferredValue(typed);
  const isLongEnough = deferred.length >= MIN_QUERY;
  const { data, isError, isPlaceholderData } = useQuery({
    ...quickSearchQuery(deferred),
    enabled: isLongEnough,
  });
  const isCurrent =
    data !== undefined && !isPlaceholderData && deferred === typed;
  const results = isLongEnough && data ? toResults(data, deferred) : [];

  useEffect(() => {
    latest.current = { isOpen, typed };
    pendingEnter.current += 1;
  }, [isOpen, typed]);

  useEffect(
    () => () => {
      pendingEnter.current += 1;
    },
    []
  );

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      latest.current = { ...latest.current, isOpen: false };
      pendingEnter.current += 1;
    }

    onOpenChange(next);
  };

  const open = async ({ id, kind }: Result) => {
    handleOpenChange(false);

    if (kind === "course") {
      await openDetail({ code: id, kind: "course" });
    } else if (kind === "professor") {
      await openDetail({ id, kind: "professor" });
    } else {
      await navigate({
        search: kind === "subject" ? { dept: [id] } : { q: id },
        to: "/courses",
      });
    }
  };

  /** Enter came before the answer did. What is shown is for older text. */
  const openFirst = async () => {
    const token = pendingEnter.current + 1;

    pendingEnter.current = token;

    try {
      const answer = await queryClient.query({
        ...quickSearchQuery(typed),
        staleTime: "static",
      });
      const first = toResults(answer, typed).at(0);

      if (
        first &&
        pendingEnter.current === token &&
        latest.current.isOpen &&
        latest.current.typed === typed
      ) {
        await open(first);
      }
    } catch {
      // The dialog asked for the same thing and says that it failed.
    }
  };

  const corrected = data?.corrected ?? null;
  let hint = "Type a course code, title, subject or instructor.";

  if (isError) {
    hint = "Search isn't responding. Try again in a moment.";
  } else if (isCurrent && isLongEnough) {
    hint = `Nothing matches “${deferred}”.`;
  } else if (isLongEnough) {
    hint = "Searching…";
  }

  return (
    <CommandDialog onOpenChange={handleOpenChange} open={isOpen}>
      <CommandDialogPopup aria-label="Search">
        <Command
          filter={null}
          items={results}
          onValueChange={onQueryChange}
          value={query}
        >
          <CommandInput
            enterKeyHint="go"
            maxLength={MAX_QUERY}
            onKeyDownCapture={(event) => {
              if (
                event.key === "Enter" &&
                typed.length >= MIN_QUERY &&
                !isCurrent
              ) {
                event.preventDefault();
                event.stopPropagation();
                void openFirst();
              }
            }}
            placeholder="Search courses and instructors"
          />
          <CommandPanel>
            {results.length === 0 ? (
              <output className="text-muted-foreground block px-4 py-8 text-center text-sm">
                {hint}
              </output>
            ) : (
              <>
                {corrected === null ? null : (
                  <output className="text-muted-foreground block px-4 pt-3 text-xs">
                    Showing results for “{corrected}”
                  </output>
                )}
                <CommandList className={cn(isPlaceholderData && "opacity-60")}>
                  {(item: Result) => {
                    const Icon = ICONS[item.kind];

                    return (
                      <CommandItem
                        key={`${item.kind}:${item.id}`}
                        onClick={() => {
                          void open(item);
                        }}
                        value={item}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-2.5">
                          <Icon className="size-4 shrink-0 opacity-60" />
                          <span className="shrink-0 font-medium">
                            {item.label}
                          </span>
                          <span className="text-muted-foreground min-w-0 flex-1 truncate">
                            {item.detail}
                          </span>
                          {item.note === undefined ? null : (
                            <span className="text-muted-foreground shrink-0 text-xs">
                              {item.note}
                            </span>
                          )}
                        </span>
                      </CommandItem>
                    );
                  }}
                </CommandList>
              </>
            )}
          </CommandPanel>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
};
