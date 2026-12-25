import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownIcon,
  CheckIcon,
  LoaderCircleIcon,
  PlusIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { accountQuery } from "@/features/account/api/account";
import {
  courseQuery,
  filterOptionsQuery,
  liveSeatsQuery,
} from "@/features/catalog/api/catalog";
import type { DetailTarget } from "@/features/catalog/detail-link";
import { groupByTerm } from "@/features/catalog/term-groups";
import type { SectionView } from "@/features/catalog/types";
import { schedulesQuery } from "@/features/schedule/api/schedules";
import { useSectionActions } from "@/features/schedule/components/add-section-provider";
import {
  getActiveSchedule,
  useActiveSchedule,
} from "@/features/schedule/components/use-active-schedule";
import {
  isFull,
  sectionLabel,
  sectionsOverlap,
} from "@/features/schedule/rules";
import { LatePart } from "@/lib/early-clicks";
import { formatTerm } from "@/lib/format";
import { lazyPart } from "@/lib/lazy-part";
import { cn } from "@/lib/utils";

const { Part: WatchButton } = lazyPart(async () => {
  const { WatchButton: component } = await import("./watch-button");

  return component;
});

function formatSingleSectionSummary(
  section: SectionView,
  termLabel: string,
  clashLabel: string | undefined,
  isAdded: boolean
): string {
  if (isAdded) {
    return "In your schedule";
  }

  if (clashLabel !== undefined) {
    return `Overlaps ${clashLabel}`;
  }

  const { seats } = section;

  if (!seats || seats.available === null) {
    return termLabel;
  }

  if (isFull(section)) {
    return (seats.waitlisted ?? 0) > 0
      ? `Full, ${seats.waitlisted} waiting`
      : "Full";
  }

  return `${seats.available}${
    (seats.capacity ?? 0) > 0 ? ` of ${seats.capacity}` : ""
  } seats left`;
}

const SingleSectionFooter = ({
  section,
  termLabel,
}: {
  readonly section: SectionView;
  readonly termLabel: string;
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
  const isPending = pendingId === section.id;
  const summary = formatSingleSectionSummary(
    section,
    termLabel,
    clash?.label,
    isAdded
  );
  let icon = isAdded ? <CheckIcon /> : <PlusIcon />;

  if (isPending) {
    icon = <LoaderCircleIcon className="animate-spin" />;
  }

  return (
    <div
      className="bg-popover/95 flex shrink-0 items-center justify-between gap-3 border-t py-2.5 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pb-[max(--spacing(2.5),env(safe-area-inset-bottom))] backdrop-blur-sm [@media(max-height:480px)]:hidden"
      data-slot="detail-drawer-mobile-footer"
    >
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">{section.sectionCode}</p>
        <p
          className={cn(
            "truncate text-xs",
            clash !== undefined && !isAdded
              ? "text-warning-foreground"
              : "text-muted-foreground"
          )}
        >
          {summary}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {isFull(section) ? (
          <LatePart>
            <WatchButton section={section} />
          </LatePart>
        ) : null}
        <Button
          aria-label={
            isAdded ? `Remove ${label} from schedule` : `Add ${label}`
          }
          className={cn(
            "h-11 min-w-28 px-4",
            isAdded && "text-success-foreground"
          )}
          disabled={isPending}
          onClick={() => {
            if (isAdded && active) {
              remove(active.id, section.id);
            } else {
              add(section, active?.id ?? null);
            }
          }}
          variant={isAdded ? "outline" : "default"}
        >
          {icon}
          {isAdded ? "Added" : "Add"}
        </Button>
      </div>
    </div>
  );
};

const MultiSectionFooter = ({
  addedCodes,
  onJumpToSections,
  totalOpen,
}: {
  readonly addedCodes: readonly string[];
  readonly onJumpToSections: () => void;
  readonly totalOpen: number;
}) => {
  const hasAdded = addedCodes.length > 0;

  return (
    <div
      className="bg-popover/95 flex shrink-0 items-center justify-between gap-3 border-t py-2.5 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pb-[max(--spacing(2.5),env(safe-area-inset-bottom))] backdrop-blur-sm [@media(max-height:480px)]:hidden"
      data-slot="detail-drawer-mobile-footer"
    >
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">
          {hasAdded
            ? `Added ${addedCodes.join(", ")}`
            : `${totalOpen} sections`}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {hasAdded
            ? `${totalOpen} open sections`
            : "Pick a time to add to your schedule"}
        </p>
      </div>
      <Button
        className="h-11 shrink-0 px-4"
        onClick={onJumpToSections}
        variant={hasAdded ? "outline" : "default"}
      >
        <ArrowDownIcon />
        {hasAdded ? "View sections" : "Choose a section"}
      </Button>
    </div>
  );
};

/**
 * Sticky thumb-reachable action bar at the bottom of the phone drawer for
 * courses with open sections. Reads only from the existing query cache so it
 * never triggers extra requests, and sits below phone toasts (76px offset).
 */
export const DetailDrawerMobileFooter = ({
  onJumpToSections,
  target,
}: {
  readonly onJumpToSections: () => void;
  readonly target: DetailTarget;
}) => {
  const courseCode = target.kind === "course" ? target.code : "";
  const course = useQuery({
    ...courseQuery(courseCode),
    enabled: false,
  });
  const account = useQuery({
    ...accountQuery(),
    enabled: false,
  });
  const live = useQuery({
    ...liveSeatsQuery(courseCode),
    enabled: false,
  });
  const options = useQuery({
    ...filterOptionsQuery(),
    enabled: false,
  });
  const schedules = useQuery(schedulesQuery());

  if (target.kind !== "course" || course.data?.status !== "found") {
    return null;
  }

  const sections =
    account.data?.areSeatChecksOn === true && live.data?.isLive === true
      ? live.data.sections
      : course.data.course.sections;
  const openGroups = groupByTerm(options.data?.terms ?? [], sections).filter(
    (group) => !group.isPast
  );
  const openSections = openGroups.flatMap((group) => group.sections);

  if (openSections.length === 0) {
    return null;
  }

  if (openSections.length === 1) {
    const [onlyGroup] = openGroups;
    const [only] = openSections;

    if (only === undefined || onlyGroup === undefined) {
      return null;
    }

    return (
      <SingleSectionFooter
        section={only}
        termLabel={formatTerm(onlyGroup.term.name)}
      />
    );
  }

  const addedCodes = openGroups.flatMap((group) => {
    const active = getActiveSchedule(
      schedules.data?.schedules ?? [],
      group.term.code
    );
    const ids = new Set(active?.entries.map(({ sectionId }) => sectionId));

    return group.sections
      .filter((section) => ids.has(section.id))
      .map((section) => section.sectionCode);
  });

  return (
    <MultiSectionFooter
      addedCodes={addedCodes}
      onJumpToSections={onJumpToSections}
      totalOpen={openSections.length}
    />
  );
};
