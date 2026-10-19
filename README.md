# NLA Predictor

Private, mobile-first verified draw research portal for Ghana 5/90 lottery records.

## Stage 1 and Stage 2 scope

Stage 1 is the **verified-record foundation**. It provides:

- Today: latest reviewed/published draw with provenance.
- Archive: game/date/number search across published records.
- Separate winning and machine number fields with original source order preserved.
- Explicit `Not supplied by this source` treatment for missing machine numbers.
- Protected CSV import, validation, conflict review, publish/reject decisions and immutable revision history.
- Synthetic sample fixtures for development and responsive testing.
- Mobile-first public UI and private admin console.

Stage 2 adds a private **source acquisition and quarantine** layer: source adapters, independent permission evidence, transient probes, authorized evidence retention, idempotent observations/correction detection, Source Health administration and permission-gated promotion into the existing review queue.

Neither stage contains a prediction model. The app does not claim NLA endorsement, privileged NLA access, guaranteed winning numbers, or predictive accuracy. Analyse and My Book remain intentionally inactive until the verified archive and later research stages are ready.

## Data integrity rules

Public Today/Archive responses are restricted to revisions with `verification_state = 'published'`. Winning numbers and machine numbers are separate ordered sets. Missing machine numbers remain `null`; they are never copied from winning numbers, zero-filled or inferred.

Synthetic development records always use `data_status = 'synthetic'` and the UI displays:

> Sample data — not live NLA results

The synthetic seed script refuses `DATA_MODE=trusted`.

## Supported initial game register

The initial seven-game registry is:

- Monday Special
- Lucky Tuesday
- Mid Week
- Fortune Thursday
- Friday Bonanza
- National Weekly Lotto
- Sunday Aseda

`Sunday Special` and `Sunday Bonanza` are not silently aliased to Sunday Aseda.

## Stack

- React 19 + TypeScript
- Vite
- Hono
- Cloudflare Workers
- Cloudflare D1
- Cloudflare R2 binding reserved for authorized evidence objects
- Vitest + React Testing Library
- Playwright
- pnpm

## Local setup

Requirements: Node 22+, Corepack/pnpm, and a platform supported by Wrangler.

```bash
corepack enable
pnpm install
pnpm db:migrate:local
DATA_MODE=synthetic pnpm seed:synthetic
pnpm source:bootstrap
pnpm dev
```

The default development seed file is `fixtures/sample/synthetic-draws.csv`. Its number values are invented test fixtures, not historical NLA results.

For private admin access, create `.dev.vars` locally:

```text
ADMIN_PREVIEW_TOKEN=<private preview token>
ADMIN_SESSION_SECRET=<long random signing secret>
```

Never commit `.dev.vars` or real provider credentials.

## Useful commands

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm db:migrate:local
DATA_MODE=synthetic pnpm seed:synthetic
pnpm source:bootstrap
```

`pnpm test:e2e` prepares local D1 automatically, seeds only synthetic fixtures, starts the local Vite/Worker runtime, and runs Chromium responsive/admin workflow checks.

## Routes

Public:

- `/` — Today
- `/archive` — Archive
- `/analyse` — coming soon in Stage 1
- `/my-book` — coming soon in Stage 1

Private:

- `/admin` — preview-token sign in
- `/admin/imports` — CSV import/validation/commit
- `/admin/reviews` — conflict and revision review
- `/admin/sources` — source health, permissions, mappings, probes and promotion preview

Public API:

- `GET /api/v1/status`
- `GET /api/v1/games`
- `GET /api/v1/draws/latest`
- `GET /api/v1/draws`
- `GET /api/v1/draws/:id`

Private admin API:

- `POST /api/admin/session`
- `DELETE /api/admin/session`
- `POST /api/admin/imports/preview`
- `POST /api/admin/imports/:id/commit`
- `GET /api/admin/reviews`
- `POST /api/admin/revisions/:id/publish`
- `POST /api/admin/revisions/:id/reject`
- `GET /api/admin/draws/:id/history`
- `GET /api/admin/sources`
- `GET /api/admin/sources/:id`
- `POST /api/admin/sources/:id/probe`
- `POST /api/admin/sources/:id/acquire`
- `POST /api/admin/sources/:id/permissions`
- `PUT /api/admin/sources/:id/mappings/:rawName`
- `GET /api/admin/sources/:id/promotion-preview`
- `POST /api/admin/sources/:id/promote`

## Real/trusted data onboarding

A source must pass `docs/data-source-onboarding.md` before an adapter or import is allowed to use `data_status = 'trusted'`. Required evidence includes permission/redistribution scope, exact field definitions, machine-number provenance, correction policy, source timestamps and reconciliation samples.

Stage 2 may run a transient technical probe while retrieval has not been explicitly denied, but persistent acquisition requires retrieval + persistence grants. Promotion into public review additionally requires redistribution permission and an approved source. Training remains disabled and would require a separate training grant in a later stage.

Until those gates are complete, do not replace missing historical records with guessed values or scrape/publish a source whose redistribution terms have not been established. See `docs/source-acquisition-operations.md`.

## Deployment boundary

`wrangler.jsonc` currently contains a placeholder D1 database ID and a synthetic data mode. Before any remote deployment:

1. create/attach the intended remote D1 database and authorized R2 bucket;
2. configure production secrets outside source control;
3. connect an approved data source under the onboarding policy;
4. migrate the remote database;
5. seed **only** non-production/local environments with synthetic fixtures;
6. run `pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e`.

No production release should claim live NLA data until the public records being displayed have traceable trusted provenance and review status.
