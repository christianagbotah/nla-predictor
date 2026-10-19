import type {
  AdminReviewItem,
  AdminStore,
  ReviewDecisionResult,
  RevisionHistoryItem,
} from "../repositories/admin-store";

function requireActor(actor: string): string {
  const value = actor.trim();
  if (!value) throw new Error("A review actor is required.");
  return value;
}

export class ReviewService {
  constructor(private readonly store: AdminStore) {}

  async listReviews(): Promise<AdminReviewItem[]> {
    return this.store.listReviews();
  }

  async history(drawId: string): Promise<RevisionHistoryItem[]> {
    if (!drawId.trim()) throw new Error("A draw id is required.");
    return this.store.getDrawHistory(drawId);
  }

  async publishRevision(
    revisionId: string,
    actor: string,
    reason: string | null = null,
  ): Promise<ReviewDecisionResult> {
    const reviewer = requireActor(actor);
    const context = await this.store.getRevisionForDecision(revisionId);
    if (!context) throw new Error("Revision not found.");
    if (context.verificationState !== "pending") {
      throw new Error("Only a pending revision can be published.");
    }

    return this.store.applyPublishDecision({
      revisionId: context.revisionId,
      drawId: context.drawId,
      actor: reviewer,
      reason: reason?.trim() || null,
      currentPublishedRevisionId: context.currentPublishedRevisionId,
    });
  }

  async rejectRevision(
    revisionId: string,
    actor: string,
    reason: string,
  ): Promise<ReviewDecisionResult> {
    const reviewer = requireActor(actor);
    const rejectionReason = reason.trim();
    if (!rejectionReason) throw new Error("A rejection reason is required.");

    const context = await this.store.getRevisionForDecision(revisionId);
    if (!context) throw new Error("Revision not found.");
    if (context.verificationState !== "pending") {
      throw new Error("Only a pending revision can be rejected.");
    }

    return this.store.applyRejectDecision({
      revisionId: context.revisionId,
      drawId: context.drawId,
      actor: reviewer,
      reason: rejectionReason,
      currentPublishedRevisionId: context.currentPublishedRevisionId,
    });
  }
}
