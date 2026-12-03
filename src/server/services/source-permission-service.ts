import type { PermissionDimension, PermissionStatus } from "../../shared/source-types";
import type { SourceStore } from "../repositories/source-store";

export interface GateDecision {
  allowed: boolean;
  code: string;
  reason: string;
}

function allowed(code: string, reason: string): GateDecision {
  return { allowed: true, code, reason };
}

function blocked(code: string, reason: string): GateDecision {
  return { allowed: false, code, reason };
}

function grantGate(
  dimension: PermissionDimension,
  status: PermissionStatus,
): GateDecision | null {
  if (status === "granted") return null;
  if (status === "denied") {
    return blocked(`${dimension.toUpperCase()}_DENIED`, `${dimension} permission is denied.`);
  }
  return blocked(`${dimension.toUpperCase()}_NOT_GRANTED`, `${dimension} permission must be granted.`);
}

export class SourcePermissionService {
  constructor(private readonly store: SourceStore) {}

  async canProbe(sourceId: string): Promise<GateDecision> {
    const { statuses } = await this.store.getLatestPermissions(sourceId);
    if (statuses.retrieval === "denied") {
      return blocked("RETRIEVAL_DENIED", "Retrieval permission is explicitly denied.");
    }
    return allowed("PROBE_ALLOWED", "Transient probe is allowed while retrieval is not denied.");
  }

  async canAcquire(sourceId: string): Promise<GateDecision> {
    const { statuses } = await this.store.getLatestPermissions(sourceId);
    return grantGate("retrieval", statuses.retrieval)
      ?? grantGate("persistence", statuses.persistence)
      ?? allowed("ACQUIRE_ALLOWED", "Retrieval and persistence permissions are granted.");
  }

  async canPromote(sourceId: string): Promise<GateDecision> {
    const { statuses } = await this.store.getLatestPermissions(sourceId);
    return grantGate("retrieval", statuses.retrieval)
      ?? grantGate("persistence", statuses.persistence)
      ?? grantGate("redistribution", statuses.redistribution)
      ?? allowed("PROMOTE_ALLOWED", "Retrieval, persistence and redistribution permissions are granted.");
  }

  async canTrain(sourceId: string): Promise<GateDecision> {
    const { statuses } = await this.store.getLatestPermissions(sourceId);
    return grantGate("retrieval", statuses.retrieval)
      ?? grantGate("persistence", statuses.persistence)
      ?? grantGate("training", statuses.training)
      ?? allowed("TRAIN_ALLOWED", "Retrieval, persistence and training permissions are granted.");
  }
}
