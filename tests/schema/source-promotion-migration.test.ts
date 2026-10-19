import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const path = resolve("migrations/0004_source_promotion.sql");
const sql = existsSync(path) ? readFileSync(path, "utf8") : "";
const compact = sql.replace(/\s+/g, " ").toLowerCase();

describe("source promotion migration", () => {
  it("links quarantined observations to the pending revision produced by promotion", () => {
    expect(compact).toContain("alter table source_observations add column promoted_revision_id text references draw_revisions(id)");
    expect(compact).toContain("alter table source_observations add column promoted_at text");
    expect(compact).toContain("create unique index ux_source_observations_promoted_revision");
  });
});
