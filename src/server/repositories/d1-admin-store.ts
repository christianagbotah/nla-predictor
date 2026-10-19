import type { ParsedImportRow } from "../../domain/parse-draw-csv";
import type { DrawCandidate } from "../../shared/draw-types";
import type {
  AdminReviewItem,
  AdminStore,
  ExistingPublishedDraw,
  ImportCommitRecord,
  ImportReviewInput,
  ReviewDecisionInput,
  ReviewDecisionResult,
  RevisionDecisionContext,
  RevisionHistoryItem,
  SourceConfig,
  StagedRevisionRef,
  StoredImportPreview,
} from "./admin-store";

export interface D1AdminStoreOptions {
  idFactory?: () => string;
}

interface SourceRow {
  id: string;
  operator_id: string;
  trust_status: SourceConfig["trustStatus"];
  overlap_rule: SourceConfig["overlapRule"];
}

interface PreviewRow {
  id: string;
  source_id: string;
  data_status: StoredImportPreview["dataStatus"];
  valid_rows: number;
  invalid_rows: number;
  received_at: string;
  preview_payload: string | null;
}

interface DrawIdRow {
  id: string;
}

interface RevisionNumberRow {
  next_revision: number;
}

interface PublishedRevisionRow {
  draw_id: string;
  revision_id: string;
  revision_number: number;
}

interface DrawNumberRow {
  kind: "winning" | "machine";
  position: number;
  value: number;
}

interface ReviewRow {
  id: string;
  draw_id: string;
  incoming_revision_id: string;
  published_revision_id: string | null;
  kind: string;
  status: string;
  reason: string;
  created_at: string;
}

interface DecisionRow {
  revision_id: string;
  draw_id: string;
  verification_state: RevisionDecisionContext["verificationState"];
  current_published_revision_id: string | null;
}

interface HistoryRow {
  revision_id: string;
  revision_number: number;
  verification_state: string;
  action: string | null;
  actor: string | null;
  reason: string | null;
  created_at: string;
}

function parsePreviewPayload(payload: string | null): ParsedImportRow[] {
  if (!payload) return [];
  const parsed = JSON.parse(payload) as unknown;
  if (!Array.isArray(parsed)) throw new Error("Stored import preview payload is invalid.");
  return parsed as ParsedImportRow[];
}

export class D1AdminStore implements AdminStore {
  private readonly idFactory: () => string;

  constructor(
    private readonly db: D1Database,
    options: D1AdminStoreOptions = {},
  ) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
  }

  async getSource(sourceId: string): Promise<SourceConfig | null> {
    const row = await this.db
      .prepare(`
        SELECT id, operator_id, trust_status, overlap_rule
        FROM sources
        WHERE id = ?
        LIMIT 1
      `)
      .bind(sourceId)
      .first<SourceRow>();
    if (!row) return null;
    return {
      id: row.id,
      operatorId: row.operator_id,
      trustStatus: row.trust_status,
      overlapRule: row.overlap_rule,
    };
  }

  async savePreview(preview: StoredImportPreview): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO import_batches (
          id, source_id, data_status, status,
          total_rows, valid_rows, invalid_rows, conflict_rows,
          received_at, preview_payload
        ) VALUES (?, ?, ?, 'preview', ?, ?, ?, 0, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          source_id = excluded.source_id,
          data_status = excluded.data_status,
          status = 'preview',
          total_rows = excluded.total_rows,
          valid_rows = excluded.valid_rows,
          invalid_rows = excluded.invalid_rows,
          received_at = excluded.received_at,
          preview_payload = excluded.preview_payload
      `)
      .bind(
        preview.id,
        preview.sourceId,
        preview.dataStatus,
        preview.rows.length,
        preview.validRows,
        preview.invalidRows,
        preview.createdAt,
        JSON.stringify(preview.rows),
      )
      .run();
  }

  async loadPreview(id: string): Promise<StoredImportPreview | null> {
    const row = await this.db
      .prepare(`
        SELECT id, source_id, data_status, valid_rows, invalid_rows, received_at, preview_payload
        FROM import_batches
        WHERE id = ? AND status = 'preview'
        LIMIT 1
      `)
      .bind(id)
      .first<PreviewRow>();
    if (!row) return null;
    return {
      id: row.id,
      sourceId: row.source_id,
      dataStatus: row.data_status,
      rows: parsePreviewPayload(row.preview_payload),
      validRows: Number(row.valid_rows),
      invalidRows: Number(row.invalid_rows),
      createdAt: row.received_at,
    };
  }

  async findPublished(candidate: DrawCandidate): Promise<ExistingPublishedDraw | null> {
    const row = await this.db
      .prepare(`
        SELECT d.id AS draw_id, dr.id AS revision_id, dr.revision_number
        FROM draws d
        JOIN draw_revisions dr ON dr.draw_id = d.id
        WHERE d.game_id = ?
          AND d.draw_date = ?
          AND d.event_key = ?
          AND dr.verification_state = 'published'
        LIMIT 1
      `)
      .bind(candidate.gameId, candidate.drawDate, candidate.eventKey)
      .first<PublishedRevisionRow>();
    if (!row) return null;

    const numberResult = await this.db
      .prepare(`
        SELECT kind, position, value
        FROM draw_numbers
        WHERE revision_id = ?
        ORDER BY kind, position
      `)
      .bind(row.revision_id)
      .all<DrawNumberRow>();
    const numbers = numberResult.results ?? [];
    const winningNumbers = numbers
      .filter((number) => number.kind === "winning")
      .sort((left, right) => left.position - right.position)
      .map((number) => number.value);
    const machineValues = numbers
      .filter((number) => number.kind === "machine")
      .sort((left, right) => left.position - right.position)
      .map((number) => number.value);

    return {
      drawId: row.draw_id,
      revisionId: row.revision_id,
      revisionNumber: Number(row.revision_number),
      winningNumbers,
      machineNumbers: machineValues.length === 0 ? null : machineValues,
    };
  }

  async stageRevision(candidate: DrawCandidate, batchId?: string, sourceObservationId?: string): Promise<StagedRevisionRef> {
    let draw = await this.db
      .prepare(`
        SELECT id FROM draws
        WHERE game_id = ? AND draw_date = ? AND event_key = ?
        LIMIT 1
      `)
      .bind(candidate.gameId, candidate.drawDate, candidate.eventKey)
      .first<DrawIdRow>();

    if (!draw) {
      const proposedDrawId = this.idFactory();
      await this.db
        .prepare(`
          INSERT OR IGNORE INTO draws (id, game_id, draw_date, event_key)
          VALUES (?, ?, ?, ?)
        `)
        .bind(proposedDrawId, candidate.gameId, candidate.drawDate, candidate.eventKey)
        .run();
      draw = await this.db
        .prepare(`
          SELECT id FROM draws
          WHERE game_id = ? AND draw_date = ? AND event_key = ?
          LIMIT 1
        `)
        .bind(candidate.gameId, candidate.drawDate, candidate.eventKey)
        .first<DrawIdRow>();
      if (!draw) throw new Error("Could not create or resolve canonical draw.");
    }

    const next = await this.db
      .prepare(`
        SELECT COALESCE(MAX(revision_number), 0) + 1 AS next_revision
        FROM draw_revisions
        WHERE draw_id = ?
      `)
      .bind(draw.id)
      .first<RevisionNumberRow>();
    const revisionNumber = Number(next?.next_revision ?? 1);
    const revisionId = this.idFactory();

    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(`
          INSERT INTO draw_revisions (
            id, draw_id, source_id, source_event_id, revision_number,
            data_status, verification_state, order_status, draw_time,
            source_published_at, acquired_at, evidence_ref, import_batch_id
          ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
        `)
        .bind(
          revisionId,
          draw.id,
          candidate.sourceId,
          candidate.sourceEventId,
          revisionNumber,
          candidate.dataStatus,
          candidate.orderStatus,
          candidate.drawTime,
          candidate.sourcePublishedAt,
          candidate.acquiredAt,
          candidate.evidenceRef,
          batchId ?? null,
        ),
    ];

    candidate.winningNumbers.forEach((value, index) => {
      statements.push(
        this.db
          .prepare("INSERT INTO draw_numbers (revision_id, kind, position, value) VALUES (?, ?, ?, ?)")
          .bind(revisionId, "winning", index + 1, value),
      );
    });
    candidate.machineNumbers?.forEach((value, index) => {
      statements.push(
        this.db
          .prepare("INSERT INTO draw_numbers (revision_id, kind, position, value) VALUES (?, ?, ?, ?)")
          .bind(revisionId, "machine", index + 1, value),
      );
    });
    statements.push(
      this.db
        .prepare("INSERT INTO revision_events (revision_id, action, actor, reason) VALUES (?, 'created', ?, ?)")
        .bind(revisionId, sourceObservationId ? "source-promotion" : "import", batchId ? `Import batch ${batchId}` : sourceObservationId ? `Promoted source observation ${sourceObservationId}` : "Manual staging"),
    );
    if (sourceObservationId) {
      statements.push(
        this.db
          .prepare(`
            UPDATE source_observations
            SET promoted_revision_id = ?, promoted_at = CURRENT_TIMESTAMP
            WHERE id = ? AND promoted_revision_id IS NULL
          `)
          .bind(revisionId, sourceObservationId),
      );
    }

    await this.db.batch(statements);
    return { drawId: draw.id, revisionId };
  }

  async createReviewItem(input: ImportReviewInput): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO review_items (
          id, draw_id, incoming_revision_id, published_revision_id, kind, status, reason
        ) VALUES (?, ?, ?, ?, ?, 'open', ?)
      `)
      .bind(
        this.idFactory(),
        input.drawId,
        input.incomingRevisionId,
        input.publishedRevisionId,
        input.kind,
        input.reason,
      )
      .run();
  }

  async markBatchCommitted(batchId: string, result: ImportCommitRecord): Promise<void> {
    await this.db
      .prepare(`
        UPDATE import_batches
        SET status = 'committed',
            conflict_rows = ?,
            committed_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'preview'
      `)
      .bind(result.conflicts, batchId)
      .run();
  }

  async listReviews(): Promise<AdminReviewItem[]> {
    const result = await this.db
      .prepare(`
        SELECT id, draw_id, incoming_revision_id, published_revision_id,
               kind, status, reason, created_at
        FROM review_items
        WHERE status = 'open'
        ORDER BY created_at ASC
      `)
      .all<ReviewRow>();
    return (result.results ?? []).map((row) => ({
      id: row.id,
      drawId: row.draw_id,
      incomingRevisionId: row.incoming_revision_id,
      publishedRevisionId: row.published_revision_id,
      kind: row.kind,
      status: row.status,
      reason: row.reason,
      createdAt: row.created_at,
    }));
  }

  async getRevisionForDecision(revisionId: string): Promise<RevisionDecisionContext | null> {
    const row = await this.db
      .prepare(`
        SELECT
          dr.id AS revision_id,
          dr.draw_id,
          dr.verification_state,
          (
            SELECT published.id
            FROM draw_revisions published
            WHERE published.draw_id = dr.draw_id
              AND published.verification_state = 'published'
            LIMIT 1
          ) AS current_published_revision_id
        FROM draw_revisions dr
        WHERE dr.id = ?
        LIMIT 1
      `)
      .bind(revisionId)
      .first<DecisionRow>();
    if (!row) return null;
    return {
      revisionId: row.revision_id,
      drawId: row.draw_id,
      verificationState: row.verification_state,
      currentPublishedRevisionId: row.current_published_revision_id,
    };
  }

  async applyPublishDecision(input: ReviewDecisionInput): Promise<ReviewDecisionResult> {
    const statements: D1PreparedStatement[] = [];
    if (input.currentPublishedRevisionId && input.currentPublishedRevisionId !== input.revisionId) {
      statements.push(
        this.db
          .prepare(`
            UPDATE draw_revisions
            SET verification_state = 'superseded', reviewed_by = ?
            WHERE id = ? AND draw_id = ? AND verification_state = 'published'
          `)
          .bind(input.actor, input.currentPublishedRevisionId, input.drawId),
        this.db
          .prepare("INSERT INTO revision_events (revision_id, action, actor, reason) VALUES (?, 'superseded', ?, ?)")
          .bind(input.currentPublishedRevisionId, input.actor, input.reason ?? "Superseded by approved correction"),
      );
    }

    statements.push(
      this.db
        .prepare(`
          UPDATE draw_revisions
          SET verification_state = 'published',
              reviewed_by = ?,
              published_at = CURRENT_TIMESTAMP,
              supersedes_revision_id = ?
          WHERE id = ? AND draw_id = ? AND verification_state = 'pending'
        `)
        .bind(input.actor, input.currentPublishedRevisionId, input.revisionId, input.drawId),
      this.db
        .prepare("INSERT INTO revision_events (revision_id, action, actor, reason) VALUES (?, 'published', ?, ?)")
        .bind(input.revisionId, input.actor, input.reason),
      this.db
        .prepare(`
          UPDATE review_items
          SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP, resolved_by = ?
          WHERE incoming_revision_id = ? AND status = 'open'
        `)
        .bind(input.actor, input.revisionId),
    );

    await this.db.batch(statements);
    return {
      revisionId: input.revisionId,
      drawId: input.drawId,
      verificationState: "published",
      supersededRevisionId: input.currentPublishedRevisionId,
    };
  }

  async applyRejectDecision(input: ReviewDecisionInput): Promise<ReviewDecisionResult> {
    await this.db.batch([
      this.db
        .prepare(`
          UPDATE draw_revisions
          SET verification_state = 'rejected', reviewed_by = ?
          WHERE id = ? AND draw_id = ? AND verification_state = 'pending'
        `)
        .bind(input.actor, input.revisionId, input.drawId),
      this.db
        .prepare("INSERT INTO revision_events (revision_id, action, actor, reason) VALUES (?, 'rejected', ?, ?)")
        .bind(input.revisionId, input.actor, input.reason),
      this.db
        .prepare(`
          UPDATE review_items
          SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP, resolved_by = ?
          WHERE incoming_revision_id = ? AND status = 'open'
        `)
        .bind(input.actor, input.revisionId),
    ]);
    return {
      revisionId: input.revisionId,
      drawId: input.drawId,
      verificationState: "rejected",
    };
  }

  async getDrawHistory(drawId: string): Promise<RevisionHistoryItem[]> {
    const result = await this.db
      .prepare(`
        SELECT
          dr.id AS revision_id,
          dr.revision_number,
          dr.verification_state,
          re.action,
          re.actor,
          re.reason,
          COALESCE(re.created_at, dr.created_at) AS created_at
        FROM draw_revisions dr
        LEFT JOIN revision_events re ON re.revision_id = dr.id
        WHERE dr.draw_id = ?
        ORDER BY dr.revision_number DESC, re.created_at DESC
      `)
      .bind(drawId)
      .all<HistoryRow>();
    return (result.results ?? []).map((row) => ({
      revisionId: row.revision_id,
      revisionNumber: Number(row.revision_number),
      verificationState: row.verification_state,
      action: row.action,
      actor: row.actor,
      reason: row.reason,
      createdAt: row.created_at,
    }));
  }
}
