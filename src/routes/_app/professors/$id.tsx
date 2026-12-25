import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { loadDetailOnServer } from "@/features/catalog/api/catalog";
import {
  CoursesView,
  loadCoursesPage,
} from "@/features/catalog/components/courses-view";
import { CourseSearchSchema } from "@/features/catalog/search-params";

const route = getRouteApi("/_app/professors/$id");

const LegacyProfessorPage = () => {
  const { detail: _detail, ...search } = route.useSearch();

  return <CoursesView search={search} />;
};

/** Keeps old `/professors/<id>` links working with the Courses page underneath. */
export const Route = createFileRoute("/_app/professors/$id")({
  component: LegacyProfessorPage,
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData ?? "Instructor"} · Acadia One` }],
  }),
  loader: async ({ cause, context: { queryClient }, deps, params }) => {
    const [, title] = await Promise.all([
      loadCoursesPage(queryClient, deps, cause),
      loadDetailOnServer(queryClient, { id: params.id, kind: "professor" }),
    ]);

    return title;
  },
  loaderDeps: ({ search }) => {
    const { detail: _detail, ...filters } = search;

    return filters;
  },
  validateSearch: CourseSearchSchema,
});
