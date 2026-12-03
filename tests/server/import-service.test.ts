import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { DrawCandidate } from "../../src/shared/draw-types";
import type {
  AdminStore,
  ExistingPublishedDraw,
  ImportReviewInput,
  ReviewDecisionInput,
  ReviewDecisionResult,
  SourceConfig,
  StoredImportPreview,
} from "../../src/server/repositories/admin-store";
import { ImportService } from "../../src/server/services/import-service";

function fixture(name: string): string {
  return readFileSync(resolve(`fixtures/import/${name}`), "utf8");
}

class FakeStore implements AdminStore {
  source: SourceConfig = {
    id: "source-sample",
    operatorId: "nla",
    trustStatus: "approved",
    overlapRule: "unknown",
  };
  preview: StoredImportPreview | null = null;
  published: ExistingPublishedDraw | null = null;
  staged: DrawCandidate[] = [];
  reviews: ImportReviewInput[] = [];
  committed: unknown[] = [];

  async getSource(sourceId: string) {
    return sourceId === this.source.id ? this.source : null;
  }
  async savePreview(preview: StoredImportPreview) {
    this.preview = preview;
  }
  async loadPreview(id: string) {
    return this.preview?.id === id ? this.preview : null;
  }
  async findPublished() {
    return this.published;
  }
  async stageRevision(candidate: DrawCandidate) {
    this.staged.push(candidate);
    return { drawId: this.published?.drawId ?? "draw-new", revisionId: `rev-${this.staged.length}` };
  }
  async createReviewItem(input: ImportReviewInput) {
    this.reviews.push(input);
  }
  async markBatchCommitted(_batchId: string, result: unknown) {
    this.committed.push(result);
  }
  async listReviews() { return []; }
  async getRevisionForDecision() { return null; }
  async applyPublishDecision(_input: ReviewDecisionInput): Promise<ReviewDecisionResult> { throw new Error("not used"); }
  async applyRejectDecision(_input: ReviewDecisionInput): Promise<ReviewDecisionResult> { throw new Error("not used"); }
  async getDrawHistory() { return []; }
}

function service(store: FakeStore) {
  return new ImportService(store, {
    now: () => new Date("2026-10-19T12:00:00Z"),
    idFactory: () => "batch-1",
  });
}

describe("ImportService", () => {
  it("previews and stages a new valid draw while preserving missing machines as null", async () => {
    const store = new FakeStore();
    const importer = service(store);
    const preview = await importer.previewCsv(fixture("valid-without-machines.csv"), store.source.id, "synthetic");

    expect(preview.validRows).toBe(1);
    expect(preview.invalidRows).toBe(0);
    expect(preview.rows[0].candidate?.machineNumbers).toBeNull();

    const result = await importer.commitPreview(preview.id);
    expect(result).toMatchObject({ staged: 1, duplicates: 0, conflicts: 0, invalidSkipped: 0 });
    expect(store.staged[0].machineNumbers).toBeNull();
    expect(store.reviews).toEqual([]);
  });

  it("flags an exact published match as a duplicate without overwriting the published revision", async () => {
    const store = new FakeStore();
    store.published = {
      drawId: "draw-live",
      revisionId: "rev-live",
      revisionNumber: 3,
      winningNumbers: [7, 18, 29, 44, 83],
      machineNumbers: null,
    };
    const importer = service(store);
    const before = structuredClone(store.published);
    const preview = await importer.previewCsv(fixture("valid-without-machines.csv"), store.source.id, "synthetic");
    const result = await importer.commitPreview(preview.id);

    expect(result.duplicates).toBe(1);
    expect(store.reviews[0]).toMatchObject({ kind: "duplicate", publishedRevisionId: "rev-live" });
    expect(store.published).toEqual(before);
  });

  it("creates a conflict review when an incoming source disagrees with the published draw", async () => {
    const store = new FakeStore();
    store.published = {
      drawId: "draw-live",
      revisionId: "rev-live",
      revisionNumber: 2,
      winningNumbers: [1, 2, 3, 4, 5],
      machineNumbers: [6, 7, 8, 9, 10],
    };
    const importer = service(store);
    const before = structuredClone(store.published);
    const preview = await importer.previewCsv(fixture("conflicting-source.csv"), store.source.id, "synthetic");
    const result = await importer.commitPreview(preview.id);

    expect(result.conflicts).toBe(1);
    expect(store.reviews[0]).toMatchObject({ kind: "conflict", publishedRevisionId: "rev-live" });
    expect(store.published).toEqual(before);
  });

  it("never stages rows that have validation issues", async () => {
    const store = new FakeStore();
    const importer = service(store);
    const preview = await importer.previewCsv(fixture("invalid-rows.csv"), store.source.id, "synthetic");
    const result = await importer.commitPreview(preview.id);

    expect(preview.invalidRows).toBe(3);
    expect(result.invalidSkipped).toBe(3);
    expect(store.staged).toEqual([]);
  });

  it("preserves an explicitly approved trusted batch status end to end", async () => {
    const store = new FakeStore();
    const importer = service(store);
    const csv = fixture("valid-without-machines.csv").replace(/synthetic/g, "trusted");
    const preview = await importer.previewCsv(csv, store.source.id, "trusted");
    await importer.commitPreview(preview.id);

    expect(preview.rows[0].candidate?.dataStatus).toBe("trusted");
    expect(store.staged[0].dataStatus).toBe("trusted");
  });

  it("rejects trusted import mode for a source that has not been approved", async () => {
    const store = new FakeStore();
    store.source = { ...store.source, trustStatus: "pending" };
    const importer = service(store);
    const csv = fixture("valid-without-machines.csv").replace(/synthetic/g, "trusted");

    await expect(importer.previewCsv(csv, store.source.id, "trusted")).rejects.toThrow("approved source");
  });
});
