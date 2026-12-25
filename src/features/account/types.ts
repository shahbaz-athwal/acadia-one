/** Why the student has to type their password (again). */
export type SignInReason =
  | "signed_out"
  | "session_expired"
  /** A remembered password stopped working, so it was almost surely changed. */
  | "password_changed";

export type SignInOutcome =
  | { readonly status: "signed_in"; readonly recordFailed: boolean }
  | { readonly status: "wrong_password"; readonly triesLeft: number }
  | { readonly status: "invalid_username" }
  | { readonly status: "too_many_attempts"; readonly minutes: number }
  /** Too many failed tries over all accounts. Not about this student. */
  | { readonly status: "busy"; readonly minutes: number }
  | { readonly status: "portal_unreachable" }
  /** Signed out, or data deleted, before the sign-in was finished. */
  | { readonly status: "interrupted" }
  | { readonly status: "unavailable" };

const inMinutes = (minutes: number) =>
  `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;

/** Shown once no more passwords may be sent for a while. */
const LOCK_WARNING = "so Acadia doesn't lock your account";

export function describeSignInFailure(
  outcome: Exclude<SignInOutcome, { status: "signed_in" }>
): string {
  switch (outcome.status) {
    case "wrong_password": {
      const problem = "Acadia didn't accept that username and password.";

      if (outcome.triesLeft === 0) {
        return `${problem} Wait 30 minutes before trying again, ${LOCK_WARNING}.`;
      }

      return outcome.triesLeft === 1
        ? `${problem} You can try once more, then sign-in pauses for 30 minutes ${LOCK_WARNING}.`
        : problem;
    }
    case "invalid_username": {
      return "Enter only your Acadia username, such as 100123456s.";
    }
    case "too_many_attempts": {
      return `Too many failed tries for this account. Wait ${inMinutes(outcome.minutes)} ${LOCK_WARNING}.`;
    }
    case "busy": {
      return `Sign-in is busy right now. Try again in ${inMinutes(outcome.minutes)}.`;
    }
    case "interrupted": {
      return "You were signed out while this was loading. Sign in again to continue.";
    }
    case "portal_unreachable": {
      return "Self-Service isn't responding right now. Try again in a few minutes.";
    }
    case "unavailable": {
      return "Sign-in isn't set up on this server yet.";
    }
    default: {
      return outcome satisfies never;
    }
  }
}
