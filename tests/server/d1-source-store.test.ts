import { describe, expect, it } from "vitest";
import { D1SourceStore } from "../../src/server/repositories/d1-source-store";

interface CapturedStatement { sql: string; bindings: unknown[] }
class FakeStatement {
  bindings: unknown[] = [];
  constructor(readonly db: FakeD1, readonly sql: string) {}
  bind(...bindings: unknown[]) { this.bindings = bindings; return this; }
  async run() { this.db.runCalls.push({ sql: this.sql, bindings: this.bindings }); return { success: true, meta: {} } as D1Result<unknown>; }
  async all<T>() { this.db.allCalls.push({ sql: this.sql, bindings: this.bindings }); return { results: (this.db.allResults.shift() ?? []) as T[] } as D1Result<T>; }
}
class FakeD1 {
  runCalls: CapturedStatement[] = [];
  allCalls: CapturedStatement[] = [];
  allResults: unknown[][] = [];
  prepare(sql: string) { return new FakeStatement(this, sql); }
}

describe("D1SourceStore permission history", () => {
  it("appends permission decisions using INSERT only", async () => {
    const db = new FakeD1();
    const store = new D1SourceStore(db as unknown as D1Database, { idFactory: () => "permission-1" });
    const event = await store.appendPermissionEvent({
      sourceId: "source-1",
      dimension: "retrieval",
      status: "granted",
      evidenceRef: "letter-1",
      reviewer: "admin",
      notes: "approved",
      createdAt: "2026-10-19T12:00:00Z",
    });
    expect(event.id).toBe("permission-1");
    expect(db.runCalls).toHaveLength(1);
    expect(db.runCalls[0].sql.toLowerCase()).toContain("insert into source_permission_events");
    expect(db.runCalls[0].sql.toLowerCase()).not.toContain("update source_permission_events");
  });

  it("resolves only the newest event for each dimension and defaults missing dimensions to unknown", async () => {
    const db = new FakeD1();
    db.allResults.push([
      { dimension: "retrieval", status: "denied", created_at: "2026-10-19T13:00:00Z", id: "3" },
      { dimension: "retrieval", status: "granted", created_at: "2026-10-19T12:00:00Z", id: "2" },
      { dimension: "persistence", status: "granted", created_at: "2026-10-19T11:00:00Z", id: "1" },
    ]);
    const store = new D1SourceStore(db as unknown as D1Database);
    await expect(store.getLatestPermissions("source-1")).resolves.toEqual({
      sourceId: "source-1",
      statuses: {
        retrieval: "denied",
        persistence: "granted",
        redistribution: "unknown",
        training: "unknown",
      },
    });
    expect(db.allCalls[0].sql.toLowerCase()).toContain("order by created_at desc, id desc");
  });
});
