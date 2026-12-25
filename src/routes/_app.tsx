import { createFileRoute, Outlet } from "@tanstack/react-router";

import { AppShell } from "@/components/shell/app-shell";
import { accountQuery } from "@/features/account/api/account";
import { AccountGuard } from "@/features/account/components/account-guard";
import { SignInProvider } from "@/features/account/components/sign-in-dialog";
import { filterOptionsQuery } from "@/features/catalog/api/catalog";
import { schedulesQuery } from "@/features/schedule/api/schedules";
import { AddSectionProvider } from "@/features/schedule/components/add-section-provider";

const AppLayout = () => (
  <AccountGuard>
    <SignInProvider>
      <AddSectionProvider>
        <AppShell>
          <Outlet />
        </AppShell>
      </AddSectionProvider>
    </SignInProvider>
  </AccountGuard>
);

export const Route = createFileRoute("/_app")({
  component: AppLayout,
  loader: async ({ context: { queryClient } }) => {
    await Promise.all([
      queryClient.query({ ...accountQuery(), staleTime: "static" }),
      queryClient.query({ ...filterOptionsQuery(), staleTime: "static" }),
      queryClient.query({ ...schedulesQuery(), staleTime: "static" }),
    ]);
  },
});
