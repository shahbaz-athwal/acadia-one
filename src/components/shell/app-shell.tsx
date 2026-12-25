import { Link, useRouterState } from "@tanstack/react-router";
import { CalendarDaysIcon, GraduationCapIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useLastResults } from "@/features/catalog/components/last-results";
import { LatePart, useEarlyClicks } from "@/lib/early-clicks";
import { lazyPart } from "@/lib/lazy-part";

import { AccountMenu } from "./account-menu";
import { QuickSearch } from "./quick-search";
import { ThemeToggle } from "./theme-toggle";

const { Part: NotificationsMenu } = lazyPart(async () => {
  const { NotificationsMenu: component } = await import("./notifications-menu");

  return component;
});

const LINKS = [
  { icon: SearchIcon, label: "Courses", to: "/courses" },
  { icon: CalendarDaysIcon, label: "Schedule", to: "/schedule" },
  { icon: GraduationCapIcon, label: "My degree", to: "/degree" },
] as const;

/** Says that a slow page is on its way. A fast one never shows it. */
const LoadingBar = () => {
  const isLoading = useRouterState({
    select: ({ status }) => status === "pending",
  });

  return isLoading ? (
    <div
      aria-label="Loading"
      className="animate-in fade-in fill-mode-both fixed inset-x-0 top-0 z-50 h-0.5 delay-200"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a <progress> looks different in every browser.
      role="progressbar"
    >
      <div className="bg-brand h-full animate-pulse" />
    </div>
  ) : null;
};

/** From another page, "Courses" goes back to the results last looked at. */
function useCoursesSearch() {
  const results = useLastResults();
  const isOnCourses = useRouterState({
    select: ({ location }) => location.pathname === "/courses",
  });

  return isOnCourses ? {} : results;
}

export const AppShell = ({ children }: { children: ReactNode }) => {
  const coursesSearch = useCoursesSearch();
  useEarlyClicks();
  const links = LINKS.map((link) => ({
    ...link,
    search: link.to === "/courses" ? coursesSearch : undefined,
  }));

  return (
    <div className="flex min-h-dvh flex-col" data-early-clicks>
      <LoadingBar />
      <header className="bg-background/90 sticky top-0 z-30 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-2 px-4">
          <Link
            className="mr-4 font-semibold tracking-tight outline-none focus-visible:underline"
            to="/courses"
          >
            Acadia<span className="text-brand"> One</span>
          </Link>
          <nav aria-label="Main" className="flex gap-1 max-md:hidden">
            {links.map(({ label, search, to }) => (
              <Link
                className="text-muted-foreground hover:text-foreground data-[status=active]:bg-accent data-[status=active]:text-foreground focus-visible:ring-ring rounded-md px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-2"
                activeOptions={{ includeSearch: false }}
                key={to}
                search={search}
                to={to}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex-1" />
          <QuickSearch />
          <LatePart>
            <NotificationsMenu />
          </LatePart>
          <ThemeToggle />
          <AccountMenu />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-28 md:pb-12">
        {children}
      </main>
      <nav
        aria-label="Main"
        className="bg-background fixed inset-x-0 bottom-0 z-30 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {links.map(({ icon: Icon, label, search, to }) => (
          <Link
            className="text-muted-foreground data-[status=active]:text-brand flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium"
            activeOptions={{ includeSearch: false }}
            key={to}
            search={search}
            to={to}
          >
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
};
