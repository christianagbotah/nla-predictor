import { Hono } from "hono";
import type { PermissionDimension, PermissionStatus, SourceConnector, SourceMappingKind } from "../../shared/source-types";
import type { Env } from "../env";
import type { AdminStore } from "../repositories/admin-store";
import type { SourceStore } from "../repositories/source-store";
import type { SourceAdapter } from "../source-adapters/source-adapter";
import { SourcePermissionService } from "../services/source-permission-service";
import { SourcePromotionError, SourcePromotionService } from "../services/source-promotion-service";
import { SourceSyncError, SourceSyncService, type EvidenceStore } from "../services/source-sync-service";

export interface AdminSourceRouteOptions {
  resolveSourceStore(env: Env): SourceStore;
  resolveAdminStore(env: Env): AdminStore;
  resolveAdapter(connector: SourceConnector, env: Env): SourceAdapter;
  resolveEvidenceStore(env: Env): EvidenceStore;
}

const DIMENSIONS = new Set<PermissionDimension>(["retrieval", "persistence", "redistribution", "training"]);
const STATUSES = new Set<PermissionStatus>(["unknown", "requested", "granted", "denied"]);
const MAPPING_KINDS = new Set<SourceMappingKind>(["mapped", "excluded"]);

async function jsonBody<T>(request: Request): Promise<T | null> {
  try { return await request.json() as T; } catch { return null; }
}

function sourceError(error: unknown) {
  if (error instanceof SourceSyncError || error instanceof SourcePromotionError) {
    return { code: error.code, message: error.message };
  }
  return { code: "SOURCE_OPERATION_FAILED", message: "Source operation could not be completed." };
}

export function createAdminSourceRoutes(options: AdminSourceRouteOptions) {
  const routes = new Hono<{ Bindings: Env }>();

  routes.get("/", async (c) => c.json({ data: await options.resolveSourceStore(c.env).listSourceHealth() }));

  routes.get("/:id", async (c) => {
    const detail = await options.resolveSourceStore(c.env).getSourceDetail(c.req.param("id"));
    if (!detail) return c.json({ error: { code: "SOURCE_NOT_FOUND", message: "Source was not found." } }, 404);
    return c.json({ data: detail });
  });

  routes.post("/:id/probe", async (c) => {
    try {
      const store = options.resolveSourceStore(c.env);
      const service = new SourceSyncService(store, new SourcePermissionService(store), {
        adapterResolver: (connector) => options.resolveAdapter(connector, c.env),
        evidenceStore: options.resolveEvidenceStore(c.env),
      });
      return c.json({ data: await service.probe(c.req.param("id")) });
    } catch (error) {
      return c.json({ error: sourceError(error) }, 400);
    }
  });

  routes.post("/:id/acquire", async (c) => {
    const body = await jsonBody<{ actor?: unknown }>(c.req.raw);
    if (!body || typeof body.actor !== "string" || !body.actor.trim()) {
      return c.json({ error: { code: "ACTOR_REQUIRED", message: "An admin actor is required for persistent acquisition." } }, 400);
    }
    try {
      const store = options.resolveSourceStore(c.env);
      await store.appendAdminEvent({ sourceId: c.req.param("id"), action: "acquisition", actor: body.actor.trim(), details: { mode: "acquire" } });
      const service = new SourceSyncService(store, new SourcePermissionService(store), {
        adapterResolver: (connector) => options.resolveAdapter(connector, c.env),
        evidenceStore: options.resolveEvidenceStore(c.env),
      });
      return c.json({ data: await service.acquire(c.req.param("id")) });
    } catch (error) {
      return c.json({ error: sourceError(error) }, 400);
    }
  });

  routes.post("/:id/permissions", async (c) => {
    const body = await jsonBody<{ dimension?: unknown; status?: unknown; evidenceRef?: unknown; reviewer?: unknown; notes?: unknown }>(c.req.raw);
    if (!body || typeof body.dimension !== "string" || !DIMENSIONS.has(body.dimension as PermissionDimension)
      || typeof body.status !== "string" || !STATUSES.has(body.status as PermissionStatus)
      || (body.evidenceRef !== undefined && body.evidenceRef !== null && typeof body.evidenceRef !== "string")
      || (body.reviewer !== undefined && body.reviewer !== null && typeof body.reviewer !== "string")
      || (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string")) {
      return c.json({ error: { code: "INVALID_PERMISSION_EVENT", message: "A valid permission dimension and status are required." } }, 400);
    }
    const reviewer = typeof body.reviewer === "string" ? body.reviewer.trim() : "";
    const evidenceRef = typeof body.evidenceRef === "string" ? body.evidenceRef.trim() : "";
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";
    if (!reviewer || !evidenceRef || !notes) {
      return c.json({ error: { code: "PERMISSION_EVIDENCE_REQUIRED", message: "Permission decisions require reviewer, evidence reference and notes." } }, 400);
    }
    const event = await options.resolveSourceStore(c.env).appendPermissionEvent({
      sourceId: c.req.param("id"),
      dimension: body.dimension as PermissionDimension,
      status: body.status as PermissionStatus,
      evidenceRef, reviewer, notes,
    });
    return c.json({ data: event });
  });

  routes.put("/:id/mappings/:rawName", async (c) => {
    const body = await jsonBody<{ mappingKind?: unknown; canonicalGameId?: unknown; reason?: unknown; active?: unknown; actor?: unknown }>(c.req.raw);
    if (!body || typeof body.mappingKind !== "string" || !MAPPING_KINDS.has(body.mappingKind as SourceMappingKind)
      || (body.canonicalGameId !== undefined && body.canonicalGameId !== null && typeof body.canonicalGameId !== "string")
      || (body.reason !== undefined && body.reason !== null && typeof body.reason !== "string")
      || (body.active !== undefined && typeof body.active !== "boolean")
      || typeof body.actor !== "string" || !body.actor.trim()) {
      return c.json({ error: { code: "INVALID_SOURCE_MAPPING", message: "A valid mappingKind is required." } }, 400);
    }
    const mappingKind = body.mappingKind as SourceMappingKind;
    const canonicalGameId = typeof body.canonicalGameId === "string" ? body.canonicalGameId : null;
    if (mappingKind === "mapped" && !canonicalGameId) {
      return c.json({ error: { code: "INVALID_SOURCE_MAPPING", message: "Mapped games require canonicalGameId." } }, 400);
    }
    const store = options.resolveSourceStore(c.env);
    const rawGameName = decodeURIComponent(c.req.param("rawName"));
    const result = await store.updateGameMapping({
      sourceId: c.req.param("id"), rawGameName, mappingKind,
      canonicalGameId: mappingKind === "excluded" ? null : canonicalGameId,
      reason: typeof body.reason === "string" ? body.reason : null,
      active: body.active !== false,
    });
    await store.appendAdminEvent({
      sourceId: c.req.param("id"), action: "mapping_change", actor: body.actor.trim(), targetRef: rawGameName,
      details: { mappingKind, canonicalGameId: mappingKind === "excluded" ? null : canonicalGameId, active: body.active !== false },
    });
    return c.json({ data: result });
  });

  routes.get("/:id/promotion-preview", async (c) => {
    try {
      const sourceStore = options.resolveSourceStore(c.env);
      const service = new SourcePromotionService(sourceStore, options.resolveAdminStore(c.env), new SourcePermissionService(sourceStore));
      return c.json({ data: await service.preview(c.req.param("id")) });
    } catch (error) {
      return c.json({ error: sourceError(error) }, 400);
    }
  });

  routes.post("/:id/promote", async (c) => {
    const body = await jsonBody<{ observationIds?: unknown; actor?: unknown }>(c.req.raw);
    if (!body || !Array.isArray(body.observationIds) || !body.observationIds.every((value) => typeof value === "string")) {
      return c.json({ error: { code: "INVALID_PROMOTION_REQUEST", message: "observationIds must be a string array." } }, 400);
    }
    if (typeof body.actor !== "string" || !body.actor.trim()) {
      return c.json({ error: { code: "ACTOR_REQUIRED", message: "An admin actor is required for promotion staging." } }, 400);
    }
    try {
      const sourceStore = options.resolveSourceStore(c.env);
      await sourceStore.appendAdminEvent({
        sourceId: c.req.param("id"), action: "promotion", actor: body.actor.trim(),
        details: { observationCount: body.observationIds.length },
      });
      const selected = await sourceStore.getObservationsByIds(body.observationIds as string[]);
      if (selected.some((item) => item.sourceId !== c.req.param("id"))) {
        return c.json({ error: { code: "SOURCE_SCOPE_MISMATCH", message: "Selected observations must belong to the requested source." } }, 400);
      }
      const service = new SourcePromotionService(sourceStore, options.resolveAdminStore(c.env), new SourcePermissionService(sourceStore));
      return c.json({ data: await service.stage(body.observationIds as string[]) });
    } catch (error) {
      return c.json({ error: sourceError(error) }, 400);
    }
  });

  return routes;
}
