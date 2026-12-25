import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  getRouteApi,
  Link,
  notFound,
} from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { CourseNotFoundPage } from "@/components/shell/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { accountQuery } from "@/features/account/api/account";
import {
  courseQuery,
  filterOptionsQuery,
  liveSeatsQuery,
} from "@/features/catalog/api/catalog";
import { BackToCourses } from "@/features/catalog/components/back-to-courses";
import { CourseReviews } from "@/features/catalog/components/course-reviews";
import { InstructorTable } from "@/features/catalog/components/instructor-table";
import { RatingBadge } from "@/features/catalog/components/rating";
import { Requirements } from "@/features/catalog/components/requirements";
import { SectionList } from "@/features/catalog/components/section-list";
import { groupByTerm } from "@/features/catalog/term-groups";
import { degreeQuery } from "@/features/degree/api/degree";
import { formatCredits, formatTerm } from "@/lib/format";

const route = getRouteApi("/_app/courses/$code");

const FIRST_UNLOCKS = 10;
const MAX_COURSE_CODE = 20;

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
      <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {shown.map((next) => (
          <li key={next.code}>
            <Link
              className="hover:underline"
              params={{ code: next.code }}
              to="/courses/$code"
            >
              <span className="text-muted-foreground">{next.code}</span>{" "}
              {next.title}
            </Link>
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

const CoursePage = () => {
  const { code } = route.useParams();
  const { data } = useSuspenseQuery(courseQuery(code));
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const { data: account } = useQuery(accountQuery());
  const completed = useCompletedCourses();
  const { course, instructors, reviews, unlocks } = data;
  const live = useQuery({
    ...liveSeatsQuery(course.code),
    enabled: account?.areSeatChecksOn === true && course.sections.length > 0,
  });
  const sections =
    live.data?.isLive === true ? live.data.sections : course.sections;
  const terms = groupByTerm(options.terms, sections);

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-10">
      <header>
        <BackToCourses />
        <p className="text-muted-foreground mt-4">
          {course.code} · {formatCredits(course.credits)}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {course.title}
        </h1>
        {course.rating.quality === null ? null : (
          <div className="mt-2 flex items-center gap-3">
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

      <section>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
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

export const Route = createFileRoute("/_app/courses/$code")({
  component: CoursePage,
  head: ({ loaderData, params }) => ({
    meta: [
      {
        title: `${loaderData ?? params.code.toUpperCase().slice(0, MAX_COURSE_CODE)} · Acadia One`,
      },
    ],
  }),
  loader: async ({ context: { queryClient }, params }) => {
    if (params.code.length > MAX_COURSE_CODE) {
      // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
      throw notFound();
    }

    const { course } = await queryClient.query({
      ...courseQuery(params.code),
      staleTime: "static",
    });

    return `${course.code} ${course.title}`;
  },
  notFoundComponent: CourseNotFoundPage,
});
