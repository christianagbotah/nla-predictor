# Source Acquisition Operations

Stage 2 adds a private source-acquisition and quarantine workflow. It does **not** turn technical access into authorization and it does not publish acquired observations automatically.

## 1. Prepare the local database

```bash
pnpm db:migrate:local
pnpm source:bootstrap
```

`pnpm source:bootstrap` idempotently registers the NLA/590Mobile technical candidate as `pending`, creates the seven explicit game mappings, and records all four permission dimensions as `unknown`. It does not approve the source, grant permissions, acquire records, or publish anything.

The configured transport is an implementation candidate rather than a contractual API. A successful probe proves only technical compatibility.

## 2. Open Source Health

Sign in to the private admin area and open **Sources**. The page shows:

- source trust status and adapter version;
- retrieval, persistence, redistribution and training permissions separately;
- last successful probe/acquisition and recent failures;
- retained coverage and observation-state counts;
- schema drift and correction candidates;
- explicit game mappings;
- machine-number availability exactly as supplied by the source.

Machine numbers remain `Not supplied` when the source does not provide a separately defined machine-number field.

## 3. Run a transient probe

A probe is allowed while retrieval permission is not explicitly `denied`. A probe validates transport, schema and game coverage but does not retain the upstream response as a snapshot, observation or R2 evidence object.

Use **Run transient probe** from Source Health. If the source schema changes, the sync diagnostic reports the drift; no guessed records are inserted. Persistent actions use the **Admin actor for audited actions** field so acquisition, mapping changes and promotion staging have an append-only operator audit trail.

## 4. Record permission evidence

Permission decisions are append-only. Record a separate decision for each dimension:

- `retrieval` — permission to fetch/access the source;
- `persistence` — permission to store normalized records and permitted evidence;
- `redistribution` — permission to show or redistribute the records in this application;
- `training` — permission to use the records in statistical/model-training datasets.

Statuses are `unknown`, `requested`, `granted`, or `denied`. The server requires reviewer/actor, evidence reference and notes for admin-entered permission decisions; UI validation is not the security boundary. Do not edit old events to make the history look cleaner; append the new decision.

## 5. Acquire into quarantine

Persistent acquisition is enabled only when both retrieval and persistence permissions are `granted`.

An allowed acquisition:

1. fetches through the configured source adapter;
2. hashes the raw response;
3. stores raw evidence in R2 only because persistence is granted;
4. stores immutable snapshot metadata in D1;
5. normalizes rows into private `source_observations`;
6. retains excluded, unresolved and invalid classifications for diagnostics;
7. detects identical observations idempotently;
8. links changed content under the same source event as a correction candidate.

Acquisition does not publish a draw revision.

## 6. Review mappings and unsupported games

Only explicit mappings are accepted. There is no fuzzy matching.

The seven supported canonical games are Monday Special, Lucky Tuesday, Mid Week, Fortune Thursday, Friday Bonanza, National Weekly Lotto and Sunday Aseda. Noon Rush variants stay outside the seven-game archive. Unknown names stay unresolved until an administrator explicitly maps or excludes them.

## 7. Promote eligible observations

Promotion requires all of the following:

- resolved normalization state;
- supported canonical game and usable draw date;
- retrieval, persistence and redistribution permissions all `granted`;
- source trust status `approved`;
- the existing 5/90 validator passes;
- the observation is not already promoted or superseded by a newer source version.

Promotion stages a **pending** draw revision and creates a Stage 1 validation/duplicate/conflict review item. It never auto-publishes. The administrator still uses the Reviews screen to publish or reject the revision explicitly.

## 8. Training remains disabled in Stage 2

Stage 2 does not export training data or run prediction models. A future training pipeline must additionally require `training = granted` and must exclude synthetic, unresolved, rejected and otherwise unauthorized records.

## 9. Troubleshooting

A transport failure records a sanitized error in `source_sync_runs`; it does not erase existing published draws. Invalid JSON, non-2xx responses, timeouts and schema drift do not overwrite prior observations. If evidence persistence fails, the acquisition fails rather than storing observations without their permitted evidence chain.

Provider credentials belong only in Worker secrets or equivalent server-side secret storage. Never add them to client code, Git, `.env.example`, screenshots, or source-health API responses.

## Production boundary

Do not enable persistent/public use because an endpoint works. Before production use, retain written evidence that covers retrieval, persistence, redistribution and (if ever needed) training separately, complete the source onboarding checklist, approve the source, reconcile a representative sample, and then let observations pass through the normal review/publish workflow.
