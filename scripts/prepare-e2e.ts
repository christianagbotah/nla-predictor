import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { installE2eDevVars, restoreE2eDevVars } from "./e2e-env";
import { seedSyntheticDatabase } from "./seed-synthetic";
import { bootstrapSourceCandidate } from "./bootstrap-source-candidate";

const previewToken = "e2e-preview-token";
const sessionSecret = "e2e-session-secret-not-for-production-2026";
const root = resolve(".");

const sourceFixture = JSON.stringify(JSON.parse(readFileSync(resolve("fixtures/source/nla-590-results.json"), "utf8")));

installE2eDevVars(
  root,
  `ADMIN_PREVIEW_TOKEN=${previewToken}\nADMIN_SESSION_SECRET=${sessionSecret}\nSOURCE_E2E_FIXTURE_JSON=${sourceFixture}\n`,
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
  bootstrapSourceCandidate("nla-predictor", "https://e2e.invalid/source-fixture");

  const resetSourceRuns = spawnSync("pnpm", ["exec", "wrangler", "d1", "execute", "nla-predictor", "--local", "--command",
    "DELETE FROM source_observations WHERE source_id='source-nla-590-candidate'; DELETE FROM source_snapshots WHERE source_id='source-nla-590-candidate'; DELETE FROM source_sync_runs WHERE source_id='source-nla-590-candidate';"],
    { stdio: "inherit", env: process.env },
  );
  if (resetSourceRuns.error) throw resetSourceRuns.error;
  if (resetSourceRuns.status !== 0) throw new Error(`E2E source reset failed with exit code ${resetSourceRuns.status ?? "unknown"}.`);
} catch (error) {
  restoreE2eDevVars(root);
  throw error;
}
