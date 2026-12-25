import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { getDatabase } from "@/db";
import { SectionIdSchema } from "@/db/ids";
import { notifications, seatWatches } from "@/db/schema";
import { toggleSeatWatch } from "@/server/seats/service";
import { isAppSecretConfigured } from "@/server/secrets";
import {
  forgetPortalSession,
  forgetRememberedLogin,
  hasRememberedLogin,
  signInStudent,
} from "@/server/student/sign-in";
import {
  clearVisitorCookie,
  getVisitor,
  requireVisitor,
  writeVisitorCookie,
} from "@/server/visitor/cookie";
import { deleteProfile, endVisitorSession } from "@/server/visitor/profiles";

const NOTIFICATION_LIMIT = 20;
const POLL_MS = 60_000;

const fetchAccount = createServerFn({ method: "GET" }).handler(() => {
  const database = getDatabase();
  const visitor = getVisitor(database);
  const canSignIn = isAppSecretConfigured();

  if (!visitor) {
    return {
      canSignIn,
      displayName: null,
      isPasswordRemembered: false,
      isSignedIn: false,
      notifications: [],
      watchedSectionIds: [],
    };
  }

  return {
    canSignIn,
    displayName: visitor.displayName,
    isPasswordRemembered: hasRememberedLogin(database, visitor),
    isSignedIn: visitor.isSignedIn,
    notifications: database
      .select({
        body: notifications.body,
        createdAt: notifications.createdAt,
        href: notifications.href,
        id: notifications.id,
        readAt: notifications.readAt,
        title: notifications.title,
      })
      .from(notifications)
      .where(eq(notifications.profileId, visitor.profileId))
      .orderBy(desc(notifications.createdAt))
      .limit(NOTIFICATION_LIMIT)
      .all(),
    watchedSectionIds: database
      .select({ id: seatWatches.sectionId })
      .from(seatWatches)
      .where(eq(seatWatches.profileId, visitor.profileId))
      .all()
      .map(({ id }) => id),
  };
});

export const accountQuery = () =>
  queryOptions({
    queryFn: async () => await fetchAccount(),
    queryKey: ["account"],
    refetchInterval: POLL_MS,
  });

export const signInFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      password: z.string().min(1).max(200),
      remember: z.boolean(),
      username: z.string().trim().min(1).max(80),
    })
  )
  .handler(async ({ data }) => {
    const database = getDatabase();
    const { outcome, visitor } = await signInStudent(database, {
      ...data,
      current: getVisitor(database),
    });

    if (visitor) {
      writeVisitorCookie(visitor);
    }

    return outcome;
  });

export const signOutFn = createServerFn({ method: "POST" }).handler(() => {
  const database = getDatabase();
  const visitor = getVisitor(database);

  if (visitor) {
    forgetPortalSession(visitor.tokenHash);
    endVisitorSession(database, visitor);
  }

  clearVisitorCookie();
});

export const forgetPasswordFn = createServerFn({ method: "POST" }).handler(
  () => {
    const database = getDatabase();
    const visitor = getVisitor(database);

    if (visitor) {
      forgetRememberedLogin(database, visitor);
    }
  }
);

export const deleteMyDataFn = createServerFn({ method: "POST" }).handler(() => {
  const database = getDatabase();
  const visitor = getVisitor(database);

  if (visitor) {
    forgetPortalSession(visitor.tokenHash);
    deleteProfile(database, visitor.profileId);
  }

  clearVisitorCookie();
});

export const toggleSeatWatchFn = createServerFn({ method: "POST" })
  .validator(z.object({ sectionId: SectionIdSchema }))
  .handler(({ data }) => {
    const database = getDatabase();

    return toggleSeatWatch(
      database,
      requireVisitor(database).profileId,
      data.sectionId
    );
  });

export const markNotificationsReadFn = createServerFn({
  method: "POST",
}).handler(() => {
  const database = getDatabase();
  const visitor = getVisitor(database);

  if (visitor) {
    database
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.profileId, visitor.profileId),
          isNull(notifications.readAt)
        )
      )
      .run();
  }
});
