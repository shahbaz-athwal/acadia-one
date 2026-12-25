/** Why the student has to type their password (again). */
export type SignInReason =
  | "signed_out"
  | "session_expired"
  /** A remembered password stopped working, so it was almost surely changed. */
  | "password_changed";

export type SignInOutcome =
  | { readonly status: "signed_in"; readonly recordFailed: boolean }
  | { readonly status: "wrong_password" }
  | { readonly status: "too_many_attempts"; readonly minutes: number }
  | { readonly status: "portal_unreachable" }
  | { readonly status: "unavailable" };

export function describeSignInFailure(
  outcome: Exclude<SignInOutcome, { status: "signed_in" }>
): string {
  switch (outcome.status) {
    case "wrong_password": {
      return "Acadia didn't accept that username and password.";
    }
    case "too_many_attempts": {
      return `Too many tries. Wait ${outcome.minutes} ${outcome.minutes === 1 ? "minute" : "minutes"} so Acadia doesn't lock your account.`;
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
