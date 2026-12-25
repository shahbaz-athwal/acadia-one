import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from "@/components/ui/sheet";
import { CourseFilters } from "@/features/catalog/components/course-filters";
import type { CourseSearch } from "@/features/catalog/search-params";

/** The filters on a phone, where they would push the results off the screen. */
export const FilterSheet = ({
  isOpen,
  onOpenChange,
  search,
  term,
  total,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  search: CourseSearch;
  term: string;
  total: number;
}) => (
  <Sheet onOpenChange={onOpenChange} open={isOpen}>
    <SheetContent side="right">
      <SheetHeader>
        <SheetTitle>Filters</SheetTitle>
      </SheetHeader>
      <SheetPanel>
        <CourseFilters search={search} term={term} />
      </SheetPanel>
      <SheetFooter className="pb-[max(--spacing(4),env(safe-area-inset-bottom))]">
        <Button
          className="min-h-11"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {total === 0
            ? "No courses match"
            : `Show ${total} ${total === 1 ? "course" : "courses"}`}
        </Button>
      </SheetFooter>
    </SheetContent>
  </Sheet>
);
