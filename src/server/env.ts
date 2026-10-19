import type { DataStatus } from "../shared/draw-types";

export interface Env {
  DB: D1Database;
  EVIDENCE: R2Bucket;
  DATA_MODE: DataStatus;
  ADMIN_PREVIEW_TOKEN?: string;
  ADMIN_SESSION_SECRET?: string;
  NLA_590_ENDPOINT?: string;
  SOURCE_FETCH_TIMEOUT_MS?: string;
}
