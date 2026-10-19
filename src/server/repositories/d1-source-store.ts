import type { PermissionDimension, PermissionStatus } from "../../shared/source-types";
import type {
  PermissionEvent,
  PermissionEventInput,
  SourcePermissionSummary,
  SourceStore,
} from "./source-store";

export interface D1SourceStoreOptions {
  idFactory?: () => string;
}

interface PermissionRow {
  id: string;
  dimension: PermissionDimension;
  status: PermissionStatus;
  created_at: string;
}

const DEFAULT_STATUSES: Record<PermissionDimension, PermissionStatus> = {
  retrieval: "unknown",
  persistence: "unknown",
  redistribution: "unknown",
  training: "unknown",
};

export class D1SourceStore implements SourceStore {
  private readonly idFactory: () => string;

  constructor(
    private readonly db: D1Database,
    options: D1SourceStoreOptions = {},
  ) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
  }

  async appendPermissionEvent(input: PermissionEventInput): Promise<PermissionEvent> {
    const event: PermissionEvent = {
      id: this.idFactory(),
      sourceId: input.sourceId,
      dimension: input.dimension,
      status: input.status,
      evidenceRef: input.evidenceRef ?? null,
      reviewer: input.reviewer ?? null,
      notes: input.notes ?? null,
      createdAt: input.createdAt ?? new Date().toISOString(),
    };

    await this.db
      .prepare(`
        INSERT INTO source_permission_events (
          id, source_id, dimension, status, evidence_ref, reviewer, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        event.id,
        event.sourceId,
        event.dimension,
        event.status,
        event.evidenceRef,
        event.reviewer,
        event.notes,
        event.createdAt,
      )
      .run();

    return event;
  }

  async getLatestPermissions(sourceId: string): Promise<SourcePermissionSummary> {
    const result = await this.db
      .prepare(`
        SELECT id, dimension, status, created_at
        FROM source_permission_events
        WHERE source_id = ?
        ORDER BY created_at DESC, id DESC
      `)
      .bind(sourceId)
      .all<PermissionRow>();

    const statuses = { ...DEFAULT_STATUSES };
    const seen = new Set<PermissionDimension>();
    for (const row of result.results ?? []) {
      if (seen.has(row.dimension)) continue;
      statuses[row.dimension] = row.status;
      seen.add(row.dimension);
    }
    return { sourceId, statuses };
  }
}
