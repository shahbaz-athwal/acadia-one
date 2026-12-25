/// <reference types="vite/client" />

// interface ImportMetaEnv {
//   // Client-side environment variables
// }

// interface ImportMeta {
//   readonly env: ImportMetaEnv;
// }

declare namespace NodeJS {
  interface ProcessEnv {
    /** Used when an admin starts an import. */
    readonly ACADIA_ADMIN_USERNAME: string;
    readonly ACADIA_ADMIN_PASSWORD: string;
    /**
     * `enabled` lets the server use that account by itself: live seat counts,
     * seat alerts and the nightly import.
     */
    readonly ACADIA_AUTOMATIC_REQUESTS?: string;
    /** Shared secret that gates `/admin`. Unset disables the dashboard. */
    readonly ADMIN_PASSWORD?: string;
    /** SQLite connection string, e.g. `file:./local.db`. */
    readonly DATABASE_URL?: string;
    /** Gemini key for `bun run rmp:match`. Unset disables model adjudication. */
    readonly GOOGLE_GENERATIVE_AI_API_KEY?: string;
    /**
     * How many proxies of ours are in front of the app, for sign-in limits per
     * address. Unset means none, and then `X-Forwarded-For` is ignored.
     */
    readonly TRUSTED_PROXIES?: string;
  }
}
