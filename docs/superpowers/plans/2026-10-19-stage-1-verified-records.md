# NLA Predictor Stage 1 Verified Records Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a private, mobile-first NLA Predictor preview whose public Today/Archive screens can only show published records with provenance, while administrators can safely import and review records without inventing machine numbers or hiding conflicts.

**Architecture:** Use a React + TypeScript client and a Hono API on Cloudflare Workers. Keep lottery domain validation, import parsing and repository contracts framework-independent; persist relational records in D1 with normalized number rows; reserve R2 for authorized source evidence. Build the private preview against synthetic fixtures only until an approved source is connected, with synthetic/trusted status carried through storage, API and UI.

**Tech Stack:** Node 22, pnpm 12, TypeScript, React, Vite, Hono, Cloudflare Workers/D1/R2, Vitest, React Testing Library, Playwright, Wrangler.

**Spec:** `docs/superpowers/specs/2026-10-19-stage-1-verified-records.md`

## Global Constraints

- Support the seven named NLA core 5/90 games only in the initial register.
- Do not alias Sunday Special or Sunday Bonanza to Sunday Aseda without authoritative confirmation.
- Winning numbers and machine numbers are separate ordered sets.
- Missing machine numbers stay missing; never infer, copy, zero-fill or synthesize them.
- Every public record must resolve to exactly one published revision with provenance.
- Conflicting imports create review work; they never silently replace a published revision.
- Synthetic records carry `dataStatus: "synthetic"` end-to-end and display `Sample data — not live NLA results` in the UI.
- No Stage 1 screen claims predictive accuracy, NLA approval, privileged access, or a trained AI model.
- Core body copy targets at least 18px; primary touch targets at least 48px.
- Test responsive behavior at 360, 390, 768, 1024 and 1440px and at 200% browser zoom.
- Provider credentials, D1/R2 bindings and admin session secrets are server-side only.

## Review Focus

1. A CSV row has five valid winning numbers but no machine columns: accept it and persist machine numbers as absent, not `[0,0,0,0,0]`.
2. A second source disagrees with a currently published draw: retain both source records, create a review item and leave the published revision unchanged.
3. An unverified or rejected revision is queried through the public API: it must never appear.
4. A synthetic fixture reaches Today/Archive: storage, API and every result screen must expose the synthetic state and persistent sample-data notice.
5. A user searches number `17` in machine-only mode when some draws lack machine data: return only actual machine occurrences and do not treat missing values as matches.

---

### Task 1: Bootstrap the Worker/Web App and Versioned D1 Schema

**Files:**
- Create: `package.json`
- Create: `pnpm-lock.yaml`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `wrangler.jsonc`
- Create: `src/shared/draw-types.ts`
- Create: `src/server/env.ts`
- Create: `src/server/db/schema.ts`
- Create: `migrations/0001_verified_records.sql`
- Create: `tests/schema/migration.test.ts`

**Interfaces:**
- Produces: `DataStatus = "trusted" | "synthetic"`, `VerificationState = "pending" | "published" | "rejected" | "superseded"`, `NumberKind = "winning" | "machine"`, `DrawOrderStatus = "confirmed" | "unknown"`.
- Produces relational tables: `operators`, `games`, `sources`, `draws`, `draw_revisions`, `draw_numbers`, `import_batches`, `review_items`, `revision_events`.
- `draw_numbers` stores one row per position with `kind`, `position` 1-5 and `value` 1-90; machine rows are optional.

- [ ] **Step 1: Add package/config scaffolding with scripts `dev`, `build`, `typecheck`, `test`, `test:e2e`, `db:migrate:local`.**

- [ ] **Step 2: Write `tests/schema/migration.test.ts` asserting the migration contains every required table, the 1-90 check, unique `(revision_id, kind, position)` and unique `(revision_id, kind, value)` constraints, plus indexes for published lookup and number search.**

- [ ] **Step 3: Run the schema test and verify it fails before `migrations/0001_verified_records.sql` exists or satisfies the assertions.**

Run: `pnpm vitest run tests/schema/migration.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implement the migration and shared enum/type declarations.**

`draw_revisions` must include `source_id`, `source_event_id`, `data_status`, `verification_state`, `order_status`, source publication/acquisition timestamps, evidence reference, created timestamp and superseded linkage. `draws` must represent the canonical game/date/event identity separately from source revisions.

- [ ] **Step 5: Apply the migration to local D1 and run schema/type checks.**

Run: `pnpm db:migrate:local && pnpm vitest run tests/schema/migration.test.ts && pnpm typecheck`
Expected: all PASS.

- [ ] **Step 6: Commit.**

Commit: `feat: scaffold verified draw datastore`

### Task 2: Implement Draw Validation and CSV Import Parsing

**Files:**
- Create: `src/domain/game-rules.ts`
- Create: `src/domain/validate-draw.ts`
- Create: `src/domain/parse-draw-csv.ts`
- Create: `tests/domain/validate-draw.test.ts`
- Create: `tests/domain/parse-draw-csv.test.ts`
- Create: `fixtures/import/valid-without-machines.csv`
- Create: `fixtures/import/conflicting-source.csv`
- Create: `fixtures/import/invalid-rows.csv`

**Interfaces:**
- Produces: `DrawCandidate` with operator/game/source IDs, event key, draw date/time, five ordered winning values, `machineNumbers: number[] | null`, order status, source timestamps/evidence and data status.
- Produces: `ValidationIssue { code: string; field: string; message: string; row?: number }`.
- Produces: `validateDrawCandidate(candidate: DrawCandidate, rules: GameRules): ValidationIssue[]`.
- Produces: `parseDrawCsv(csvText: string, context: ImportContext): ParsedImport` where `ParsedImport` retains row number, parsed candidate and row-level issues.

- [ ] **Step 1: Write failing validation tests for valid 5/90 input, missing machine numbers, zero/out-of-range values, duplicate winning values, duplicate machine values, wrong counts and unresolved game aliases.**

Critical assertion: a row with no machine values returns zero machine-related errors and `machineNumbers === null`.

- [ ] **Step 2: Run the validation tests and verify failure.**

Run: `pnpm vitest run tests/domain/validate-draw.test.ts`
Expected: FAIL because validation functions do not exist.

- [ ] **Step 3: Implement the seven-game registry and `validateDrawCandidate`.**

Do not include Sunday Special/Sunday Bonanza aliases. Keep overlap rules configurable per source rather than hard-coding an assumption.

- [ ] **Step 4: Run validation tests and verify pass.**

- [ ] **Step 5: Write failing parser tests proving blank machine columns become `null`, original winning order is preserved, timestamps remain nullable when unavailable, malformed rows keep actionable row-level issues, and `data_status` cannot silently default from an unknown value.**

- [ ] **Step 6: Implement `parseDrawCsv` minimally to pass the tests.**

- [ ] **Step 7: Run domain tests and typecheck.**

Run: `pnpm vitest run tests/domain && pnpm typecheck`
Expected: PASS.

- [ ] **Step 8: Commit.**

Commit: `feat: validate and parse draw imports`

### Task 3: Add Repository Contracts, Publication Filtering and Public APIs

**Files:**
- Create: `src/server/repositories/draw-repository.ts`
- Create: `src/server/repositories/d1-draw-repository.ts`
- Create: `src/server/services/public-draw-service.ts`
- Create: `src/server/routes/public.ts`
- Create: `src/server/app.ts`
- Create: `tests/server/public-draw-service.test.ts`
- Create: `tests/server/public-api.test.ts`

**Interfaces:**
- Produces: `DrawRepository.getLatestPublished(gameSlug?: string): Promise<PublishedDraw | null>`.
- Produces: `DrawRepository.searchPublished(filters: DrawSearchFilters): Promise<Paged<PublishedDrawSummary>>`.
- Produces: `DrawRepository.getPublishedDetail(drawId: string): Promise<PublishedDrawDetail | null>`.
- `DrawSearchFilters` supports game, from/to date, number, and `numberField: "winning" | "machine" | "either"`.
- Public routes: `GET /api/v1/status`, `GET /api/v1/games`, `GET /api/v1/draws/latest`, `GET /api/v1/draws`, `GET /api/v1/draws/:id`.

- [ ] **Step 1: Write failing service tests with a fake repository proving pending/rejected/superseded revisions are never returned, and machine-only search never matches a draw with missing machine data.**

- [ ] **Step 2: Run service tests and verify failure.**

Run: `pnpm vitest run tests/server/public-draw-service.test.ts`
Expected: FAIL.

- [ ] **Step 3: Define `DrawRepository` and implement publication-safe service methods.**

- [ ] **Step 4: Write failing API tests for latest result, filtered archive search, empty verified archive, provenance payload, nullable machine numbers, sorted-view opt-in and synthetic status.**

- [ ] **Step 5: Implement D1 repository queries and Hono public routes.**

All SQL public reads must explicitly require `verification_state = 'published'`. Sorted display is computed in the response only; never rewrite stored source order.

- [ ] **Step 6: Run public server tests and typecheck.**

Run: `pnpm vitest run tests/server/public-draw-service.test.ts tests/server/public-api.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 7: Commit.**

Commit: `feat: expose provenance-safe public draw api`

### Task 4: Build Protected Import, Review and Revision Workflows

**Files:**
- Create: `src/server/auth/admin-session.ts`
- Create: `src/server/services/import-service.ts`
- Create: `src/server/services/review-service.ts`
- Create: `src/server/routes/admin.ts`
- Create: `tests/server/admin-auth.test.ts`
- Create: `tests/server/import-service.test.ts`
- Create: `tests/server/admin-api.test.ts`

**Interfaces:**
- Produces: `ImportService.previewCsv(csvText, sourceId, dataStatus): Promise<ImportPreview>`.
- Produces: `ImportService.commitPreview(previewId): Promise<ImportCommitResult>`.
- Produces: `ReviewService.publishRevision(revisionId, actor): Promise<ReviewDecision>` and `rejectRevision(revisionId, actor, reason): Promise<ReviewDecision>`.
- Admin routes: `POST /api/admin/session`, `DELETE /api/admin/session`, `POST /api/admin/imports/preview`, `POST /api/admin/imports/:id/commit`, `GET /api/admin/reviews`, `POST /api/admin/revisions/:id/publish`, `POST /api/admin/revisions/:id/reject`, `GET /api/admin/draws/:id/history`.
- Admin session cookie is HttpOnly, Secure outside local development, SameSite=Strict, signed with server-side `ADMIN_SESSION_SECRET`.

- [ ] **Step 1: Write failing admin-auth tests proving invalid login is rejected, the raw preview secret is never returned, and protected routes reject missing/invalid session cookies.**

- [ ] **Step 2: Implement minimal signed-cookie admin session handling and run the auth tests.**

- [ ] **Step 3: Write failing import-service tests for new draw staging, exact duplicate detection, source disagreement with an already-published draw, invalid-row rejection and synthetic/trusted status preservation.**

Critical assertion: a disagreement creates a `review_items` record and does not update the published revision pointer.

- [ ] **Step 4: Implement import staging/commit using a D1 transaction boundary and append-only revision events.**

- [ ] **Step 5: Write failing review tests proving publish/reject decisions append history, publishing a correction supersedes but does not delete the old revision, and only one revision is current/published for a canonical draw after the transaction.**

- [ ] **Step 6: Implement review workflows and admin routes.**

- [ ] **Step 7: Run all admin/service tests and typecheck.**

Run: `pnpm vitest run tests/server/admin-auth.test.ts tests/server/import-service.test.ts tests/server/admin-api.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 8: Commit.**

Commit: `feat: add protected draw review workflow`

### Task 5: Implement the Mobile-First Shell and Today Screen

**Files:**
- Create: `index.html`
- Create: `src/client/main.tsx`
- Create: `src/client/app.tsx`
- Create: `src/client/api.ts`
- Create: `src/client/styles/tokens.css`
- Create: `src/client/styles/app.css`
- Create: `src/client/components/app-nav.tsx`
- Create: `src/client/components/data-status-banner.tsx`
- Create: `src/client/components/number-row.tsx`
- Create: `src/client/components/source-status.tsx`
- Create: `src/client/pages/today-page.tsx`
- Create: `src/client/pages/coming-soon-page.tsx`
- Create: `tests/client/today-page.test.tsx`
- Create: `tests/client/app-nav.test.tsx`

**Interfaces:**
- `TodayPage` consumes `GET /api/v1/draws/latest` and `GET /api/v1/games`.
- `NumberRow` requires an explicit text label and renders `Not supplied by this source` when machine data is `null`.
- `DataStatusBanner` renders persistently whenever any displayed dataset/result has `dataStatus === "synthetic"`.
- Primary tabs are `Today`, `Archive`, `Analyse`, `My Book`; Analyse/My Book route to an honest `Coming soon` page in Stage 1.

- [ ] **Step 1: Write failing component tests for the latest verified draw, nullable machines, synthetic banner, honest empty state, four labelled navigation tabs and future-tab coming-soon state.**

- [ ] **Step 2: Run component tests and verify failure.**

Run: `pnpm vitest run tests/client/today-page.test.tsx tests/client/app-nav.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement the app shell, navigation, API client and Today components.**

Use semantic headings/landmarks, 18px minimum core copy, 48px minimum primary controls, visible keyboard focus and text labels in addition to any icons. Winning and machine groups must be distinguishable by heading text rather than colour alone.

- [ ] **Step 4: Add CSS breakpoints for phone bottom navigation and tablet/desktop expanded navigation without changing route semantics.**

- [ ] **Step 5: Run client tests, typecheck and production build.**

Run: `pnpm vitest run tests/client && pnpm typecheck && pnpm build`
Expected: PASS.

- [ ] **Step 6: Commit.**

Commit: `feat: add accessible today experience`

### Task 6: Implement Archive Search, Provenance Detail and Admin UI

**Files:**
- Create: `src/client/pages/archive-page.tsx`
- Create: `src/client/components/archive-filters.tsx`
- Create: `src/client/components/draw-card.tsx`
- Create: `src/client/components/draw-detail.tsx`
- Create: `src/client/pages/admin-login-page.tsx`
- Create: `src/client/pages/admin-import-page.tsx`
- Create: `src/client/pages/admin-review-page.tsx`
- Create: `tests/client/archive-page.test.tsx`
- Create: `tests/client/admin-import-page.test.tsx`
- Create: `tests/client/admin-review-page.test.tsx`

**Interfaces:**
- Archive query parameters mirror `DrawSearchFilters` and remain shareable in the URL.
- `DrawDetail` shows original order by default and offers a separately labelled `Sorted view` toggle computed client-side.
- Admin import accepts a local CSV file, sends its text to the preview endpoint, shows valid/error/conflict counts, and requires an explicit commit action.
- Admin review page shows source disagreement side-by-side plus immutable revision history before publish/reject.

- [ ] **Step 1: Write failing Archive tests for game/date filters, winning-only vs machine-only number search, preservation of source order, sorted-view opt-in, provenance display, coverage-gap messaging and synthetic banner persistence.**

- [ ] **Step 2: Implement Archive filters/results/detail and run tests.**

- [ ] **Step 3: Write failing Admin UI tests for CSV preview errors, missing-machine acceptance, conflict visibility, explicit commit, publish/reject confirmation and revision-history rendering.**

- [ ] **Step 4: Implement Admin login/import/review pages without embedding `ADMIN_PREVIEW_TOKEN` or session secrets in source/bundle environment variables.**

- [ ] **Step 5: Run all client tests, typecheck and build.**

Run: `pnpm vitest run tests/client && pnpm typecheck && pnpm build`
Expected: PASS.

- [ ] **Step 6: Commit.**

Commit: `feat: add archive search and review console`

### Task 7: Add Isolated Sample Data, Responsive E2E Gates and Operator Documentation

**Files:**
- Create: `fixtures/sample/synthetic-draws.csv`
- Create: `scripts/seed-synthetic.ts`
- Create: `tests/e2e/today-archive.spec.ts`
- Create: `tests/e2e/admin-review.spec.ts`
- Create: `playwright.config.ts`
- Create: `.github/workflows/ci.yml`
- Create: `.env.example`
- Create: `README.md`
- Create: `docs/data-source-onboarding.md`

**Interfaces:**
- `scripts/seed-synthetic.ts` refuses to run when the target environment declares `DATA_MODE=trusted` and writes only `dataStatus="synthetic"` revisions.
- CI gates: typecheck, unit/component/API tests, build and Playwright responsive/accessibility smoke tests.
- Source-onboarding document defines the evidence required before an adapter may mark imported rows trusted.

- [ ] **Step 1: Write a failing seed-script test proving synthetic seeding cannot target trusted mode and never produces trusted rows.**

- [ ] **Step 2: Implement the small synthetic fixture and seed script; do not copy historical result values from unlicensed sources into the fixture.**

- [ ] **Step 3: Write E2E tests that seed sample data, open Today/Archive at 360, 390, 768, 1024 and 1440px, assert no horizontal page overflow, verify the sample-data notice remains visible, and verify keyboard access to all primary actions.**

- [ ] **Step 4: Add a 200% zoom E2E check for Today and Archive and assert controls/results do not become unreachable.**

- [ ] **Step 5: Add the admin E2E flow: log in, preview a CSV with missing machine data, commit it, introduce a conflicting revision, verify the conflict queue, reject/publish as appropriate and inspect immutable history.**

- [ ] **Step 6: Write `README.md` with local D1 commands, environment bindings, sample-data warning, deployment boundary and explicit statement that Stage 1 contains no prediction model.**

- [ ] **Step 7: Write `docs/data-source-onboarding.md` requiring permission/scope, field definitions, machine-number provenance, correction policy, timestamps, redistribution terms and a reconciliation sample before `trusted` status is enabled.**

- [ ] **Step 8: Add CI and run the complete verification suite locally.**

Run: `pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e`
Expected: all PASS with no test using live or claimed-real NLA draw data.

- [ ] **Step 9: Commit.**

Commit: `test: gate verified records preview end to end`

## Plan Self-Review

- **Spec coverage:** Stage 1 data provenance, nullable machine numbers, conflict/revision handling, trusted-publication gate, Today/Archive, protected administration, synthetic labelling, accessibility and source onboarding are all assigned to tasks. Calculation methods, forecast ledger/model research, PWA caching and language pilot remain intentionally outside this Stage 1 plan.
- **Type consistency:** `DataStatus`, `VerificationState`, `DrawCandidate`, `DrawRepository`, `DrawSearchFilters` and published draw payloads are introduced once and consumed by later tasks.
- **High-risk failures:** all five Review Focus cases have explicit tests in Tasks 2-7.
- **Scope discipline:** no ticketing, payments, live scraping, prediction training, AI probability display or unresolved game aliasing is included.
- **Deployment dependency:** a real/trusted archive remains blocked until a source is authorized and passes `docs/data-source-onboarding.md`; that dependency does not block the synthetic private preview.
