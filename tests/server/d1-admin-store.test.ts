import { describe, expect, it } from "vitest";
import type { DrawCandidate } from "../../src/shared/draw-types";
import { D1AdminStore } from "../../src/server/repositories/d1-admin-store";
import type { StoredImportPreview } from "../../src/server/repositories/admin-store";

interface CapturedStatement {
  sql: string;
  bindings: unknown[];
}

class FakeStatement {
  bindings: unknown[] = [];

  constructor(
    readonly db: FakeD1,
    readonly sql: string,
  ) {}

  bind(...bindings: unknown[]) {
    this.bindings = bindings;
    return this;
  }

  async first<T>() {
    this.db.firstCalls.push({ sql: this.sql, bindings: this.bindings });
    return (this.db.firstResults.shift() ?? null) as T | null;
  }

  async all<T>() {
    this.db.allCalls.push({ sql: this.sql, bindings: this.bindings });
    return { results: (this.db.allResults.shift() ?? []) as T[] } as D1Result<T>;
  }

  async run() {
    this.db.runCalls.push({ sql: this.sql, bindings: this.bindings });
    return { success: true, meta: {} } as D1Result<unknown>;
  }
}

class FakeD1 {
  firstResults: unknown[] = [];
  allResults: unknown[][] = [];
  firstCalls: CapturedStatement[] = [];
  allCalls: CapturedStatement[] = [];
  runCalls: CapturedStatement[] = [];
  batches: CapturedStatement[][] = [];

  prepare(sql: string) {
    return new FakeStatement(this, sql);
  }

  async batch(statements: FakeStatement[]) {
    this.batches.push(statements.map((statement) => ({ sql: statement.sql, bindings: statement.bindings })));
    return statements.map(() => ({ success: true, meta: {} } as D1Result<unknown>));
  }
}

function candidate(overrides: Partial<DrawCandidate> = {}): DrawCandidate {
  return {
    operatorId: "nla",
    gameId: "game-monday-special",
    gameSlug: "monday-special",
    sourceId: "source-sample",
    sourceEventId: "event-1",
    eventKey: "main",
    drawDate: "2026-10-19",
    drawTime: null,
    winningNumbers: [7, 18, 29, 44, 83],
    machineNumbers: null,
    orderStatus: "confirmed",
    sourcePublishedAt: null,
    acquiredAt: "2026-10-19T12:00:00Z",
    evidenceRef: null,
    dataStatus: "synthetic",
    ...overrides,
  };
}

describe("D1AdminStore", () => {
  it("maps source trust and overlap configuration", async () => {
    const db = new FakeD1();
    db.firstResults.push({
      id: "source-sample",
      operator_id: "nla",
      trust_status: "approved",
      overlap_rule: "disallowed",
    });
    const store = new D1AdminStore(db as unknown as D1Database);

    await expect(store.getSource("source-sample")).resolves.toEqual({
      id: "source-sample",
      operatorId: "nla",
      trustStatus: "approved",
      overlapRule: "disallowed",
    });
    expect(db.firstCalls[0].bindings).toEqual(["source-sample"]);
  });

  it("persists and restores preview rows without changing nullable machine data", async () => {
    const db = new FakeD1();
    const preview: StoredImportPreview = {
      id: "batch-1",
      sourceId: "source-sample",
      dataStatus: "synthetic",
      rows: [{ row: 2, candidate: candidate(), issues: [] }],
      validRows: 1,
      invalidRows: 0,
      createdAt: "2026-10-19T12:00:00Z",
    };
    const store = new D1AdminStore(db as unknown as D1Database);
    await store.savePreview(preview);

    expect(db.runCalls[0].sql.toLowerCase()).toContain("insert into import_batches");
    expect(String(db.runCalls[0].bindings.at(-1))).toContain('"machineNumbers":null');

    db.firstResults.push({
      id: "batch-1",
      source_id: "source-sample",
      data_status: "synthetic",
      valid_rows: 1,
      invalid_rows: 0,
      received_at: "2026-10-19T12:00:00Z",
      preview_payload: JSON.stringify(preview.rows),
    });
    const restored = await store.loadPreview("batch-1");
    expect(restored?.rows[0].candidate?.machineNumbers).toBeNull();
  });

  it("stages only supplied number rows and appends a created revision event", async () => {
    const db = new FakeD1();
    db.firstResults.push(null, { id: "draw-1" }, { next_revision: 1 });
    const ids = ["draw-1", "rev-1"];
    const store = new D1AdminStore(db as unknown as D1Database, { idFactory: () => ids.shift() ?? "extra-id" });

    const result = await store.stageRevision(candidate(), "batch-1");
    expect(result).toEqual({ drawId: "draw-1", revisionId: "rev-1" });

    const batch = db.batches.at(-1) ?? [];
    const numberInserts = batch.filter((statement) => statement.sql.toLowerCase().includes("insert into draw_numbers"));
    expect(numberInserts).toHaveLength(5);
    expect(numberInserts.every((statement) => statement.bindings[1] === "winning")).toBe(true);
    expect(batch.some((statement) => statement.sql.toLowerCase().includes("insert into revision_events"))).toBe(true);
  });

  it("links a promoted source observation to the pending revision in the same staging batch", async () => {
    const db = new FakeD1();
    db.firstResults.push(null, { id: "draw-1" }, { next_revision: 1 });
    const ids = ["draw-1", "rev-1"];
    const store = new D1AdminStore(db as unknown as D1Database, { idFactory: () => ids.shift() ?? "extra-id" });

    const result = await store.stageRevision(candidate({ dataStatus: "trusted" }), undefined, "obs-1");
    expect(result).toEqual({ drawId: "draw-1", revisionId: "rev-1" });

    const batch = db.batches.at(-1) ?? [];
    const promotionUpdate = batch.find((statement) => statement.sql.toLowerCase().includes("update source_observations"));
    expect(promotionUpdate?.sql.toLowerCase()).toContain("promoted_revision_id");
    expect(promotionUpdate?.sql.toLowerCase()).toContain("promoted_at");
    expect(promotionUpdate?.bindings).toEqual(["rev-1", "obs-1"]);
  });

  it("publishes a correction by superseding the current revision and publishing the incoming revision in one batch", async () => {
    const db = new FakeD1();
    const store = new D1AdminStore(db as unknown as D1Database);
    const result = await store.applyPublishDecision({
      revisionId: "rev-new",
      drawId: "draw-1",
      actor: "admin",
      reason: "verified correction",
      currentPublishedRevisionId: "rev-old",
    });

    expect(result).toEqual({
      revisionId: "rev-new",
      drawId: "draw-1",
      verificationState: "published",
      supersededRevisionId: "rev-old",
    });
    expect(db.batches).toHaveLength(1);
    const sql = db.batches[0].map((statement) => statement.sql.toLowerCase()).join("\n");
    expect(sql).toContain("verification_state = 'superseded'");
    expect(sql).toContain("verification_state = 'published'");
    expect(sql).toContain("insert into revision_events");
    expect(sql).toContain("update review_items");
  });

  it("rejects a pending revision and resolves its review in one batch", async () => {
    const db = new FakeD1();
    const store = new D1AdminStore(db as unknown as D1Database);
    const result = await store.applyRejectDecision({
      revisionId: "rev-new",
      drawId: "draw-1",
      actor: "admin",
      reason: "unverified source",
      currentPublishedRevisionId: "rev-old",
    });

    expect(result.verificationState).toBe("rejected");
    expect(db.batches).toHaveLength(1);
    const sql = db.batches[0].map((statement) => statement.sql.toLowerCase()).join("\n");
    expect(sql).toContain("verification_state = 'rejected'");
    expect(sql).toContain("update review_items");
  });
});
