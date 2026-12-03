import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve("migrations/0005_source_admin_audit.sql");
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";
const compact = sql.replace(/\s+/g, " ").toLowerCase();

describe("source administration audit migration", () => {
  it("keeps source administration actions in append-only audit history", () => {
    expect(compact).toContain("create table source_admin_events");
    expect(compact).toContain("action text not null check (action in ('acquisition', 'mapping_change', 'promotion'))");
    expect(compact).toContain("actor text not null");
    expect(compact).toContain("create trigger source_admin_events_no_update");
    expect(compact).toContain("create trigger source_admin_events_no_delete");
  });
});
