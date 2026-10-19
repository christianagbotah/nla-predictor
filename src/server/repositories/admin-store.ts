import type { ParsedImportRow } from "../../domain/parse-draw-csv";
import type { DataStatus, DrawCandidate } from "../../shared/draw-types";
import type { MachineOverlapRule } from "../../domain/game-rules";

export type SourceTrustStatus = "pending" | "approved" | "blocked";

export interface SourceConfig {
  id: string;
  operatorId: string;
  trustStatus: SourceTrustStatus;
  overlapRule: MachineOverlapRule;
}

export interface StoredImportPreview {
  id: string;
  sourceId: string;
  dataStatus: DataStatus;
  rows: ParsedImportRow[];
  validRows: number;
  invalidRows: number;
  createdAt: string;
}

export interface ExistingPublishedDraw {
  drawId: string;
  revisionId: string;
  revisionNumber: number;
  winningNumbers: number[];
  machineNumbers: number[] | null;
}

export interface StagedRevisionRef {
  drawId: string;
  revisionId: string;
}

export type ImportReviewKind = "duplicate" | "conflict" | "validation" | "correction";

export interface ImportReviewInput {
  drawId: string;
  incomingRevisionId: string;
  publishedRevisionId: string | null;
  kind: ImportReviewKind;
  reason: string;
}

export interface ImportCommitRecord {
  staged: number;
  duplicates: number;
  conflicts: number;
  invalidSkipped: number;
}

export interface AdminReviewItem {
  id: string;
  drawId: string;
  incomingRevisionId: string;
  publishedRevisionId: string | null;
  kind: string;
  status: string;
  reason: string;
  createdAt: string;
}

export interface RevisionDecisionContext {
  revisionId: string;
  drawId: string;
  verificationState: "pending" | "published" | "rejected" | "superseded";
  currentPublishedRevisionId: string | null;
}

export interface ReviewDecisionInput {
  revisionId: string;
  drawId: string;
  actor: string;
  reason: string | null;
  currentPublishedRevisionId: string | null;
}

export interface ReviewDecisionResult {
  revisionId: string;
  drawId: string;
  verificationState: "published" | "rejected";
  supersededRevisionId?: string | null;
}

export interface RevisionHistoryItem {
  revisionId: string;
  revisionNumber: number;
  verificationState: string;
  action: string | null;
  actor: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminStore {
  getSource(sourceId: string): Promise<SourceConfig | null>;
  savePreview(preview: StoredImportPreview): Promise<void>;
  loadPreview(id: string): Promise<StoredImportPreview | null>;
  findPublished(candidate: DrawCandidate): Promise<ExistingPublishedDraw | null>;
  stageRevision(candidate: DrawCandidate, batchId?: string, sourceObservationId?: string): Promise<StagedRevisionRef>;
  createReviewItem(input: ImportReviewInput): Promise<void>;
  markBatchCommitted(batchId: string, result: ImportCommitRecord): Promise<void>;
  listReviews(): Promise<AdminReviewItem[]>;
  getRevisionForDecision(revisionId: string): Promise<RevisionDecisionContext | null>;
  applyPublishDecision(input: ReviewDecisionInput): Promise<ReviewDecisionResult>;
  applyRejectDecision(input: ReviewDecisionInput): Promise<ReviewDecisionResult>;
  getDrawHistory(drawId: string): Promise<RevisionHistoryItem[]>;
}
