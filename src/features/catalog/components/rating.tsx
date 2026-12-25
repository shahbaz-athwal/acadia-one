import { ChevronDownIcon, StarIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { RatingSummary, ReviewView } from "@/features/catalog/types";
import { formatDate } from "@/lib/format";

const FIRST_REVIEWS = 10;

export const RatingBadge = ({ rating }: { rating: RatingSummary }) =>
  rating.quality === null ? null : (
    <span className="inline-flex items-center gap-1 text-sm whitespace-nowrap">
      <StarIcon
        aria-hidden
        className="size-3.5 fill-amber-400 text-amber-500"
      />
      <span className="font-medium tabular-nums">
        <span className="sr-only">Rated </span>
        {rating.quality.toFixed(1)}
        <span className="sr-only"> of 5</span>
      </span>
      <span className="text-muted-foreground">
        ({rating.count} {rating.count === 1 ? "review" : "reviews"})
      </span>
    </span>
  );

export interface Review extends ReviewView {
  /** The instructor on a course page, the course on an instructor's. */
  readonly source: React.ReactNode;
}

export const ReviewList = ({ reviews }: { reviews: readonly Review[] }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const shown = isExpanded ? reviews : reviews.slice(0, FIRST_REVIEWS);

  if (reviews.length === 0) {
    return <p className="text-muted-foreground text-sm">No reviews yet.</p>;
  }

  return (
    <>
      <ul className="@container divide-y">
        {shown.map((review) => (
          <li className="py-4 first:pt-0" key={review.id}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
              <span className="font-medium">{review.source}</span>
              <span className="text-muted-foreground">
                {[
                  `Quality ${review.quality} of 5`,
                  `Difficulty ${review.difficulty} of 5`,
                  review.grade,
                ]
                  .filter((detail) => detail !== null)
                  .join(" · ")}
              </span>
              <span className="text-muted-foreground @md:ml-auto">
                {formatDate(review.postedAt)}
              </span>
            </div>
            {review.comment === null ? null : (
              <p className="mt-1.5 max-w-prose text-sm leading-relaxed wrap-anywhere">
                {review.comment}
              </p>
            )}
            {review.tags.length > 0 ? (
              <p className="text-muted-foreground mt-1.5 text-xs">
                {review.tags.join(" · ")}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {shown.length < reviews.length ? (
        <Button
          className="text-muted-foreground -ml-2"
          onClick={() => {
            setIsExpanded(true);
          }}
          size="sm"
          variant="ghost"
        >
          <ChevronDownIcon />
          Show all {reviews.length} reviews
        </Button>
      ) : null}
    </>
  );
};
