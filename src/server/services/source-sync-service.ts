import type { SourceConnector, SourceSyncMode, SourceSyncOutcome } from "../../shared/source-types";
import type {
  ObservationDiagnostic,
  ObservationWriteInput,
  SourceStore,
  SyncRunFinishInput,
} from "../repositories/source-store";
import type { SourceAdapter } from "../source-adapters/source-adapter";
import { SourceAdapterError } from "../source-adapters/nla-590-results-adapter";
import type { GateDecision } from "./source-permission-service";

export interface EvidenceStore {
  put(key: string, bytes: Uint8Array, mediaType: string | null): Promise<void>;
}

export class R2EvidenceStore implements EvidenceStore {
  constructor(private readonly bucket: R2Bucket) {}
  async put(key: string, bytes: Uint8Array, mediaType: string | null): Promise<void> {
    await this.bucket.put(key, bytes, mediaType ? { httpMetadata: { contentType: mediaType } } : undefined);
  }
}

export interface SourcePermissionGate {
  canProbe(sourceId: string): Promise<GateDecision>;
  canAcquire(sourceId: string): Promise<GateDecision>;
}

export interface SourceSyncServiceOptions {
  evidenceStore: EvidenceStore;
  adapterResolver: (connector: SourceConnector) => SourceAdapter;
  now?: () => Date;
}

export interface SourceSyncResult {
  runId: string;
  sourceId: string;
  mode: SourceSyncMode;
  outcome: SourceSyncOutcome;
  observedRows: number;
  resolvedRows: number;
  excludedRows: number;
  unresolvedRows: number;
  invalidRows: number;
  persistedRows: number;
  correctionCandidates: number;
  schemaFingerprint: string | null;
  schemaDrift: boolean;
}

export class SourceSyncError extends Error {
  constructor(readonly code: string, message: string, readonly httpStatus: number | null = null) {
    super(message);
    this.name = "SourceSyncError";
  }
}

function safeSourceRef(endpoint: string): string | null {
  try {
    const url = new URL(endpoint);
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digestBytes = new Uint8Array(bytes.byteLength);
  digestBytes.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", digestBytes.buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function observationHashInput(input: {
  sourceEventId: string | null;
  rawGameName: string;
  rawTimestamp: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
}): string {
  return JSON.stringify({
    sourceEventId: input.sourceEventId,
    rawGameName: input.rawGameName,
    rawTimestamp: input.rawTimestamp,
    winningNumbers: input.winningNumbers,
    machineNumbers: input.machineNumbers,
  });
}

function counts(observations: Array<{ normalizationState: string }>) {
  return {
    observedRows: observations.length,
    resolvedRows: observations.filter((item) => item.normalizationState === "resolved").length,
    excludedRows: observations.filter((item) => item.normalizationState === "excluded").length,
    unresolvedRows: observations.filter((item) => item.normalizationState === "unresolved").length,
    invalidRows: observations.filter((item) => item.normalizationState === "invalid").length,
  };
}

export class SourceSyncService {
  private readonly now: () => Date;

  constructor(
    private readonly store: SourceStore,
    private readonly permissions: SourcePermissionGate,
    private readonly options: SourceSyncServiceOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  probe(sourceId: string): Promise<SourceSyncResult> {
    return this.sync(sourceId, "probe");
  }

  acquire(sourceId: string): Promise<SourceSyncResult> {
    return this.sync(sourceId, "acquire");
  }

  private async sync(sourceId: string, mode: SourceSyncMode): Promise<SourceSyncResult> {
    const connector = await this.store.getConnector(sourceId);
    if (!connector) throw new SourceSyncError("CONNECTOR_NOT_FOUND", "No source connector is configured.");

    const startedAt = this.now().toISOString();
    const run = await this.store.beginSyncRun({ sourceId, connectorId: connector.id, mode, startedAt });
    const gate = mode === "probe" ? await this.permissions.canProbe(sourceId) : await this.permissions.canAcquire(sourceId);
    if (!gate.allowed) {
      await this.store.finishSyncRun(run.id, this.finishInput("blocked", null, null, gate.reason));
      throw new SourceSyncError(gate.code, gate.reason);
    }

    const adapter = this.options.adapterResolver(connector);
    try {
      const result = mode === "probe" ? await adapter.probe({}) : await adapter.acquire({});
      const previousFingerprint = await this.store.getLatestSchemaFingerprint(sourceId);
      const schemaDrift = previousFingerprint !== null && previousFingerprint !== result.schemaFingerprint;
      const driftDiagnostic: ObservationDiagnostic = {
        row: null,
        code: "SCHEMA_DRIFT",
        message: "Required source field types changed from the last retained acquisition.",
      };
      const normalized = schemaDrift
        ? result.observations.map((observation) => ({
            ...observation,
            normalizationState: "invalid" as const,
            diagnostics: [...observation.diagnostics, { ...driftDiagnostic, row: observation.row }],
          }))
        : result.observations;
      const summary = counts(normalized);
      const outcome: SourceSyncOutcome = schemaDrift || summary.invalidRows > 0 ? "partial" : "success";

      let persistedRows = 0;
      let correctionCandidates = 0;
      if (mode === "acquire") {
        const acquiredAt = this.now().toISOString();
        const rawBytes = new TextEncoder().encode(result.rawText);
        const snapshotHash = await sha256Hex(rawBytes);
        const evidenceKey = `source-evidence/${sourceId}/${snapshotHash}`;
        try {
          await this.options.evidenceStore.put(evidenceKey, rawBytes, result.mediaType);
        } catch {
          throw new SourceSyncError("EVIDENCE_WRITE_FAILED", "Source evidence could not be retained.");
        }
        const snapshot = await this.store.saveSnapshot({
          sourceId,
          syncRunId: run.id,
          contentHash: snapshotHash,
          mediaType: result.mediaType,
          acquiredAt,
          sourceRef: safeSourceRef(connector.endpointRef),
          evidenceRef: `r2:${evidenceKey}`,
        });

        for (const observation of normalized) {
          const contentHash = await sha256Hex(observationHashInput(observation));
          const write: ObservationWriteInput = {
            sourceId,
            syncRunId: run.id,
            snapshotId: snapshot.id,
            sourceEventId: observation.sourceEventId,
            rawGameName: observation.rawGameName,
            mappedGameId: observation.mappedGameId,
            rawTimestamp: observation.rawTimestamp,
            observedDate: observation.observedDate,
            winningNumbers: observation.winningNumbers,
            machineNumbers: observation.machineNumbers,
            normalizationState: observation.normalizationState,
            contentHash,
            schemaFingerprint: result.schemaFingerprint,
            diagnostics: observation.diagnostics,
            seenAt: acquiredAt,
          };
          const upsert = await this.store.upsertObservation(write);
          if (upsert.created) persistedRows += 1;
          if (upsert.correctionCandidate) correctionCandidates += 1;
        }
      }

      await this.store.finishSyncRun(run.id, {
        outcome,
        finishedAt: this.now().toISOString(),
        httpStatus: result.httpStatus,
        ...summary,
        schemaFingerprint: result.schemaFingerprint,
        errorSummary: schemaDrift ? driftDiagnostic.message : null,
      });
      return {
        runId: run.id,
        sourceId,
        mode,
        outcome,
        ...summary,
        persistedRows,
        correctionCandidates,
        schemaFingerprint: result.schemaFingerprint,
        schemaDrift,
      };
    } catch (error) {
      const typed = error instanceof SourceAdapterError || error instanceof SourceSyncError ? error : null;
      const message = typed?.message ?? "Source synchronization failed.";
      const httpStatus = typed?.httpStatus ?? null;
      const fingerprint = error instanceof SourceAdapterError ? error.schemaFingerprint : null;
      await this.store.finishSyncRun(run.id, this.finishInput("failure", httpStatus, fingerprint, message));
      throw typed ?? new SourceSyncError("SOURCE_SYNC_FAILED", message);
    }
  }

  private finishInput(
    outcome: SourceSyncOutcome,
    httpStatus: number | null,
    schemaFingerprint: string | null,
    errorSummary: string | null,
  ): SyncRunFinishInput {
    return {
      outcome,
      finishedAt: this.now().toISOString(),
      httpStatus,
      observedRows: 0,
      resolvedRows: 0,
      excludedRows: 0,
      unresolvedRows: 0,
      invalidRows: 0,
      schemaFingerprint,
      errorSummary,
    };
  }
}
