import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { toastManager } from "@/components/ui/toast";
import { accountQuery } from "@/features/account/api/account";
import { forgetActiveSchedules } from "@/features/schedule/components/use-active-schedule";

const CHANNEL = "acadia-one.account";
const NOTICE_KEY = "acadia-one.notice";

type LeaveAccount = (notice: string) => void;

const LeaveAccountContext = createContext<LeaveAccount | null>(null);

/** Call once the server has ended the session. The page reloads. */
export function useLeaveAccount() {
  const value = useContext(LeaveAccountContext);

  if (!value) {
    throw new Error("useLeaveAccount needs AccountGuard above it.");
  }

  return value;
}

/** Survives the reload, so "Signed out" can still be shown after it. */
function takeNotice() {
  try {
    const notice = sessionStorage.getItem(NOTICE_KEY);

    sessionStorage.removeItem(NOTICE_KEY);

    return notice;
  } catch {
    return null;
  }
}

function leaveNotice(notice: string) {
  try {
    sessionStorage.setItem(NOTICE_KEY, notice);
  } catch {
    // Private windows can refuse storage. Then there is just no message.
  }
}

/**
 * Makes sure a student's data does not outlive their session on screen or in
 * memory. When they sign out or delete their data here, in another tab or on
 * another device, or when somebody else signs in, everything is taken off the
 * page at once and the page is loaded again. A reload is the only step that
 * clears all of it: caches, half-filled forms and results on screen.
 */
export const AccountGuard = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const { data } = useQuery(accountQuery());
  const student = data?.studentRef ?? null;
  const shownStudent = useRef(student);
  // One per page: a second one here would hear this page's own message.
  const channel = useRef<BroadcastChannel | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  const wipe = () => {
    setIsLeaving(true);
    queryClient.clear();
    forgetActiveSchedules();
  };

  useEffect(() => {
    const previous = shownStudent.current;

    shownStudent.current = student;

    // Anything other than signing in on a page that was signed out. Not while
    // leaving already: telling the other tabs again would make the one that
    // signed out reload instead of going to its next page.
    if (!isLeaving && previous !== null && previous !== student) {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- as below.
      channel.current?.postMessage("left");
      wipe();
      globalThis.location.reload();
    }
  });

  useEffect(() => {
    const notice = takeNotice();

    if (notice !== null) {
      toastManager.add({ title: notice, type: "success" });
    }

    const reload = () => {
      wipe();
      globalThis.location.reload();
    };
    const opened = new BroadcastChannel(CHANNEL);
    // The browser can bring back a page exactly as it was left.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        reload();
      }
    };

    channel.current = opened;
    opened.addEventListener("message", reload);
    globalThis.addEventListener("pageshow", onPageShow);

    return () => {
      opened.close();
      globalThis.removeEventListener("pageshow", onPageShow);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- once per page.
  }, []);

  const leave: LeaveAccount = (notice) => {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- that is for windows; a channel only reaches this site.
    channel.current?.postMessage("left");
    leaveNotice(notice);
    // Already handled below, so the check above must not reload as well.
    shownStudent.current = null;
    wipe();
    globalThis.location.replace("/courses");
  };

  return (
    <LeaveAccountContext value={leave}>
      {isLeaving ? null : children}
    </LeaveAccountContext>
  );
};
