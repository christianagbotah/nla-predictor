import { Hono } from "hono";
import type { DataStatus } from "../../shared/draw-types";
import { createAdminSessionValue, verifyAdminSessionValue } from "../auth/admin-session";
import { createAdminSourceRoutes, type AdminSourceRouteOptions } from "./admin-sources";
import type { Env } from "../env";
import type { AdminStore } from "../repositories/admin-store";
import { ImportService } from "../services/import-service";
import { ReviewService } from "../services/review-service";

const COOKIE_NAME = "nla_admin_session";
const COOKIE_MAX_AGE_SECONDS = 8 * 60 * 60;

export type AdminStoreResolver = (env: Env) => AdminStore;

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(
    header.split(";").map((part) => {
      const [name, ...rest] = part.trim().split("=");
      return [name, rest.join("=")];
    }).filter(([name]) => Boolean(name)),
  );
}

function serializeSessionCookie(value: string, requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE_NAME}=${value}; Path=/api/admin; Max-Age=${COOKIE_MAX_AGE_SECONDS}; HttpOnly; SameSite=Strict${secure}`;
}

function serializeExpiredCookie(requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE_NAME}=; Path=/api/admin; Max-Age=0; HttpOnly; SameSite=Strict${secure}`;
}

async function jsonBody<T>(request: Request): Promise<T | null> {
  try {
    return await request.json() as T;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Request could not be completed.";
}

export function createAdminRoutes(resolveStore: AdminStoreResolver, sourceOptions?: AdminSourceRouteOptions) {
  const routes = new Hono<{ Bindings: Env }>();

  routes.post("/session", async (c) => {
    const body = await jsonBody<{ token?: unknown }>(c.req.raw);
    if (!body || typeof body.token !== "string") {
      return c.json({ error: { code: "INVALID_LOGIN", message: "A preview token is required." } }, 400);
    }
    if (!c.env.ADMIN_PREVIEW_TOKEN || !c.env.ADMIN_SESSION_SECRET) {
      return c.json({ error: { code: "ADMIN_NOT_CONFIGURED", message: "Admin access is not configured." } }, 503);
    }

    const session = await createAdminSessionValue(body.token, {
      previewToken: c.env.ADMIN_PREVIEW_TOKEN,
      sessionSecret: c.env.ADMIN_SESSION_SECRET,
    });
    if (!session) {
      return c.json({ error: { code: "INVALID_LOGIN", message: "Invalid admin credential." } }, 401);
    }

    c.header("Set-Cookie", serializeSessionCookie(session, c.req.url));
    return c.json({ data: { authenticated: true } });
  });

  routes.delete("/session", (c) => {
    c.header("Set-Cookie", serializeExpiredCookie(c.req.url));
    return c.json({ data: { authenticated: false } });
  });

  const protectedRoutes = new Hono<{ Bindings: Env }>();
  protectedRoutes.use("*", async (c, next) => {
    if (!c.env.ADMIN_SESSION_SECRET) {
      return c.json({ error: { code: "ADMIN_NOT_CONFIGURED", message: "Admin access is not configured." } }, 503);
    }
    const cookies = parseCookies(c.req.header("Cookie"));
    const session = cookies[COOKIE_NAME];
    if (!session || !(await verifyAdminSessionValue(session, c.env.ADMIN_SESSION_SECRET))) {
      return c.json({ error: { code: "UNAUTHORIZED", message: "Admin authentication is required." } }, 401);
    }
    await next();
  });

  protectedRoutes.post("/imports/preview", async (c) => {
    const body = await jsonBody<{
      sourceId?: unknown;
      dataStatus?: unknown;
      csvText?: unknown;
    }>(c.req.raw);
    if (
      !body
      || typeof body.sourceId !== "string"
      || typeof body.csvText !== "string"
      || (body.dataStatus !== "trusted" && body.dataStatus !== "synthetic")
    ) {
      return c.json({
        error: {
          code: "INVALID_IMPORT_REQUEST",
          message: "sourceId, csvText and dataStatus (trusted or synthetic) are required.",
        },
      }, 400);
    }

    try {
      const service = new ImportService(resolveStore(c.env));
      const preview = await service.previewCsv(body.csvText, body.sourceId, body.dataStatus as DataStatus);
      return c.json({ data: preview });
    } catch (error) {
      return c.json({ error: { code: "IMPORT_PREVIEW_FAILED", message: errorMessage(error) } }, 400);
    }
  });

  protectedRoutes.post("/imports/:id/commit", async (c) => {
    try {
      const service = new ImportService(resolveStore(c.env));
      const result = await service.commitPreview(c.req.param("id"));
      return c.json({ data: result });
    } catch (error) {
      return c.json({ error: { code: "IMPORT_COMMIT_FAILED", message: errorMessage(error) } }, 400);
    }
  });

  protectedRoutes.get("/reviews", async (c) => {
    const service = new ReviewService(resolveStore(c.env));
    return c.json({ data: await service.listReviews() });
  });

  protectedRoutes.post("/revisions/:id/publish", async (c) => {
    const body = await jsonBody<{ actor?: unknown; reason?: unknown }>(c.req.raw);
    if (!body || typeof body.actor !== "string" || (body.reason !== undefined && body.reason !== null && typeof body.reason !== "string")) {
      return c.json({ error: { code: "INVALID_REVIEW_DECISION", message: "actor is required and reason must be text when supplied." } }, 400);
    }
    try {
      const service = new ReviewService(resolveStore(c.env));
      const result = await service.publishRevision(
        c.req.param("id"),
        body.actor,
        typeof body.reason === "string" ? body.reason : null,
      );
      return c.json({ data: result });
    } catch (error) {
      return c.json({ error: { code: "PUBLISH_FAILED", message: errorMessage(error) } }, 400);
    }
  });

  protectedRoutes.post("/revisions/:id/reject", async (c) => {
    const body = await jsonBody<{ actor?: unknown; reason?: unknown }>(c.req.raw);
    if (!body || typeof body.actor !== "string" || typeof body.reason !== "string") {
      return c.json({ error: { code: "INVALID_REVIEW_DECISION", message: "actor and rejection reason are required." } }, 400);
    }
    try {
      const service = new ReviewService(resolveStore(c.env));
      const result = await service.rejectRevision(c.req.param("id"), body.actor, body.reason);
      return c.json({ data: result });
    } catch (error) {
      return c.json({ error: { code: "REJECT_FAILED", message: errorMessage(error) } }, 400);
    }
  });

  protectedRoutes.get("/draws/:id/history", async (c) => {
    try {
      const service = new ReviewService(resolveStore(c.env));
      return c.json({ data: await service.history(c.req.param("id")) });
    } catch (error) {
      return c.json({ error: { code: "HISTORY_FAILED", message: errorMessage(error) } }, 400);
    }
  });

  if (sourceOptions) protectedRoutes.route("/sources", createAdminSourceRoutes(sourceOptions));
  routes.route("/", protectedRoutes);
  return routes;
}
