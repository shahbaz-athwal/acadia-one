import { Link, useRouter } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";

import { useLastResults } from "@/features/catalog/components/last-results";

/** Goes back when the results are right behind, which keeps the scroll. */
export const BackToCourses = () => {
  const router = useRouter();
  const results = useLastResults();

  return (
    <Link
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-1 inline-flex w-fit items-center gap-1 rounded-sm text-sm outline-none focus-visible:ring-2"
      onClick={(event) => {
        const isPlainClick = !(
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        );

        if (
          isPlainClick &&
          router.latestLocation.state.isFromResults === true
        ) {
          event.preventDefault();
          router.history.back();
        }
      }}
      search={results}
      to="/courses"
    >
      <ChevronLeftIcon className="size-4" />
      Back to courses
    </Link>
  );
};
