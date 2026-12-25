/**
 * Runs the app against a fake Self-Service with an invented student, so every
 * signed-in feature can be tried without Acadia. See `test/fake-portal`.
 */
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import nodePath from "node:path";

import { migrate } from "drizzle-orm/bun-sqlite/migrator";

import { createDatabase } from "@/db";

import { startFakePortal } from "../test/fake-portal/server";
import { SITUATIONS } from "../test/fake-portal/situations";
import { SERVICE_LOGIN, STUDENT } from "../test/fake-portal/student";

const SECRET_BYTES = 32;
const START_TIMEOUT_MS = 60_000;
const POLL_TIMEOUT_MS = 5000;
const root = nodePath.join(import.meta.dir, "..");
const source = nodePath.join(root, "local.db");

async function findFreePort() {
  const server = createServer();
  const { promise, resolve } = Promise.withResolvers<number>();

  server.listen(0, "127.0.0.1", () => {
    const address = server.address();

    resolve(typeof address === "object" && address ? address.port : 0);
  });

  const port = await promise;

  server.close();

  return port;
}

if (!existsSync(source)) {
  throw new Error("There is no local.db. Run db:migrate and db:seed first.");
}

const directory = mkdtempSync(nodePath.join(tmpdir(), "acadia-one-demo-"));
const databasePath = nodePath.join(directory, "demo.db");

copyFileSync(source, databasePath);

const database = createDatabase(databasePath);

migrate(database, { migrationsFolder: nodePath.join(root, "drizzle") });
database.$client.close();

const portal = startFakePortal(databasePath);
const port = await findFreePort();
const appUrl = `http://127.0.0.1:${port}`;

/**
 * Built from nothing, not from `process.env`, so no real value is passed on.
 * TanStack Start also loads `.env` by itself, but a variable that is already
 * set wins over the file. So every variable the app reads has to be named here.
 */
const environment = {
  ACADIA_ADMIN_PASSWORD: SERVICE_LOGIN.password,
  ACADIA_ADMIN_USERNAME: SERVICE_LOGIN.username,
  // Live seats and alerts. "--no-automatic" shows the app the way it is deployed.
  ACADIA_AUTOMATIC_REQUESTS: process.argv.includes("--no-automatic")
    ? ""
    : "enabled",
  ACADIA_FAKE_PORTAL_URL: portal.url,
  ACADIA_PLAN_SYNC: "enabled",
  ADMIN_PASSWORD: "demo-admin",
  APP_SECRET: randomBytes(SECRET_BYTES).toString("hex"),
  DATABASE_URL: databasePath,
  GOOGLE_GENERATIVE_AI_API_KEY: "",
  HOME: process.env.HOME ?? "",
  NODE_ENV: "development",
  PATH: process.env.PATH ?? "",
};

const app = Bun.spawn(
  [
    process.execPath,
    "--no-env-file",
    "node_modules/vite/bin/vite.js",
    "dev",
    "--host=127.0.0.1",
    `--port=${port}`,
    "--strictPort",
    // Vite allows one dev server per project; the demo may run next to `dev`.
    "--bypass-lock",
  ],
  { cwd: root, env: environment, stdio: ["ignore", "inherit", "inherit"] }
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app.kill();
  });
}

async function isAppReady() {
  const deadline = Date.now() + START_TIMEOUT_MS;

  while (Date.now() < deadline && app.exitCode === null) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- polling until it is up.
      const response = await fetch(`${appUrl}/courses`, {
        // Vite tests the port with a throwaway server that never answers, and
        // it waits for our connection to close before it starts for real.
        signal: AbortSignal.timeout(POLL_TIMEOUT_MS),
      });

      if (response.ok) {
        return true;
      }
    } catch {
      // Not listening yet.
    }

    // oxlint-disable-next-line no-await-in-loop
    await Bun.sleep(250);
  }

  return false;
}

if (await isAppReady()) {
  process.stdout.write(`
Acadia One demo   ${appUrl}
Fake Self-Service ${portal.url}  (switch situations here)

Username          ${STUDENT.username}
Password          ${STUDENT.password}  (${STUDENT.newPassword} after "password-changed")
Admin password    ${environment.ADMIN_PASSWORD}

Or switch from a terminal:
  curl -sX POST -o /dev/null ${portal.url}/fake/situation/plan-locked
  curl -sX POST -o /dev/null ${portal.url}/fake/start-over

Situations: ${Object.keys(SITUATIONS).join(", ")}
Two rejected passwords pause sign-in for 30 minutes. Restart to clear that.
Press Ctrl+C to stop.
`);
} else {
  console.error("The app did not start.");
  app.kill();
}

await app.exited;
await portal.stop();
rmSync(directory, { force: true, recursive: true });
