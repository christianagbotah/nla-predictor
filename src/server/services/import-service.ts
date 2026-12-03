import { GAME_RULES } from "../../domain/game-rules";
import { parseDrawCsv } from "../../domain/parse-draw-csv";
import { validateDrawCandidate } from "../../domain/validate-draw";
import type { DataStatus, DrawCandidate, ValidationIssue } from "../../shared/draw-types";
import type {
  AdminStore,
  ExistingPublishedDraw,
  ImportCommitRecord,
  StoredImportPreview,
} from "../repositories/admin-store";

export interface ImportServiceOptions {
  now?: () => Date;
  idFactory?: () => string;
}

function sameArray(left: number[] | null, right: number[] | null): boolean {
  if (left === null || right === null) return left === right;
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function agreesWithPublished(existing: ExistingPublishedDraw, candidate: DrawCandidate): boolean {
  return sameArray(existing.winningNumbers, candidate.winningNumbers)
    && sameArray(existing.machineNumbers, candidate.machineNumbers);
}

function issueKey(issue: ValidationIssue): string {
  return `${issue.code}:${issue.field}:${issue.message}`;
}

export class ImportService {
  private readonly now: () => Date;
  private readonly idFactory: () => string;

  constructor(
    private readonly store: AdminStore,
    options: ImportServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
  }

  async previewCsv(
    csvText: string,
    sourceId: string,
    dataStatus: DataStatus,
  ): Promise<StoredImportPreview> {
    const source = await this.store.getSource(sourceId);
    if (!source) throw new Error("Unknown import source.");
    if (source.trustStatus === "blocked") throw new Error("Blocked sources cannot be imported.");
    if (dataStatus === "trusted" && source.trustStatus !== "approved") {
      throw new Error("Trusted imports require an approved source.");
    }

    const createdAt = this.now().toISOString();
    const parsed = parseDrawCsv(csvText, {
      operatorId: source.operatorId,
      sourceId,
      acquiredAt: createdAt,
      dataStatus,
    });

    const rows = parsed.rows.map((row) => {
      if (!row.candidate) return row;
      const baseRules = GAME_RULES[row.candidate.gameSlug];
      if (!baseRules) return row;

      const sourceAwareRules = {
        ...baseRules,
        machineOverlapRule: source.overlapRule,
      };
      const existing = new Set(row.issues.map(issueKey));
      const extraIssues = validateDrawCandidate(row.candidate, sourceAwareRules)
        .map((issue) => ({ ...issue, row: row.row }))
        .filter((issue) => !existing.has(issueKey(issue)));
      return { ...row, issues: [...row.issues, ...extraIssues] };
    });

    const validRows = rows.filter((row) => row.issues.length === 0).length;
    const preview: StoredImportPreview = {
      id: this.idFactory(),
      sourceId,
      dataStatus,
      rows,
      validRows,
      invalidRows: rows.length - validRows,
      createdAt,
    };
    await this.store.savePreview(preview);
    return preview;
  }

  async commitPreview(previewId: string): Promise<ImportCommitRecord> {
    const preview = await this.store.loadPreview(previewId);
    if (!preview) throw new Error("Import preview not found or expired.");

    const result: ImportCommitRecord = {
      staged: 0,
      duplicates: 0,
      conflicts: 0,
      invalidSkipped: 0,
    };

    for (const row of preview.rows) {
      if (!row.candidate || row.issues.length > 0) {
        result.invalidSkipped += 1;
        continue;
      }

      const existing = await this.store.findPublished(row.candidate);
      const staged = await this.store.stageRevision(row.candidate, preview.id);
      result.staged += 1;

      if (!existing) continue;

      if (agreesWithPublished(existing, row.candidate)) {
        result.duplicates += 1;
        await this.store.createReviewItem({
          drawId: staged.drawId,
          incomingRevisionId: staged.revisionId,
          publishedRevisionId: existing.revisionId,
          kind: "duplicate",
          reason: "Incoming source record matches the currently published number sets and awaits source/revision review.",
        });
      } else {
        result.conflicts += 1;
        await this.store.createReviewItem({
          drawId: staged.drawId,
          incomingRevisionId: staged.revisionId,
          publishedRevisionId: existing.revisionId,
          kind: "conflict",
          reason: "Incoming source record disagrees with the currently published number sets and requires explicit reconciliation.",
        });
      }
    }

    await this.store.markBatchCommitted(preview.id, result);
    return result;
  }
}
