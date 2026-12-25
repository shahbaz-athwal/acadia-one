import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DetailLink } from "@/features/catalog/components/detail-link";
import { ReviewList } from "@/features/catalog/components/rating";
import type { InstructorChoice, ReviewView } from "@/features/catalog/types";

const MAX_CHOICES = 6;

/** Reviews of a course, which can be narrowed to one of its instructors. */
export const CourseReviews = ({
  reviews,
  teaching,
}: {
  reviews: readonly (ReviewView & { readonly instructor: InstructorChoice })[];
  /** People who teach it now. They are offered first. */
  teaching: readonly InstructorChoice[];
}) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const people = new Map<string, { count: number; name: string }>();

  for (const { instructor } of reviews) {
    const count = (people.get(instructor.id)?.count ?? 0) + 1;

    people.set(instructor.id, { count, name: instructor.name });
  }

  const isTeaching = (id: string) => teaching.some((one) => one.id === id);
  const choices = [...people]
    .toSorted(
      ([leftId, left], [rightId, right]) =>
        Number(isTeaching(rightId)) - Number(isTeaching(leftId)) ||
        right.count - left.count
    )
    .slice(0, MAX_CHOICES);

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Student reviews</h2>
      {choices.length > 1 ? (
        <fieldset className="mb-4 flex flex-wrap gap-2">
          <legend className="sr-only">Reviews of</legend>
          {[
            { count: reviews.length, id: null, name: "Everyone" },
            ...choices.map(([id, person]) => ({ ...person, id })),
          ].map(({ count, id, name }) => (
            <Button
              aria-pressed={chosen === id}
              key={id}
              onClick={() => {
                setChosen(id);
              }}
              size="sm"
              variant={chosen === id ? "secondary" : "outline"}
            >
              {name} ({count})
            </Button>
          ))}
        </fieldset>
      ) : null}
      <ReviewList
        // Starts again from the first ten for somebody else.
        key={chosen}
        reviews={reviews
          .filter(
            ({ instructor }) => chosen === null || instructor.id === chosen
          )
          .map(({ instructor, ...review }) => ({
            ...review,
            source: (
              <DetailLink
                className="hover:underline"
                target={{ id: instructor.id, kind: "professor" }}
              >
                {instructor.name}
              </DetailLink>
            ),
          }))}
      />
    </section>
  );
};
