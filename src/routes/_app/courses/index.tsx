import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  getRouteApi,
  Link,
  useNavigate,
} from "@tanstack/react-router";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListFilterIcon,
  SearchIcon,
  SearchXIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetPanel,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  coursesQuery,
  filterOptionsQuery,
} from "@/features/catalog/api/catalog";
import { CourseFilters } from "@/features/catalog/components/course-filters";
import { RatingBadge } from "@/features/catalog/components/rating";
import { SectionList } from "@/features/catalog/components/section-list";
import {
  countFilters,
  CourseSearchSchema,
  toSearchInput,
} from "@/features/catalog/search-params";
import type { CourseSearch } from "@/features/catalog/search-params";
import type { CourseSummary } from "@/features/catalog/types";
import { formatCredits, formatTerm, pickCurrentTerm } from "@/lib/format";

const route = getRouteApi("/_app/courses/");

const TYPING_DELAY_MS = 200;
const COLLAPSED_SECTIONS = 3;

const SORT_ITEMS = [
  { label: "Best match", value: "relevance" },
  { label: "Highest rated", value: "rating" },
];

const CourseCard = ({ course }: { course: CourseSummary }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const sections = isExpanded
    ? course.sections
    : course.sections.slice(0, COLLAPSED_SECTIONS);
  const hidden = course.sections.length - sections.length;

  return (
    <li className="py-5 first:pt-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-medium">
          <Link
            className="hover:underline"
            params={{ code: course.code }}
            to="/courses/$code"
          >
            <span className="text-muted-foreground">{course.code}</span>{" "}
            {course.title}
          </Link>
        </h2>
        <span className="text-muted-foreground text-sm">
          {formatCredits(course.credits)}
        </span>
        <span className="sm:ml-auto">
          <RatingBadge rating={course.rating} />
        </span>
      </div>
      {course.sections.length === 0 ? (
        <p className="text-muted-foreground mt-1 text-sm">
          Not running in any current term
        </p>
      ) : (
        <div className="mt-1">
          <SectionList sections={sections} />
        </div>
      )}
      {hidden > 0 ? (
        <Button
          className="text-muted-foreground -ml-2"
          onClick={() => {
            setIsExpanded(true);
          }}
          size="sm"
          variant="ghost"
        >
          <ChevronDownIcon />
          Show {hidden} more {hidden === 1 ? "section" : "sections"}
        </Button>
      ) : null}
    </li>
  );
};

/** Typing stays local and reaches the URL once it pauses. */
const SearchBox = ({ value }: { value: string }) => {
  const navigate = useNavigate({ from: "/courses/" });
  const [text, setText] = useState(value);
  const [committed, setCommitted] = useState(value);

  // The query can also change from outside, such as Back or "Clear search".
  if (value !== committed) {
    setCommitted(value);
    setText(value);
  }

  useEffect(() => {
    const next = text.trim();
    const timer =
      next === committed
        ? undefined
        : setTimeout(() => {
            setCommitted(next);
            void navigate({
              replace: true,
              resetScroll: false,
              search: (previous) => ({
                ...previous,
                page: undefined,
                q: next === "" ? undefined : next,
              }),
            });
          }, TYPING_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [committed, navigate, text]);

  return (
    <InputGroup className="flex-1">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        aria-label="Search courses"
        onChange={(event) => {
          setText(event.target.value);
        }}
        placeholder="Course code, title or instructor"
        type="search"
        value={text}
      />
    </InputGroup>
  );
};

const CoursesPage = () => {
  const search = route.useSearch();
  const navigate = useNavigate({ from: "/courses/" });
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const term = search.term ?? pickCurrentTerm(options.terms)?.code ?? "all";
  const { data, isFetching } = useSuspenseQuery(
    coursesQuery(toSearchInput(search, term))
  );
  const filterCount = countFilters(search);
  const termName = options.terms.find(({ code }) => code === term)?.name;

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
      <aside className="max-lg:hidden">
        <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto p-1">
          <CourseFilters search={search} term={term} />
        </div>
      </aside>
      <section className="min-w-0">
        <h1 className="sr-only">Courses</h1>
        <div className="flex gap-2">
          <SearchBox value={search.q ?? ""} />
          <Sheet>
            <SheetTrigger
              render={<Button className="lg:hidden" variant="outline" />}
            >
              <ListFilterIcon />
              Filters{filterCount > 0 ? ` (${filterCount})` : ""}
            </SheetTrigger>
            <SheetContent side="right">
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
              </SheetHeader>
              <SheetPanel>
                <CourseFilters search={search} term={term} />
              </SheetPanel>
            </SheetContent>
          </Sheet>
        </div>
        <div className="mt-4 mb-5 flex items-center justify-between gap-3">
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {data.total} {data.total === 1 ? "course" : "courses"}
            {termName === undefined ? "" : ` in ${formatTerm(termName)}`}
          </p>
          <Select
            items={SORT_ITEMS}
            onValueChange={(value) => {
              void navigate({
                replace: true,
                search: (previous) => ({
                  ...previous,
                  page: undefined,
                  sort: value === "rating" ? "rating" : undefined,
                }),
              });
            }}
            value={search.sort ?? "relevance"}
          >
            <SelectTrigger aria-label="Sort by" className="w-auto" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {data.courses.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchXIcon />
              </EmptyMedia>
              <EmptyTitle>No courses match</EmptyTitle>
              <EmptyDescription>
                Try fewer filters, or look in every term.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row justify-center">
              <Button
                render={
                  <Link search={{ q: search.q, term: "all" }} to="/courses" />
                }
              >
                Search every term
              </Button>
              <Button render={<Link to="/courses" />} variant="outline">
                Start over
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul className={isFetching ? "divide-y opacity-60" : "divide-y"}>
            {data.courses.map((course) => (
              <CourseCard course={course} key={course.code} />
            ))}
          </ul>
        )}
        {data.pageCount > 1 ? (
          <nav
            aria-label="Pages"
            className="mt-6 flex items-center justify-between"
          >
            <Button
              disabled={data.page <= 1}
              onClick={() => {
                void navigate({
                  search: (previous) => ({
                    ...previous,
                    page: data.page > 2 ? data.page - 1 : undefined,
                  }),
                });
              }}
              variant="outline"
            >
              <ChevronLeftIcon />
              Previous
            </Button>
            <span className="text-muted-foreground text-sm">
              Page {data.page} of {data.pageCount}
            </span>
            <Button
              disabled={data.page >= data.pageCount}
              onClick={() => {
                void navigate({
                  search: (previous) => ({ ...previous, page: data.page + 1 }),
                });
              }}
              variant="outline"
            >
              Next
              <ChevronRightIcon />
            </Button>
          </nav>
        ) : null}
      </section>
    </div>
  );
};

export const Route = createFileRoute("/_app/courses/")({
  component: CoursesPage,
  head: () => ({ meta: [{ title: "Courses · Acadia One" }] }),
  loader: async ({ context: { queryClient }, deps }) => {
    const { terms } = await queryClient.query({
      ...filterOptionsQuery(),
      staleTime: "static",
    });
    const term = deps.term ?? pickCurrentTerm(terms)?.code ?? "all";

    await queryClient.query({
      ...coursesQuery(toSearchInput(deps, term)),
      staleTime: "static",
    });
  },
  loaderDeps: ({ search }: { search: CourseSearch }) => search,
  validateSearch: CourseSearchSchema,
});
