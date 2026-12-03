export type DataStatus = "trusted" | "synthetic";
export type VerificationState = "pending" | "published" | "rejected" | "superseded";
export type NumberKind = "winning" | "machine";
export type DrawOrderStatus = "confirmed" | "unknown";

export interface OrderedDrawNumber {
  position: 1 | 2 | 3 | 4 | 5;
  value: number;
}

export interface DrawRevisionRecord {
  id: string;
  drawId: string;
  sourceId: string;
  sourceEventId: string | null;
  revisionNumber: number;
  dataStatus: DataStatus;
  verificationState: VerificationState;
  orderStatus: DrawOrderStatus;
  drawTime: string | null;
  sourcePublishedAt: string | null;
  acquiredAt: string;
  evidenceRef: string | null;
  supersedesRevisionId: string | null;
}

export interface DrawCandidate {
  operatorId: string;
  gameId: string;
  gameSlug: string;
  sourceId: string;
  sourceEventId: string | null;
  eventKey: string;
  drawDate: string;
  drawTime: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
  orderStatus: DrawOrderStatus;
  sourcePublishedAt: string | null;
  acquiredAt: string;
  evidenceRef: string | null;
  dataStatus: DataStatus;
}

export interface ValidationIssue {
  code: string;
  field: string;
  message: string;
  row?: number;
}
