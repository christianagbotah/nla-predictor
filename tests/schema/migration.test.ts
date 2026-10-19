import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve("migrations/0001_verified_records.sql");
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";

const compact = sql.replace(/\s+/g, " ").toLowerCase();

describe("verified-records migration", () => {
  it("creates every provenance and review table", () => {
    for (const table of [
      "operators",
      "games",
      "sources",
      "draws",
      "draw_revisions",
      "draw_numbers",
      "import_batches",
      "review_items",
      "revision_events",
    ]) {
      expect(compact).toContain(`create table ${table}`);
    }
  });

  it("enforces 5/90 number position and value integrity", () => {
    expect(compact).toMatch(/check\s*\(\s*position\s+between\s+1\s+and\s+5\s*\)/);
    expect(compact).toMatch(/check\s*\(\s*value\s+between\s+1\s+and\s+90\s*\)/);
    expect(compact).toContain("unique (revision_id, kind, position)");
    expect(compact).toContain("unique (revision_id, kind, value)");
  });

  it("keeps enum defaults and checks as quoted SQL string literals", () => {
    expect(compact).toContain("default 'active'");
    expect(compact).toContain("status in ('active', 'inactive')");
    expect(compact).toContain("data_status in ('trusted', 'synthetic')");
    expect(compact).toContain("kind in ('winning', 'machine')");
  });

  it("indexes published lookups and number searches", () => {
    expect(compact).toContain("idx_draw_revisions_published");
    expect(compact).toContain("idx_draw_numbers_kind_value");
  });
});
