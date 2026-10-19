import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve("migrations/0002_admin_import_workflow.sql");
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";
const compact = sql.replace(/\s+/g, " ").toLowerCase();

describe("admin import workflow migration", () => {
  it("persists preview payloads and links staged revisions to their import batch", () => {
    expect(compact).toContain("alter table import_batches add column preview_payload text");
    expect(compact).toContain("alter table draw_revisions add column import_batch_id text references import_batches(id)");
  });

  it("prevents duplicate revision numbers within a canonical draw", () => {
    expect(compact).toContain("create unique index ux_draw_revisions_number");
    expect(compact).toContain("on draw_revisions(draw_id, revision_number)");
  });
});
