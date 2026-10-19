import { Hono } from "hono";
import type { Env } from "./env";
import { D1DrawRepository } from "./repositories/d1-draw-repository";
import type { DrawRepository } from "./repositories/draw-repository";
import { createPublicRoutes } from "./routes/public";

export interface AppOptions {
  repository?: DrawRepository;
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono<{ Bindings: Env }>();
  const resolveRepository = options.repository
    ? () => options.repository as DrawRepository
    : (env: Env) => new D1DrawRepository(env.DB);

  app.route("/api/v1", createPublicRoutes(resolveRepository));
  return app;
}
