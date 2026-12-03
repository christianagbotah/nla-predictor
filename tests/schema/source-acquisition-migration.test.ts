import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve("migrations/0003_source_acquisition.sql");
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";
const compact = sql.replace(/\s+/g, " ").toLowerCase();

describe("source acquisition migration", () => {
  it("creates the Stage 2 quarantine and audit tables", () => {
    for (const table of [
      "source_connectors",
      "source_permission_events",
      "source_sync_runs",
      "source_snapshots",
      "source_game_mappings",
      "source_observations",
    ]) {
      expect(compact).toContain(`create table ${table}`);
    }
  });

  it("pins independent permission dimensions and immutable permission history", () => {
    expect(compact).toContain("dimension text not null check (dimension in ('retrieval', 'persistence', 'redistribution', 'training'))");
    expect(compact).toContain("status text not null check (status in ('unknown', 'requested', 'granted', 'denied'))");
    expect(compact).toContain("create trigger source_permission_events_no_update");
    expect(compact).toContain("create trigger source_permission_events_no_delete");
  });

  it("keeps one connector per source and explicit mapping state", () => {
    expect(compact).toContain("source_id text not null unique references sources(id)");
    expect(compact).toContain("mapping_kind text not null check (mapping_kind in ('mapped', 'excluded'))");
    expect(compact).toContain("active integer not null default 1 check (active in (0, 1))");
  });

  it("stores ordered number arrays, raw timestamps, normalization state and correction linkage", () => {
    expect(compact).toContain("winning_numbers_json text not null");
    expect(compact).toContain("machine_numbers_json text");
    expect(compact).toContain("raw_timestamp text");
    expect(compact).toContain("normalization_state text not null check (normalization_state in ('resolved', 'excluded', 'unresolved', 'invalid'))");
    expect(compact).toContain("previous_observation_id text references source_observations(id)");
  });

  it("deduplicates identical versions of the same upstream event while allowing corrections", () => {
    expect(compact).toContain("create unique index ux_source_observations_event_content");
    expect(compact).toContain("on source_observations(source_id, source_event_id, content_hash)");
    expect(compact).toContain("where source_event_id is not null");
  });
});
