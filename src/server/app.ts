import { Hono } from "hono";
import type { Env } from "./env";
import type { AdminStore } from "./repositories/admin-store";
import { D1SourceStore } from "./repositories/d1-source-store";
import type { SourceStore } from "./repositories/source-store";
import { D1AdminStore } from "./repositories/d1-admin-store";
import { D1DrawRepository } from "./repositories/d1-draw-repository";
import type { DrawRepository } from "./repositories/draw-repository";
import { createAdminRoutes } from "./routes/admin";
import { createPublicRoutes } from "./routes/public";
import type { SourceAdapter } from "./source-adapters/source-adapter";
import { Nla590ResultsAdapter } from "./source-adapters/nla-590-results-adapter";
import { R2EvidenceStore, type EvidenceStore } from "./services/source-sync-service";
import type { SourceConnector } from "../shared/source-types";

export interface AppOptions {
  repository?: DrawRepository;
  adminStore?: AdminStore;
  sourceStore?: SourceStore;
  sourceAdapterResolver?: (connector: SourceConnector) => SourceAdapter;
  evidenceStore?: EvidenceStore;
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono<{ Bindings: Env }>();
  const resolveRepository = options.repository
    ? () => options.repository as DrawRepository
    : (env: Env) => new D1DrawRepository(env.DB);
  const resolveAdminStore = options.adminStore
    ? () => options.adminStore as AdminStore
    : (env: Env) => new D1AdminStore(env.DB);
  const resolveSourceStore = options.sourceStore
    ? () => options.sourceStore as SourceStore
    : (env: Env) => new D1SourceStore(env.DB);
  const resolveAdapter = options.sourceAdapterResolver
    ? (connector: SourceConnector, _env: Env) => options.sourceAdapterResolver!(connector)
    : (connector: SourceConnector, env: Env): SourceAdapter => {
        if (connector.adapterKey !== "nla-590-results") throw new Error("Unsupported source adapter.");
        const fixtureJson = env.SOURCE_E2E_FIXTURE_JSON;
        if (fixtureJson) {
          const fixtureFetcher: typeof fetch = async () => new Response(fixtureJson, {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
          return new Nla590ResultsAdapter({ endpoint: connector.endpointRef, fetcher: fixtureFetcher });
        }
        return new Nla590ResultsAdapter({ endpoint: connector.endpointRef });
      };
  const resolveEvidenceStore = options.evidenceStore
    ? () => options.evidenceStore as EvidenceStore
    : (env: Env) => new R2EvidenceStore(env.EVIDENCE);

  app.route("/api/v1", createPublicRoutes(resolveRepository));
  app.route("/api/admin", createAdminRoutes(resolveAdminStore, {
    resolveSourceStore,
    resolveAdminStore,
    resolveAdapter,
    resolveEvidenceStore,
  }));
  return app;
}
