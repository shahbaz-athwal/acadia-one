import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CheckIcon,
  LoaderCircleIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import {
  courseQuery,
  filterOptionsQuery,
  liveSeatsQuery,
  professorQuery,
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
import { sectionLabel } from "@/features/schedule/rules";
import { cn } from "@/lib/utils";

const SingleSectionAction = ({
  section,
}: {
  readonly section: SectionView;
}) => {
  const { active } = useActiveSchedule(section.termCode);
  const { add, pendingId, remove } = useSectionActions();
  const isAdded =
    active?.entries.some(({ sectionId }) => sectionId === section.id) ?? false;
  const label = sectionLabel(section);
  let icon = isAdded ? <CheckIcon /> : <PlusIcon />;

  if (pendingId === section.id) {
    icon = <LoaderCircleIcon className="animate-spin" />;
  }

  return (
    <Button
      aria-label={isAdded ? `Remove ${label} from schedule` : `Add ${label}`}
      className={cn("shrink-0", isAdded && "text-success-foreground")}
      disabled={pendingId === section.id}
      onClick={() => {
        if (isAdded && active) {
          remove(active.id, section.id);
        } else {
          add(section, active?.id ?? null);
        }
      }}
      size="sm"
      variant={isAdded ? "outline" : "default"}
    >
      {icon}
      {isAdded ? "Added" : "Add"}
    </Button>
  );
};

const CourseHeaderAction = ({
  code,
  onJumpToSections,
}: {
  readonly code: string;
  readonly onJumpToSections: () => void;
}) => {
  // Reads from the query cache populated by CourseDetail; never triggers fetches.
  const course = useQuery({
    ...courseQuery(code),
    enabled: false,
  });
  const live = useQuery({
    ...liveSeatsQuery(code),
    enabled: false,
  });
  const { data: options } = useQuery({
    ...filterOptionsQuery(),
    enabled: false,
  });
  const { data: schedulesData } = useQuery({
    ...schedulesQuery(),
    enabled: false,
  });

  if (course.data?.status !== "found") {
    return null;
  }

  const sections =
    live.data?.isLive === true
      ? live.data.sections
      : course.data.course.sections;
  const running = groupByTerm(options?.terms ?? [], sections)
    .filter((group) => !group.isPast)
    .flatMap((group) => group.sections);

  if (running.length === 0) {
    return null;
  }

  const [onlySection] = running;

  if (running.length === 1 && onlySection !== undefined) {
    return <SingleSectionAction section={onlySection} />;
  }

  const schedules = schedulesData?.schedules ?? [];
  const hasAdded = running.some(
    (section) =>
      getActiveSchedule(schedules, section.termCode)?.entries.some(
        ({ sectionId }) => sectionId === section.id
      ) === true
  );

  return (
    <Button
      aria-label={
        hasAdded ? "In schedule, jump to sections" : "Jump to sections to add"
      }
      className={cn("shrink-0", hasAdded && "text-success-foreground")}
      onClick={onJumpToSections}
      size="sm"
      variant={hasAdded ? "outline" : "default"}
    >
      {hasAdded ? <CheckIcon /> : <PlusIcon />}
      {hasAdded ? "In schedule" : "Add section"}
    </Button>
  );
};

const ProfessorHeaderAction = ({
  id,
  onJumpToSections,
}: {
  readonly id: string;
  readonly onJumpToSections: () => void;
}) => {
  const professor = useQuery({
    ...professorQuery(id),
    enabled: false,
  });

  if (
    professor.data?.status !== "found" ||
    professor.data.sections.length === 0
  ) {
    return null;
  }

  return (
    <Button
      className="shrink-0"
      onClick={onJumpToSections}
      size="sm"
      variant="outline"
    >
      Teaching
    </Button>
  );
};

const HeaderTitleText = ({
  target,
  title,
}: {
  readonly target: DetailTarget | null;
  readonly title: string;
}) => {
  const courseCode = target?.kind === "course" ? target.code : "";
  const course = useQuery({
    ...courseQuery(courseCode),
    enabled: false,
  });

  if (target?.kind === "course" && course.data?.status === "found") {
    return (
      <>
        <span className="text-muted-foreground font-normal">
          {course.data.course.code}
        </span>{" "}
        <span>{course.data.course.title}</span>
      </>
    );
  }

  return title;
};

/**
 * Sticky top bar for the desktop detail drawer. Keeps the course or instructor
 * name, Back control, main action and Close button in reach while scrolling.
 */
export const DetailDrawerDesktopHeader = ({
  backLabel,
  isScrolled,
  onBack,
  onJumpToSections,
  target,
  title,
}: {
  readonly backLabel: string | null;
  readonly isScrolled: boolean;
  readonly onBack: () => void;
  readonly onJumpToSections: () => void;
  readonly target: DetailTarget | null;
  readonly title: string;
}) => (
  <header
    className={cn(
      "bg-popover flex shrink-0 items-center gap-2 border-b px-6 py-3 transition-shadow motion-reduce:transition-none",
      isScrolled && "shadow-xs/5"
    )}
    data-slot="detail-drawer-desktop-header"
  >
    {backLabel === null ? null : (
      <Button
        aria-label={`Back to ${backLabel}`}
        className="text-muted-foreground hover:text-foreground -ms-2 shrink-0"
        onClick={onBack}
        size="sm"
        title={`Back to ${backLabel}`}
        variant="ghost"
      >
        <ArrowLeftIcon />
        Back
      </Button>
    )}
    <SheetTitle className="min-w-0 flex-1 truncate text-sm leading-snug font-medium">
      <HeaderTitleText target={target} title={title} />
    </SheetTitle>
    <div className="flex shrink-0 items-center gap-1.5">
      {target?.kind === "course" ? (
        <CourseHeaderAction
          code={target.code}
          onJumpToSections={onJumpToSections}
        />
      ) : null}
      {target?.kind === "professor" ? (
        <ProfessorHeaderAction
          id={target.id}
          onJumpToSections={onJumpToSections}
        />
      ) : null}
      <SheetClose
        aria-label="Close"
        className="-me-1.5 shrink-0"
        render={<Button size="icon-sm" title="Close (Esc)" variant="ghost" />}
      >
        <XIcon />
      </SheetClose>
    </div>
  </header>
);
