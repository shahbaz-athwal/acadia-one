import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BellIcon,
  BellRingIcon,
  CheckIcon,
  LoaderCircleIcon,
  PlusIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { toastManager } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  accountQuery,
  toggleSeatWatchFn,
} from "@/features/account/api/account";
import type { SectionView } from "@/features/catalog/types";
import { useSectionActions } from "@/features/schedule/components/add-section-provider";
import { useActiveSchedule } from "@/features/schedule/components/use-active-schedule";
import {
  isFull,
  sectionLabel,
  sectionsOverlap,
} from "@/features/schedule/rules";
import { formatMeeting, formatPlace } from "@/lib/format";
import { cn } from "@/lib/utils";

export const SeatCount = ({ section }: { section: SectionView }) => {
  const { seats } = section;

  if (!seats || seats.available === null) {
    return null;
  }

  if (isFull(section)) {
    return (
      <span className="font-medium text-destructive-foreground">
        Full
        {(seats.waitlisted ?? 0) > 0 ? `, ${seats.waitlisted} waiting` : ""}
      </span>
    );
  }

  return (
    <span className="text-muted-foreground tabular-nums">
      {seats.available}
      {(seats.capacity ?? 0) > 0 ? ` of ${seats.capacity}` : ""} seats left
    </span>
  );
};

const WatchButton = ({ section }: { section: SectionView }) => {
  const queryClient = useQueryClient();
  const { data } = useQuery(accountQuery());
  const isWatching = data?.watchedSectionIds.includes(section.id) ?? false;
  const label = sectionLabel(section);
  const toggle = useMutation({
    mutationFn: async () =>
      await toggleSeatWatchFn({ data: { sectionId: section.id } }),
    onError: () => {
      toastManager.add({
        description: "Check your connection and try again.",
        title: "Couldn't change that alert",
        type: "error",
      });
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        queryKey: accountQuery().queryKey,
      });

      if (result === "limit_reached") {
        toastManager.add({
          description: "Turn one off to add another.",
          title: "You're already watching 20 sections",
          type: "error",
        });
      } else if (result === "section_not_found") {
        toastManager.add({
          title: "This section is no longer offered",
          type: "error",
        });
      } else if (result === "watching") {
        toastManager.add({
          description: "The bell at the top lights up when a seat opens.",
          title: `Watching ${label}`,
          type: "success",
        });
      }
    },
  });

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={
              isWatching ? `Stop watching ${label}` : `Watch ${label} for seats`
            }
            aria-pressed={isWatching}
            disabled={toggle.isPending}
            onClick={() => {
              toggle.mutate();
            }}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        {isWatching ? <BellRingIcon className="text-brand" /> : <BellIcon />}
      </TooltipTrigger>
      <TooltipContent>
        {isWatching ? "Stop watching" : "Tell me when a seat opens"}
      </TooltipContent>
    </Tooltip>
  );
};

const SectionRow = ({
  isPast,
  section,
  showCourse,
}: {
  isPast: boolean;
  section: SectionView;
  showCourse: boolean;
}) => {
  const { active } = useActiveSchedule(section.termCode);
  const { add, pendingId, remove } = useSectionActions();
  const isAdded =
    active?.entries.some(({ sectionId }) => sectionId === section.id) ?? false;
  const clash = isAdded
    ? undefined
    : active?.entries.find(
        ({ section: other }) =>
          other !== null && sectionsOverlap(other, section)
      );
  const label = sectionLabel(section);
  let icon = isAdded ? <CheckIcon /> : <PlusIcon />;

  if (pendingId === section.id) {
    icon = <LoaderCircleIcon className="animate-spin" />;
  }

  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[7rem_1fr_1fr_9rem]">
        <span className="font-medium">
          {showCourse ? (
            <Link
              className="hover:underline"
              params={{ code: section.courseCode }}
              to="/courses/$code"
            >
              {label}
            </Link>
          ) : (
            section.sectionCode
          )}
        </span>
        <span className="flex flex-col">
          {section.meetings.map((meeting) => (
            <span
              key={`${meeting.days.join(",")}${meeting.start}${meeting.location}`}
            >
              {formatMeeting(meeting)}
            </span>
          ))}
          {clash ? (
            <span className="text-warning-foreground text-xs">
              Overlaps {clash.label}
            </span>
          ) : null}
        </span>
        <span className="min-w-0 text-muted-foreground">
          {section.professors.length === 0
            ? "Instructor not set"
            : section.professors.map(({ id, name }, index) => (
                <span key={id}>
                  {index > 0 ? ", " : ""}
                  <Link
                    className="hover:text-foreground hover:underline"
                    params={{ id }}
                    to="/professors/$id"
                  >
                    {name}
                  </Link>
                </span>
              ))}
          <span className="block truncate text-xs">
            {[...new Set(section.meetings.map(formatPlace))].join(", ")}
          </span>
        </span>
        {isPast ? null : <SeatCount section={section} />}
      </div>
      <div
        className={cn(
          "flex shrink-0 items-center justify-end gap-1 sm:w-31",
          isPast && "hidden"
        )}
      >
        {isFull(section) ? <WatchButton section={section} /> : null}
        <Button
          aria-label={
            isAdded ? `Remove ${label} from schedule` : `Add ${label}`
          }
          className={cn("w-22", isAdded && "text-success-foreground")}
          disabled={pendingId === section.id}
          onClick={() => {
            if (isAdded && active) {
              remove(active.id, section.id);
            } else {
              add(section, active?.id ?? null);
            }
          }}
          size="sm"
          variant="outline"
        >
          {icon}
          {isAdded ? "Added" : "Add"}
        </Button>
      </div>
    </li>
  );
};

export const SectionList = ({
  isPast = false,
  sections,
  showCourse = false,
}: {
  /** A finished term is history: nothing to add or watch. */
  isPast?: boolean;
  sections: readonly SectionView[];
  showCourse?: boolean;
}) => (
  <ul className="divide-y">
    {sections.map((section) => (
      <SectionRow
        isPast={isPast}
        key={section.id}
        section={section}
        showCourse={showCourse}
      />
    ))}
  </ul>
);
