const ACADIA_URL = "https://collss.acadiau.ca";

/**
 * Where portal requests go. Always Acadia, except that `bun run demo` points
 * this at the fake Self-Service it runs on this machine.
 *
 * A bad override throws instead of falling back to Acadia, so a demo that is
 * set up wrongly can never reach a real account.
 */
export function resolvePortalUrl(
  override: string | undefined = process.env.ACADIA_FAKE_PORTAL_URL
): string {
  if (override === undefined || override === "") {
    return ACADIA_URL;
  }

  // The build replaces NODE_ENV with a constant, so a production bundle refuses
  // whatever the server's environment says.
  if (process.env.NODE_ENV === "production") {
    throw new Error("ACADIA_FAKE_PORTAL_URL is not allowed in production.");
  }

  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/u.test(override)) {
    throw new Error(
      "ACADIA_FAKE_PORTAL_URL must look like http://127.0.0.1:1234."
    );
  }

  return override;
}

export const PORTAL_URL = resolvePortalUrl();
