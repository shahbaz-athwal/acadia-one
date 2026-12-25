import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { Badge } from "@/components/ui/badge";
import { accountQuery } from "@/features/account/api/account";
import {
  courseQuery,
  filterOptionsQuery,
  liveSeatsQuery,
} from "@/features/catalog/api/catalog";
import { RatingBadge, ReviewList } from "@/features/catalog/components/rating";
import { SectionList } from "@/features/catalog/components/section-list";
import type { CourseRequisite } from "@/features/catalog/types";
import { formatCredits, formatTerm, hasEnded } from "@/lib/format";
import { cleanProfessorName } from "@/lib/names";

const route = getRouteApi("/_app/courses/$code");

const TIMING_LABEL: Record<CourseRequisite["timing"], string> = {
  before: "Before this course",
  either: "Before or at the same time",
  together: "At the same time",
};

const RequisiteText = ({
  linked,
  text,
}: {
  linked: ReadonlySet<string>;
  text: string;
}) =>
  text.split(/(?<code>[A-Z]{4}-\d{4}[A-Z]?\d?)/u).map((part, index) =>
    linked.has(part) ? (
      <Link
        className="font-medium underline underline-offset-2"
        // The same code can appear twice in one sentence.
        // oxlint-disable-next-line react/no-array-index-key
        key={`${part}${index}`}
        params={{ code: part }}
        to="/courses/$code"
      >
        {part}
      </Link>
    ) : (
      part
    )
  );

const CoursePage = () => {
  const { code } = route.useParams();
  const { data } = useSuspenseQuery(courseQuery(code));
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const { data: account } = useQuery(accountQuery());
  const { course, linkedCourses, reviews, unlocks } = data;
  const live = useQuery({
    ...liveSeatsQuery(course.code),
    enabled: account?.areSeatChecksOn === true && course.sections.length > 0,
  });
  const sections =
    live.data?.isLive === true ? live.data.sections : course.sections;
  const linked = new Set(linkedCourses.map((item) => item.code));
  const terms = options.terms
    .toReversed()
    .map((term) => ({
      sections: sections.filter(({ termCode }) => termCode === term.code),
      term,
    }))
    .filter((group) => group.sections.length > 0);

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-10">
      <header>
        <p className="text-muted-foreground">
          {course.code} · {formatCredits(course.credits)}
        </p>
        <h1 className="mt-1 text-balance font-semibold text-2xl tracking-tight sm:text-3xl">
          {course.title}
        </h1>
        <div className="mt-2 flex items-center gap-3">
          <RatingBadge rating={course.rating} />
          {course.rating.difficulty === null ? null : (
            <span className="text-muted-foreground text-sm">
              Difficulty {course.rating.difficulty.toFixed(1)} of 5
            </span>
          )}
        </div>
        {course.description === null ? null : (
          <p className="mt-4 max-w-prose leading-relaxed">
            {course.description}
          </p>
        )}
      </header>

      {course.requisites.length > 0 ? (
        <section>
          <h2 className="font-semibold text-lg">Requirements</h2>
          <dl className="mt-2 flex flex-col gap-2 text-sm">
            {course.requisites.map((requisite) => (
              <div
                className="grid gap-x-4 sm:grid-cols-[12rem_1fr]"
                key={`${requisite.timing}${requisite.text}`}
              >
                <dt className="text-muted-foreground">
                  {TIMING_LABEL[requisite.timing]}
                </dt>
                <dd>
                  <RequisiteText linked={linked} text={requisite.text} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section>
        <h2 className="flex items-center gap-2 font-semibold text-lg">
          Sections
          {live.data?.isLive === true ? (
            <Badge size="sm" variant="success">
              Live seats
            </Badge>
          ) : null}
        </h2>
        {terms.length === 0 ? (
          <p className="mt-2 text-muted-foreground text-sm">
            Not running in any current term.
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-6">
            {terms.map((group) => (
              <div key={group.term.code}>
                <h3 className="font-medium text-muted-foreground text-sm">
                  {formatTerm(group.term.name)}
                </h3>
                <SectionList
                  isPast={hasEnded(group.term)}
                  sections={group.sections}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {unlocks.length > 0 ? (
        <section>
          <h2 className="font-semibold text-lg">What it leads to</h2>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {unlocks.map((next) => (
              <li className="truncate" key={next.code}>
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
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 font-semibold text-lg">Student reviews</h2>
        <ReviewList
          reviews={reviews.map((review) => ({
            ...review,
            source: (
              <Link
                className="hover:underline"
                params={{ id: review.professorId }}
                to="/professors/$id"
              >
                {cleanProfessorName(review.professorName)}
              </Link>
            ),
          }))}
        />
      </section>
    </article>
  );
};

export const Route = createFileRoute("/_app/courses/$code")({
  component: CoursePage,
  head: ({ params }) => ({
    meta: [{ title: `${params.code.toUpperCase()} · Acadia One` }],
  }),
  loader: async ({ context: { queryClient }, params }) => {
    await queryClient.query({
      ...courseQuery(params.code),
      staleTime: "static",
    });
  },
});
