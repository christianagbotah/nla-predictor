import { describe, expect, it } from "vitest";
import type { DrawCandidate } from "../../src/shared/draw-types";
import type {
  AdminStore,
  ReviewDecisionInput,
  RevisionDecisionContext,
  StagedRevisionRef,
} from "../../src/server/repositories/admin-store";
import { ReviewService } from "../../src/server/services/review-service";

class FakeReviewStore implements AdminStore {
  context: RevisionDecisionContext | null = {
    revisionId: "rev-incoming",
    drawId: "draw-1",
    verificationState: "pending",
    currentPublishedRevisionId: "rev-live",
  };
  publishedInput: ReviewDecisionInput | null = null;
  rejectedInput: ReviewDecisionInput | null = null;

  async getSource() { return null; }
  async savePreview() {}
  async loadPreview() { return null; }
  async findPublished() { return null; }
  async stageRevision(_candidate: DrawCandidate, _batchId?: string): Promise<StagedRevisionRef> { throw new Error("not used"); }
  async createReviewItem() {}
  async markBatchCommitted() {}
  async listReviews() { return [{
    id: "review-1",
    drawId: "draw-1",
    incomingRevisionId: "rev-incoming",
    publishedRevisionId: "rev-live",
    kind: "conflict",
    status: "open",
    reason: "numbers differ",
    createdAt: "2026-10-19T12:00:00Z",
  }]; }
  async getRevisionForDecision() { return this.context; }
  async applyPublishDecision(input: ReviewDecisionInput) {
    this.publishedInput = input;
    return {
      revisionId: input.revisionId,
      drawId: input.drawId,
      verificationState: "published" as const,
      supersededRevisionId: input.currentPublishedRevisionId,
    };
  }
  async applyRejectDecision(input: ReviewDecisionInput) {
    this.rejectedInput = input;
    return {
      revisionId: input.revisionId,
      drawId: input.drawId,
      verificationState: "rejected" as const,
    };
  }
  async getDrawHistory() { return [{
    revisionId: "rev-live",
    revisionNumber: 1,
    verificationState: "superseded",
    action: "superseded",
    actor: "admin",
    reason: "correction published",
    createdAt: "2026-10-19T12:00:00Z",
  }]; }
}

describe("ReviewService", () => {
  it("publishes only a pending revision and carries the current published revision into the atomic decision", async () => {
    const store = new FakeReviewStore();
    const service = new ReviewService(store);
    const result = await service.publishRevision("rev-incoming", "admin@example.test", "verified correction");

    expect(store.publishedInput).toEqual({
      revisionId: "rev-incoming",
      drawId: "draw-1",
      actor: "admin@example.test",
      reason: "verified correction",
      currentPublishedRevisionId: "rev-live",
    });
    expect(result).toMatchObject({
      verificationState: "published",
      supersededRevisionId: "rev-live",
    });
  });

  it("rejects a pending revision with an immutable reason", async () => {
    const store = new FakeReviewStore();
    const service = new ReviewService(store);
    const result = await service.rejectRevision("rev-incoming", "admin@example.test", "source could not be corroborated");

    expect(store.rejectedInput).toMatchObject({
      revisionId: "rev-incoming",
      drawId: "draw-1",
      actor: "admin@example.test",
      reason: "source could not be corroborated",
    });
    expect(result.verificationState).toBe("rejected");
  });

  it("refuses decisions for missing or non-pending revisions", async () => {
    const store = new FakeReviewStore();
    const service = new ReviewService(store);

    store.context = null;
    await expect(service.publishRevision("missing", "admin")).rejects.toThrow("not found");

    store.context = {
      revisionId: "rev-live",
      drawId: "draw-1",
      verificationState: "published",
      currentPublishedRevisionId: "rev-live",
    };
    await expect(service.rejectRevision("rev-live", "admin", "no")).rejects.toThrow("pending");
  });

  it("requires an actor and a rejection reason", async () => {
    const store = new FakeReviewStore();
    const service = new ReviewService(store);

    await expect(service.publishRevision("rev-incoming", " ")).rejects.toThrow("actor");
    await expect(service.rejectRevision("rev-incoming", "admin", " ")).rejects.toThrow("reason");
  });

  it("exposes open reviews and immutable draw history through the store", async () => {
    const service = new ReviewService(new FakeReviewStore());
    expect(await service.listReviews()).toHaveLength(1);
    expect(await service.history("draw-1")).toEqual([
      expect.objectContaining({ revisionId: "rev-live", action: "superseded" }),
    ]);
  });
});
