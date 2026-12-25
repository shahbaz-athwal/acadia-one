import { Link } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { RatingBadge } from "@/features/catalog/components/rating";
import { SectionList } from "@/features/catalog/components/section-list";
import { groupByTerm } from "@/features/catalog/term-groups";
import type { CourseListItem, TermView } from "@/features/catalog/types";
import { formatCredits, formatTerm } from "@/lib/format";

const COLLAPSED_SECTIONS = 3;

/** So the list is as long as it was when somebody comes back to it. */
const expandedCourses = new Set<string>();

export const CourseCard = ({
  course,
  isEveryTerm,
  terms,
}: {
  course: CourseListItem;
  /** Then each term needs its name, and finished ones only a mention. */
  isEveryTerm: boolean;
  terms: readonly TermView[];
}) => {
  const [isExpanded, setIsExpanded] = useState(() =>
    expandedCourses.has(course.code)
  );
  const groups = groupByTerm(terms, course.sections);
  const past = groups.filter(({ isPast }) => isPast);
  const shown = isEveryTerm ? groups.filter(({ isPast }) => !isPast) : groups;
  const sections = shown.flatMap((group) => group.sections);
  const total = sections.length;
  // A button that reveals one section takes as much room as the section.
  const isLong = !isExpanded && total > COLLAPSED_SECTIONS + 1;
  const first = new Set(sections.slice(0, isLong ? COLLAPSED_SECTIONS : total));
  const visible = shown
    .map((group) => ({
      ...group,
      sections: group.sections.filter((section) => first.has(section)),
    }))
    .filter((group) => group.sections.length > 0);

  return (
    <li className="py-5 first:pt-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-medium">
          <Link
            className="hover:underline"
            params={{ code: course.code }}
            state={{ isFromResults: true }}
            to="/courses/$code"
          >
            <span className="text-muted-foreground">{course.code}</span>{" "}
            {course.title}
          </Link>
        </h2>
        <span className="text-muted-foreground text-sm">
          {formatCredits(course.credits)}
        </span>
        <span className="sm:ml-auto">
          <RatingBadge rating={course.rating} />
        </span>
      </div>
      {visible.map(({ isPast, sections: list, term }) => (
        <div className="mt-1" key={term.code}>
          {isEveryTerm ? (
            <h3 className="text-muted-foreground mt-2 text-sm font-medium">
              {formatTerm(term.name)}
            </h3>
          ) : null}
          <SectionList isPast={isPast} sections={list} />
        </div>
      ))}
      {visible.length === 0 ? (
        <p className="text-muted-foreground mt-1 text-sm">
          {past.length === 0
            ? "Not running in any term we know of"
            : `Last ran in ${past.map(({ term }) => formatTerm(term.name)).join(" and ")}`}
        </p>
      ) : null}
      {isLong ? (
        <Button
          className="text-muted-foreground -ml-2"
          onClick={() => {
            expandedCourses.add(course.code);
            setIsExpanded(true);
          }}
          size="sm"
          variant="ghost"
        >
          <ChevronDownIcon />
          Show {total - COLLAPSED_SECTIONS} more sections
        </Button>
      ) : null}
    </li>
  );
};
