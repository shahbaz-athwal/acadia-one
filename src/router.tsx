import { QueryClient } from "@tanstack/react-query";
import { createRouter, parseSearchWith } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

import { ErrorPage, NotFoundPage } from "@/components/shell/page-states";
import { stringifySearch } from "@/lib/search-string";

import { routeTree } from "./routeTree.gen";

export interface RouterContext {
  queryClient: QueryClient;
}

export const getRouter = () => {
  const queryClient = new QueryClient();
  const router = createRouter({
    context: { queryClient },
    // In the place of the page that failed, so the navigation stays.
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    parseSearch: parseSearchWith((value) => value),
    routeTree,
    scrollRestoration: true,
    stringifySearch,
  });
  setupRouterSsrQueryIntegration({
    queryClient,
    router,
  });

  return router;
};

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The page before this one is the results it was opened from. */
    readonly isFromResults?: boolean;
  }
  interface Register {
    // `RegisteredRouter` reads this key directly, so it has to be the router
    // instance type. Registering `typeof getRouter` (the factory) collapsed
    // every typed `to:` down to "." | "..".
    router: ReturnType<typeof getRouter>;
  }
}
