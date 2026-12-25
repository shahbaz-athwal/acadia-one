import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";

import {
  filterOptionsQuery,
  professorQuery,
} from "@/features/catalog/api/catalog";
import { RatingBadge, ReviewList } from "@/features/catalog/components/rating";
import { SectionList } from "@/features/catalog/components/section-list";
import { formatTerm, hasEnded } from "@/lib/format";

const route = getRouteApi("/_app/professors/$id");

const ProfessorPage = () => {
  const { id } = route.useParams();
  const { data } = useSuspenseQuery(professorQuery(id));
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const terms = options.terms
    .toReversed()
    .map((term) => ({
      sections: data.sections.filter(({ termCode }) => termCode === term.code),
      term,
    }))
    .filter((group) => group.sections.length > 0);

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-10">
      <header>
        <p className="text-muted-foreground">
          {data.departments.join(", ") || "Instructor"}
        </p>
        <h1 className="mt-1 font-semibold text-2xl tracking-tight sm:text-3xl">
          {data.name}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <RatingBadge rating={data.rating} />
          {data.rating.difficulty === null ? null : (
            <span className="text-muted-foreground">
              Difficulty {data.rating.difficulty.toFixed(1)} of 5
            </span>
          )}
          {data.rmpLegacyId === null ? null : (
            <a
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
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
        <h2 className="font-semibold text-lg">Teaching</h2>
        {terms.length === 0 ? (
          <p className="mt-2 text-muted-foreground text-sm">
            No sections in any current term.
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
                  showCourse
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold text-lg">Student reviews</h2>
        <ReviewList
          reviews={data.reviews.map((review) => ({
            ...review,
            source:
              review.courseCode === null ? (
                "Course not given"
              ) : (
                <Link
                  className="hover:underline"
                  params={{ code: review.courseCode }}
                  to="/courses/$code"
                >
                  {review.courseCode}
                </Link>
              ),
          }))}
        />
      </section>
    </article>
  );
};

export const Route = createFileRoute("/_app/professors/$id")({
  component: ProfessorPage,
  head: () => ({ meta: [{ title: "Instructor · Acadia One" }] }),
  loader: async ({ context: { queryClient }, params }) => {
    await queryClient.query({
      ...professorQuery(params.id),
      staleTime: "static",
    });
  },
});
