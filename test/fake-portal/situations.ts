/** What the fake Self-Service can be told to do. Keys are used in URLs. */
export const SITUATIONS = {
  normal: "Everything works.",
  "wrong-password": "Every sign-in is rejected.",
  "password-changed":
    "The password becomes a new one and everybody is signed out.",
  "session-expired":
    "Everybody is signed out once. Signing in again works normally.",
  slow: "Every reply takes 2 seconds.",
  hanging: "Replies take 20 seconds, longer than the app waits.",
  down: "Every request gets a 503 maintenance page.",
  "record-unavailable": "Sign-in works, but reading grades answers 500.",
  "seats-open":
    "Every full section gets a seat, so alerts have a reason to fire.",
  "server-login-rejected":
    "The app's own login is rejected. Students are not affected.",
  "too-many-requests": "Adding to the plan answers 429.",
  "plan-changed-once":
    "The plan changes elsewhere just before the next add (one 409).",
  "plan-changed": "The plan changes elsewhere before every add (always 409).",
  "plan-locked": "An advisor has protected the plan.",
  "term-missing": "The plan has no current or future terms.",
  "section-refused": "Adds answer 200 with a message and an unchanged plan.",
  "section-warnings": "Adds succeed but come back with warnings.",
  "fails-part-way": "One add works, then adding answers 500.",
  "expires-part-way": "One add works, then everybody is signed out once.",
} as const;

export type Situation = keyof typeof SITUATIONS;

export function isSituation(value: string): value is Situation {
  return Object.hasOwn(SITUATIONS, value);
}
