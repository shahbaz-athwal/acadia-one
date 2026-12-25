import { StarIcon } from "lucide-react";

import { DetailLink } from "@/features/catalog/components/detail-link";
import type {
  InstructorComparison,
  RatingSummary,
} from "@/features/catalog/types";

const Score = ({ rating }: { rating: RatingSummary }) =>
  rating.quality === null ? (
    <span className="text-muted-foreground">No reviews</span>
  ) : (
    <>
      <span className="flex items-center gap-1 font-medium tabular-nums">
        <StarIcon
          aria-hidden
          className="size-3.5 fill-amber-400 text-amber-500"
        />
        {rating.quality.toFixed(1)}
      </span>
      <span className="text-muted-foreground block text-xs">
        {rating.count} {rating.count === 1 ? "review" : "reviews"}
      </span>
      {rating.difficulty === null ? null : (
        <span className="text-muted-foreground block text-xs">
          Difficulty {rating.difficulty.toFixed(1)}
        </span>
      )}
    </>
  );

/**
 * Everybody teaching a course: stacked cards in narrow phone drawers so there
 * is no sideways scroll, and a side-by-side table once the container is wide
 * enough.
 */
export const InstructorTable = ({
  instructors,
}: {
  instructors: readonly InstructorComparison[];
}) => (
  <div className="@container">
    <ul className="divide-y text-sm @md:hidden">
      {instructors.map((instructor) => (
        <li className="py-3 first:pt-1" key={instructor.id}>
          <DetailLink
            className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline"
            target={{ id: instructor.id, kind: "professor" }}
          >
            {instructor.name}
          </DetailLink>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-2">
            <div>
              <dt className="text-muted-foreground text-xs">This course</dt>
              <dd className="mt-0.5">
                <Score rating={instructor.inThisCourse} />
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">All courses</dt>
              <dd className="mt-0.5">
                <Score rating={instructor.overall} />
              </dd>
            </div>
            <div className="col-span-2 flex items-baseline gap-2">
              <dt className="text-muted-foreground text-xs">Take again</dt>
              <dd className="tabular-nums">
                {instructor.wouldTakeAgain === null ? (
                  <span className="text-muted-foreground">Unknown</span>
                ) : (
                  `${instructor.wouldTakeAgain}%`
                )}
              </dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto @md:block">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground border-b">
          <tr className="*:py-2 *:pr-3 *:font-medium">
            <th scope="col">Name</th>
            <th scope="col">This course</th>
            <th scope="col">All courses</th>
            <th scope="col">Take again</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {instructors.map((instructor) => (
            <tr className="align-top *:py-2.5 *:pr-3" key={instructor.id}>
              <th className="font-medium" scope="row">
                <DetailLink
                  className="underline-offset-2 hover:underline"
                  target={{ id: instructor.id, kind: "professor" }}
                >
                  {instructor.name}
                </DetailLink>
              </th>
              <td>
                <Score rating={instructor.inThisCourse} />
              </td>
              <td>
                <Score rating={instructor.overall} />
              </td>
              <td className="tabular-nums">
                {instructor.wouldTakeAgain === null ? (
                  <span className="text-muted-foreground">Unknown</span>
                ) : (
                  `${instructor.wouldTakeAgain}%`
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);
