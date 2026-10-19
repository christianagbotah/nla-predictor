import type { DataStatus } from "../shared/draw-types";

export interface Env {
  DB: D1Database;
  EVIDENCE: R2Bucket;
  DATA_MODE: DataStatus;
  ADMIN_SESSION_SECRET?: string;
}
