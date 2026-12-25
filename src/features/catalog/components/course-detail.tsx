import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, CloudOffIcon, SearchXIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { accountQuery } from "@/features/account/api/account";
import {
  courseQuery,
  filterOptionsQuery,
  liveSeatsQuery,
} from "@/features/catalog/api/catalog";
import { CourseReviews } from "@/features/catalog/components/course-reviews";
import { DetailLink } from "@/features/catalog/components/detail-link";
import { InstructorTable } from "@/features/catalog/components/instructor-table";
import { RatingBadge } from "@/features/catalog/components/rating";
import { Requirements } from "@/features/catalog/components/requirements";
import { SectionList } from "@/features/catalog/components/section-list";
import { MAX_DETAIL_CODE } from "@/features/catalog/detail-link";
import { groupByTerm } from "@/features/catalog/term-groups";
import { degreeQuery } from "@/features/degree/api/degree";
import { formatCredits, formatTerm } from "@/lib/format";

const FIRST_UNLOCKS = 10;

const Unlocks = ({
  courses,
}: {
  courses: readonly { readonly code: string; readonly title: string }[];
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const shown = isExpanded ? courses : courses.slice(0, FIRST_UNLOCKS);

  return (
    <section>
      <h2 className="text-lg font-semibold">What it leads to</h2>
      <p className="text-muted-foreground mt-1 text-sm">
        Courses that ask for this one first.
      </p>
      <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm @lg:grid-cols-2">
        {shown.map((next) => (
          <li key={next.code}>
            <DetailLink
              className="hover:underline"
              target={{ code: next.code, kind: "course" }}
            >
              <span className="text-muted-foreground">{next.code}</span>{" "}
              {next.title}
            </DetailLink>
          </li>
        ))}
      </ul>
      {shown.length < courses.length ? (
        <Button
          className="text-muted-foreground mt-1 -ml-2"
          onClick={() => {
            setIsExpanded(true);
          }}
          size="sm"
          variant="ghost"
        >
          <ChevronDownIcon />
          Show all {courses.length}
        </Button>
      ) : null}
    </section>
  );
};

/** Finished courses, for a student who is signed in. Empty for anyone else. */
function useCompletedCourses() {
  const { data: account } = useQuery(accountQuery());
  const { data: degree } = useQuery({
    ...degreeQuery(),
    enabled: account?.isSignedIn === true,
  });

  return new Set(
    Object.entries(degree?.saved?.record.courseStatuses ?? {})
      .filter(([, status]) => status === "completed")
      .map(([code]) => code)
  );
}

const CourseDetailSkeleton = () => (
  <div
    aria-busy="true"
    aria-label="Loading course"
    className="flex flex-col gap-10"
  >
    <div className="flex flex-col gap-3">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-48" />
      <div className="mt-2 flex flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
    <div className="flex flex-col gap-3">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
    <div className="flex flex-col gap-3">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-4 w-24" />
      <div className="divide-y">
        {["first", "second", "third"].map((row) => (
          <div
            className="flex items-center justify-between gap-4 py-3"
            key={row}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-full max-w-40" />
              <Skeleton className="h-3.5 w-full max-w-56" />
            </div>
            <Skeleton className="h-8 w-20 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

type FoundCourse = Extract<
  Awaited<ReturnType<NonNullable<ReturnType<typeof courseQuery>["queryFn"]>>>,
  { readonly status: "found" }
>;

const CourseDetailBody = ({ data }: { readonly data: FoundCourse }) => {
  const { data: options } = useQuery(filterOptionsQuery());
  const { data: account } = useQuery(accountQuery());
  const completed = useCompletedCourses();
  const { course, instructors, reviews, unlocks } = data;
  const live = useQuery({
    ...liveSeatsQuery(course.code),
    enabled: account?.areSeatChecksOn === true && course.sections.length > 0,
  });
  const sections =
    live.data?.isLive === true ? live.data.sections : course.sections;
  const terms = groupByTerm(options?.terms ?? [], sections);

  return (
    <article className="@container flex flex-col gap-10">
      <header>
        <p className="text-muted-foreground">
          {course.code} · {formatCredits(course.credits)}
        </p>
        <h1
          className="mt-1 text-2xl font-semibold tracking-tight text-balance"
          data-detail-title=""
        >
          {course.title}
        </h1>
        {course.rating.quality === null ? null : (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <RatingBadge rating={course.rating} />
            {course.rating.difficulty === null ? null : (
              <span className="text-muted-foreground text-sm">
                Difficulty {course.rating.difficulty.toFixed(1)} of 5
              </span>
            )}
          </div>
        )}
        {course.description === null ? (
          <p className="text-muted-foreground mt-4 text-sm">
            Acadia has no description for this course.
          </p>
        ) : (
          <p className="mt-4 max-w-prose leading-relaxed wrap-anywhere whitespace-pre-line">
            {course.description}
          </p>
        )}
      </header>

      <Requirements
        completed={completed}
        courseCode={course.code}
        notes={course.calendarNotes}
        requisites={course.requisites}
      />

      <section className="scroll-mt-4" data-detail-sections="">
        <h2
          className="flex items-center gap-2 text-lg font-semibold outline-none"
          tabIndex={-1}
        >
          Sections
          {live.data?.isLive === true ? (
            <Badge size="sm" variant="success">
              Live seats
            </Badge>
          ) : null}
        </h2>
        {terms.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            Not running in any term we know of.
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-6">
            {terms.map((group) => (
              <div key={group.term.code}>
                <h3 className="text-muted-foreground text-sm font-medium">
                  {formatTerm(group.term.name)}
                  {group.isPast ? " (finished)" : ""}
                </h3>
                <SectionList isPast={group.isPast} sections={group.sections} />
              </div>
            ))}
          </div>
        )}
      </section>

      {instructors.some(({ overall }) => overall.count > 0) ? (
        <section>
          <h2 className="mb-1 text-lg font-semibold">
            {instructors.length > 1 ? "Compare instructors" : "Instructor"}
          </h2>
          <InstructorTable instructors={instructors} />
        </section>
      ) : null}

      {unlocks.length > 0 ? (
        <Unlocks courses={unlocks} key={course.code} />
      ) : null}

      <CourseReviews
        key={`reviews${course.code}`}
        reviews={reviews}
        teaching={instructors}
      />
    </article>
  );
};

export const CourseDetail = ({
  code,
  onDismiss,
}: {
  readonly code: string;
  readonly onDismiss?: () => void;
}) => {
  const { data, isError, isPending, refetch } = useQuery(courseQuery(code));

  if (isPending) {
    return <CourseDetailSkeleton />;
  }

  if (isError) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CloudOffIcon />
          </EmptyMedia>
          <EmptyTitle>This course didn&apos;t load</EmptyTitle>
          <EmptyDescription>
            Check your connection and try again.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          <Button
            onClick={() => {
              void refetch();
            }}
          >
            Try again
          </Button>
          {onDismiss ? (
            <Button onClick={onDismiss} variant="outline">
              Close
            </Button>
          ) : null}
        </EmptyContent>
      </Empty>
    );
  }

  if (data.status === "not_found") {
    const shown = code.toUpperCase().slice(0, MAX_DETAIL_CODE);

    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>There is no course {shown}</EmptyTitle>
          <EmptyDescription>
            It may have been retired or renumbered, or the code is mistyped.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          <Button
            render={<Link search={{ q: shown, term: "all" }} to="/courses" />}
          >
            Search for it
          </Button>
          {onDismiss ? (
            <Button onClick={onDismiss} variant="outline">
              Close
            </Button>
          ) : (
            <Button render={<Link to="/courses" />} variant="outline">
              Browse courses
            </Button>
          )}
        </EmptyContent>
      </Empty>
    );
  }

  return <CourseDetailBody data={data} />;
};
