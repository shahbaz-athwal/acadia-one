import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getDatabase } from "@/db";
import { ScheduleIdSchema, SectionIdSchema } from "@/db/ids";
import type { SignInReason } from "@/features/account/types";
import type { PlanSectionResult } from "@/features/schedule/plan-sync";
import { isPlanSyncEnabled } from "@/server/acadia/allowed-requests";
import { PORTAL_URL } from "@/server/acadia/portal-url";
import {
  addSection,
  createSchedule,
  deleteSchedule,
  getSharedSchedule,
  listSchedules,
  removeSection,
  renameSchedule,
  setSharing,
} from "@/server/schedule/service";
import { sendAlone, sendSectionsToPlan } from "@/server/student/plan-sync";
import type { PlanPortal } from "@/server/student/plan-sync";
import { withPortal } from "@/server/student/sign-in";
import { getVisitor, requireVisitor } from "@/server/visitor/cookie";

const NameSchema = z.string().trim().min(1).max(60);
const MAX_SHARE_TOKEN = 60;
const MAX_RAW_TOKEN = 500;

const fetchSchedules = createServerFn({ method: "GET" }).handler(() => {
  const database = getDatabase();
  const visitor = getVisitor(database);

  return {
    canSendToPlan: isPlanSyncEnabled(),
    /** Where the student registers. The demo's fake has its own. */
    selfServiceUrl: `${PORTAL_URL}/student/Planning/DegreePlans`,
    schedules: visitor ? listSchedules(database, visitor.profileId) : [],
  };
});

export const schedulesQuery = () =>
  queryOptions({
    queryFn: async () => await fetchSchedules(),
    queryKey: ["schedules"],
  });

export const createScheduleFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      copyFrom: ScheduleIdSchema.optional(),
      name: NameSchema,
      termCode: z.string().max(20),
    })
  )
  .handler(({ data }) => {
    const database = getDatabase();

    return createSchedule(database, requireVisitor(database).profileId, data);
  });

/**
 * `scheduleId: null` means "my first schedule for this term", so the very first
 * Add click works without making the student set anything up.
 */
export const addSectionFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      resolution: z.enum(["keep_both", "replace"]).optional(),
      scheduleId: ScheduleIdSchema.nullable(),
      sectionId: SectionIdSchema,
      termCode: z.string().max(20),
    })
  )
  .handler(({ data }) => {
    const database = getDatabase();
    const { profileId } = requireVisitor(database);
    const scheduleId =
      data.scheduleId ??
      listSchedules(database, profileId).find(
        ({ termCode }) => termCode === data.termCode
      )?.id ??
      createSchedule(database, profileId, {
        name: "My schedule",
        termCode: data.termCode,
      });

    return {
      outcome: addSection(database, {
        profileId,
        resolution: data.resolution,
        scheduleId,
        sectionId: data.sectionId,
      }),
      scheduleId,
    };
  });

export const removeSectionFn = createServerFn({ method: "POST" })
  .validator(
    z.object({ scheduleId: ScheduleIdSchema, sectionId: SectionIdSchema })
  )
  .handler(({ data }) => {
    const database = getDatabase();
    const visitor = getVisitor(database);

    if (visitor) {
      removeSection(
        database,
        visitor.profileId,
        data.scheduleId,
        data.sectionId
      );
    }
  });

export const renameScheduleFn = createServerFn({ method: "POST" })
  .validator(z.object({ name: NameSchema, scheduleId: ScheduleIdSchema }))
  .handler(({ data }) => {
    const database = getDatabase();
    const visitor = getVisitor(database);

    if (visitor) {
      renameSchedule(database, visitor.profileId, data.scheduleId, data.name);
    }
  });

export const deleteScheduleFn = createServerFn({ method: "POST" })
  .validator(z.object({ scheduleId: ScheduleIdSchema }))
  .handler(({ data }) => {
    const database = getDatabase();
    const visitor = getVisitor(database);

    if (visitor) {
      deleteSchedule(database, visitor.profileId, data.scheduleId);
    }
  });

export const setSharingFn = createServerFn({ method: "POST" })
  .validator(z.object({ isShared: z.boolean(), scheduleId: ScheduleIdSchema }))
  .handler(({ data }) => {
    const database = getDatabase();
    const visitor = getVisitor(database);

    return visitor
      ? setSharing(database, visitor.profileId, data.scheduleId, data.isShared)
      : null;
  });

const fetchSharedSchedule = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().max(MAX_RAW_TOKEN) }))
  .handler(({ data }) => {
    if (data.token.length === 0 || data.token.length > MAX_SHARE_TOKEN) {
      // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
      throw notFound();
    }

    const shared = getSharedSchedule(getDatabase(), data.token);

    if (!shared) {
      // oxlint-disable-next-line typescript/only-throw-error -- how TanStack Router signals a 404.
      throw notFound();
    }

    return shared;
  });

export const sharedScheduleQuery = (token: string) =>
  queryOptions({
    queryFn: async () => await fetchSharedSchedule({ data: { token } }),
    queryKey: ["shared-schedule", token],
  });

export type SendToPlanOutcome =
  | { readonly status: "sent"; readonly results: PlanSectionResult[] }
  | { readonly status: "sign_in"; readonly reason: SignInReason }
  | { readonly status: "portal_unreachable" }
  /** Another tab or device of this student is sending right now. */
  | { readonly status: "already_sending" }
  | { readonly status: "disabled" }
  | { readonly status: "schedule_not_found" };

export const sendToPlanFn = createServerFn({ method: "POST" })
  .validator(z.object({ scheduleId: ScheduleIdSchema }))
  .handler(async ({ data }): Promise<SendToPlanOutcome> => {
    if (!isPlanSyncEnabled()) {
      return { status: "disabled" };
    }

    const database = getDatabase();
    const visitor = getVisitor(database);
    const schedule = visitor
      ? listSchedules(database, visitor.profileId).find(
          ({ id }) => id === data.scheduleId
        )
      : undefined;

    if (!(visitor && schedule)) {
      return { status: "schedule_not_found" };
    }

    const portal: PlanPortal = {
      addSection: async (request) =>
        await withPortal(database, visitor, ({ extractor }) =>
          extractor.addPlanSection(request)
        ),
      getPlan: async () =>
        await withPortal(database, visitor, ({ extractor, studentId }) =>
          extractor.getDegreePlan(studentId)
        ),
    };
    const outcome = await sendAlone(
      visitor.profileId,
      async () =>
        await sendSectionsToPlan(
          portal,
          schedule.entries.flatMap(({ section }) => (section ? [section] : []))
        )
    );

    return outcome.status === "failed"
      ? { status: "portal_unreachable" }
      : outcome;
  });
