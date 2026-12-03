import type { ParsedImportRow } from "../domain/parse-draw-csv";
import type { DataStatus } from "../shared/draw-types";
import type { PermissionDimension, PermissionStatus, PromotionPreview, SourceDetail, SourceHealthSummary, SourceMappingKind } from "../shared/source-types";
import type {
  AdminReviewItem,
  ImportCommitRecord,
  ReviewDecisionResult,
  RevisionHistoryItem,
} from "../server/repositories/admin-store";
import type { PermissionEvent, SourceMappingWriteResult } from "../server/repositories/source-store";
import type { PromotionStageResult } from "../server/services/source-promotion-service";
import type { SourceSyncResult } from "../server/services/source-sync-service";

export interface ImportPreviewResponse {
  id: string;
  sourceId: string;
  dataStatus: DataStatus;
  rows: ParsedImportRow[];
  validRows: number;
  invalidRows: number;
  createdAt: string;
}

export interface AdminApi {
  login(token: string): Promise<boolean>;
  logout(): Promise<void>;
  previewImport(input: {
    sourceId: string;
    dataStatus: DataStatus;
    csvText: string;
  }): Promise<ImportPreviewResponse>;
  commitImport(batchId: string): Promise<ImportCommitRecord>;
  listReviews(): Promise<AdminReviewItem[]>;
  publishRevision(revisionId: string, actor: string, reason: string): Promise<ReviewDecisionResult>;
  rejectRevision(revisionId: string, actor: string, reason: string): Promise<ReviewDecisionResult>;
  getHistory(drawId: string): Promise<RevisionHistoryItem[]>;
  listSources(): Promise<SourceHealthSummary[]>;
  getSource(id: string): Promise<SourceDetail>;
  probeSource(id: string): Promise<SourceSyncResult>;
  acquireSource(id: string, actor: string): Promise<SourceSyncResult>;
  appendPermission(id: string, input: { dimension: PermissionDimension; status: PermissionStatus; evidenceRef: string; reviewer: string; notes: string }): Promise<PermissionEvent>;
  updateSourceMapping(id: string, rawName: string, input: { mappingKind: SourceMappingKind; canonicalGameId: string | null; reason: string | null; active: boolean; actor: string }): Promise<SourceMappingWriteResult>;
  getPromotionPreview(id: string): Promise<PromotionPreview[]>;
  promoteObservations(id: string, observationIds: string[], actor: string): Promise<PromotionStageResult>;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json() as { data?: T; error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? `Request failed with ${response.status}.`);
  if (body.data === undefined) throw new Error("Response did not contain data.");
  return body.data;
}

export const defaultAdminApi: AdminApi = {
  async login(token) {
    const result = await request<{ authenticated: boolean }>("/api/admin/session", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    return result.authenticated;
  },

  async logout() {
    await request<{ authenticated: boolean }>("/api/admin/session", { method: "DELETE" });
  },

  async previewImport(input) {
    return request<ImportPreviewResponse>("/api/admin/imports/preview", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async commitImport(batchId) {
    return request<ImportCommitRecord>(`/api/admin/imports/${encodeURIComponent(batchId)}/commit`, {
      method: "POST",
    });
  },

  async listReviews() {
    return request<AdminReviewItem[]>("/api/admin/reviews");
  },

  async publishRevision(revisionId, actor, reason) {
    return request<ReviewDecisionResult>(`/api/admin/revisions/${encodeURIComponent(revisionId)}/publish`, {
      method: "POST",
      body: JSON.stringify({ actor, reason }),
    });
  },

  async rejectRevision(revisionId, actor, reason) {
    return request<ReviewDecisionResult>(`/api/admin/revisions/${encodeURIComponent(revisionId)}/reject`, {
      method: "POST",
      body: JSON.stringify({ actor, reason }),
    });
  },

  async getHistory(drawId) {
    return request<RevisionHistoryItem[]>(`/api/admin/draws/${encodeURIComponent(drawId)}/history`);
  },

  async listSources() {
    return request<SourceHealthSummary[]>("/api/admin/sources");
  },

  async getSource(id) {
    return request<SourceDetail>(`/api/admin/sources/${encodeURIComponent(id)}`);
  },

  async probeSource(id) {
    return request<SourceSyncResult>(`/api/admin/sources/${encodeURIComponent(id)}/probe`, { method: "POST" });
  },

  async acquireSource(id, actor) {
    return request<SourceSyncResult>(`/api/admin/sources/${encodeURIComponent(id)}/acquire`, { method: "POST", body: JSON.stringify({ actor }) });
  },

  async appendPermission(id, input) {
    return request<PermissionEvent>(`/api/admin/sources/${encodeURIComponent(id)}/permissions`, { method: "POST", body: JSON.stringify(input) });
  },

  async updateSourceMapping(id, rawName, input) {
    return request<SourceMappingWriteResult>(`/api/admin/sources/${encodeURIComponent(id)}/mappings/${encodeURIComponent(rawName)}`, { method: "PUT", body: JSON.stringify(input) });
  },

  async getPromotionPreview(id) {
    return request<PromotionPreview[]>(`/api/admin/sources/${encodeURIComponent(id)}/promotion-preview`);
  },

  async promoteObservations(id, observationIds, actor) {
    return request<PromotionStageResult>(`/api/admin/sources/${encodeURIComponent(id)}/promote`, { method: "POST", body: JSON.stringify({ observationIds, actor }) });
  },
};
