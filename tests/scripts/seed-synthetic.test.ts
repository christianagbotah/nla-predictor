import { describe, expect, it } from "vitest";
import {
  assertSyntheticTarget,
  buildSyntheticSeedSql,
} from "../../scripts/seed-synthetic";

const csv = `game_slug,draw_date,source_event_id,event_key,winning_1,winning_2,winning_3,winning_4,winning_5,machine_1,machine_2,machine_3,machine_4,machine_5,order_status,data_status\nmonday-special,2026-10-19,sample-001,main,7,18,29,44,83,,,,,,confirmed,synthetic\n`;

describe("synthetic seed safety", () => {
  it("refuses to seed any target declared trusted", () => {
    expect(() => assertSyntheticTarget("trusted")).toThrow(/refuses trusted mode/i);
    expect(() => assertSyntheticTarget("TRUSTED")).toThrow(/refuses trusted mode/i);
  });

  it("accepts synthetic mode only", () => {
    expect(() => assertSyntheticTarget("synthetic")).not.toThrow();
    expect(() => assertSyntheticTarget("anything-else")).toThrow(/synthetic/i);
  });

  it("builds only synthetic revisions and preserves absent machine data", () => {
    const sql = buildSyntheticSeedSql(csv, "2026-10-19T12:00:00Z");
    const compact = sql.replace(/\s+/g, " ").toLowerCase();

    expect(compact).toContain("'synthetic'");
    expect(compact).not.toContain("'trusted'");
    expect(compact).toContain("'published'");
    expect(compact.match(/insert into draw_numbers/g)).toHaveLength(5);
    expect(compact).not.toContain("'machine'");
    expect(compact).toContain("sample data — not live nla results");
  });

  it("resets all prior revisions owned by the synthetic preview source before reseeding", () => {
    const compact = buildSyntheticSeedSql(csv, "2026-10-19T12:00:00Z").replace(/\s+/g, " ").toLowerCase();
    expect(compact).toContain("where source_id = 'source-synthetic-preview'");
    expect(compact).toContain("delete from review_items");
    expect(compact).toContain("delete from import_batches where source_id = 'source-synthetic-preview'");
  });

  it("rejects fixture rows that claim trusted status", () => {
    expect(() => buildSyntheticSeedSql(csv.replace(/synthetic/g, "trusted"), "2026-10-19T12:00:00Z"))
      .toThrow(/synthetic/i);
  });
});
