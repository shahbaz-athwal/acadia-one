import { createServerFn } from "@tanstack/react-start";

import { getDatabase } from "@/db";
import { serverLogin } from "@/server/acadia/server-login";
import {
  failInterruptedRuns,
  getActiveRun,
} from "@/server/admin/import-runner";
import { adminMiddleware } from "@/server/admin/middleware";
import { getHealthSignals, getTableCounts } from "@/server/admin/overview";

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(async () => {
    const database = getDatabase();

    failInterruptedRuns(database);

    return {
      activeRun: getActiveRun(),
      health: await getHealthSignals(database),
      serverLogin: {
        rejectedAt: serverLogin.rejectedAt,
        status: serverLogin.status,
      },
      tableCounts: await getTableCounts(database),
    };
  });
