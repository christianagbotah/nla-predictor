import { describe, expect, it } from "vitest";
import type { SourceConnector, SourceSyncRun } from "../../src/shared/source-types";
import type { SourceStore, SyncRunFinishInput, SyncRunStartInput, SnapshotWriteInput, ObservationWriteInput, ObservationUpsertResult } from "../../src/server/repositories/source-store";
import type { AdapterResult, SourceAdapter } from "../../src/server/source-adapters/source-adapter";
import { SourceAdapterError } from "../../src/server/source-adapters/nla-590-results-adapter";
import { SourceSyncService, type EvidenceStore } from "../../src/server/services/source-sync-service";
import type { GateDecision } from "../../src/server/services/source-permission-service";

const connector: SourceConnector = {
  id: "connector-1", sourceId: "source-1", adapterKey: "nla-590-results", adapterVersion: "1",
  endpointRef: "https://example.test/gameplay.php", enabled: false,
};

function adapterResult(overrides: Partial<AdapterResult> = {}): AdapterResult {
  return {
    adapterKey: "nla-590-results",
    adapterVersion: "1",
    schemaFingerprint: "a".repeat(64),
    observations: [
      {
        row: 1, sourceEventId: "900001", rawGameName: "Monday Special", mappedGameId: "game-monday-special",
        rawTimestamp: "2026-10-19 20:00:00", observedDate: "2026-10-19", winningNumbers: [7, 18, 29, 44, 83],
        machineNumbers: null, normalizationState: "resolved", diagnostics: [],
      },
      {
        row: 2, sourceEventId: "900002", rawGameName: "Monday Noon Rush", mappedGameId: null,
        rawTimestamp: "2026-10-19 14:00:00", observedDate: "2026-10-19", winningNumbers: [12, 23, 34, 46, 57],
        machineNumbers: null, normalizationState: "excluded", diagnostics: [],
      },
    ],
    diagnostics: [],
    rawText: '{"draws":[]}',
    mediaType: "application/json",
    httpStatus: 200,
    ...overrides,
  };
}

class FakeAdapter implements SourceAdapter {
  adapterKey = "nla-590-results";
  adapterVersion = "1";
  probeCalls = 0;
  acquireCalls = 0;
  constructor(private readonly result: AdapterResult | Error) {}
  async probe(): Promise<AdapterResult> { this.probeCalls++; if (this.result instanceof Error) throw this.result; return this.result; }
  async acquire(): Promise<AdapterResult> { this.acquireCalls++; if (this.result instanceof Error) throw this.result; return this.result; }
}

class FakeEvidence implements EvidenceStore {
  puts: Array<{ key: string; bytes: Uint8Array; mediaType: string | null }> = [];
  async put(key: string, bytes: Uint8Array, mediaType: string | null): Promise<void> { this.puts.push({ key, bytes, mediaType }); }
}

class FakeSyncStore {
  connector: SourceConnector | null = connector;
  latestFingerprint: string | null = null;
  starts: SyncRunStartInput[] = [];
  finishes: Array<{ id: string; input: SyncRunFinishInput }> = [];
  snapshots: SnapshotWriteInput[] = [];
  observations: ObservationWriteInput[] = [];
  upsertResults: ObservationUpsertResult[] = [];

  async getConnector() { return this.connector; }
  async beginSyncRun(input: SyncRunStartInput): Promise<SourceSyncRun> {
    this.starts.push(input);
    return {
      id: `run-${this.starts.length}`, sourceId: input.sourceId, connectorId: input.connectorId, mode: input.mode,
      outcome: "running", startedAt: input.startedAt, finishedAt: null, httpStatus: null,
      observedRows: 0, resolvedRows: 0, excludedRows: 0, unresolvedRows: 0, invalidRows: 0,
      schemaFingerprint: null, errorSummary: null,
    };
  }
  async finishSyncRun(id: string, input: SyncRunFinishInput) { this.finishes.push({ id, input }); }
  async getLatestSchemaFingerprint() { return this.latestFingerprint; }
  async saveSnapshot(input: SnapshotWriteInput) { this.snapshots.push(input); return { id: `snapshot-${this.snapshots.length}`, evidenceRef: input.evidenceRef }; }
  async upsertObservation(input: ObservationWriteInput): Promise<ObservationUpsertResult> {
    this.observations.push(input);
    return this.upsertResults.shift() ?? { observationId: `obs-${this.observations.length}`, created: true, correctionCandidate: false };
  }
}

function gate(allowed: boolean, code = allowed ? "ALLOWED" : "BLOCKED"): GateDecision {
  return { allowed, code, reason: code };
}

function service(options: { result?: AdapterResult | Error; probe?: GateDecision; acquire?: GateDecision; store?: FakeSyncStore }) {
  const store = options.store ?? new FakeSyncStore();
  const adapter = new FakeAdapter(options.result ?? adapterResult());
  const evidence = new FakeEvidence();
  const permissions = {
    canProbe: async () => options.probe ?? gate(true, "PROBE_ALLOWED"),
    canAcquire: async () => options.acquire ?? gate(true, "ACQUIRE_ALLOWED"),
  };
  const sync = new SourceSyncService(store as unknown as SourceStore, permissions, {
    evidenceStore: evidence,
    adapterResolver: () => adapter,
    now: () => new Date("2026-10-19T19:00:00Z"),
  });
  return { sync, store, adapter, evidence };
}

describe("SourceSyncService", () => {
  it("records transient probe metadata without snapshots, observations or evidence bodies", async () => {
    const { sync, store, adapter, evidence } = service({});
    const result = await sync.probe("source-1");
    expect(result).toMatchObject({ mode: "probe", outcome: "success", observedRows: 2, schemaDrift: false });
    expect(adapter.probeCalls).toBe(1);
    expect(store.starts).toHaveLength(1);
    expect(store.finishes).toHaveLength(1);
    expect(store.snapshots).toHaveLength(0);
    expect(store.observations).toHaveLength(0);
    expect(evidence.puts).toHaveLength(0);
  });

  it("rejects persistent acquisition before fetching when permission gate is blocked", async () => {
    const { sync, store, adapter, evidence } = service({ acquire: gate(false, "PERSISTENCE_NOT_GRANTED") });
    await expect(sync.acquire("source-1")).rejects.toMatchObject({ code: "PERSISTENCE_NOT_GRANTED" });
    expect(adapter.acquireCalls).toBe(0);
    expect(store.snapshots).toHaveLength(0);
    expect(store.observations).toHaveLength(0);
    expect(evidence.puts).toHaveLength(0);
    expect(store.finishes.at(-1)?.input).toMatchObject({ outcome: "blocked" });
  });

  it("stores immutable evidence and all permitted quarantine observations including excluded rows", async () => {
    const { sync, store, evidence } = service({});
    const result = await sync.acquire("source-1");
    expect(result).toMatchObject({ mode: "acquire", outcome: "success", persistedRows: 2, correctionCandidates: 0 });
    expect(evidence.puts).toHaveLength(1);
    expect(evidence.puts[0].key).toMatch(/^source-evidence\/source-1\/[a-f0-9]{64}$/);
    expect(store.snapshots).toHaveLength(1);
    expect(store.snapshots[0].contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(store.observations).toHaveLength(2);
    expect(store.observations[1]).toMatchObject({ normalizationState: "excluded", machineNumbers: null });
  });

  it("persists valid and invalid rows together and marks the run partial", async () => {
    const mixed = adapterResult({
      observations: [
        adapterResult().observations[0],
        { ...adapterResult().observations[1], normalizationState: "invalid", diagnostics: [{ row: 2, code: "WINNING_COUNT", message: "Exactly five winning numbers are required." }] },
      ],
      diagnostics: [{ row: 2, code: "WINNING_COUNT", message: "Exactly five winning numbers are required." }],
    });
    const { sync, store } = service({ result: mixed });
    const result = await sync.acquire("source-1");
    expect(result.outcome).toBe("partial");
    expect(store.observations).toHaveLength(2);
    expect(store.finishes.at(-1)?.input).toMatchObject({ resolvedRows: 1, invalidRows: 1, outcome: "partial" });
  });

  it("blocks resolved normalization on schema drift while retaining the acquisition as quarantine evidence", async () => {
    const store = new FakeSyncStore();
    store.latestFingerprint = "b".repeat(64);
    const { sync } = service({ store });
    const result = await sync.acquire("source-1");
    expect(result.schemaDrift).toBe(true);
    expect(result.outcome).toBe("partial");
    expect(store.observations.every((item) => item.normalizationState === "invalid")).toBe(true);
    expect(store.observations[0].diagnostics).toContainEqual(expect.objectContaining({ code: "SCHEMA_DRIFT" }));
  });

  it("finishes failed transport runs with sanitized diagnostics and does not touch prior observations", async () => {
    const error = new SourceAdapterError("SOURCE_HTTP_ERROR", "Source returned HTTP 503.", 503);
    const { sync, store } = service({ result: error });
    await expect(sync.acquire("source-1")).rejects.toMatchObject({ code: "SOURCE_HTTP_ERROR" });
    expect(store.observations).toHaveLength(0);
    expect(store.snapshots).toHaveLength(0);
    expect(store.finishes.at(-1)?.input).toMatchObject({ outcome: "failure", httpStatus: 503, errorSummary: "Source returned HTTP 503." });
  });
});
