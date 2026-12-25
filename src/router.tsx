import { QueryClient } from "@tanstack/react-query";
import { createRouter, parseSearchWith } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

import { stringifySearch } from "@/lib/search-string";

import { routeTree } from "./routeTree.gen";

export interface RouterContext {
  queryClient: QueryClient;
}

export const getRouter = () => {
  const queryClient = new QueryClient();
  const router = createRouter({
    context: { queryClient },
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
  interface Register {
    // `RegisteredRouter` reads this key directly, so it has to be the router
    // instance type. Registering `typeof getRouter` (the factory) collapsed
    // every typed `to:` down to "." | "..".
    router: ReturnType<typeof getRouter>;
  }
}
