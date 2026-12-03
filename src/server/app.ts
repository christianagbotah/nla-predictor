import { Hono } from "hono";
import type { Env } from "./env";
import type { AdminStore } from "./repositories/admin-store";
import { D1AdminStore } from "./repositories/d1-admin-store";
import { D1DrawRepository } from "./repositories/d1-draw-repository";
import type { DrawRepository } from "./repositories/draw-repository";
import { createAdminRoutes } from "./routes/admin";
import { createPublicRoutes } from "./routes/public";

export interface AppOptions {
  repository?: DrawRepository;
  adminStore?: AdminStore;
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono<{ Bindings: Env }>();
  const resolveRepository = options.repository
    ? () => options.repository as DrawRepository
    : (env: Env) => new D1DrawRepository(env.DB);
  const resolveAdminStore = options.adminStore
    ? () => options.adminStore as AdminStore
    : (env: Env) => new D1AdminStore(env.DB);

  app.route("/api/v1", createPublicRoutes(resolveRepository));
  app.route("/api/admin", createAdminRoutes(resolveAdminStore));
  return app;
}
