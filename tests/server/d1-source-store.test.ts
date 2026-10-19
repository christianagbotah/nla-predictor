import { describe, expect, it } from "vitest";
import { D1SourceStore } from "../../src/server/repositories/d1-source-store";

interface CapturedStatement { sql: string; bindings: unknown[] }
class FakeStatement {
  bindings: unknown[] = [];
  constructor(readonly db: FakeD1, readonly sql: string) {}
  bind(...bindings: unknown[]) { this.bindings = bindings; return this; }
  async run() { this.db.runCalls.push({ sql: this.sql, bindings: this.bindings }); return { success: true, meta: {} } as D1Result<unknown>; }
  async all<T>() { this.db.allCalls.push({ sql: this.sql, bindings: this.bindings }); return { results: (this.db.allResults.shift() ?? []) as T[] } as D1Result<T>; }
  async first<T>() { this.db.firstCalls.push({ sql: this.sql, bindings: this.bindings }); return (this.db.firstResults.shift() ?? null) as T | null; }
}
class FakeD1 {
  runCalls: CapturedStatement[] = [];
  allCalls: CapturedStatement[] = [];
  allResults: unknown[][] = [];
  firstResults: unknown[] = [];
  firstCalls: CapturedStatement[] = [];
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

describe("D1SourceStore acquisition persistence", () => {
  it("updates last_seen only for identical event content", async () => {
    const db = new FakeD1();
    db.firstResults = [{ id: "obs-existing" }];
    const store = new D1SourceStore(db as unknown as D1Database, { idFactory: () => "obs-new" });
    const result = await store.upsertObservation({
      sourceId: "source-1", syncRunId: "run-1", snapshotId: "snap-1", sourceEventId: "900001",
      rawGameName: "Monday Special", mappedGameId: "game-monday-special", rawTimestamp: "2026-10-19 20:00:00",
      observedDate: "2026-10-19", winningNumbers: [7,18,29,44,83], machineNumbers: null,
      normalizationState: "resolved", contentHash: "a".repeat(64), schemaFingerprint: "b".repeat(64), diagnostics: [],
      seenAt: "2026-10-19T19:00:00Z",
    });
    expect(result).toEqual({ observationId: "obs-existing", created: false, correctionCandidate: false });
    expect(db.runCalls).toHaveLength(1);
    expect(db.runCalls[0].sql.toLowerCase()).toContain("update source_observations set last_seen_at");
    expect(db.runCalls[0].sql.toLowerCase()).not.toContain("winning_numbers_json");
  });

  it("inserts changed content for the same event linked to the previous observation", async () => {
    const db = new FakeD1();
    db.firstResults = [null, { id: "obs-old" }];
    const store = new D1SourceStore(db as unknown as D1Database, { idFactory: () => "obs-new" });
    const result = await store.upsertObservation({
      sourceId: "source-1", syncRunId: "run-2", snapshotId: "snap-2", sourceEventId: "900001",
      rawGameName: "Monday Special", mappedGameId: "game-monday-special", rawTimestamp: "2026-10-19 20:00:00",
      observedDate: "2026-10-19", winningNumbers: [1,2,3,4,5], machineNumbers: null,
      normalizationState: "resolved", contentHash: "c".repeat(64), schemaFingerprint: "b".repeat(64), diagnostics: [],
      seenAt: "2026-10-19T20:00:00Z",
    });
    expect(result).toEqual({ observationId: "obs-new", created: true, correctionCandidate: true, previousObservationId: "obs-old" });
    expect(db.runCalls.at(-1)?.sql.toLowerCase()).toContain("insert into source_observations");
    expect(db.runCalls.at(-1)?.bindings).toContain("obs-old");
  });
});
