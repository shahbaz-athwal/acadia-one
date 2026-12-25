import { AcadiaExtractor } from "./extractor";
import { normalizeUsername, signInGate } from "./sign-in-gate";
import type { AcadiaLogin, SignInGate } from "./sign-in-gate";

/** After no clear answer, wait before the next automatic sign-in. */
const COOLDOWN_MS = 15 * 60 * 1000;

/**
 * Null when unset, or still an unresolved 1Password reference: signing in with
 * the text `op://…` would count against the real account's failed attempts.
 */
function readLogin(): AcadiaLogin | null {
  const username = process.env.ACADIA_ADMIN_USERNAME ?? "";
  const password = process.env.ACADIA_ADMIN_PASSWORD ?? "";
  const isUsable = [username, password].every(
    (value) => value !== "" && !value.startsWith("op://")
  );

  return isUsable ? { password, username } : null;
}

export type ServerLoginStatus =
  | "automatic"
  | "manual_only"
  | "not_configured"
  | "rejected";

export type ServerSession =
  | { readonly status: "ready"; readonly extractor: AcadiaExtractor }
  | { readonly status: "unavailable"; readonly message: string };

/**
 * The Acadia login the server itself uses for public catalog data. It is a real
 * student's own account, so a person has to decide every use of it: an admin
 * starting an import, or `ACADIA_AUTOMATIC_REQUESTS=enabled` for everything that
 * runs by itself (live seat counts, seat alerts and the nightly import).
 */
export class ServerLogin {
  private readonly gate: SignInGate;
  private pausedUntil = 0;
  private rejected: Date | null = null;

  constructor(gate: SignInGate = signInGate) {
    this.gate = gate;
  }

  /** When Acadia turned this login down, until it is accepted again. */
  get rejectedAt() {
    return this.rejected;
  }

  get status(): ServerLoginStatus {
    if (!readLogin()) {
      return "not_configured";
    }

    if (this.rejected) {
      return "rejected";
    }

    return process.env.ACADIA_AUTOMATIC_REQUESTS === "enabled"
      ? "automatic"
      : "manual_only";
  }

  /** `admin` means a person asked for this just now. */
  async openSession(trigger: "admin" | "automatic"): Promise<ServerSession> {
    const isAutomatic = trigger === "automatic";
    const mayUse = () =>
      !isAutomatic ||
      (this.status === "automatic" && Date.now() >= this.pausedUntil);
    const login = readLogin();

    if (!login) {
      return {
        message:
          "ACADIA_ADMIN_USERNAME and ACADIA_ADMIN_PASSWORD must be set to run an import.",
        status: "unavailable",
      };
    }

    if (!mayUse()) {
      return {
        message: "Automatic requests to Acadia are off or paused.",
        status: "unavailable",
      };
    }

    const attempt = await this.gate.attempt({
      from: "server",
      onAnswer: ({ status }) => {
        if (status === "accepted") {
          this.rejected = null;
          this.pausedUntil = 0;
        } else if (status === "rejected") {
          this.rejected = new Date();
        } else if (status === "unclear" || status === "unavailable") {
          this.pausedUntil = Date.now() + COOLDOWN_MS;
        }
      },
      // Asked again when it is sent: the try before this one may have failed.
      takeLogin: () => (mayUse() ? login : null),
      username: normalizeUsername(login.username) ?? login.username,
    });

    switch (attempt.status) {
      case "accepted": {
        return {
          extractor: new AcadiaExtractor(attempt.cookies),
          status: "ready",
        };
      }
      case "rejected": {
        console.error(
          "Acadia rejected the server's login. It won't be used by itself again until an admin import succeeds or the server restarts."
        );

        return {
          message: "Acadia rejected the server's username or password.",
          status: "unavailable",
        };
      }
      case "paused":
      case "busy": {
        return {
          message: `Too many failed sign-ins for this account. Wait ${attempt.minutes} min so Acadia doesn't lock it.`,
          status: "unavailable",
        };
      }
      case "unclear":
      case "unavailable": {
        return {
          message: "Acadia didn't answer the sign-in.",
          status: "unavailable",
        };
      }
      case "withdrawn": {
        return {
          message: "Automatic requests to Acadia are off or paused.",
          status: "unavailable",
        };
      }
      default: {
        return attempt satisfies never;
      }
    }
  }
}

export const serverLogin = new ServerLogin();
