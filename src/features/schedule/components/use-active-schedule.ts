/* oxlint-disable promise/prefer-await-to-then -- Zod's catch() sets a fallback; no promise is involved. */
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { z } from "zod";

import { schedulesQuery } from "@/features/schedule/api/schedules";

const STORAGE_KEY = "acadia-one.active-schedules";
const listeners = new Set<() => void>();
let snapshot: string | undefined;

function read() {
  if (snapshot === undefined) {
    try {
      snapshot = localStorage.getItem(STORAGE_KEY) ?? "{}";
    } catch {
      snapshot = "{}";
    }
  }

  return snapshot;
}

const StoredSchema = z.record(z.string(), z.string()).catch({});

function parse(value: string): Partial<Record<string, string>> {
  try {
    return StoredSchema.parse(JSON.parse(value));
  } catch {
    return {};
  }
}

/** Which of a term's schedules is open. A convenience, so it stays local. */
export function setActiveSchedule(termCode: string, scheduleId: string) {
  snapshot = JSON.stringify({ ...parse(read()), [termCode]: scheduleId });

  try {
    localStorage.setItem(STORAGE_KEY, snapshot);
  } catch {
    // Private windows can refuse storage; the in-memory value still works.
  }

  for (const listener of listeners) {
    listener();
  }
}

/** For the next person on this computer. */
export function forgetActiveSchedules() {
  snapshot = "{}";

  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing could have been stored either.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useActiveSchedule(termCode: string | null) {
  const stored = useSyncExternalStore(subscribe, read, () => "{}");
  const { data } = useQuery(schedulesQuery());
  const forTerm = (data?.schedules ?? []).filter(
    (schedule) => schedule.termCode === termCode
  );
  const activeId = termCode === null ? undefined : parse(stored)[termCode];

  return {
    active: forTerm.find(({ id }) => id === activeId) ?? forTerm.at(0) ?? null,
    forTerm,
  };
}
