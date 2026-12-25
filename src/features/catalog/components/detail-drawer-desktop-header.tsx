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
  useCachedCourseAction,
  useCachedDetailMeta,
  useCachedProfessorHasSections,
} from "@/features/catalog/components/use-detail-drawer";
import type { DetailTarget } from "@/features/catalog/detail-link";
import type { SectionView } from "@/features/catalog/types";
import { useSectionActions } from "@/features/schedule/components/add-section-provider";
import { useActiveSchedule } from "@/features/schedule/components/use-active-schedule";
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
  isSingleActionVisible,
  onJumpToSections,
}: {
  readonly code: string;
  readonly isSingleActionVisible: boolean;
  readonly onJumpToSections: () => void;
}) => {
  const action = useCachedCourseAction(code);

  if (action.kind === "none") {
    return null;
  }

  if (action.kind === "single") {
    return isSingleActionVisible ? null : (
      <SingleSectionAction section={action.section} />
    );
  }

  const hasAdded = action.addedCodes.length > 0;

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
  const hasSections = useCachedProfessorHasSections(id);

  if (!hasSections) {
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
  const { courseHeader } = useCachedDetailMeta(target);

  if (courseHeader !== null) {
    return (
      <>
        <span className="text-muted-foreground font-normal">
          {courseHeader.code}
        </span>{" "}
        <span>{courseHeader.title}</span>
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
  isSingleActionVisible,
  isTitleVisible,
  onBack,
  onJumpToSections,
  target,
  title,
}: {
  readonly backLabel: string | null;
  readonly isScrolled: boolean;
  readonly isSingleActionVisible: boolean;
  readonly isTitleVisible: boolean;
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
    <SheetTitle
      className={cn(
        "min-w-0 flex-1 truncate text-sm leading-snug font-medium transition-opacity motion-reduce:transition-none",
        isTitleVisible && "pointer-events-none opacity-0 select-none"
      )}
    >
      <HeaderTitleText target={target} title={title} />
    </SheetTitle>
    <div className="flex shrink-0 items-center gap-1.5">
      {target?.kind === "course" ? (
        <CourseHeaderAction
          code={target.code}
          isSingleActionVisible={isSingleActionVisible}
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
