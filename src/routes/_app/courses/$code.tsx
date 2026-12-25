import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { loadDetailOnServer } from "@/features/catalog/api/catalog";
import {
  CoursesView,
  loadCoursesPage,
} from "@/features/catalog/components/courses-view";
import { MAX_DETAIL_CODE } from "@/features/catalog/detail-link";
import { CourseSearchSchema } from "@/features/catalog/search-params";

const route = getRouteApi("/_app/courses/$code");

const LegacyCoursePage = () => {
  const { detail: _detail, ...search } = route.useSearch();

  return <CoursesView search={search} />;
};

/** Keeps old `/courses/<code>` links working with the Courses page underneath. */
export const Route = createFileRoute("/_app/courses/$code")({
  component: LegacyCoursePage,
  head: ({ loaderData, params }) => ({
    meta: [
      {
        title: `${loaderData ?? params.code.toUpperCase().slice(0, MAX_DETAIL_CODE)} · Acadia One`,
      },
    ],
  }),
  loader: async ({ cause, context: { queryClient }, deps, params }) => {
    const [, title] = await Promise.all([
      loadCoursesPage(queryClient, deps, cause),
      loadDetailOnServer(queryClient, { code: params.code, kind: "course" }),
    ]);

    return title;
  },
  loaderDeps: ({ search }) => {
    const { detail: _detail, ...filters } = search;

    return filters;
  },
  validateSearch: CourseSearchSchema,
});
