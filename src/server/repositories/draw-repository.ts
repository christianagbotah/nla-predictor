import type {
  DataStatus,
  DrawOrderStatus,
  VerificationState,
} from "../../shared/draw-types";

export interface SourceProvenance {
  id: string;
  name: string;
  baseUrl: string | null;
  evidenceRef: string | null;
  sourceEventId: string | null;
  sourcePublishedAt: string | null;
  acquiredAt: string;
}

export interface PublishedDraw {
  drawId: string;
  revisionId: string;
  revisionNumber: number;
  gameSlug: string;
  gameName: string;
  drawDate: string;
  drawTime: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
  orderStatus: DrawOrderStatus;
  dataStatus: DataStatus;
  verificationState: VerificationState;
  source: SourceProvenance;
  publishedAt: string | null;
}

export type NumberField = "winning" | "machine" | "either";

export interface DrawSearchFilters {
  gameSlug?: string;
  from?: string;
  to?: string;
  number?: number;
  numberField?: NumberField;
  page: number;
  pageSize: number;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DrawRepository {
  getLatestPublished(gameSlug?: string): Promise<PublishedDraw | null>;
  searchPublished(filters: DrawSearchFilters): Promise<Paged<PublishedDraw>>;
  getPublishedDetail(drawId: string): Promise<PublishedDraw | null>;
}
