# Stage 2 Source Acquisition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a permission-gated source acquisition and quarantine pipeline that can probe the official/licensed Ghana NLA results candidate, retain evidence only when authorized, normalize supported 5/90 observations safely, and stage eligible observations into the existing Stage 1 review workflow without auto-publishing.

**Architecture:** Stage 2 inserts a new acquisition layer before `draw_revisions`. Source-specific adapters produce normalized observations; a D1-backed acquisition store persists permission history, sync diagnostics, snapshots and observations; a promotion service reuses the existing `AdminStore` staging/review behavior only after every trust and permission gate passes. Public APIs remain unchanged.

**Tech Stack:** TypeScript 7, Hono 4, React 19, Cloudflare Workers, D1, R2, Web Crypto SHA-256, Vitest, React Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-10-19-stage-2-source-acquisition-design.md`

## Global Constraints

- Preserve the seven canonical games only: Monday Special, Lucky Tuesday, Mid Week, Fortune Thursday, Friday Bonanza, National Weekly Lotto, Sunday Aseda.
- Noon Rush variants remain excluded observations and must never enter the seven-game public archive.
- Winning numbers are exactly five unique integers from 1–90 in source order.
- Machine numbers stay `null` unless the source explicitly supplies a separately defined machine-number field.
- Retrieval, persistence, redistribution, and training permissions are independent append-only decisions: `unknown | requested | granted | denied`.
- Probe may run while retrieval is `unknown` or `requested`, but transient probe bodies must not be retained as application data.
- Persistent acquisition requires retrieval=`granted` and persistence=`granted`.
- Promotion additionally requires redistribution=`granted`, `trust_status='approved'`, resolved normalization and existing 5/90 validation.
- Training permission is recorded now but Stage 2 does not export or train any model.
- Provider credentials/secrets stay server-side and full upstream bodies are never returned in errors.
- Existing public `/api/v1` behavior remains published-only; Stage 2 quarantine data is private.
- Stage 2 never auto-publishes. Promotion creates a pending revision and uses the existing review/publish workflow.
- Production use of real data remains blocked until permission evidence and source approval are actually recorded.

## Review Focus

- Same upstream event ID with changed numbers must create a correction candidate, not overwrite the earlier observation; covered in Task 4 correction tests.
- A transient probe must leave no snapshot/observation rows or R2 evidence objects behind; covered in Task 4 probe persistence tests.
- An unknown or whitespace-variant game name must stay unresolved instead of fuzzy-mapping; covered in Task 3 mapping tests.
- A source permission changed from `granted` to `denied` must block subsequent operations while preserving the earlier permission event; covered in Task 2 latest-decision tests.
- A malformed row among valid rows must be diagnosed without discarding valid observations from the same acquisition; covered in Task 4 partial-failure tests.

---

## File Structure

- `migrations/0003_source_acquisition.sql` — connector configuration, append-only permissions, sync runs, snapshots, game mappings and normalized observation quarantine.
- `src/shared/source-types.ts` — permission, adapter, observation, source-health and promotion DTOs shared by server/client.
- `src/server/repositories/source-store.ts` — storage contract for Stage 2.
- `src/server/repositories/d1-source-store.ts` — D1 implementation, idempotency/correction queries and source-health summaries.
- `src/server/source-adapters/source-adapter.ts` — provider-neutral adapter interface and schema fingerprint helpers.
- `src/server/source-adapters/nla-590-results-adapter.ts` — first official/licensed-source candidate adapter.
- `src/server/services/source-permission-service.ts` — append/read permission decisions and operation gates.
- `src/server/services/source-sync-service.ts` — probe/acquire orchestration, diagnostics, hashing, optional R2 evidence retention.
- `src/server/services/source-promotion-service.ts` — permission/trust/validation gate and handoff to Stage 1 staging/review.
- `scripts/bootstrap-source-candidate.ts` — idempotently registers the pending official/licensed source candidate and connector configuration without granting trust or permissions.
- `src/server/routes/admin-sources.ts` — protected source-management endpoints.
- `src/client/pages/admin-sources-page.tsx` — responsive Source Health/source detail administration.
- `src/client/admin-api.ts` / `src/client/app.tsx` — Stage 2 client API and admin navigation integration.
- `tests/**` and `tests/e2e/source-health.spec.ts` — schema, adapter, service, API, component and browser coverage.

## Task 1: Stage 2 persistence schema and shared types

**Files:**
- Create: `migrations/0003_source_acquisition.sql`
- Create: `src/shared/source-types.ts`
- Create: `scripts/bootstrap-source-candidate.ts`
- Modify: `package.json`
- Modify: `src/server/db/schema.ts`
- Test: `tests/schema/source-acquisition-migration.test.ts`
- Test: `tests/scripts/bootstrap-source-candidate.test.ts`

**Interfaces:**
- Produces `PermissionDimension`, `PermissionStatus`, `SourceConnector`, `SourceObservation`, `SourceHealthSummary`, `SourceDetail`, `SourceSyncRun`, `PromotionPreview`.
- Produces D1 tables: `source_connectors`, `source_permission_events`, `source_sync_runs`, `source_snapshots`, `source_game_mappings`, `source_observations`.
- Produces `pnpm source:bootstrap` to register `operator-nla` / `source-nla-590-candidate` as `pending` plus explicit seven-game mappings; it never writes permission grants or trusted draw revisions. Noon Rush exclusions remain adapter-level explicit classifications.

- [ ] Write migration tests asserting table/column/check/index contracts, append-only event shape, unique connector-per-source, unique observation `(source_id, source_event_id, content_hash)`, and correction linkage.
- [ ] Run `pnpm vitest run tests/schema/source-acquisition-migration.test.ts` and verify RED.
- [ ] Implement migration and shared types. Store observation number arrays as JSON text; store raw timestamp separately; add normalization states `resolved | excluded | unresolved | invalid`; add `previous_observation_id` for corrections.
- [ ] Write RED tests for idempotent source-candidate bootstrap, then implement `scripts/bootstrap-source-candidate.ts` and `source:bootstrap`; endpoint configuration is recorded as a candidate while source trust stays `pending` and all permission dimensions remain `unknown`.
- [ ] Update `TABLES` constants.
- [ ] Run migration test and full schema tests; expect PASS.
- [ ] Commit: `feat: add source acquisition schema`

## Task 2: Permission history and operation gates

**Files:**
- Create: `src/server/repositories/source-store.ts`
- Create: `src/server/repositories/d1-source-store.ts`
- Create: `src/server/services/source-permission-service.ts`
- Test: `tests/server/source-permission-service.test.ts`
- Test: `tests/server/d1-source-store.test.ts`

**Interfaces:**
- `SourceStore.appendPermissionEvent(input: PermissionEventInput): Promise<PermissionEvent>`
- `SourceStore.getLatestPermissions(sourceId: string): Promise<SourcePermissionSummary>`
- `SourcePermissionService.canProbe(sourceId): Promise<GateDecision>`
- `SourcePermissionService.canAcquire(sourceId): Promise<GateDecision>`
- `SourcePermissionService.canPromote(sourceId): Promise<GateDecision>`
- `SourcePermissionService.canTrain(sourceId): Promise<GateDecision>`

- [ ] Write failing tests for append-only history, latest-decision resolution, granted→denied blocking, probe allowance for `unknown/requested`, acquisition requiring retrieval+persistence, and promotion requiring redistribution in addition.
- [ ] Run targeted tests and verify RED.
- [ ] Implement repository methods and permission service with deterministic reason codes; never mutate/delete old permission rows.
- [ ] Run targeted tests and `pnpm typecheck`; expect PASS.
- [ ] Commit: `feat: enforce source permission gates`

## Task 3: Provider-neutral adapter and official-source candidate parser

**Files:**
- Create: `src/server/source-adapters/source-adapter.ts`
- Create: `src/server/source-adapters/nla-590-results-adapter.ts`
- Create: `fixtures/source/nla-590-results.json`
- Create: `fixtures/source/nla-590-malformed.json`
- Test: `tests/server/nla-590-results-adapter.test.ts`

**Interfaces:**
- `SourceAdapter.probe(context: AdapterContext): Promise<AdapterResult>`
- `SourceAdapter.acquire(context: AdapterContext): Promise<AdapterResult>`
- `Nla590ResultsAdapter({ endpoint, fetcher? })`
- `AdapterResult` contains adapter/version, schema fingerprint, row diagnostics and normalized observations; it has no persistence/publication side effects.

- [ ] Write failing contract tests for representative payload parsing, source event IDs as strings, source-order preservation, `Midweek`→`game-mid-week`, `National Weekly`→`game-national-weekly-lotto`, all five other canonical mappings, Noon Rush→`excluded`, unknown names→`unresolved`, and absent machine field→`null`.
- [ ] Add malformed row, invalid number-count/range/duplicate and whitespace-variant name tests; whitespace normalization may trim surrounding whitespace only and must not fuzzy-match.
- [ ] Add deterministic schema-fingerprint test using required field/type structure rather than record values.
- [ ] Run targeted tests and verify RED.
- [ ] Implement adapter around the observed POST results transport, with injectable `fetcher`, timeout/abort support, sanitized non-2xx/invalid-JSON diagnostics, and no hard-coded trust decision.
- [ ] Run adapter tests; expect PASS.
- [ ] Commit: `feat: add official results source adapter`

## Task 4: Probe/acquisition orchestration, evidence retention and correction detection

**Files:**
- Create: `src/server/services/source-sync-service.ts`
- Modify: `src/server/repositories/source-store.ts`
- Modify: `src/server/repositories/d1-source-store.ts`
- Modify: `src/server/env.ts`
- Test: `tests/server/source-sync-service.test.ts`
- Test: `tests/server/d1-source-store.test.ts`

**Interfaces:**
- `SourceSyncService.probe(sourceId: string): Promise<SourceSyncResult>`
- `SourceSyncService.acquire(sourceId: string): Promise<SourceSyncResult>`
- `SourceStore.beginSyncRun(...)`, `finishSyncRun(...)`, `saveSnapshot(...)`, `upsertObservation(...)`, `getConnector(...)`.
- `EvidenceStore` is injected in tests and backed by `Env.EVIDENCE` in production.

- [ ] Write failing tests proving probe records only sync metadata and never writes snapshots/observations/R2 bodies; acquisition is rejected unless permission gate allows it.
- [ ] Write idempotency tests: identical event+content hash updates `last_seen_at` only; changed content under same event ID inserts a new observation linked to the prior row and marks a correction candidate.
- [ ] Write partial-failure tests: malformed rows become diagnostics while valid rows persist during an allowed acquisition; unsupported Noon Rush observations persist only as `excluded` quarantine rows.
- [ ] Write transport/schema tests for timeout, non-2xx, invalid JSON and schema drift, asserting previous observations remain untouched and errors are sanitized.
- [ ] Run targeted tests and verify RED.
- [ ] Implement canonical SHA-256 observation hashing and raw snapshot content hashing using Web Crypto; write raw bytes to R2 only for allowed persistent acquisitions, with immutable hash-based keys.
- [ ] Implement sync-run lifecycle and source-health counters without storing transient probe bodies.
- [ ] Run targeted tests and full server tests; expect PASS.
- [ ] Commit: `feat: quarantine acquired source observations`

## Task 5: Promotion gate into the Stage 1 review workflow

**Files:**
- Create: `src/server/services/source-promotion-service.ts`
- Modify: `src/server/repositories/source-store.ts`
- Modify: `src/server/repositories/d1-source-store.ts`
- Modify: `src/server/repositories/admin-store.ts`
- Test: `tests/server/source-promotion-service.test.ts`

**Interfaces:**
- `SourcePromotionService.preview(sourceId: string): Promise<PromotionPreview[]>`
- `SourcePromotionService.stage(observationIds: string[]): Promise<PromotionStageResult>`
- Consumes `SourcePermissionService`, `SourceStore`, existing `AdminStore.findPublished`, `AdminStore.stageRevision`, `AdminStore.createReviewItem` and existing draw validator.

- [ ] Write failing tests that block unresolved/excluded/invalid observations, unsupported games, unapproved sources, missing redistribution permission and validator failures.
- [ ] Write tests proving machine numbers stay `null` and no machine rows are invented during promotion.
- [ ] Write duplicate/conflict tests proving eligible observations create pending revisions and reuse existing Stage 1 duplicate/conflict review behavior rather than publishing automatically.
- [ ] Run targeted tests and verify RED.
- [ ] Implement promotion preview and stage orchestration; mark promoted observations with resulting revision ID while preserving quarantine history.
- [ ] Run targeted tests plus existing import/review/public API suites; expect PASS and no public quarantine leakage.
- [ ] Commit: `feat: gate source observations into review`

## Task 6: Protected source-management API

**Files:**
- Create: `src/server/routes/admin-sources.ts`
- Modify: `src/server/routes/admin.ts`
- Modify: `src/server/app.ts`
- Modify: `src/server/repositories/source-store.ts`
- Modify: `src/server/repositories/d1-source-store.ts`
- Test: `tests/server/admin-sources-api.test.ts`

**Interfaces:**
- `GET /api/admin/sources`
- `GET /api/admin/sources/:id`
- `POST /api/admin/sources/:id/probe`
- `POST /api/admin/sources/:id/acquire`
- `POST /api/admin/sources/:id/permissions`
- `PUT /api/admin/sources/:id/mappings/:rawName`
- `GET /api/admin/sources/:id/promotion-preview`
- `POST /api/admin/sources/:id/promote`

- [ ] Write failing auth/API tests for list/detail, transient probe, denied acquisition, permission append, explicit mapping updates, promotion preview and promotion staging.
- [ ] Assert API responses never contain authorization headers, secrets or raw retained source bodies; upstream errors must be sanitized.
- [ ] Run targeted tests and verify RED.
- [ ] Implement routes under the existing admin session middleware; keep source-specific networking behind adapter/service resolution.
- [ ] Update `AppOptions` so tests can inject a `SourceStore`, adapter registry and evidence store without network calls.
- [ ] Run targeted tests, `pnpm typecheck`, and existing admin API tests; expect PASS.
- [ ] Commit: `feat: expose protected source management api`

## Task 7: Source Health administration UI

**Files:**
- Create: `src/client/pages/admin-sources-page.tsx`
- Create: `src/client/components/source-permission-grid.tsx`
- Create: `src/client/components/source-health-card.tsx`
- Modify: `src/client/admin-api.ts`
- Modify: `src/client/app.tsx`
- Modify: `src/client/styles/app.css`
- Test: `tests/client/admin-sources-page.test.tsx`

**Interfaces:**
- `AdminApi.listSources(): Promise<SourceHealthSummary[]>`
- `AdminApi.getSource(id: string): Promise<SourceDetail>`
- `AdminApi.probeSource(id: string): Promise<SourceSyncResult>`
- `AdminApi.acquireSource(id: string): Promise<SourceSyncResult>`
- `AdminApi.appendPermission(...)`, `AdminApi.updateSourceMapping(...)`, `AdminApi.getPromotionPreview(...)`, `AdminApi.promoteObservations(...)`.

- [ ] Write failing component tests for source list/detail rendering, four independent permission dimensions, disabled acquisition when persistence gate fails, visible schema-drift/correction warnings, `Not supplied` machine status, and no secret/raw-body rendering.
- [ ] Write keyboard tests for selecting a source, running a probe and opening permission history without mouse-only interaction.
- [ ] Run targeted tests and verify RED.
- [ ] Implement `/admin/sources` with responsive list/detail layout; add `Sources` to admin subnav while keeping admin outside the four public tabs.
- [ ] Keep permission changes append-only in UI copy and require actor/evidence reference/notes fields; do not offer destructive edit/delete of permission history.
- [ ] Run component tests and `pnpm typecheck`; expect PASS.
- [ ] Commit: `feat: add source health administration`

## Task 8: End-to-end integration, source setup docs and release gate

**Files:**
- Create: `tests/e2e/source-health.spec.ts`
- Create: `docs/source-acquisition-operations.md`
- Modify: `docs/data-source-onboarding.md`
- Modify: `README.md`
- Modify: `.env.example`
- Modify: `scripts/prepare-e2e.ts`
- Modify: `playwright.config.ts` only if a source-health fixture hook is required.

**Interfaces:**
- E2E uses local D1 plus a deterministic in-process/mock adapter fixture; it must not call the live 590Mobile endpoint.
- Operational docs describe how to register the source as `pending`, record permission evidence, run transient probes, and enable acquisition only after grants.

- [ ] Write E2E test proving authenticated admin can inspect source health, run a transient probe, see seven supported mappings plus excluded Noon Rush diagnostics, and cannot acquire while permissions are not granted.
- [ ] Extend E2E fixture setup with deterministic source connector/mapping/permission rows and a mock adapter response; assert no public `/api/v1` record appears from quarantine.
- [ ] Run the new E2E test and verify RED before integration changes.
- [ ] Implement fixture/setup support and operations documentation. Document the live official/licensed endpoint only as a configurable candidate, not as authorization or a contractual API.
- [ ] Update onboarding docs with separate retrieval/persistence/redistribution/training permissions and the rule that training remains disabled in Stage 2.
- [ ] Run `pnpm typecheck`.
- [ ] Run `pnpm test` and require all unit/component/API/schema tests green.
- [ ] Run `pnpm build`.
- [ ] Run `pnpm test:e2e` and require all browser tests green at the existing responsive/200% coverage plus Source Health flow.
- [ ] Run `git diff --check` and verify `.dev.vars` is absent after E2E teardown.
- [ ] Commit: `test: gate stage two source acquisition`

## Completion Gate

Stage 2 is complete only when every task above is committed, the working tree is clean, source permission gates are enforced server-side, the live-source candidate is not used as a persistent/public feed without recorded grants, and the full typecheck/test/build/E2E gate passes. Then use `superpowers:verification-before-completion` followed by `superpowers:finishing-a-development-branch`; do not merge or push without following that finishing workflow.
