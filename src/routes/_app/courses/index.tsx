import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  getRouteApi,
  Link,
  useNavigate,
} from "@tanstack/react-router";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ListFilterIcon,
  SearchXIcon,
  XIcon,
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
import { toastManager } from "@/components/ui/toast";
import {
  coursesQuery,
  filterOptionsQuery,
} from "@/features/catalog/api/catalog";
import { CourseCard } from "@/features/catalog/components/course-card";
import { CourseSearchBox } from "@/features/catalog/components/course-search-box";
import { rememberResults } from "@/features/catalog/components/last-results";
import { describeFilters } from "@/features/catalog/filter-labels";
import {
  countFilters,
  CourseSearchSchema,
  toSearchInput,
} from "@/features/catalog/search-params";
import type { CourseSearch } from "@/features/catalog/search-params";
import { schedulesQuery } from "@/features/schedule/api/schedules";
import {
  getActiveSchedule,
  useActiveSchedule,
} from "@/features/schedule/components/use-active-schedule";
import { LatePart } from "@/lib/early-clicks";
import { formatTerm, pickCurrentTerm } from "@/lib/format";
import { lazyPart, LazySlot, usePreload } from "@/lib/lazy-part";

const route = getRouteApi("/_app/courses/");

// Lists and menus are most of this page's code, and nothing in the results
// needs them. Loading them apart makes the Add buttons work sooner.
const { Part: CourseFilters } = lazyPart(
  async () => {
    const { CourseFilters: component } =
      await import("@/features/catalog/components/course-filters");

    return component;
  },
  {
    fallback: (retry) => (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-muted-foreground">Filters didn&apos;t load.</p>
        <Button onClick={retry} size="sm" variant="outline">
          Try again
        </Button>
      </div>
    ),
  }
);
const { Part: FilterSheet, preload: preloadSheet } = lazyPart(async () => {
  const { FilterSheet: component } =
    await import("@/features/catalog/components/filter-sheet");

  return component;
});
const { Part: SortSelect } = lazyPart(async () => {
  const { SortSelect: component } =
    await import("@/features/catalog/components/sort-select");

  return component;
});

type Results = Awaited<
  ReturnType<NonNullable<ReturnType<typeof coursesQuery>["queryFn"]>>
>;

/** The instructor or subject somebody may have meant, before the courses. */
const Shortcuts = ({
  results: { people, subjects },
  search,
}: {
  results: Results;
  search: CourseSearch;
}) => {
  const others = subjects.filter(
    ({ prefix }) => search.dept?.includes(prefix) !== true
  );

  return people.length + others.length === 0 ? null : (
    <ul
      aria-label="Instructors and subjects"
      className="mb-4 flex flex-wrap gap-2"
    >
      {others.map(({ name, prefix }) => (
        <li key={prefix}>
          <Button
            render={
              <Link
                search={{ dept: [prefix], term: search.term }}
                to="/courses"
              />
            }
            size="sm"
            variant="outline"
          >
            All {name} courses
          </Button>
        </li>
      ))}
      {people.map(({ id, name }) => (
        <li key={id}>
          <Button
            render={<Link params={{ id }} to="/professors/$id" />}
            size="sm"
            variant="outline"
          >
            {name}
          </Button>
        </li>
      ))}
    </ul>
  );
};

const NoResults = ({
  results: { elsewhere },
  search,
  termName,
}: {
  results: Results;
  search: CourseSearch;
  termName: string | undefined;
}) => {
  const anyTerm = elsewhere?.anyTerm ?? 0;
  const withoutFilters =
    countFilters(search) > 0 ? (elsewhere?.withoutFilters ?? 0) : 0;
  const where = termName === undefined ? "" : ` in ${formatTerm(termName)}`;
  let advice = "Check the spelling, or try fewer words.";

  if (withoutFilters > 0) {
    advice = "Your filters leave nothing over.";
  } else if (anyTerm > 0) {
    advice = "It isn't offered this term, but it is in the catalog.";
  }

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
        <EmptyTitle>
          {search.q === undefined
            ? `No courses match${where}`
            : `Nothing matches “${search.q}”${where}`}
        </EmptyTitle>
        <EmptyDescription>{advice}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        {withoutFilters > 0 ? (
          <Button
            render={
              <Link
                search={{ q: search.q, sort: search.sort, term: search.term }}
                to="/courses"
              />
            }
          >
            Clear filters to see {withoutFilters}
          </Button>
        ) : null}
        {anyTerm > 0 ? (
          <Button
            render={
              <Link
                search={{
                  ...search,
                  fits: undefined,
                  page: undefined,
                  term: "all",
                }}
                to="/courses"
              />
            }
            variant={withoutFilters > 0 ? "outline" : "default"}
          >
            See {anyTerm} in every term
          </Button>
        ) : null}
        {withoutFilters + anyTerm > 0 ? null : (
          <Button render={<Link to="/courses" />} variant="outline">
            Start over
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
};

const PageLink = ({
  children,
  isDisabled,
  page,
}: {
  children: React.ReactNode;
  isDisabled: boolean;
  page: number;
}) =>
  isDisabled ? (
    <Button disabled variant="outline">
      {children}
    </Button>
  ) : (
    <Button
      render={
        <Link
          search={(previous: CourseSearch) => ({
            ...previous,
            page: page > 1 ? page : undefined,
          })}
          to="/courses"
        />
      }
      variant="outline"
    >
      {children}
    </Button>
  );

type FilterOptions = Awaited<
  ReturnType<NonNullable<ReturnType<typeof filterOptionsQuery>["queryFn"]>>
>;

/** On a phone the filters are out of sight, so this says what is on. */
const ActiveFilters = ({
  options,
  search,
}: {
  options: FilterOptions;
  search: CourseSearch;
}) => {
  const navigate = useNavigate({ from: "/courses/" });
  const filters = describeFilters(search, options);

  return filters.length === 0 ? null : (
    <ul
      aria-label="Active filters"
      className="mt-3 flex flex-wrap gap-2 lg:hidden"
    >
      {filters.map(({ label, off }) => (
        <li key={label}>
          <Button
            aria-label={`Remove filter: ${label}`}
            onClick={() => {
              void navigate({
                replace: true,
                resetScroll: false,
                search: (previous) => ({
                  ...previous,
                  ...off,
                  page: undefined,
                }),
              });
            }}
            size="sm"
            variant="secondary"
          >
            {label}
            <XIcon />
          </Button>
        </li>
      ))}
    </ul>
  );
};

/** Always there, so that a screen reader hears it change. */
const ResultCount = ({
  results,
  termName,
}: {
  results: Results | undefined;
  termName: string | undefined;
}) => {
  let text = "";

  if (results !== undefined) {
    const { corrected, total } = results;

    text = `${total} ${total === 1 ? "course" : "courses"}`;

    if (termName !== undefined) {
      text += ` in ${formatTerm(termName)}`;
    }

    if (corrected !== null && total > 0) {
      text += ` for “${corrected}”`;
    }
  }

  return (
    <p aria-live="polite" className="text-muted-foreground text-sm">
      {text}
    </p>
  );
};

const Pages = ({ page, pageCount }: { page: number; pageCount: number }) =>
  pageCount <= 1 ? null : (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-between">
      <PageLink isDisabled={page <= 1} page={page - 1}>
        <ChevronLeftIcon />
        Previous
      </PageLink>
      <span className="text-muted-foreground text-sm">
        Page {page} of {pageCount}
      </span>
      <PageLink isDisabled={page >= pageCount} page={page + 1}>
        Next
        <ChevronRightIcon />
      </PageLink>
    </nav>
  );

const LoadFailed = ({ onRetry }: { onRetry: () => void }) => (
  <Empty>
    <EmptyHeader>
      <EmptyTitle>Courses didn&apos;t load</EmptyTitle>
      <EmptyDescription>Check your connection and try again.</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button onClick={onRetry}>Try again</Button>
    </EmptyContent>
  </Empty>
);

const CoursesPage = () => {
  const search = route.useSearch();
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const term = search.term ?? pickCurrentTerm(options.terms)?.code ?? "all";
  const { active } = useActiveSchedule(term);
  const hasSchedule = (active?.entries.length ?? 0) > 0;
  const activeSearch = hasSchedule ? search : { ...search, fits: undefined };
  const { data, isError, isPlaceholderData, refetch } = useQuery(
    coursesQuery(
      toSearchInput(
        search,
        term,
        active?.entries.map(({ sectionId }) => sectionId)
      )
    )
  );
  // Nothing of the sheet is loaded until it is opened once.
  const [sheet, setSheet] = useState<"unused" | "closed" | "open">("unused");
  const filterCount = countFilters(activeSearch);

  usePreload(preloadSheet);
  useEffect(() => {
    rememberResults(search);
  }, [search]);

  const termName = options.terms.find(({ code }) => code === term)?.name;

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
      <aside aria-label="Filters" className="max-lg:hidden">
        <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto p-1">
          <LatePart>
            <CourseFilters search={search} term={term} />
          </LatePart>
        </div>
      </aside>
      <section className="min-w-0">
        <h1 className="sr-only">Courses</h1>
        <div className="flex gap-2">
          <CourseSearchBox search={search} />
          <Button
            aria-haspopup="dialog"
            className="lg:hidden"
            onClick={() => {
              setSheet("open");
            }}
            variant="outline"
          >
            <ListFilterIcon />
            Filters{filterCount > 0 ? ` (${filterCount})` : ""}
          </Button>
          {sheet === "unused" ? null : (
            <LazySlot
              onError={() => {
                setSheet("unused");
                toastManager.add({
                  description: "Check your connection and try again.",
                  title: "Filters didn't open",
                  type: "error",
                });
              }}
            >
              <FilterSheet
                isOpen={sheet === "open"}
                onOpenChange={(isOpen) => {
                  setSheet(isOpen ? "open" : "closed");
                }}
                search={search}
                term={term}
                total={data?.total ?? 0}
              />
            </LazySlot>
          )}
        </div>
        <ActiveFilters options={options} search={activeSearch} />
        <div className="mt-4 mb-5 flex min-h-7 items-center justify-between gap-3">
          <ResultCount results={data} termName={termName} />
          <LatePart>
            <SortSelect search={search} />
          </LatePart>
        </div>
        {isError && data === undefined ? (
          <LoadFailed
            onRetry={() => {
              void refetch();
            }}
          />
        ) : null}
        {data === undefined ? null : (
          <div
            aria-busy={isPlaceholderData}
            className={
              isPlaceholderData
                ? "opacity-60 transition-opacity delay-150"
                : undefined
            }
          >
            {search.q === undefined ? null : (
              <Shortcuts results={data} search={search} />
            )}
            {data.total === 0 ? (
              <NoResults
                results={data}
                search={activeSearch}
                termName={termName}
              />
            ) : (
              <ul className="divide-y">
                {data.courses.map((course) => (
                  <CourseCard
                    course={course}
                    isEveryTerm={term === "all"}
                    key={course.code}
                    terms={options.terms}
                  />
                ))}
              </ul>
            )}
            <Pages page={data.page} pageCount={data.pageCount} />
          </div>
        )}
      </section>
    </div>
  );
};

export const Route = createFileRoute("/_app/courses/")({
  component: CoursesPage,
  head: () => ({ meta: [{ title: "Courses · Acadia One" }] }),
  loader: async ({ cause, context: { queryClient }, deps }) => {
    const [{ terms }, { schedules }] = await Promise.all([
      queryClient.query({ ...filterOptionsQuery(), staleTime: "static" }),
      queryClient.query({ ...schedulesQuery(), staleTime: "static" }),
    ]);
    const term = deps.term ?? pickCurrentTerm(terms)?.code ?? "all";
    const results = queryClient.query({
      ...coursesQuery(
        toSearchInput(
          deps,
          term,
          getActiveSchedule(schedules, term)?.entries.map(
            ({ sectionId }) => sectionId
          )
        )
      ),
      staleTime: "static",
    });

    if (cause === "stay") {
      // The filter that was pressed has to look pressed at once. Until the
      // answer arrives, the page shows the old results, dimmed.
      results.catch(() => {
        // The page asks for the same thing, and shows the problem.
      });
    } else {
      await results;
    }
  },
  loaderDeps: ({ search }: { search: CourseSearch }) => search,
  validateSearch: CourseSearchSchema,
});
