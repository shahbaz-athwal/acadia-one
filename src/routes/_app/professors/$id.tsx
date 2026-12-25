import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  getRouteApi,
  Link,
  notFound,
} from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";

import { InstructorNotFoundPage } from "@/components/shell/page-states";
import {
  filterOptionsQuery,
  professorQuery,
} from "@/features/catalog/api/catalog";
import { BackToCourses } from "@/features/catalog/components/back-to-courses";
import { RatingBadge, ReviewList } from "@/features/catalog/components/rating";
import { SectionList } from "@/features/catalog/components/section-list";
import { groupByTerm } from "@/features/catalog/term-groups";
import type { SectionView } from "@/features/catalog/types";
import { formatTerm } from "@/lib/format";

const route = getRouteApi("/_app/professors/$id");
const MAX_ID_LENGTH = 60;

const groupByCourse = (sections: readonly SectionView[]) =>
  [...new Set(sections.map(({ courseCode }) => courseCode))]
    .toSorted()
    .map((code) => ({
      code,
      sections: sections.filter(({ courseCode }) => courseCode === code),
    }));

const ProfessorPage = () => {
  const { id } = route.useParams();
  const { data } = useSuspenseQuery(professorQuery(id));
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const terms = groupByTerm(options.terms, data.sections);

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-10">
      <header>
        <BackToCourses />
        <p className="text-muted-foreground mt-4">
          {data.departments.join(", ") || "Instructor"}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {data.name}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <RatingBadge rating={data.rating} />
          {data.rating.difficulty === null ? null : (
            <span className="text-muted-foreground">
              Difficulty {data.rating.difficulty.toFixed(1)} of 5
            </span>
          )}
          {data.wouldTakeAgain === null ? null : (
            <span className="text-muted-foreground">
              {data.wouldTakeAgain}% would take again
            </span>
          )}
          {data.rmpLegacyId === null ? null : (
            <a
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              href={`https://www.ratemyprofessors.com/professor/${data.rmpLegacyId}`}
              rel="noreferrer"
              target="_blank"
            >
              Rate My Professors
              <ExternalLinkIcon className="size-3.5" />
            </a>
          )}
        </div>
      </header>

      <section>
        <h2 className="text-lg font-semibold">Teaching</h2>
        {terms.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            Nothing in any term we know of.
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-8">
            {terms.map((group) => (
              <div key={group.term.code}>
                <h3 className="text-muted-foreground text-sm font-medium">
                  {formatTerm(group.term.name)}
                  {group.isPast ? " (finished)" : ""}
                </h3>
                <div className="mt-3 flex flex-col gap-4">
                  {groupByCourse(group.sections).map(({ code, sections }) => (
                    <div key={code}>
                      <h4 className="font-medium">
                        <Link
                          className="hover:underline"
                          params={{ code }}
                          to="/courses/$code"
                        >
                          <span className="text-muted-foreground">{code}</span>{" "}
                          {sections[0]?.courseTitle}
                        </Link>
                      </h4>
                      <SectionList isPast={group.isPast} sections={sections} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Student reviews</h2>
        <ReviewList
          key={data.id}
          reviews={data.reviews.map(({ course, isCourseKnown, ...review }) => ({
            ...review,
            source:
              course !== null && isCourseKnown ? (
                <Link
                  className="hover:underline"
                  params={{ code: course }}
                  to="/courses/$code"
                >
                  {course}
                </Link>
              ) : (
                (course ?? "Course not given")
              ),
          }))}
        />
      </section>
    </article>
  );
};

export const Route = createFileRoute("/_app/professors/$id")({
  component: ProfessorPage,
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData ?? "Instructor"} · Acadia One` }],
  }),
  loader: async ({ context: { queryClient }, params }) => {
    if (params.id.length === 0 || params.id.length > MAX_ID_LENGTH) {
      // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
      throw notFound();
    }

    const { name } = await queryClient.query({
      ...professorQuery(params.id),
      staleTime: "static",
    });

    return name;
  },
  notFoundComponent: InstructorNotFoundPage,
});
