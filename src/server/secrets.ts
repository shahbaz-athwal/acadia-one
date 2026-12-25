import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const TOKEN_BYTES = 32;
const MIN_SECRET_LENGTH = 32;

/** Sign-in is disabled until this is set, the same way `ADMIN_PASSWORD` works. */
export function isAppSecretConfigured() {
  return (process.env.APP_SECRET ?? "").length >= MIN_SECRET_LENGTH;
}

function readAppSecret() {
  const secret = process.env.APP_SECRET ?? "";

  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `APP_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters.`
    );
  }

  return secret;
}

function deriveKey(purpose: string, token: string) {
  return Buffer.from(
    hkdfSync("sha256", readAppSecret(), token, purpose, KEY_BYTES)
  );
}

export function createToken() {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("base64url");
}

/** Lets a returning student be recognised without storing their username. */
export function studentKey(username: string) {
  return createHmac("sha256", deriveKey("student-key", ""))
    .update(username.trim().toLowerCase())
    .digest("base64url");
}

export interface SealScope {
  readonly purpose: "remembered-login" | "student-record";
  /** Mixed into the key. Pass the raw cookie token to bind data to a browser. */
  readonly token?: string;
}

export function seal(value: unknown, scope: SealScope): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(
    ALGORITHM,
    deriveKey(scope.purpose, scope.token ?? ""),
    iv
  );
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf-8"),
    cipher.final(),
  ]);

  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** Null when the value was tampered with or sealed under another key. */
export function unseal(sealed: string, scope: SealScope): unknown {
  try {
    const bytes = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv(
      ALGORITHM,
      deriveKey(scope.purpose, scope.token ?? ""),
      bytes.subarray(0, IV_BYTES)
    );

    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));

    return JSON.parse(
      Buffer.concat([
        decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)),
        decipher.final(),
      ]).toString("utf-8")
    );
  } catch {
    return null;
  }
}
