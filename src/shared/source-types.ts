export type PermissionDimension = "retrieval" | "persistence" | "redistribution" | "training";
export type PermissionStatus = "unknown" | "requested" | "granted" | "denied";
export type SourceSyncMode = "probe" | "acquire";
export type SourceSyncOutcome = "running" | "success" | "partial" | "failure" | "blocked";
export type ObservationNormalizationState = "resolved" | "excluded" | "unresolved" | "invalid";
export type SourceMappingKind = "mapped" | "excluded";
export type SourceAdminAction = "acquisition" | "mapping_change" | "promotion";

export interface SourceConnector {
  id: string;
  sourceId: string;
  adapterKey: string;
  adapterVersion: string;
  endpointRef: string;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SourceObservation {
  id: string;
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
  diagnostics: string[];
  previousObservationId: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface SourceSyncRun {
  id: string;
  sourceId: string;
  connectorId: string | null;
  mode: SourceSyncMode;
  outcome: SourceSyncOutcome;
  startedAt: string;
  finishedAt: string | null;
  httpStatus: number | null;
  observedRows: number;
  resolvedRows: number;
  excludedRows: number;
  unresolvedRows: number;
  invalidRows: number;
  schemaFingerprint: string | null;
  errorSummary: string | null;
}

export interface SourceHealthSummary {
  sourceId: string;
  sourceName: string;
  trustStatus: "pending" | "approved" | "blocked";
  connector: SourceConnector | null;
  permissions: Record<PermissionDimension, PermissionStatus>;
  lastProbeAt: string | null;
  lastAcquisitionAt: string | null;
  coverageStart: string | null;
  coverageEnd: string | null;
  resolvedCount: number;
  excludedCount: number;
  unresolvedCount: number;
  invalidCount: number;
  correctionCandidateCount: number;
  consecutiveFailures: number;
  latestError: string | null;
  schemaFingerprint: string | null;
  schemaDrift: boolean;
  machineAvailability: "supplied" | "not_supplied" | "unknown";
}

export interface SourceAdminAuditEvent {
  id: string;
  sourceId: string;
  action: SourceAdminAction;
  actor: string;
  targetRef: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface SourcePermissionHistoryItem {
  id: string;
  dimension: PermissionDimension;
  status: PermissionStatus;
  evidenceRef: string | null;
  reviewer: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SourceDetail extends SourceHealthSummary {
  baseUrl: string | null;
  permissionHistory: SourcePermissionHistoryItem[];
  mappings: Array<{
    id: string;
    rawGameName: string;
    mappingKind: SourceMappingKind;
    canonicalGameId: string | null;
    reason: string | null;
    active: boolean;
  }>;
  recentSyncRuns: SourceSyncRun[];
  recentAdminEvents: SourceAdminAuditEvent[];
}

export interface PromotionPreview {
  observationId: string;
  sourceEventId: string | null;
  rawGameName: string;
  normalizationState: ObservationNormalizationState;
  sourceId: string;
  gameId: string | null;
  drawDate: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
  promotable: boolean;
  blockers: string[];
}
