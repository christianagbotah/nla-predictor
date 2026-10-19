import { describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import type { Env } from "../../src/server/env";
import type { AdminStore } from "../../src/server/repositories/admin-store";
import type { SourceStore } from "../../src/server/repositories/source-store";
import type { SourceAdapter } from "../../src/server/source-adapters/source-adapter";
import type { PermissionDimension, PermissionStatus } from "../../src/shared/source-types";
import type { EvidenceStore } from "../../src/server/services/source-sync-service";
import type { DrawRepository } from "../../src/server/repositories/draw-repository";

const env = {
  DATA_MODE: "synthetic",
  ADMIN_PREVIEW_TOKEN: "preview-token",
  ADMIN_SESSION_SECRET: "stage-two-session-secret-long-enough",
  DB: {} as D1Database,
  EVIDENCE: {} as R2Bucket,
} satisfies Env;

const publicRepository: DrawRepository = {
  async getLatestPublished() { return null; },
  async searchPublished(filters) { return { items: [], page: filters.page, pageSize: filters.pageSize, total: 0 }; },
  async getPublishedDetail() { return null; },
};

function health() {
  return {
    sourceId: "source-nla-590-candidate",
    sourceName: "NLA / 590Mobile results candidate",
    trustStatus: "pending" as const,
    connector: { id: "connector-1", sourceId: "source-nla-590-candidate", adapterKey: "nla-590-results", adapterVersion: "1", endpointRef: "https://example.test/results", enabled: false },
    permissions: { retrieval: "unknown" as const, persistence: "unknown" as const, redistribution: "unknown" as const, training: "unknown" as const },
    lastProbeAt: null,
    lastAcquisitionAt: null,
    coverageStart: null,
    coverageEnd: null,
    resolvedCount: 0,
    excludedCount: 0,
    unresolvedCount: 0,
    invalidCount: 0,
    correctionCandidateCount: 0,
    consecutiveFailures: 0,
    latestError: null,
    schemaFingerprint: null,
    schemaDrift: false,
    machineAvailability: "unknown" as const,
  };
}

class FakeSourceStore {
  appended: unknown[] = [];
  mappings: unknown[] = [];
  audits: unknown[] = [];
  permissions: Record<PermissionDimension, PermissionStatus> = health().permissions;
  syncRuns: Array<{ id: string; mode: "probe" | "acquire" }> = [];

  async listSourceHealth() { return [health()]; }
  async getSourceDetail() { return { ...health(), baseUrl: "https://example.test", mappings: [], recentSyncRuns: [], permissionHistory: [] }; }
  async getPermissionHistory() { return []; }
  async appendPermissionEvent(input: any) {
    this.appended.push(input);
    this.permissions = { ...this.permissions, [input.dimension]: input.status };
    return { id: "permission-new", createdAt: "2026-10-19T19:00:00Z", evidenceRef: null, reviewer: null, notes: null, ...input };
  }
  async getLatestPermissions(sourceId: string) { return { sourceId, statuses: this.permissions }; }
  async updateGameMapping(input: any) { this.mappings.push(input); return { id: "mapping-1", ...input }; }
  async appendAdminEvent(input: any) { this.audits.push(input); return { id: `audit-${this.audits.length}`, createdAt: "2026-10-19T19:00:00Z", targetRef: null, details: null, ...input }; }
  async getConnector() { return health().connector; }
  async beginSyncRun(input: any) {
    const run = { id: `run-${this.syncRuns.length + 1}`, connectorId: "connector-1", outcome: "running", finishedAt: null, httpStatus: null, observedRows: 0, resolvedRows: 0, excludedRows: 0, unresolvedRows: 0, invalidRows: 0, schemaFingerprint: null, errorSummary: null, ...input };
    this.syncRuns.push({ id: run.id, mode: input.mode });
    return run;
  }
  async finishSyncRun() {}
  async getLatestSchemaFingerprint() { return null; }
  async saveSnapshot() { return { id: "snapshot-1", evidenceRef: "r2:evidence" }; }
  async upsertObservation() { return { observationId: "obs-1", created: true, correctionCandidate: false }; }
  async listPromotionObservations() { return []; }
  async getObservationsByIds() { return []; }
}

const adminStore = {
  async getSource(sourceId: string) { return { id: sourceId, operatorId: "nla", trustStatus: "pending" as const, overlapRule: "unknown" as const }; },
  async savePreview() {}, async loadPreview() { return null; }, async findPublished() { return null; },
  async stageRevision() { return { drawId: "draw-1", revisionId: "rev-1" }; }, async createReviewItem() {}, async markBatchCommitted() {},
  async listReviews() { return []; }, async getRevisionForDecision() { return null; }, async applyPublishDecision() { throw new Error("unused"); },
  async applyRejectDecision() { throw new Error("unused"); }, async getDrawHistory() { return []; },
} as unknown as AdminStore;

const adapter: SourceAdapter = {
  adapterKey: "nla-590-results",
  adapterVersion: "1",
  async probe() {
    return { adapterKey: "nla-590-results", adapterVersion: "1", schemaFingerprint: "fingerprint", observations: [], diagnostics: [], rawText: "RAW-SECRET-BODY", mediaType: "application/json", httpStatus: 200 };
  },
  async acquire() { return this.probe({}); },
};

const evidenceStore: EvidenceStore = { async put() {} };

function appWith(store = new FakeSourceStore()) {
  return {
    store,
    app: createApp({
      repository: publicRepository,
      adminStore,
      sourceStore: store as unknown as SourceStore,
      sourceAdapterResolver: () => adapter,
      evidenceStore,
    }),
  };
}

async function login(app: ReturnType<typeof createApp>) {
  const response = await app.request("https://preview.test/api/admin/session", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: env.ADMIN_PREVIEW_TOKEN }),
  }, env);
  return (response.headers.get("set-cookie") ?? "").split(";")[0];
}

describe("admin source management API", () => {
  it("protects source routes behind the existing admin session", async () => {
    const { app } = appWith();
    expect((await app.request("https://preview.test/api/admin/sources", {}, env)).status).toBe(401);
  });

  it("lists source health and returns source detail without connector secrets or raw bodies", async () => {
    const { app } = appWith();
    const cookie = await login(app);
    const list = await app.request("https://preview.test/api/admin/sources", { headers: { cookie } }, env);
    const detail = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate", { headers: { cookie } }, env);
    const text = `${await list.text()} ${await detail.text()}`;
    expect(list.status).toBe(200);
    expect(detail.status).toBe(200);
    expect(text).toContain("source-nla-590-candidate");
    expect(text).not.toContain("RAW-SECRET-BODY");
    expect(text).not.toMatch(/authorization/i);
  });

  it("runs a transient probe but blocks acquisition until retrieval and persistence are granted", async () => {
    const { app } = appWith();
    const cookie = await login(app);
    const probe = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/probe", { method: "POST", headers: { cookie } }, env);
    const probeText = await probe.text();
    expect(probe.status).toBe(200);
    expect(probeText).toContain('"mode":"probe"');
    expect(probeText).not.toContain("RAW-SECRET-BODY");

    const acquire = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/acquire", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ actor: "admin" }) }, env);
    const acquireText = await acquire.text();
    expect(acquire.status).toBe(400);
    expect(acquireText).toContain("RETRIEVAL_NOT_GRANTED");
    expect(acquireText).not.toContain("RAW-SECRET-BODY");
  });

  it("rejects permission grants that omit reviewer evidence", async () => {
    const { app, store } = appWith();
    const cookie = await login(app);
    const response = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/permissions", {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ dimension: "retrieval", status: "granted" }),
    }, env);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("PERMISSION_EVIDENCE_REQUIRED");
    expect(store.appended).toHaveLength(0);
  });

  it("appends permission decisions and updates explicit game mappings with actor audit", async () => {
    const { app, store } = appWith();
    const cookie = await login(app);
    const permission = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/permissions", {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ dimension: "retrieval", status: "requested", reviewer: "admin", evidenceRef: "request:123", notes: "Awaiting written permission" }),
    }, env);
    expect(permission.status).toBe(200);
    expect(store.appended).toHaveLength(1);

    const mapping = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/mappings/Midweek", {
      method: "PUT", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ mappingKind: "mapped", canonicalGameId: "game-mid-week", reason: "explicit source mapping", active: true, actor: "admin" }),
    }, env);
    expect(mapping.status).toBe(200);
    expect(store.mappings).toEqual([expect.objectContaining({ rawGameName: "Midweek", canonicalGameId: "game-mid-week" })]);
    expect(store.audits).toContainEqual(expect.objectContaining({ action: "mapping_change", actor: "admin" }));
  });

  it("requires and audits an actor for persistent acquisition and promotion", async () => {
    const { app, store } = appWith();
    store.permissions = { retrieval: "granted", persistence: "granted", redistribution: "granted", training: "unknown" };
    const cookie = await login(app);

    const noActor = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/acquire", { method: "POST", headers: { cookie } }, env);
    expect(noActor.status).toBe(400);
    expect(await noActor.text()).toContain("ACTOR_REQUIRED");

    const acquired = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/acquire", {
      method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ actor: "admin" }),
    }, env);
    expect(acquired.status).toBe(200);
    expect(store.audits).toContainEqual(expect.objectContaining({ action: "acquisition", actor: "admin" }));

    const promote = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/promote", {
      method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ observationIds: [], actor: "admin" }),
    }, env);
    expect(promote.status).toBe(400);
    expect(await promote.text()).toContain("NO_OBSERVATIONS_SELECTED");
    expect(store.audits).toContainEqual(expect.objectContaining({ action: "promotion", actor: "admin" }));
  });

  it("exposes promotion preview and rejects empty promotion selection without publishing anything", async () => {
    const { app } = appWith();
    const cookie = await login(app);
    const preview = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/promotion-preview", { headers: { cookie } }, env);
    expect(preview.status).toBe(200);
    expect(await preview.json()).toEqual({ data: [] });

    const promote = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/promote", {
      method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ observationIds: [], actor: "admin" }),
    }, env);
    expect(promote.status).toBe(400);
    expect(await promote.text()).toContain("NO_OBSERVATIONS_SELECTED");
  });

  it("sanitizes unexpected source errors instead of echoing secrets", async () => {
    const { app, store } = appWith();
    store.getConnector = async () => { throw new Error("Authorization: Bearer SUPER-SECRET upstream body RAW-SECRET-BODY"); };
    const cookie = await login(app);
    const response = await app.request("https://preview.test/api/admin/sources/source-nla-590-candidate/probe", { method: "POST", headers: { cookie } }, env);
    const text = await response.text();
    expect(response.status).toBe(400);
    expect(text).toContain("SOURCE_OPERATION_FAILED");
    expect(text).not.toContain("SUPER-SECRET");
    expect(text).not.toContain("RAW-SECRET-BODY");
  });
});
