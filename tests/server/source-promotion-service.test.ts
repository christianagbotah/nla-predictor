import { describe, expect, it } from "vitest";
import type { DrawCandidate } from "../../src/shared/draw-types";
import type { PromotionObservation, SourceStore } from "../../src/server/repositories/source-store";
import type { AdminStore, ExistingPublishedDraw, ImportReviewInput, SourceConfig, StagedRevisionRef } from "../../src/server/repositories/admin-store";
import { SourcePromotionService } from "../../src/server/services/source-promotion-service";
import type { GateDecision } from "../../src/server/services/source-permission-service";

function observation(overrides: Partial<PromotionObservation> = {}): PromotionObservation {
  return {
    id: "obs-1", sourceId: "source-1", sourceEventId: "900001", rawGameName: "Monday Special",
    mappedGameId: "game-monday-special", rawTimestamp: "2026-10-19 20:00:00", observedDate: "2026-10-19",
    winningNumbers: [7,18,29,44,83], machineNumbers: null, normalizationState: "resolved",
    evidenceRef: "r2:source-evidence/source-1/hash", firstSeenAt: "2026-10-19T19:00:00Z",
    promotedRevisionId: null, hasNewerVersion: false,
    ...overrides,
  };
}

class PromotionSourceStore {
  observations: PromotionObservation[] = [observation()];
  async listPromotionObservations(sourceId: string) { return this.observations.filter((item) => item.sourceId === sourceId); }
  async getObservationsByIds(ids: string[]) { return this.observations.filter((item) => ids.includes(item.id)); }
}

class PromotionAdminStore {
  source: SourceConfig | null = { id: "source-1", operatorId: "nla", trustStatus: "approved", overlapRule: "unknown" };
  published: ExistingPublishedDraw | null = null;
  staged: DrawCandidate[] = [];
  reviews: ImportReviewInput[] = [];
  async getSource() { return this.source; }
  async findPublished() { return this.published; }
  async stageRevision(candidate: DrawCandidate, _batchId?: string, sourceObservationId?: string): Promise<StagedRevisionRef> {
    this.staged.push(candidate);
    expect(sourceObservationId).toBe("obs-1");
    return { drawId: "draw-1", revisionId: "rev-new" };
  }
  async createReviewItem(input: ImportReviewInput) { this.reviews.push(input); }
}

function permission(allowed: boolean, code = allowed ? "PROMOTE_ALLOWED" : "REDISTRIBUTION_NOT_GRANTED"): GateDecision {
  return { allowed, code, reason: code };
}

function setup(options: { obs?: PromotionObservation[]; source?: SourceConfig | null; gate?: GateDecision; published?: ExistingPublishedDraw | null } = {}) {
  const sourceStore = new PromotionSourceStore();
  if (options.obs) sourceStore.observations = options.obs;
  const adminStore = new PromotionAdminStore();
  if (options.source !== undefined) adminStore.source = options.source;
  if (options.published !== undefined) adminStore.published = options.published;
  const permissions = { canPromote: async () => options.gate ?? permission(true) };
  const service = new SourcePromotionService(
    sourceStore as unknown as SourceStore,
    adminStore as unknown as AdminStore,
    permissions,
  );
  return { service, sourceStore, adminStore };
}

describe("SourcePromotionService", () => {
  it("blocks unresolved, excluded and invalid observations from promotion", async () => {
    for (const state of ["unresolved", "excluded", "invalid"] as const) {
      const { service } = setup({ obs: [observation({ normalizationState: state })] });
      const preview = await service.preview("source-1");
      expect(preview[0].promotable).toBe(false);
      expect(preview[0].blockers).toContain("OBSERVATION_NOT_RESOLVED");
    }
  });

  it("blocks unsupported games, newer correction versions and already-promoted observations", async () => {
    const cases = [
      observation({ mappedGameId: "game-unsupported" }),
      observation({ hasNewerVersion: true }),
      observation({ promotedRevisionId: "rev-old" }),
    ];
    const { service } = setup({ obs: cases.map((item, index) => ({ ...item, id: `obs-${index}` })) });
    const preview = await service.preview("source-1");
    expect(preview[0].blockers).toContain("UNSUPPORTED_GAME");
    expect(preview[1].blockers).toContain("SUPERSEDED_OBSERVATION");
    expect(preview[2].blockers).toContain("ALREADY_PROMOTED");
  });

  it("requires an approved source and redistribution permission", async () => {
    const pending = setup({ source: { id: "source-1", operatorId: "nla", trustStatus: "pending", overlapRule: "unknown" } });
    expect((await pending.service.preview("source-1"))[0].blockers).toContain("SOURCE_NOT_APPROVED");
    const denied = setup({ gate: permission(false) });
    expect((await denied.service.preview("source-1"))[0].blockers).toContain("REDISTRIBUTION_NOT_GRANTED");
  });

  it("surfaces validator failures before staging", async () => {
    const { service, adminStore } = setup({ obs: [observation({ observedDate: "2026-10-20" })] });
    const preview = await service.preview("source-1");
    expect(preview[0].blockers.some((blocker) => blocker.startsWith("VALIDATION_FAILED:"))).toBe(true);
    await expect(service.stage(["obs-1"])).rejects.toMatchObject({ code: "OBSERVATION_NOT_PROMOTABLE" });
    expect(adminStore.staged).toHaveLength(0);
  });

  it("stages machine-null observations as trusted pending revisions without inventing machine data", async () => {
    const { service, adminStore } = setup();
    const result = await service.stage(["obs-1"]);
    expect(result).toMatchObject({ staged: 1, duplicates: 0, conflicts: 0, validations: 1 });
    expect(adminStore.staged[0]).toMatchObject({ machineNumbers: null, dataStatus: "trusted", orderStatus: "unknown", drawTime: null, sourcePublishedAt: null });
    expect(adminStore.reviews[0]).toMatchObject({ kind: "validation", publishedRevisionId: null });
  });

  it("creates duplicate review state when the current published numbers agree", async () => {
    const { service, adminStore } = setup({ published: { drawId: "draw-1", revisionId: "rev-old", revisionNumber: 1, winningNumbers: [7,18,29,44,83], machineNumbers: null } });
    const result = await service.stage(["obs-1"]);
    expect(result).toMatchObject({ staged: 1, duplicates: 1, conflicts: 0 });
    expect(adminStore.reviews[0]).toMatchObject({ kind: "duplicate", publishedRevisionId: "rev-old" });
  });

  it("creates conflict review state when a published number set disagrees", async () => {
    const { service, adminStore } = setup({ published: { drawId: "draw-1", revisionId: "rev-old", revisionNumber: 1, winningNumbers: [1,2,3,4,5], machineNumbers: null } });
    const result = await service.stage(["obs-1"]);
    expect(result).toMatchObject({ staged: 1, duplicates: 0, conflicts: 1 });
    expect(adminStore.reviews[0]).toMatchObject({ kind: "conflict", publishedRevisionId: "rev-old" });
  });
});
