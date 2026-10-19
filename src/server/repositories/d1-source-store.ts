import type {
  PermissionDimension,
  PermissionStatus,
  SourceConnector,
  SourceSyncRun,
} from "../../shared/source-types";
import type {
  ObservationUpsertResult,
  ObservationWriteInput,
  PermissionEvent,
  PermissionEventInput,
  SnapshotWriteInput,
  SnapshotWriteResult,
  SourcePermissionSummary,
  SourceStore,
  SyncRunFinishInput,
  SyncRunStartInput,
} from "./source-store";

export interface D1SourceStoreOptions {
  idFactory?: () => string;
}

interface PermissionRow {
  id: string;
  dimension: PermissionDimension;
  status: PermissionStatus;
  created_at: string;
}

interface ConnectorRow {
  id: string;
  source_id: string;
  adapter_key: string;
  adapter_version: string;
  endpoint_ref: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

interface FingerprintRow { schema_fingerprint: string }
interface IdRow { id: string }
interface SnapshotRow { id: string; evidence_ref: string | null }

const DEFAULT_STATUSES: Record<PermissionDimension, PermissionStatus> = {
  retrieval: "unknown",
  persistence: "unknown",
  redistribution: "unknown",
  training: "unknown",
};

export class D1SourceStore implements SourceStore {
  private readonly idFactory: () => string;

  constructor(
    private readonly db: D1Database,
    options: D1SourceStoreOptions = {},
  ) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
  }

  async appendPermissionEvent(input: PermissionEventInput): Promise<PermissionEvent> {
    const event: PermissionEvent = {
      id: this.idFactory(), sourceId: input.sourceId, dimension: input.dimension, status: input.status,
      evidenceRef: input.evidenceRef ?? null, reviewer: input.reviewer ?? null, notes: input.notes ?? null,
      createdAt: input.createdAt ?? new Date().toISOString(),
    };
    await this.db.prepare(`
      INSERT INTO source_permission_events (
        id, source_id, dimension, status, evidence_ref, reviewer, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(event.id, event.sourceId, event.dimension, event.status, event.evidenceRef, event.reviewer, event.notes, event.createdAt).run();
    return event;
  }

  async getLatestPermissions(sourceId: string): Promise<SourcePermissionSummary> {
    const result = await this.db.prepare(`
      SELECT id, dimension, status, created_at
      FROM source_permission_events
      WHERE source_id = ?
      ORDER BY created_at DESC, id DESC
    `).bind(sourceId).all<PermissionRow>();
    const statuses = { ...DEFAULT_STATUSES };
    const seen = new Set<PermissionDimension>();
    for (const row of result.results ?? []) {
      if (seen.has(row.dimension)) continue;
      statuses[row.dimension] = row.status;
      seen.add(row.dimension);
    }
    return { sourceId, statuses };
  }

  async getConnector(sourceId: string): Promise<SourceConnector | null> {
    const row = await this.db.prepare(`
      SELECT id, source_id, adapter_key, adapter_version, endpoint_ref, enabled, created_at, updated_at
      FROM source_connectors WHERE source_id = ? LIMIT 1
    `).bind(sourceId).first<ConnectorRow>();
    if (!row) return null;
    return {
      id: row.id, sourceId: row.source_id, adapterKey: row.adapter_key, adapterVersion: row.adapter_version,
      endpointRef: row.endpoint_ref, enabled: Boolean(row.enabled), createdAt: row.created_at, updatedAt: row.updated_at,
    };
  }

  async beginSyncRun(input: SyncRunStartInput): Promise<SourceSyncRun> {
    const id = this.idFactory();
    await this.db.prepare(`
      INSERT INTO source_sync_runs (id, source_id, connector_id, mode, outcome, started_at)
      VALUES (?, ?, ?, ?, 'running', ?)
    `).bind(id, input.sourceId, input.connectorId, input.mode, input.startedAt).run();
    return {
      id, sourceId: input.sourceId, connectorId: input.connectorId, mode: input.mode, outcome: "running",
      startedAt: input.startedAt, finishedAt: null, httpStatus: null,
      observedRows: 0, resolvedRows: 0, excludedRows: 0, unresolvedRows: 0, invalidRows: 0,
      schemaFingerprint: null, errorSummary: null,
    };
  }

  async finishSyncRun(id: string, input: SyncRunFinishInput): Promise<void> {
    await this.db.prepare(`
      UPDATE source_sync_runs
      SET outcome = ?, finished_at = ?, http_status = ?, observed_rows = ?, resolved_rows = ?,
          excluded_rows = ?, unresolved_rows = ?, invalid_rows = ?, schema_fingerprint = ?, error_summary = ?
      WHERE id = ?
    `).bind(
      input.outcome, input.finishedAt, input.httpStatus, input.observedRows, input.resolvedRows,
      input.excludedRows, input.unresolvedRows, input.invalidRows, input.schemaFingerprint, input.errorSummary, id,
    ).run();
  }

  async getLatestSchemaFingerprint(sourceId: string): Promise<string | null> {
    const row = await this.db.prepare(`
      SELECT schema_fingerprint
      FROM source_sync_runs
      WHERE source_id = ? AND mode = 'acquire' AND outcome IN ('success', 'partial')
        AND schema_fingerprint IS NOT NULL
      ORDER BY finished_at DESC, id DESC
      LIMIT 1
    `).bind(sourceId).first<FingerprintRow>();
    return row?.schema_fingerprint ?? null;
  }

  async saveSnapshot(input: SnapshotWriteInput): Promise<SnapshotWriteResult> {
    const existing = await this.db.prepare(`
      SELECT id, evidence_ref FROM source_snapshots
      WHERE source_id = ? AND content_hash = ? LIMIT 1
    `).bind(input.sourceId, input.contentHash).first<SnapshotRow>();
    if (existing) return { id: existing.id, evidenceRef: existing.evidence_ref };

    const id = this.idFactory();
    await this.db.prepare(`
      INSERT INTO source_snapshots (
        id, source_id, sync_run_id, content_hash, media_type, acquired_at, source_ref, evidence_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, input.sourceId, input.syncRunId, input.contentHash, input.mediaType,
      input.acquiredAt, input.sourceRef, input.evidenceRef,
    ).run();
    return { id, evidenceRef: input.evidenceRef };
  }

  async upsertObservation(input: ObservationWriteInput): Promise<ObservationUpsertResult> {
    const exact = await this.db.prepare(`
      SELECT id FROM source_observations
      WHERE source_id = ? AND content_hash = ?
        AND ((source_event_id = ?) OR (source_event_id IS NULL AND ? IS NULL))
      LIMIT 1
    `).bind(input.sourceId, input.contentHash, input.sourceEventId, input.sourceEventId).first<IdRow>();

    if (exact) {
      await this.db.prepare("UPDATE source_observations SET last_seen_at = ? WHERE id = ?")
        .bind(input.seenAt, exact.id).run();
      return { observationId: exact.id, created: false, correctionCandidate: false };
    }

    let previousObservationId: string | null = null;
    if (input.sourceEventId !== null) {
      const previous = await this.db.prepare(`
        SELECT id FROM source_observations
        WHERE source_id = ? AND source_event_id = ?
        ORDER BY first_seen_at DESC, id DESC
        LIMIT 1
      `).bind(input.sourceId, input.sourceEventId).first<IdRow>();
      previousObservationId = previous?.id ?? null;
    }

    const id = this.idFactory();
    await this.db.prepare(`
      INSERT INTO source_observations (
        id, source_id, sync_run_id, snapshot_id, source_event_id, raw_game_name, mapped_game_id,
        raw_timestamp, observed_date, winning_numbers_json, machine_numbers_json, normalization_state,
        content_hash, schema_fingerprint, diagnostics_json, previous_observation_id, first_seen_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, input.sourceId, input.syncRunId, input.snapshotId, input.sourceEventId, input.rawGameName, input.mappedGameId,
      input.rawTimestamp, input.observedDate, JSON.stringify(input.winningNumbers),
      input.machineNumbers === null ? null : JSON.stringify(input.machineNumbers), input.normalizationState,
      input.contentHash, input.schemaFingerprint, JSON.stringify(input.diagnostics), previousObservationId,
      input.seenAt, input.seenAt,
    ).run();

    return {
      observationId: id,
      created: true,
      correctionCandidate: previousObservationId !== null,
      ...(previousObservationId ? { previousObservationId } : {}),
    };
  }
}
