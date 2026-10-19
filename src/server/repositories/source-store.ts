import type {
  ObservationNormalizationState,
  PermissionDimension,
  PermissionStatus,
  SourceAdminAction,
  SourceConnector,
  SourceDetail,
  SourceHealthSummary,
  SourceMappingKind,
  SourceSyncMode,
  SourceSyncOutcome,
  SourceSyncRun,
} from "../../shared/source-types";

export interface PermissionEventInput {
  sourceId: string;
  dimension: PermissionDimension;
  status: PermissionStatus;
  evidenceRef?: string | null;
  reviewer?: string | null;
  notes?: string | null;
  createdAt?: string;
}

export interface PermissionEvent {
  id: string;
  sourceId: string;
  dimension: PermissionDimension;
  status: PermissionStatus;
  evidenceRef: string | null;
  reviewer: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SourcePermissionSummary {
  sourceId: string;
  statuses: Record<PermissionDimension, PermissionStatus>;
}

export interface SyncRunStartInput {
  sourceId: string;
  connectorId: string | null;
  mode: SourceSyncMode;
  startedAt: string;
}

export interface SyncRunFinishInput {
  outcome: SourceSyncOutcome;
  finishedAt: string;
  httpStatus: number | null;
  observedRows: number;
  resolvedRows: number;
  excludedRows: number;
  unresolvedRows: number;
  invalidRows: number;
  schemaFingerprint: string | null;
  errorSummary: string | null;
}

export interface SnapshotWriteInput {
  sourceId: string;
  syncRunId: string;
  contentHash: string;
  mediaType: string | null;
  acquiredAt: string;
  sourceRef: string | null;
  evidenceRef: string | null;
}

export interface SnapshotWriteResult {
  id: string;
  evidenceRef: string | null;
}

export interface ObservationDiagnostic {
  row: number | null;
  code: string;
  message: string;
}

export interface ObservationWriteInput {
  sourceId: string;
  syncRunId: string;
  snapshotId: string | null;
  sourceEventId: string | null;
  rawGameName: string;
  mappedGameId: string | null;
  rawTimestamp: string | null;
  observedDate: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
  normalizationState: ObservationNormalizationState;
  contentHash: string;
  schemaFingerprint: string | null;
  diagnostics: ObservationDiagnostic[];
  seenAt: string;
}

export interface ObservationUpsertResult {
  observationId: string;
  created: boolean;
  correctionCandidate: boolean;
  previousObservationId?: string | null;
}


export interface PromotionObservation {
  id: string;
  sourceId: string;
  sourceEventId: string | null;
  rawGameName: string;
  mappedGameId: string | null;
  rawTimestamp: string | null;
  observedDate: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
  normalizationState: ObservationNormalizationState;
  evidenceRef: string | null;
  firstSeenAt: string;
  promotedRevisionId: string | null;
  hasNewerVersion: boolean;
}

export interface SourceAdminEventInput {
  sourceId: string;
  action: SourceAdminAction;
  actor: string;
  targetRef?: string | null;
  details?: Record<string, unknown> | null;
  createdAt?: string;
}

export interface SourceAdminEvent {
  id: string;
  sourceId: string;
  action: SourceAdminAction;
  actor: string;
  targetRef: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface SourceMappingWriteInput {
  sourceId: string;
  rawGameName: string;
  mappingKind: SourceMappingKind;
  canonicalGameId: string | null;
  reason: string | null;
  active: boolean;
}

export interface SourceMappingWriteResult extends SourceMappingWriteInput {
  id: string;
}

export interface SourceStore {
  listSourceHealth(): Promise<SourceHealthSummary[]>;
  getSourceDetail(sourceId: string): Promise<SourceDetail | null>;
  getPermissionHistory(sourceId: string): Promise<PermissionEvent[]>;
  updateGameMapping(input: SourceMappingWriteInput): Promise<SourceMappingWriteResult>;
  appendAdminEvent(input: SourceAdminEventInput): Promise<SourceAdminEvent>;
  appendPermissionEvent(input: PermissionEventInput): Promise<PermissionEvent>;
  getLatestPermissions(sourceId: string): Promise<SourcePermissionSummary>;
  getConnector(sourceId: string): Promise<SourceConnector | null>;
  beginSyncRun(input: SyncRunStartInput): Promise<SourceSyncRun>;
  finishSyncRun(id: string, input: SyncRunFinishInput): Promise<void>;
  getLatestSchemaFingerprint(sourceId: string): Promise<string | null>;
  saveSnapshot(input: SnapshotWriteInput): Promise<SnapshotWriteResult>;
  upsertObservation(input: ObservationWriteInput): Promise<ObservationUpsertResult>;
  listPromotionObservations(sourceId: string): Promise<PromotionObservation[]>;
  getObservationsByIds(ids: string[]): Promise<PromotionObservation[]>;
}
