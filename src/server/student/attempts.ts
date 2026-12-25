const MAX_FAILURES = 3;
const WINDOW_MS = 15 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * Counts rejected passwords per student so this app can never be the reason
 * Acadia locks somebody out. In memory, because the window is short.
 */
export class AttemptLimiter {
  private readonly failures = new Map<string, number[]>();

  private recent(key: string, now: number) {
    const recent = (this.failures.get(key) ?? []).filter(
      (at) => now - at < WINDOW_MS
    );

    if (recent.length === 0) {
      this.failures.delete(key);
    } else {
      this.failures.set(key, recent);
    }

    return recent;
  }

  /** Minutes left to wait, or null when another try is fine. */
  blockedFor(key: string, now: number = Date.now()): number | null {
    const recent = this.recent(key, now);
    const [oldest] = recent;

    return recent.length >= MAX_FAILURES && oldest !== undefined
      ? Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / MINUTE_MS))
      : null;
  }

  recordFailure(key: string, now: number = Date.now()) {
    this.failures.set(key, [...this.recent(key, now), now]);
  }

  clear(key: string) {
    this.failures.delete(key);
  }
}
