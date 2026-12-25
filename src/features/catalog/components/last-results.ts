import { useSyncExternalStore } from "react";

import type { CourseSearch } from "@/features/catalog/search-params";

/**
 * The results a student last looked at, so "Courses" leads back to them and
 * not to an empty search. Only for this visit; Back does the rest.
 */
const NOTHING: CourseSearch = {};
const listeners = new Set<() => void>();
let last = NOTHING;

export function rememberResults(search: CourseSearch) {
  last = search;

  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useLastResults() {
  return useSyncExternalStore(
    subscribe,
    () => last,
    () => NOTHING
  );
}
