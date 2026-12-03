import { describe, expect, it } from "vitest";
import type { PermissionDimension, PermissionStatus } from "../../src/shared/source-types";
import type { PermissionEvent, PermissionEventInput, SourcePermissionSummary, SourceStore } from "../../src/server/repositories/source-store";
import { SourcePermissionService } from "../../src/server/services/source-permission-service";

class PermissionStore implements Pick<SourceStore, "appendPermissionEvent" | "getLatestPermissions"> {
  events: PermissionEvent[] = [];

  async appendPermissionEvent(input: PermissionEventInput): Promise<PermissionEvent> {
    const event: PermissionEvent = {
      id: `event-${this.events.length + 1}`,
      sourceId: input.sourceId,
      dimension: input.dimension,
      status: input.status,
      evidenceRef: input.evidenceRef ?? null,
      reviewer: input.reviewer ?? null,
      notes: input.notes ?? null,
      createdAt: input.createdAt ?? new Date(2026, 9, 19, 12, this.events.length).toISOString(),
    };
    this.events.push(event);
    return event;
  }

  async getLatestPermissions(sourceId: string): Promise<SourcePermissionSummary> {
    const statuses: Record<PermissionDimension, PermissionStatus> = {
      retrieval: "unknown",
      persistence: "unknown",
      redistribution: "unknown",
      training: "unknown",
    };
    for (const event of this.events.filter((item) => item.sourceId === sourceId)) statuses[event.dimension] = event.status;
    return { sourceId, statuses };
  }
}

async function set(store: PermissionStore, dimension: PermissionDimension, status: PermissionStatus) {
  return store.appendPermissionEvent({ sourceId: "source-1", dimension, status, reviewer: "admin" });
}

describe("SourcePermissionService", () => {
  it("allows transient probes for unknown/requested retrieval but blocks denied retrieval", async () => {
    const store = new PermissionStore();
    const service = new SourcePermissionService(store as unknown as SourceStore);
    await expect(service.canProbe("source-1")).resolves.toMatchObject({ allowed: true, code: "PROBE_ALLOWED" });
    await set(store, "retrieval", "requested");
    await expect(service.canProbe("source-1")).resolves.toMatchObject({ allowed: true, code: "PROBE_ALLOWED" });
    await set(store, "retrieval", "denied");
    await expect(service.canProbe("source-1")).resolves.toMatchObject({ allowed: false, code: "RETRIEVAL_DENIED" });
  });

  it("requires retrieval and persistence grants for acquisition", async () => {
    const store = new PermissionStore();
    const service = new SourcePermissionService(store as unknown as SourceStore);
    await expect(service.canAcquire("source-1")).resolves.toMatchObject({ allowed: false, code: "RETRIEVAL_NOT_GRANTED" });
    await set(store, "retrieval", "granted");
    await expect(service.canAcquire("source-1")).resolves.toMatchObject({ allowed: false, code: "PERSISTENCE_NOT_GRANTED" });
    await set(store, "persistence", "granted");
    await expect(service.canAcquire("source-1")).resolves.toMatchObject({ allowed: true, code: "ACQUIRE_ALLOWED" });
  });

  it("uses the latest permission event so granted to denied blocks subsequent operations", async () => {
    const store = new PermissionStore();
    const service = new SourcePermissionService(store as unknown as SourceStore);
    await set(store, "retrieval", "granted");
    await set(store, "persistence", "granted");
    await expect(service.canAcquire("source-1")).resolves.toMatchObject({ allowed: true });
    await set(store, "persistence", "denied");
    await expect(service.canAcquire("source-1")).resolves.toMatchObject({ allowed: false, code: "PERSISTENCE_DENIED" });
    expect(store.events).toHaveLength(3);
  });

  it("requires redistribution in addition to acquisition permissions for promotion", async () => {
    const store = new PermissionStore();
    const service = new SourcePermissionService(store as unknown as SourceStore);
    await set(store, "retrieval", "granted");
    await set(store, "persistence", "granted");
    await expect(service.canPromote("source-1")).resolves.toMatchObject({ allowed: false, code: "REDISTRIBUTION_NOT_GRANTED" });
    await set(store, "redistribution", "granted");
    await expect(service.canPromote("source-1")).resolves.toMatchObject({ allowed: true, code: "PROMOTE_ALLOWED" });
  });

  it("requires training permission in addition to persistent acquisition permissions", async () => {
    const store = new PermissionStore();
    const service = new SourcePermissionService(store as unknown as SourceStore);
    await set(store, "retrieval", "granted");
    await set(store, "persistence", "granted");
    await expect(service.canTrain("source-1")).resolves.toMatchObject({ allowed: false, code: "TRAINING_NOT_GRANTED" });
    await set(store, "training", "granted");
    await expect(service.canTrain("source-1")).resolves.toMatchObject({ allowed: true, code: "TRAIN_ALLOWED" });
  });
});
