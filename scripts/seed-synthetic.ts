import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GAME_RULES } from "../src/domain/game-rules";
import { parseDrawCsv } from "../src/domain/parse-draw-csv";
import type { DrawCandidate } from "../src/shared/draw-types";

const SYNTHETIC_SOURCE_ID = "source-synthetic-preview";
const SYNTHETIC_NOTICE = "Sample data — not live NLA results";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlNullable(value: string | null): string {
  return value === null ? "NULL" : sqlString(value);
}

function stableId(prefix: string, candidate: DrawCandidate): string {
  return `${prefix}-${candidate.gameSlug}-${candidate.drawDate}-${candidate.eventKey}`
    .replace(/[^a-zA-Z0-9_-]/g, "-");
}

export function assertSyntheticTarget(dataMode: string): void {
  const normalized = dataMode.trim().toLowerCase();
  if (normalized === "trusted") {
    throw new Error("Synthetic seeding refuses trusted mode.");
  }
  if (normalized !== "synthetic") {
    throw new Error("Synthetic seeding requires DATA_MODE=synthetic.");
  }
}

function gameSeedSql(): string {
  return Object.values(GAME_RULES).map((game) => `
INSERT OR IGNORE INTO games (
  id, operator_id, slug, name, weekday, number_count, max_number
) VALUES (
  ${sqlString(game.id)}, 'nla', ${sqlString(game.slug)}, ${sqlString(game.name)},
  ${game.weekday}, ${game.numberCount}, ${game.maxNumber}
);`).join("\n");
}

function drawSql(candidate: DrawCandidate): string {
  const drawId = stableId("synthetic-draw", candidate);
  const revisionId = stableId("synthetic-rev", candidate);
  const evidence = candidate.evidenceRef ?? SYNTHETIC_NOTICE;
  const statements = [
    `INSERT OR IGNORE INTO draws (id, game_id, draw_date, event_key)
VALUES (${sqlString(drawId)}, ${sqlString(candidate.gameId)}, ${sqlString(candidate.drawDate)}, ${sqlString(candidate.eventKey)});`,
    `INSERT INTO draw_revisions (
  id, draw_id, source_id, source_event_id, revision_number,
  data_status, verification_state, order_status, draw_time,
  source_published_at, acquired_at, evidence_ref, reviewed_by, published_at
) VALUES (
  ${sqlString(revisionId)}, ${sqlString(drawId)}, ${sqlString(SYNTHETIC_SOURCE_ID)}, ${sqlNullable(candidate.sourceEventId)}, 1,
  'synthetic', 'published', ${sqlString(candidate.orderStatus)}, ${sqlNullable(candidate.drawTime)},
  ${sqlNullable(candidate.sourcePublishedAt)}, ${sqlString(candidate.acquiredAt)}, ${sqlString(evidence)}, 'synthetic-seed', ${sqlString(candidate.acquiredAt)}
);`,
  ];

  candidate.winningNumbers.forEach((value, index) => {
    statements.push(`INSERT INTO draw_numbers (revision_id, kind, position, value)
VALUES (${sqlString(revisionId)}, 'winning', ${index + 1}, ${value});`);
  });
  candidate.machineNumbers?.forEach((value, index) => {
    statements.push(`INSERT INTO draw_numbers (revision_id, kind, position, value)
VALUES (${sqlString(revisionId)}, 'machine', ${index + 1}, ${value});`);
  });
  statements.push(`INSERT INTO revision_events (revision_id, action, actor, reason)
VALUES (${sqlString(revisionId)}, 'published', 'synthetic-seed', ${sqlString(SYNTHETIC_NOTICE)});`);
  return statements.join("\n");
}

export function buildSyntheticSeedSql(
  csvText: string,
  acquiredAt = new Date().toISOString(),
): string {
  const parsed = parseDrawCsv(csvText, {
    operatorId: "nla",
    sourceId: SYNTHETIC_SOURCE_ID,
    acquiredAt,
    dataStatus: "synthetic",
  });

  const invalid = parsed.rows.filter((row) => row.issues.length > 0 || row.candidate === null);
  if (invalid.length > 0) {
    const details = invalid.flatMap((row) => row.issues.map((issue) => `row ${row.row}: ${issue.code} ${issue.message}`));
    throw new Error(`Synthetic fixture must contain only valid synthetic rows. ${details.join(" | ")}`);
  }
  const candidates = parsed.rows.map((row) => row.candidate).filter((candidate): candidate is DrawCandidate => candidate !== null);
  if (candidates.some((candidate) => candidate.dataStatus !== "synthetic")) {
    throw new Error("Synthetic fixture contains a non-synthetic candidate.");
  }

  const seedDrawIds = candidates.map((candidate) => sqlString(stableId("synthetic-draw", candidate))).join(", ") || "''";
  const sourceIdSql = sqlString(SYNTHETIC_SOURCE_ID);

  return `PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO operators (id, slug, name, status)
VALUES ('nla', 'nla', 'National Lottery Authority', 'active');
${gameSeedSql()}

INSERT OR IGNORE INTO sources (
  id, operator_id, name, source_type, trust_status, overlap_rule, machine_definition
) VALUES (
  '${SYNTHETIC_SOURCE_ID}', 'nla', 'Synthetic preview fixture', 'synthetic', 'pending', 'unknown',
  '${SYNTHETIC_NOTICE}'
);

DELETE FROM review_items
WHERE incoming_revision_id IN (SELECT id FROM draw_revisions WHERE source_id = ${sourceIdSql})
   OR published_revision_id IN (SELECT id FROM draw_revisions WHERE source_id = ${sourceIdSql});
DELETE FROM revision_events
WHERE revision_id IN (SELECT id FROM draw_revisions WHERE source_id = ${sourceIdSql});
DELETE FROM draw_numbers
WHERE revision_id IN (SELECT id FROM draw_revisions WHERE source_id = ${sourceIdSql});
DELETE FROM draw_revisions WHERE source_id = ${sourceIdSql};
DELETE FROM import_batches WHERE source_id = ${sourceIdSql};
DELETE FROM draws WHERE id IN (${seedDrawIds}) AND NOT EXISTS (
  SELECT 1 FROM draw_revisions WHERE draw_revisions.draw_id = draws.id
);

${candidates.map(drawSql).join("\n\n")}
`;
}

export function seedSyntheticDatabase(options: {
  csvPath: string;
  dataMode: string;
  databaseName?: string;
  acquiredAt?: string;
}): void {
  assertSyntheticTarget(options.dataMode);
  const csvText = readFileSync(options.csvPath, "utf8");
  const sql = buildSyntheticSeedSql(csvText, options.acquiredAt);
  const tempPath = resolve(".wrangler", `synthetic-seed-${process.pid}.sql`);
  mkdirSync(dirname(tempPath), { recursive: true });
  writeFileSync(tempPath, sql, "utf8");
  try {
    const result = spawnSync(
      "pnpm",
      ["exec", "wrangler", "d1", "execute", options.databaseName ?? "nla-predictor", "--local", "--file", tempPath],
      { stdio: "inherit", env: process.env },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Synthetic D1 seed failed with exit code ${result.status ?? "unknown"}.`);
  } finally {
    rmSync(tempPath, { force: true });
  }
}

const modulePath = fileURLToPath(import.meta.url);
const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && pathToFileURL(invokedPath).href === pathToFileURL(modulePath).href) {
  const csvPath = resolve(process.argv[2] ?? "fixtures/sample/synthetic-draws.csv");
  seedSyntheticDatabase({
    csvPath,
    dataMode: process.env.DATA_MODE ?? "synthetic",
  });
}
