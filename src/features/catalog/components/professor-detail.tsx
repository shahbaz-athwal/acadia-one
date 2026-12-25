import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CloudOffIcon, ExternalLinkIcon, SearchXIcon } from "lucide-react";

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
import {
  filterOptionsQuery,
  professorQuery,
} from "@/features/catalog/api/catalog";
import { DetailLink } from "@/features/catalog/components/detail-link";
import { RatingBadge, ReviewList } from "@/features/catalog/components/rating";
import { SectionList } from "@/features/catalog/components/section-list";
import { groupByTerm } from "@/features/catalog/term-groups";
import type { SectionView } from "@/features/catalog/types";
import { formatTerm } from "@/lib/format";

const groupByCourse = (sections: readonly SectionView[]) =>
  [...new Set(sections.map(({ courseCode }) => courseCode))]
    .toSorted()
    .map((code) => ({
      code,
      sections: sections.filter(({ courseCode }) => courseCode === code),
    }));

const ProfessorDetailSkeleton = () => (
  <div
    aria-busy="true"
    aria-label="Loading instructor"
    className="flex flex-col gap-10"
  >
    <div className="flex flex-col gap-3">
      <Skeleton className="h-4 w-40 max-w-full" />
      <Skeleton className="h-8 w-56 max-w-full" />
      <div className="flex flex-wrap gap-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-36" />
      </div>
    </div>
    <div className="flex flex-col gap-3">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-4 w-28" />
      <div className="divide-y">
        {["first", "second", "third"].map((row) => (
          <div
            className="flex items-center justify-between gap-4 py-3"
            key={row}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-full max-w-48" />
              <Skeleton className="h-3.5 w-full max-w-60" />
            </div>
            <Skeleton className="h-8 w-20 shrink-0" />
          </div>
        ))}
      </div>
    </div>
    <div className="flex flex-col gap-3">
      <Skeleton className="h-6 w-36" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  </div>
);

export const ProfessorDetail = ({
  id,
  onDismiss,
}: {
  readonly id: string;
  readonly onDismiss?: () => void;
}) => {
  const { data, isError, isPending, refetch } = useQuery(professorQuery(id));
  const { data: options } = useQuery(filterOptionsQuery());

  if (isPending) {
    return <ProfessorDetailSkeleton />;
  }

  if (isError) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CloudOffIcon />
          </EmptyMedia>
          <EmptyTitle>This instructor didn&apos;t load</EmptyTitle>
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
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>This instructor isn&apos;t here</EmptyTitle>
          <EmptyDescription>
            They may no longer be in the catalog, or the link is mistyped.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          {onDismiss ? (
            <Button onClick={onDismiss}>Close</Button>
          ) : (
            <Button render={<Link to="/courses" />}>Browse courses</Button>
          )}
        </EmptyContent>
      </Empty>
    );
  }

  const terms = groupByTerm(options?.terms ?? [], data.sections);

  return (
    <article className="@container flex flex-col gap-10">
      <header>
        <p className="text-muted-foreground">
          {data.departments.join(", ") || "Instructor"}
        </p>
        <h1
          className="mt-1 text-2xl font-semibold tracking-tight wrap-break-word"
          data-detail-title=""
        >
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

      <section className="scroll-mt-4" data-detail-sections>
        <h2 className="text-lg font-semibold outline-none" tabIndex={-1}>
          Teaching
        </h2>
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
                        <DetailLink
                          className="hover:underline"
                          target={{ code, kind: "course" }}
                        >
                          <span className="text-muted-foreground">{code}</span>{" "}
                          {sections[0]?.courseTitle}
                        </DetailLink>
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
                <DetailLink
                  className="hover:underline"
                  target={{ code: course, kind: "course" }}
                >
                  {course}
                </DetailLink>
              ) : (
                (course ?? "Course not given")
              ),
          }))}
        />
      </section>
    </article>
  );
};
