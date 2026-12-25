import { Link } from "@tanstack/react-router";
import {
  ChevronDownIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
} from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DetailLink } from "@/features/catalog/components/detail-link";
import type {
  AppliedCourse,
  CourseStatus,
  ProgramProgress,
  RequirementGroup,
  RequirementStatus,
} from "@/features/degree/types";
import { cn } from "@/lib/utils";

const STATUS = {
  done: {
    className: "text-success-foreground",
    icon: CircleCheckIcon,
    label: "Done",
  },
  in_progress: {
    className: "text-info-foreground",
    icon: CircleDotIcon,
    label: "In progress",
  },
  not_started: {
    className: "text-muted-foreground",
    icon: CircleDashedIcon,
    label: "Not started",
  },
} as const;

const StatusIcon = ({ status }: { status: RequirementStatus }) => {
  const { className, icon: Icon, label } = STATUS[status];

  return (
    <Icon aria-label={label} className={cn("size-4 shrink-0", className)} />
  );
};

const APPLIED_LABEL: Record<AppliedCourse["status"], string> = {
  completed: "Completed",
  in_progress: "In progress",
  planned: "Planned",
};

const OPTIONS_SHOWN = 12;

const Group = ({
  courseStatuses,
  group,
  offered,
  termCode,
  termName,
}: {
  courseStatuses: Partial<Record<string, CourseStatus>>;
  group: RequirementGroup;
  offered: ReadonlySet<string>;
  termCode: string;
  termName: string;
}) => {
  const open = group.options.filter(({ code }) => {
    const status = courseStatuses[code];

    return status !== "completed" && status !== "in_progress";
  });
  // Classes the student can take next come first.
  const options = [
    ...open.filter(({ code }) => offered.has(code)),
    ...open.filter(({ code }) => !offered.has(code)),
  ];
  const shown = options.slice(0, OPTIONS_SHOWN);

  return (
    <div className="flex gap-2.5 py-2.5 text-sm">
      <span className="mt-0.5">
        <StatusIcon status={group.status} />
      </span>
      <div className="min-w-0 flex-1">
        <p>{group.text}</p>
        {group.applied.length > 0 ? (
          <ul className="text-muted-foreground mt-1">
            {group.applied.map((course) => (
              <li key={`${course.code}${course.status}`}>
                <DetailLink
                  className="hover:text-foreground hover:underline"
                  target={{ code: course.code, kind: "course" }}
                >
                  {course.code} {course.title}
                </DetailLink>
                , {course.grade ?? APPLIED_LABEL[course.status].toLowerCase()}
              </li>
            ))}
          </ul>
        ) : null}
        {group.status !== "done" && shown.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {shown.map(({ code, title }) => (
              <li key={code}>
                <DetailLink
                  className={cn(
                    "hover:bg-accent inline-block rounded-md border px-2 py-0.5 text-xs",
                    offered.has(code)
                      ? "border-brand/50 font-medium"
                      : "text-muted-foreground"
                  )}
                  target={{ code, kind: "course" }}
                  title={
                    offered.has(code)
                      ? `${title} (runs in ${termName})`
                      : `${title} (not running in ${termName})`
                  }
                >
                  {code}
                </DetailLink>
              </li>
            ))}
            {options.length > shown.length ? (
              <li className="text-muted-foreground self-center text-xs">
                and {options.length - shown.length} more
              </li>
            ) : null}
          </ul>
        ) : null}
        {group.status !== "done" &&
        group.options.length === 0 &&
        group.subjects.length > 0 ? (
          <Link
            className="mt-1 inline-block text-sm underline underline-offset-2"
            search={{
              dept: group.subjects,
              level: group.levels.length > 0 ? group.levels : undefined,
              term: termCode,
            }}
            to="/courses"
          >
            See what counts in {termName}
          </Link>
        ) : null}
      </div>
    </div>
  );
};

export const ProgramView = ({
  courseStatuses,
  offered,
  program,
  termCode,
  termName,
}: {
  courseStatuses: Partial<Record<string, CourseStatus>>;
  offered: ReadonlySet<string>;
  program: ProgramProgress;
  termCode: string;
  termName: string;
}) => {
  const { completed, inProgress, required } = program.credits;
  const percent = (value: number) =>
    required > 0 ? Math.min(100, (value / required) * 100) : 0;
  const donePercent = percent(completed);

  return (
    <section>
      <h2 className="text-xl font-semibold text-balance">{program.title}</h2>
      <div
        aria-label={`${completed} of ${required} credits completed`}
        aria-valuemax={required}
        aria-valuemin={0}
        aria-valuenow={completed}
        className="bg-muted mt-4 flex h-2.5 overflow-hidden rounded-full"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <progress> cannot show a second, in-progress segment.
        role="progressbar"
      >
        <span className="bg-brand" style={{ width: `${donePercent}%` }} />
        <span
          className="bg-brand/40"
          style={{
            width: `${Math.min(100 - donePercent, percent(inProgress))}%`,
          }}
        />
      </div>
      <dl className="[&_dt]:text-muted-foreground mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm [&_dd]:font-medium [&>div]:flex [&>div]:gap-1.5">
        <div>
          <dt>Completed</dt>
          <dd>
            {completed} of {required} credits
          </dd>
        </div>
        {inProgress > 0 ? (
          <div>
            <dt>In progress</dt>
            <dd>{inProgress}</dd>
          </div>
        ) : null}
        {program.gpa === null ? null : (
          <div>
            <dt>GPA</dt>
            <dd>
              {program.gpa}
              {program.minimumGpa === null
                ? ""
                : ` (${program.minimumGpa} needed)`}
            </dd>
          </div>
        )}
      </dl>
      <p className="text-muted-foreground mt-5 text-sm">
        Outlined in color:{" "}
        <span className="border-brand/50 text-foreground rounded-md border px-1.5 py-0.5 text-xs font-medium">
          runs in {termName}
        </span>
      </p>
      <div className="mt-3 divide-y rounded-lg border">
        {program.requirements.map((requirement) => (
          <Collapsible
            defaultOpen={requirement.status !== "done"}
            key={requirement.id}
          >
            <CollapsibleTrigger className="group focus-visible:ring-ring flex w-full items-center gap-2.5 px-4 py-3 text-left font-medium outline-none focus-visible:ring-2">
              <StatusIcon status={requirement.status} />
              <span className="flex-1">{requirement.title}</span>
              <ChevronDownIcon className="text-muted-foreground size-4 transition-transform group-data-panel-open:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="flex flex-col gap-3 px-4 pb-4">
                {requirement.parts.map((part) => (
                  <div key={part.id}>
                    {part.title && part.title !== requirement.title ? (
                      <h3 className="text-muted-foreground text-sm font-medium">
                        {part.title}
                      </h3>
                    ) : null}
                    <div className="divide-y">
                      {part.groups.map((group) => (
                        <Group
                          courseStatuses={courseStatuses}
                          group={group}
                          key={group.id}
                          offered={offered}
                          termCode={termCode}
                          termName={termName}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        ))}
      </div>
    </section>
  );
};
