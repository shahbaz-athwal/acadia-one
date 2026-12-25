import { CheckIcon, LoaderCircleIcon, PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DetailLink } from "@/features/catalog/components/detail-link";
import type { SectionView } from "@/features/catalog/types";
import { useSectionActions } from "@/features/schedule/components/add-section-provider";
import { useActiveSchedule } from "@/features/schedule/components/use-active-schedule";
import {
  isFull,
  sectionLabel,
  sectionsOverlap,
} from "@/features/schedule/rules";
import { LatePart } from "@/lib/early-clicks";
import { formatAge, groupMeetings, isOlderThan } from "@/lib/format";
import { lazyPart } from "@/lib/lazy-part";
import { cn } from "@/lib/utils";

/** Newer than this needs no date next to it. */
const SEATS_OLD_MS = 10 * 60 * 1000;

export const SeatCount = ({
  className,
  section,
}: {
  className?: string;
  section: SectionView;
}) => {
  const { seats } = section;

  if (!seats || seats.available === null) {
    return null;
  }

  return (
    <span className={cn("flex flex-col", className)}>
      {isFull(section) ? (
        <span className="text-destructive-foreground font-medium">
          Full
          {(seats.waitlisted ?? 0) > 0 ? `, ${seats.waitlisted} waiting` : ""}
        </span>
      ) : (
        <span className="text-muted-foreground tabular-nums">
          {seats.available}
          {(seats.capacity ?? 0) > 0 ? ` of ${seats.capacity}` : ""} seats left
        </span>
      )}
      {isOlderThan(seats.checkedAt, SEATS_OLD_MS) ? (
        <span
          className="text-muted-foreground text-xs"
          suppressHydrationWarning
        >
          {formatAge(seats.checkedAt)}
        </span>
      ) : null}
    </span>
  );
};

// Only full sections have one, so most visits never need its code.
const { Part: WatchButton } = lazyPart(async () => {
  const { WatchButton: component } = await import("./watch-button");

  return component;
});

const SectionRow = ({
  isPast,
  section,
}: {
  isPast: boolean;
  section: SectionView;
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
  const times = groupMeetings(section.meetings);
  // One room goes with the instructor. More have to stay with their time.
  const onlyTime = times.length === 1 ? times.at(0) : undefined;
  let icon = isAdded ? <CheckIcon /> : <PlusIcon />;

  if (pendingId === section.id) {
    icon = <LoaderCircleIcon className="animate-spin" />;
  }

  return (
    <li className="flex items-center gap-3 py-2.5 in-data-[slot=detail-drawer-mobile]:@max-md:flex-col in-data-[slot=detail-drawer-mobile]:@max-md:items-stretch in-data-[slot=detail-drawer-mobile]:@max-md:gap-2.5">
      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 text-sm @md:grid-cols-[4.5rem_minmax(0,1.2fr)_minmax(0,1fr)] @md:grid-rows-[auto_1fr] @2xl:grid-cols-[7rem_1fr_1fr_9rem] @2xl:grid-rows-none">
        <span className="font-medium @md:row-span-2 @2xl:row-span-1">
          {section.sectionCode}
        </span>
        <span className="flex flex-col @md:col-start-2 @md:row-start-1 @2xl:col-auto @2xl:row-auto">
          {times.map(({ clock, days, place, suffix, time }) => (
            <span key={time}>
              {days === null ? null : (
                <span className="whitespace-nowrap">{days} · </span>
              )}
              <span className="whitespace-nowrap">{clock}</span>
              {suffix === null ? null : (
                <span className="whitespace-nowrap"> · {suffix}</span>
              )}
              {onlyTime ? null : (
                <span className="text-muted-foreground block text-xs">
                  {place}
                </span>
              )}
            </span>
          ))}
          {clash ? (
            <span className="text-warning-foreground text-xs">
              Overlaps {clash.label}
            </span>
          ) : null}
        </span>
        <span className="text-muted-foreground min-w-0 @md:col-start-3 @md:row-span-2 @md:row-start-1 @2xl:col-auto @2xl:row-auto">
          {section.professors.length === 0
            ? "Instructor not set"
            : section.professors.map(({ id, name }, index) => (
                <span key={id}>
                  {index > 0 ? ", " : ""}
                  <DetailLink
                    className="hover:text-foreground hover:underline"
                    target={{ id, kind: "professor" }}
                  >
                    {name}
                  </DetailLink>
                </span>
              ))}
          {onlyTime ? (
            <span className="block text-xs">{onlyTime.place}</span>
          ) : null}
        </span>
        {isPast ? null : (
          <SeatCount
            className="@md:col-start-2 @md:row-start-2 @2xl:col-auto @2xl:row-auto"
            section={section}
          />
        )}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-1 in-data-[slot=detail-drawer-mobile]:w-auto in-data-[slot=detail-drawer-mobile]:gap-2 @md:w-31">
        {!isPast && isFull(section) ? (
          <LatePart>
            <WatchButton section={section} />
          </LatePart>
        ) : null}
        {isPast ? null : (
          <Button
            aria-label={
              isAdded ? `Remove ${label} from schedule` : `Add ${label}`
            }
            className={cn(
              "w-22 whitespace-nowrap in-data-[slot=detail-drawer-mobile]:@max-md:flex-1",
              isAdded && "text-success-foreground"
            )}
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
            data-detail-section-action=""
          >
            {icon}
            {isAdded ? "Added" : "Add"}
          </Button>
        )}
      </div>
    </li>
  );
};

export const SectionList = ({
  isPast = false,
  sections,
}: {
  /** A finished term is history: nothing to add or watch. */
  isPast?: boolean;
  sections: readonly SectionView[];
}) => (
  <ul className="@container divide-y">
    {sections.map((section) => (
      <SectionRow isPast={isPast} key={section.id} section={section} />
    ))}
  </ul>
);
