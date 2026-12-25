import { StarIcon } from "lucide-react";

import type { RatingSummary } from "@/features/catalog/types";
import { formatDate } from "@/lib/format";

export const RatingBadge = ({ rating }: { rating: RatingSummary }) =>
  rating.quality === null ? null : (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm">
      <StarIcon className="size-3.5 fill-amber-400 text-amber-500" />
      <span className="font-medium tabular-nums">
        {rating.quality.toFixed(1)}
      </span>
      <span className="text-muted-foreground">
        ({rating.count} {rating.count === 1 ? "review" : "reviews"})
      </span>
    </span>
  );

export interface Review {
  readonly comment: string | null;
  readonly difficulty: number;
  readonly grade: string | null;
  readonly id: string;
  readonly postedAt: Date;
  readonly quality: number;
  readonly source: React.ReactNode;
  readonly tags: string[];
}

export const ReviewList = ({ reviews }: { reviews: readonly Review[] }) =>
  reviews.length === 0 ? (
    <p className="text-muted-foreground text-sm">No reviews yet.</p>
  ) : (
    <ul className="divide-y">
      {reviews.map((review) => (
        <li className="py-4 first:pt-0" key={review.id}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <span className="font-medium">{review.source}</span>
            <span className="text-muted-foreground">
              Quality {review.quality} of 5 · Difficulty {review.difficulty} of
              5{review.grade === null ? "" : ` · Got ${review.grade}`}
            </span>
            <span className="text-muted-foreground sm:ml-auto">
              {formatDate(review.postedAt)}
            </span>
          </div>
          {review.comment === null ? null : (
            <p className="mt-1.5 max-w-prose text-sm leading-relaxed">
              {review.comment}
            </p>
          )}
          {review.tags.length > 0 ? (
            <p className="mt-1.5 text-muted-foreground text-xs">
              {review.tags.join(" · ")}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
