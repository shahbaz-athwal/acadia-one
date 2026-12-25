import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ErrorPage, NotFoundPage } from "@/components/shell/page-states";
import { THEME_SCRIPT } from "@/components/shell/theme-toggle";
import { ToastProvider } from "@/components/ui/toast";
import { EARLY_CLICKS_SCRIPT } from "@/lib/early-clicks";
import type { RouterContext } from "@/router";

import css from "@/styles/globals.css?url";

const RootDocument = ({ children }: Readonly<{ children: ReactNode }>) => (
  <html lang="en" suppressHydrationWarning>
    <head>
      <HeadContent />
      {/* oxlint-disable-next-line react/no-danger -- a constant string of ours. */}
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      {/* oxlint-disable-next-line react/no-danger -- a constant string of ours. */}
      <script dangerouslySetInnerHTML={{ __html: EARLY_CLICKS_SCRIPT }} />
    </head>
    <body>
      <ToastProvider>{children}</ToastProvider>
      <Scripts />
    </body>
  </html>
);

const RootComponent = () => (
  <RootDocument>
    <Outlet />
  </RootDocument>
);

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
  errorComponent: ErrorPage,
  notFoundComponent: NotFoundPage,
  head: () => ({
    links: [{ href: css, rel: "stylesheet" }],
    meta: [
      {
        charSet: "utf-8",
      },
      {
        content: "width=device-width, initial-scale=1",
        name: "viewport",
      },
      {
        title: "Acadia One",
      },
      {
        content:
          "Find Acadia courses, build your schedule and see what's left in your degree.",
        name: "description",
      },
    ],
  }),
});
