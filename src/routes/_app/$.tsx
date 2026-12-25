import { createFileRoute, notFound } from "@tanstack/react-router";

import { NotFoundPage } from "@/components/shell/page-states";

/** Any other address. Being under `_app`, it keeps the navigation. */
export const Route = createFileRoute("/_app/$")({
  loader: () => {
    // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
    throw notFound();
  },
  // A 404 is shown in the place of the closest route that names a page for it.
  notFoundComponent: NotFoundPage,
  head: () => ({ meta: [{ title: "Page not found · Acadia One" }] }),
});
