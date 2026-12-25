import { Link } from "@tanstack/react-router";
import { CalendarDaysIcon, GraduationCapIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { AccountMenu } from "./account-menu";
import { NotificationsMenu } from "./notifications-menu";
import { QuickSearch } from "./quick-search";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { icon: SearchIcon, label: "Courses", to: "/courses" },
  { icon: CalendarDaysIcon, label: "Schedule", to: "/schedule" },
  { icon: GraduationCapIcon, label: "My degree", to: "/degree" },
] as const;

export const AppShell = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-dvh flex-col">
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-2 px-4">
        <Link
          className="mr-4 font-semibold tracking-tight outline-none focus-visible:underline"
          to="/courses"
        >
          Acadia<span className="text-brand"> One</span>
        </Link>
        <nav aria-label="Main" className="flex gap-1 max-md:hidden">
          {LINKS.map(({ label, to }) => (
            <Link
              className="rounded-md px-3 py-1.5 font-medium text-muted-foreground text-sm outline-none hover:text-foreground data-[status=active]:bg-accent data-[status=active]:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              key={to}
              to={to}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex-1" />
        <QuickSearch />
        <NotificationsMenu />
        <ThemeToggle />
        <AccountMenu />
      </div>
    </header>
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-28 md:pb-12">
      {children}
    </main>
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {LINKS.map(({ icon: Icon, label, to }) => (
        <Link
          className="flex flex-1 flex-col items-center gap-1 py-2.5 font-medium text-muted-foreground text-xs data-[status=active]:text-brand"
          key={to}
          to={to}
        >
          <Icon className="size-5" />
          {label}
        </Link>
      ))}
    </nav>
  </div>
);
