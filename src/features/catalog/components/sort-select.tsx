import { useNavigate } from "@tanstack/react-router";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CourseSearch } from "@/features/catalog/search-params";

export const SortSelect = ({ search }: { search: CourseSearch }) => {
  const navigate = useNavigate({ from: "/courses/" });
  const items = [
    {
      // Without words to match, "best match" would mean nothing.
      label: search.q === undefined ? "Course code" : "Best match",
      value: "relevance",
    },
    { label: "Highest rated", value: "rating" },
    { label: "Least difficult", value: "difficulty" },
  ];

  return (
    <Select
      items={items}
      onValueChange={(value) => {
        void navigate({
          replace: true,
          resetScroll: false,
          search: (previous) => ({
            ...previous,
            page: undefined,
            sort:
              value === "rating" || value === "difficulty" ? value : undefined,
          }),
        });
      }}
      value={search.sort ?? "relevance"}
    >
      <SelectTrigger aria-label="Sort by" className="w-auto" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
