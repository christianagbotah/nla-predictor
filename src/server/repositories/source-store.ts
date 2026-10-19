import type { PermissionDimension, PermissionStatus } from "../../shared/source-types";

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

export interface SourceStore {
  appendPermissionEvent(input: PermissionEventInput): Promise<PermissionEvent>;
  getLatestPermissions(sourceId: string): Promise<SourcePermissionSummary>;
}
