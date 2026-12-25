import { createFileRoute, Outlet } from "@tanstack/react-router";

import { AppShell } from "@/components/shell/app-shell";
import { accountQuery } from "@/features/account/api/account";
import { AccountGuard } from "@/features/account/components/account-guard";
import { SignInProvider } from "@/features/account/components/sign-in-dialog";
import {
  filterOptionsQuery,
  loadDetailOnServer,
} from "@/features/catalog/api/catalog";
import { DetailDrawer } from "@/features/catalog/components/detail-drawer";
import {
  DetailSearchSchema,
  parseDetailParam,
} from "@/features/catalog/detail-link";
import type { DetailSearch } from "@/features/catalog/detail-link";
import { schedulesQuery } from "@/features/schedule/api/schedules";
import { AddSectionProvider } from "@/features/schedule/components/add-section-provider";

const AppLayout = () => (
  <AccountGuard>
    <SignInProvider>
      <AddSectionProvider>
        <AppShell>
          <Outlet />
          <DetailDrawer />
        </AppShell>
      </AddSectionProvider>
    </SignInProvider>
  </AccountGuard>
);

export const Route = createFileRoute("/_app")({
  component: AppLayout,
  loader: async ({ cause, context: { queryClient }, deps }) => {
    if (cause !== "stay") {
      await Promise.all([
        queryClient.query({ ...accountQuery(), staleTime: "static" }),
        queryClient.query({ ...filterOptionsQuery(), staleTime: "static" }),
        queryClient.query({ ...schedulesQuery(), staleTime: "static" }),
      ]);
    }

    // Client clicks load the drawer's data after opening; only direct SSR
    // requests prefetch it here so shared links carry the title and 404 status.
    if (import.meta.env.SSR && deps.detail !== undefined) {
      const target = parseDetailParam(deps.detail);

      if (target !== null) {
        return { detailTitle: await loadDetailOnServer(queryClient, target) };
      }
    }

    return { detailTitle: undefined };
  },
  loaderDeps: ({ search }: { search: DetailSearch }) => ({
    detail: search.detail,
  }),
  validateSearch: DetailSearchSchema,
});
