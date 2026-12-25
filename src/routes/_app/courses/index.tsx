import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import {
  CoursesView,
  loadCoursesPage,
} from "@/features/catalog/components/courses-view";
import { pageTitle } from "@/features/catalog/detail-link";
import { CourseSearchSchema } from "@/features/catalog/search-params";

const route = getRouteApi("/_app/courses/");

const CoursesPage = () => {
  const { detail: _detail, ...search } = route.useSearch();

  return <CoursesView search={search} />;
};

export const Route = createFileRoute("/_app/courses/")({
  component: CoursesPage,
  head: ({ matches }) => ({
    meta: [{ title: pageTitle(matches, "Courses · Acadia One") }],
  }),
  loader: async ({ cause, context: { queryClient }, deps }) => {
    await loadCoursesPage(queryClient, deps, cause);
  },
  // Omit `detail` so opening or closing the drawer never reloads the results.
  loaderDeps: ({ search }) => {
    const { detail: _detail, ...filters } = search;

    return filters;
  },
  validateSearch: CourseSearchSchema,
});
