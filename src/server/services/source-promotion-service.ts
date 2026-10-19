import { GAME_RULES } from "../../domain/game-rules";
import { validateDrawCandidate } from "../../domain/validate-draw";
import type { DrawCandidate } from "../../shared/draw-types";
import type { PromotionPreview } from "../../shared/source-types";
import type { AdminStore, ExistingPublishedDraw, SourceConfig } from "../repositories/admin-store";
import type { PromotionObservation, SourceStore } from "../repositories/source-store";
import type { GateDecision } from "./source-permission-service";

export interface PromotionPermissionGate {
  canPromote(sourceId: string): Promise<GateDecision>;
}

export interface PromotionStageResult {
  staged: number;
  duplicates: number;
  conflicts: number;
  validations: number;
  items: Array<{ observationId: string; drawId: string; revisionId: string; reviewKind: "validation" | "duplicate" | "conflict" }>;
}

export class SourcePromotionError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "SourcePromotionError";
  }
}

const RULES_BY_ID = new Map(Object.values(GAME_RULES).map((rules) => [rules.id, rules]));

function sameArray(left: number[] | null, right: number[] | null): boolean {
  if (left === null || right === null) return left === right;
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function agreesWithPublished(existing: ExistingPublishedDraw, candidate: DrawCandidate): boolean {
  return sameArray(existing.winningNumbers, candidate.winningNumbers)
    && sameArray(existing.machineNumbers, candidate.machineNumbers);
}

interface EvaluatedObservation {
  preview: PromotionPreview;
  candidate: DrawCandidate | null;
}

export class SourcePromotionService {
  constructor(
    private readonly sourceStore: SourceStore,
    private readonly adminStore: AdminStore,
    private readonly permissions: PromotionPermissionGate,
  ) {}

  async preview(sourceId: string): Promise<PromotionPreview[]> {
    const observations = await this.sourceStore.listPromotionObservations(sourceId);
    const source = await this.adminStore.getSource(sourceId);
    const gate = await this.permissions.canPromote(sourceId);
    return Promise.all(observations.map(async (observation) => (await this.evaluate(observation, source, gate)).preview));
  }

  async stage(observationIds: string[]): Promise<PromotionStageResult> {
    const uniqueIds = [...new Set(observationIds)];
    if (uniqueIds.length === 0) throw new SourcePromotionError("NO_OBSERVATIONS_SELECTED", "Select at least one observation to promote.");
    const observations = await this.sourceStore.getObservationsByIds(uniqueIds);
    if (observations.length !== uniqueIds.length) throw new SourcePromotionError("OBSERVATION_NOT_FOUND", "One or more source observations could not be found.");

    const sourceCache = new Map<string, SourceConfig | null>();
    const gateCache = new Map<string, GateDecision>();
    const evaluated: Array<{ observation: PromotionObservation; candidate: DrawCandidate }> = [];
    for (const observation of observations) {
      if (!sourceCache.has(observation.sourceId)) sourceCache.set(observation.sourceId, await this.adminStore.getSource(observation.sourceId));
      if (!gateCache.has(observation.sourceId)) gateCache.set(observation.sourceId, await this.permissions.canPromote(observation.sourceId));
      const result = await this.evaluate(observation, sourceCache.get(observation.sourceId) ?? null, gateCache.get(observation.sourceId)!);
      if (!result.preview.promotable || !result.candidate) {
        throw new SourcePromotionError("OBSERVATION_NOT_PROMOTABLE", `Observation ${observation.id} is not promotable: ${result.preview.blockers.join(", ")}.`);
      }
      evaluated.push({ observation, candidate: result.candidate });
    }

    const output: PromotionStageResult = { staged: 0, duplicates: 0, conflicts: 0, validations: 0, items: [] };
    for (const { observation, candidate } of evaluated) {
      const existing = await this.adminStore.findPublished(candidate);
      const staged = await this.adminStore.stageRevision(candidate, undefined, observation.id);
      output.staged += 1;
      let kind: "validation" | "duplicate" | "conflict";
      let reason: string;
      if (!existing) {
        kind = "validation";
        reason = "New trusted source observation has no current published revision and requires explicit publication review.";
        output.validations += 1;
      } else if (agreesWithPublished(existing, candidate)) {
        kind = "duplicate";
        reason = "Promoted source observation matches the currently published number sets and awaits source/revision review.";
        output.duplicates += 1;
      } else {
        kind = "conflict";
        reason = "Promoted source observation disagrees with the currently published number sets and requires explicit reconciliation.";
        output.conflicts += 1;
      }
      await this.adminStore.createReviewItem({
        drawId: staged.drawId,
        incomingRevisionId: staged.revisionId,
        publishedRevisionId: existing?.revisionId ?? null,
        kind,
        reason,
      });
      output.items.push({ observationId: observation.id, drawId: staged.drawId, revisionId: staged.revisionId, reviewKind: kind });
    }
    return output;
  }

  private async evaluate(observation: PromotionObservation, source: SourceConfig | null, gate: GateDecision): Promise<EvaluatedObservation> {
    const blockers: string[] = [];
    if (observation.normalizationState !== "resolved") blockers.push("OBSERVATION_NOT_RESOLVED");
    if (observation.hasNewerVersion) blockers.push("SUPERSEDED_OBSERVATION");
    if (observation.promotedRevisionId) blockers.push("ALREADY_PROMOTED");
    if (!source || source.trustStatus !== "approved") blockers.push("SOURCE_NOT_APPROVED");
    if (!gate.allowed) blockers.push(gate.code);

    const rules = observation.mappedGameId ? RULES_BY_ID.get(observation.mappedGameId) : undefined;
    if (!rules) blockers.push("UNSUPPORTED_GAME");
    if (!observation.observedDate) blockers.push("MISSING_DRAW_DATE");

    let candidate: DrawCandidate | null = null;
    if (source && rules && observation.observedDate) {
      candidate = {
        operatorId: source.operatorId,
        gameId: rules.id,
        gameSlug: rules.slug,
        sourceId: observation.sourceId,
        sourceEventId: observation.sourceEventId,
        eventKey: "main",
        drawDate: observation.observedDate,
        drawTime: null,
        winningNumbers: [...observation.winningNumbers],
        machineNumbers: observation.machineNumbers === null ? null : [...observation.machineNumbers],
        orderStatus: "unknown",
        sourcePublishedAt: null,
        acquiredAt: observation.firstSeenAt,
        evidenceRef: observation.evidenceRef,
        dataStatus: "trusted",
      };
      const issues = validateDrawCandidate(candidate, { ...rules, machineOverlapRule: source.overlapRule });
      blockers.push(...issues.map((issue) => `VALIDATION_FAILED:${issue.code}`));
    }

    const uniqueBlockers = [...new Set(blockers)];
    return {
      preview: {
        observationId: observation.id,
        sourceEventId: observation.sourceEventId,
        rawGameName: observation.rawGameName,
        normalizationState: observation.normalizationState,
        sourceId: observation.sourceId,
        gameId: observation.mappedGameId,
        drawDate: observation.observedDate,
        winningNumbers: [...observation.winningNumbers],
        machineNumbers: observation.machineNumbers === null ? null : [...observation.machineNumbers],
        promotable: uniqueBlockers.length === 0,
        blockers: uniqueBlockers,
      },
      candidate,
    };
  }
}
