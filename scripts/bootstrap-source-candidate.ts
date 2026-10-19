import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GAME_RULES } from "../src/domain/game-rules";

const SOURCE_ID = "source-nla-590-candidate";
const CONNECTOR_ID = "connector-nla-590-candidate";
const ENDPOINT = "https://www.590mobile.com.gh/gameplay.php";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const mappings = [
  ["Monday Special", "game-monday-special"],
  ["Lucky Tuesday", "game-lucky-tuesday"],
  ["Midweek", "game-mid-week"],
  ["Fortune Thursday", "game-fortune-thursday"],
  ["Friday Bonanza", "game-friday-bonanza"],
  ["National Weekly", "game-national-weekly-lotto"],
  ["Sunday Aseda", "game-sunday-aseda"],
] as const;

function gameBootstrapSql(): string {
  return Object.values(GAME_RULES).map((game) => `
INSERT OR IGNORE INTO games (
  id, operator_id, slug, name, weekday, number_count, max_number
) VALUES (
  ${sqlString(game.id)}, 'nla', ${sqlString(game.slug)}, ${sqlString(game.name)},
  ${game.weekday}, ${game.numberCount}, ${game.maxNumber}
);`).join("\n");
}

export function buildSourceCandidateBootstrapSql(endpoint = ENDPOINT): string {
  const mappingSql = mappings.map(([rawName, gameId]) => `
INSERT OR IGNORE INTO source_game_mappings (
  id, source_id, raw_game_name, mapping_kind, canonical_game_id, reason, active
) VALUES (
  ${sqlString(`mapping-${SOURCE_ID}-${gameId}`)}, ${sqlString(SOURCE_ID)}, ${sqlString(rawName)},
  'mapped', ${sqlString(gameId)}, 'Explicit Stage 2 canonical mapping', 1
);`).join("\n");

  const permissionSql = (["retrieval", "persistence", "redistribution", "training"] as const)
    .map((dimension) => `
INSERT OR IGNORE INTO source_permission_events (
  id, source_id, dimension, status, evidence_ref, reviewer, notes
) VALUES (
  ${sqlString(`permission-${SOURCE_ID}-${dimension}-initial`)}, ${sqlString(SOURCE_ID)},
  ${sqlString(dimension)}, 'unknown', NULL, 'system-bootstrap',
  'Initial state only; technical compatibility does not imply authorization.'
);`).join("\n");

  return `PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO operators (id, slug, name, status)
VALUES ('nla', 'nla', 'National Lottery Authority', 'active');

${gameBootstrapSql()}

INSERT OR IGNORE INTO sources (
  id, operator_id, name, source_type, base_url, trust_status, machine_definition, overlap_rule
) VALUES (
  '${SOURCE_ID}', 'nla', 'NLA / 590Mobile results candidate', 'licensed_provider',
  'https://www.590mobile.com.gh/results', 'pending',
  'No machine-number field observed; authoritative definition and availability remain unconfirmed.',
  'unknown'
);

INSERT OR IGNORE INTO source_connectors (
  id, source_id, adapter_key, adapter_version, endpoint_ref, enabled
) VALUES (
  '${CONNECTOR_ID}', '${SOURCE_ID}', 'nla-590-results', '1', ${sqlString(endpoint)}, 0
)
ON CONFLICT(source_id) DO UPDATE SET
  adapter_key = excluded.adapter_key,
  adapter_version = excluded.adapter_version,
  endpoint_ref = excluded.endpoint_ref,
  updated_at = CURRENT_TIMESTAMP;
${permissionSql}
${mappingSql}
`;
}

export function bootstrapSourceCandidate(databaseName = "nla-predictor", endpoint = ENDPOINT): void {
  const tempPath = resolve(".wrangler", `source-candidate-${process.pid}.sql`);
  mkdirSync(dirname(tempPath), { recursive: true });
  writeFileSync(tempPath, buildSourceCandidateBootstrapSql(endpoint), "utf8");
  try {
    const result = spawnSync(
      "pnpm",
      ["exec", "wrangler", "d1", "execute", databaseName, "--local", "--file", tempPath],
      { stdio: "inherit", env: process.env },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Source candidate bootstrap failed with exit code ${result.status ?? "unknown"}.`);
  } finally {
    rmSync(tempPath, { force: true });
  }
}

const modulePath = fileURLToPath(import.meta.url);
const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && pathToFileURL(invokedPath).href === pathToFileURL(modulePath).href) {
  bootstrapSourceCandidate(process.argv[2] ?? "nla-predictor");
}
