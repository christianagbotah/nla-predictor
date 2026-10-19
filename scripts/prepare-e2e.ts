import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { installE2eDevVars, restoreE2eDevVars } from "./e2e-env";
import { seedSyntheticDatabase } from "./seed-synthetic";

const previewToken = "e2e-preview-token";
const sessionSecret = "e2e-session-secret-not-for-production-2026";
const root = resolve(".");

installE2eDevVars(
  root,
  `ADMIN_PREVIEW_TOKEN=${previewToken}\nADMIN_SESSION_SECRET=${sessionSecret}\n`,
);

try {
  const migration = spawnSync("pnpm", ["db:migrate:local"], {
    stdio: "inherit",
    env: process.env,
  });
  if (migration.error) throw migration.error;
  if (migration.status !== 0) throw new Error(`Local D1 migrations failed with exit code ${migration.status ?? "unknown"}.`);

  seedSyntheticDatabase({
    csvPath: resolve("fixtures/sample/synthetic-draws.csv"),
    dataMode: "synthetic",
    acquiredAt: "2026-10-19T12:00:00Z",
  });
} catch (error) {
  restoreE2eDevVars(root);
  throw error;
}
