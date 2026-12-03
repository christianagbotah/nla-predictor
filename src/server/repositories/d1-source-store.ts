import type {
  PermissionDimension,
  PermissionStatus,
  SourceConnector,
  SourceDetail,
  SourceHealthSummary,
  SourceAdminAuditEvent,
  SourceSyncRun,
} from "../../shared/source-types";
import type {
  ObservationUpsertResult,
  PromotionObservation,
  ObservationWriteInput,
  PermissionEvent,
  PermissionEventInput,
  SnapshotWriteInput,
  SnapshotWriteResult,
  SourceAdminEvent,
  SourceAdminEventInput,
  SourcePermissionSummary,
  SourceStore,
  SourceMappingWriteInput,
  SourceMappingWriteResult,
  SyncRunFinishInput,
  SyncRunStartInput,
} from "./source-store";

export interface D1SourceStoreOptions {
  idFactory?: () => string;
}


interface SourceBaseRow {
  id: string; name: string; base_url: string | null; trust_status: SourceHealthSummary["trustStatus"];
  connector_id: string | null; adapter_key: string | null; adapter_version: string | null; endpoint_ref: string | null;
  enabled: number | null; connector_created_at: string | null; connector_updated_at: string | null;
}
interface PermissionHistoryRow {
  id: string; source_id: string; dimension: PermissionDimension; status: PermissionStatus; evidence_ref: string | null;
  reviewer: string | null; notes: string | null; created_at: string;
}
interface MappingRow {
  id: string; raw_game_name: string; mapping_kind: "mapped" | "excluded"; canonical_game_id: string | null; reason: string | null; active: number;
}
interface SyncRunRow {
  id: string; source_id: string; connector_id: string | null; mode: SourceSyncRun["mode"]; outcome: SourceSyncRun["outcome"];
  started_at: string; finished_at: string | null; http_status: number | null; observed_rows: number; resolved_rows: number;
  excluded_rows: number; unresolved_rows: number; invalid_rows: number; schema_fingerprint: string | null; error_summary: string | null;
}
interface ObservationSummaryRow {
  coverage_start: string | null; coverage_end: string | null; resolved_count: number; excluded_count: number; unresolved_count: number;
  invalid_count: number; correction_count: number; observation_count: number; machine_count: number;
}
interface AdminEventRow {
  id: string; source_id: string; action: SourceAdminAuditEvent["action"]; actor: string; target_ref: string | null; details_json: string | null; created_at: string;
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
interface PromotionObservationRow {
  id: string; source_id: string; source_event_id: string | null; raw_game_name: string; mapped_game_id: string | null;
  raw_timestamp: string | null; observed_date: string | null; winning_numbers_json: string; machine_numbers_json: string | null;
  normalization_state: PromotionObservation["normalizationState"]; evidence_ref: string | null; first_seen_at: string;
  promoted_revision_id: string | null; has_newer_version: number;
}

const DEFAULT_STATUSES: Record<PermissionDimension, PermissionStatus> = {
  retrieval: "unknown",
  persistence: "unknown",
  redistribution: "unknown",
  training: "unknown",
};


function parseNumberArray(value: string | null): number[] | null {
  if (value === null) return null;
  const parsed = JSON.parse(value) as unknown;
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "number")) {
    throw new Error("Stored source observation numbers are invalid.");
  }
  return parsed as number[];
}

function mapPromotionObservation(row: PromotionObservationRow): PromotionObservation {
  return {
    id: row.id, sourceId: row.source_id, sourceEventId: row.source_event_id, rawGameName: row.raw_game_name,
    mappedGameId: row.mapped_game_id, rawTimestamp: row.raw_timestamp, observedDate: row.observed_date,
    winningNumbers: parseNumberArray(row.winning_numbers_json) ?? [], machineNumbers: parseNumberArray(row.machine_numbers_json),
    normalizationState: row.normalization_state, evidenceRef: row.evidence_ref, firstSeenAt: row.first_seen_at,
    promotedRevisionId: row.promoted_revision_id, hasNewerVersion: Boolean(row.has_newer_version),
  };
}

export class D1SourceStore implements SourceStore {
  private readonly idFactory: () => string;

  constructor(
    private readonly db: D1Database,
    options: D1SourceStoreOptions = {},
  ) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
  }

  async listSourceHealth(): Promise<SourceHealthSummary[]> {
    const result = await this.db.prepare(`
      SELECT s.id
      FROM sources s
      WHERE s.source_type <> 'synthetic'
      ORDER BY s.name ASC
    `).all<{ id: string }>();
    const items: SourceHealthSummary[] = [];
    for (const row of result.results ?? []) {
      const detail = await this.getSourceDetail(row.id);
      if (detail) {
        const { baseUrl: _baseUrl, mappings: _mappings, recentSyncRuns: _runs, permissionHistory: _history, recentAdminEvents: _adminEvents, ...summary } = detail;
        items.push(summary);
      }
    }
    return items;
  }

  async getSourceDetail(sourceId: string): Promise<SourceDetail | null> {
    const source = await this.db.prepare(`
      SELECT s.id, s.name, s.base_url, s.trust_status,
             sc.id AS connector_id, sc.adapter_key, sc.adapter_version, sc.endpoint_ref, sc.enabled,
             sc.created_at AS connector_created_at, sc.updated_at AS connector_updated_at
      FROM sources s
      LEFT JOIN source_connectors sc ON sc.source_id = s.id
      WHERE s.id = ?
      LIMIT 1
    `).bind(sourceId).first<SourceBaseRow>();
    if (!source) return null;

    const permissions = await this.getLatestPermissions(sourceId);
    const permissionHistory = await this.getPermissionHistory(sourceId);
    const mappingResult = await this.db.prepare(`
      SELECT id, raw_game_name, mapping_kind, canonical_game_id, reason, active
      FROM source_game_mappings
      WHERE source_id = ?
      ORDER BY raw_game_name ASC
    `).bind(sourceId).all<MappingRow>();
    const syncResult = await this.db.prepare(`
      SELECT id, source_id, connector_id, mode, outcome, started_at, finished_at, http_status,
             observed_rows, resolved_rows, excluded_rows, unresolved_rows, invalid_rows, schema_fingerprint, error_summary
      FROM source_sync_runs
      WHERE source_id = ?
      ORDER BY started_at DESC, id DESC
      LIMIT 20
    `).bind(sourceId).all<SyncRunRow>();
    const auditResult = await this.db.prepare(`
      SELECT id, source_id, action, actor, target_ref, details_json, created_at
      FROM source_admin_events
      WHERE source_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 20
    `).bind(sourceId).all<AdminEventRow>();
    const summary = await this.db.prepare(`
      SELECT MIN(observed_date) AS coverage_start, MAX(observed_date) AS coverage_end,
             SUM(CASE WHEN normalization_state = 'resolved' THEN 1 ELSE 0 END) AS resolved_count,
             SUM(CASE WHEN normalization_state = 'excluded' THEN 1 ELSE 0 END) AS excluded_count,
             SUM(CASE WHEN normalization_state = 'unresolved' THEN 1 ELSE 0 END) AS unresolved_count,
             SUM(CASE WHEN normalization_state = 'invalid' THEN 1 ELSE 0 END) AS invalid_count,
             SUM(CASE WHEN previous_observation_id IS NOT NULL THEN 1 ELSE 0 END) AS correction_count,
             COUNT(*) AS observation_count,
             SUM(CASE WHEN machine_numbers_json IS NOT NULL THEN 1 ELSE 0 END) AS machine_count
      FROM source_observations
      WHERE source_id = ?
    `).bind(sourceId).first<ObservationSummaryRow>();

    const recentSyncRuns: SourceSyncRun[] = (syncResult.results ?? []).map((row) => ({
      id: row.id, sourceId: row.source_id, connectorId: row.connector_id, mode: row.mode, outcome: row.outcome,
      startedAt: row.started_at, finishedAt: row.finished_at, httpStatus: row.http_status,
      observedRows: Number(row.observed_rows), resolvedRows: Number(row.resolved_rows), excludedRows: Number(row.excluded_rows),
      unresolvedRows: Number(row.unresolved_rows), invalidRows: Number(row.invalid_rows), schemaFingerprint: row.schema_fingerprint, errorSummary: row.error_summary,
    }));
    const lastProbeAt = recentSyncRuns.find((run) => run.mode === 'probe' && (run.outcome === 'success' || run.outcome === 'partial'))?.finishedAt ?? null;
    const lastAcquisitionAt = recentSyncRuns.find((run) => run.mode === 'acquire' && (run.outcome === 'success' || run.outcome === 'partial'))?.finishedAt ?? null;
    let consecutiveFailures = 0;
    for (const run of recentSyncRuns) {
      if (run.outcome !== 'failure') break;
      consecutiveFailures += 1;
    }
    const observationCount = Number(summary?.observation_count ?? 0);
    const machineCount = Number(summary?.machine_count ?? 0);
    const connector: SourceConnector | null = source.connector_id && source.adapter_key && source.adapter_version && source.endpoint_ref
      ? { id: source.connector_id, sourceId: source.id, adapterKey: source.adapter_key, adapterVersion: source.adapter_version, endpointRef: source.endpoint_ref, enabled: Boolean(source.enabled), createdAt: source.connector_created_at ?? undefined, updatedAt: source.connector_updated_at ?? undefined }
      : null;

    return {
      sourceId: source.id, sourceName: source.name, trustStatus: source.trust_status, connector, permissions: permissions.statuses,
      lastProbeAt, lastAcquisitionAt, coverageStart: summary?.coverage_start ?? null, coverageEnd: summary?.coverage_end ?? null,
      resolvedCount: Number(summary?.resolved_count ?? 0), excludedCount: Number(summary?.excluded_count ?? 0),
      unresolvedCount: Number(summary?.unresolved_count ?? 0), invalidCount: Number(summary?.invalid_count ?? 0),
      correctionCandidateCount: Number(summary?.correction_count ?? 0), consecutiveFailures,
      latestError: recentSyncRuns.find((run) => run.errorSummary)?.errorSummary ?? null,
      schemaFingerprint: recentSyncRuns.find((run) => run.schemaFingerprint)?.schemaFingerprint ?? null,
      schemaDrift: recentSyncRuns.some((run) => run.errorSummary?.includes('Required source field types changed') ?? false),
      machineAvailability: observationCount === 0 ? 'unknown' : machineCount > 0 ? 'supplied' : 'not_supplied',
      baseUrl: source.base_url, permissionHistory,
      mappings: (mappingResult.results ?? []).map((row) => ({ id: row.id, rawGameName: row.raw_game_name, mappingKind: row.mapping_kind, canonicalGameId: row.canonical_game_id, reason: row.reason, active: Boolean(row.active) })),
      recentSyncRuns,
      recentAdminEvents: (auditResult.results ?? []).map((row) => ({
        id: row.id, sourceId: row.source_id, action: row.action, actor: row.actor, targetRef: row.target_ref,
        details: row.details_json ? JSON.parse(row.details_json) as Record<string, unknown> : null, createdAt: row.created_at,
      })),
    };
  }

  async getPermissionHistory(sourceId: string): Promise<PermissionEvent[]> {
    const result = await this.db.prepare(`
      SELECT id, source_id, dimension, status, evidence_ref, reviewer, notes, created_at
      FROM source_permission_events
      WHERE source_id = ?
      ORDER BY created_at DESC, id DESC
    `).bind(sourceId).all<PermissionHistoryRow>();
    return (result.results ?? []).map((row) => ({ id: row.id, sourceId: row.source_id, dimension: row.dimension, status: row.status, evidenceRef: row.evidence_ref, reviewer: row.reviewer, notes: row.notes, createdAt: row.created_at }));
  }

  async updateGameMapping(input: SourceMappingWriteInput): Promise<SourceMappingWriteResult> {
    const id = this.idFactory();
    await this.db.prepare(`
      INSERT INTO source_game_mappings (id, source_id, raw_game_name, mapping_kind, canonical_game_id, reason, active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(source_id, raw_game_name) DO UPDATE SET
        mapping_kind = excluded.mapping_kind, canonical_game_id = excluded.canonical_game_id, reason = excluded.reason,
        active = excluded.active, updated_at = CURRENT_TIMESTAMP
    `).bind(id, input.sourceId, input.rawGameName, input.mappingKind, input.canonicalGameId, input.reason, input.active ? 1 : 0).run();
    return { id, ...input };
  }

  async appendAdminEvent(input: SourceAdminEventInput): Promise<SourceAdminEvent> {
    const id = this.idFactory();
    const createdAt = input.createdAt ?? new Date().toISOString();
    const event: SourceAdminEvent = {
      id, sourceId: input.sourceId, action: input.action, actor: input.actor,
      targetRef: input.targetRef ?? null, details: input.details ?? null, createdAt,
    };
    await this.db.prepare(`
      INSERT INTO source_admin_events (id, source_id, action, actor, target_ref, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(id, input.sourceId, input.action, input.actor, event.targetRef, event.details ? JSON.stringify(event.details) : null, createdAt).run();
    return event;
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

  async listPromotionObservations(sourceId: string): Promise<PromotionObservation[]> {
    const result = await this.db.prepare(`
      SELECT so.id, so.source_id, so.source_event_id, so.raw_game_name, so.mapped_game_id, so.raw_timestamp,
             so.observed_date, so.winning_numbers_json, so.machine_numbers_json, so.normalization_state,
             ss.evidence_ref, so.first_seen_at, so.promoted_revision_id,
             EXISTS(SELECT 1 FROM source_observations newer WHERE newer.previous_observation_id = so.id) AS has_newer_version
      FROM source_observations so
      LEFT JOIN source_snapshots ss ON ss.id = so.snapshot_id
      WHERE so.source_id = ?
      ORDER BY so.first_seen_at DESC, so.id DESC
    `).bind(sourceId).all<PromotionObservationRow>();
    return (result.results ?? []).map(mapPromotionObservation);
  }

  async getObservationsByIds(ids: string[]): Promise<PromotionObservation[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => "?").join(", ");
    const result = await this.db.prepare(`
      SELECT so.id, so.source_id, so.source_event_id, so.raw_game_name, so.mapped_game_id, so.raw_timestamp,
             so.observed_date, so.winning_numbers_json, so.machine_numbers_json, so.normalization_state,
             ss.evidence_ref, so.first_seen_at, so.promoted_revision_id,
             EXISTS(SELECT 1 FROM source_observations newer WHERE newer.previous_observation_id = so.id) AS has_newer_version
      FROM source_observations so
      LEFT JOIN source_snapshots ss ON ss.id = so.snapshot_id
      WHERE so.id IN (${placeholders})
      ORDER BY so.first_seen_at DESC, so.id DESC
    `).bind(...ids).all<PromotionObservationRow>();
    return (result.results ?? []).map(mapPromotionObservation);
  }

}
