# NLA Predictor Stage 2: Official Source Acquisition Design

**Status:** Approved design direction; implementation requires a separate reviewed plan.

## Goal

Add a source-acquisition subsystem that can discover, normalize, reconcile and monitor real Ghana lottery results without allowing an unapproved source to become public archive data or model-training data.

Stage 2 must let the team prove that a source is technically usable before claiming that it is legally reusable. Acquisition, storage, redistribution and training permissions are separate decisions.

## Current source findings

The National Lottery Authority public website exposes a Winning Numbers experience. A technical probe of the official 590Mobile results implementation also returned structured result records containing a source draw ID, draw name, timestamp-like field and five winning numbers. The probe did not return machine numbers.

The observed 590Mobile feed also contains Noon Rush draws. Noon Rush is outside the Stage 1 seven-game archive and must not be silently mixed into that archive.

These findings establish technical feasibility only. They do not establish permission to persist, redistribute or train on the content. Stage 2 therefore treats the source as `pending` until the existing onboarding policy is satisfied.

## Product boundary

Stage 2 adds source acquisition, quarantine, normalization, provenance and source-health administration. It does not add prediction, ticket sales, staking, payouts or public claims of predictive accuracy.

The public Today and Archive APIs continue to show only reviewed/published revisions from approved sources. A newly acquired observation is never public merely because it came from an official-looking website.

Stage 2 does not fabricate historical gaps. It does not infer machine numbers, draw times, correction semantics or timezone semantics from surrounding records.

## Supported canonical games

The acquisition layer initially resolves only these seven canonical games:

- Monday Special
- Lucky Tuesday
- Mid Week
- Fortune Thursday
- Friday Bonanza
- National Weekly Lotto
- Sunday Aseda

Known source-name mappings may normalize `Midweek` to `Mid Week` and `National Weekly` to `National Weekly Lotto` when the mapping is explicitly configured for that source.

Noon Rush variants are recorded as excluded/unsupported observations for source-health reporting. They are not promoted into the seven-game archive.

## Permission and trust model

Each source must carry independent permission decisions for:

- retrieval/access;
- persistence/evidence retention;
- redistribution/display to end users;
- use in research/model training.

Each decision is one of `unknown`, `requested`, `granted`, or `denied`, with an evidence reference, reviewer and review timestamp when available.

Rules:

1. A source with retrieval permission `unknown` or `requested` may be probed transiently by an administrator, but the result body is not retained as application data.
2. Persistent acquisition is allowed only when both retrieval and persistence permissions are `granted`.
3. Promotion into public draw revisions additionally requires redistribution permission `granted` and the source `trust_status = 'approved'`.
4. Inclusion in future model-training datasets additionally requires training permission `granted`.
5. A `denied` decision blocks the corresponding operation even when another permission dimension is granted.
6. Permission evidence is immutable audit evidence; updates append a new permission decision rather than overwriting history.

This extends, rather than replaces, `docs/data-source-onboarding.md`.

## Source adapter contract

Source-specific networking and parsing live behind a common adapter interface. Route handlers and UI code must not know provider-specific payload shapes.

An adapter exposes:

- source identity and adapter version;
- a `probe` operation that fetches transiently and reports schema/coverage without persistence;
- an `acquire` operation that returns normalized source observations only when permission gates allow persistence;
- a deterministic schema fingerprint;
- source-specific game-name mapping;
- parser diagnostics for rejected rows;
- no publication side effects.

The first adapter targets the currently observed official/licensed NLA 5/90 results source, but its endpoint is configuration, not a hard-coded trust assumption. The adapter remains disabled for scheduled persistent acquisition until permission status allows it.

## Observation model

Stage 2 introduces a quarantine layer before `draw_revisions`.

### `source_sync_runs`

One row per probe/acquisition attempt. Store source, adapter version, mode (`probe` or `acquire`), start/end time, outcome, HTTP/result diagnostics, row counts, schema fingerprint and sanitized error summary.

### `source_snapshots`

Immutable raw evidence metadata for retained acquisitions. Store content hash, media type, acquisition time, source URL/reference and optional R2 evidence reference. Raw bodies belong in R2 when retention is permitted; D1 stores metadata and hashes only.

Transient probes do not create retained snapshots.

### `source_observations`

Normalized, still-untrusted observations. Preserve source event ID, raw game name, mapped game ID when resolved, raw timestamp string, derived date only when safe, winning numbers in source order, machine numbers as nullable, normalization state, content hash, first-seen time and last-seen time.

The same source event may produce multiple observations when its content changes. A changed payload is a correction candidate, not an overwrite.

### `source_permission_events`

Append-only permission decisions with operation dimension, status, evidence reference, reviewer, notes and timestamp.

### `source_game_mappings`

Explicit per-source mapping from raw game name to canonical game ID, with active/inactive state. Unknown names stay unresolved until mapped; they are never guessed by fuzzy matching.

## Normalization rules

Winning numbers must contain exactly five unique integers in the inclusive range 1-90. Their source order is preserved.

Machine numbers remain `null` unless the source explicitly supplies a separately defined machine-number field. The first source probe currently supplies no machine field, so Stage 2 must not create machine rows for it.

Source timestamps are stored verbatim first. A timestamp is not promoted to canonical `draw_time` or `source_published_at` until its timezone and semantic meaning are documented. A safe date component may be retained as an observation date when the provider format unambiguously contains `YYYY-MM-DD`, but the normalization state must record that timestamp semantics remain unknown.

Source event IDs are strings even when the upstream payload uses numbers. They must not be re-generated from date/game when an upstream ID exists.

Malformed rows are retained only as diagnostics when permitted; they are not converted into valid observations by dropping or inventing fields.

## Idempotency and correction detection

An observation identity is based on source ID, source event ID when present, and a canonical observation-content hash.

Repeated acquisition of identical content must not create duplicate observations. It updates last-seen metadata and the containing sync-run statistics.

If the same source event ID reappears with a different observation-content hash, Stage 2 creates a new observation linked to the prior observation as a correction candidate. Both versions remain inspectable.

Promotion logic must never mutate an already published draw revision in place. When a permitted, approved correction is later published, it follows the Stage 1 supersession workflow.

## Promotion boundary

Acquisition and publication are separate operations.

A source observation can become a pending draw revision only when all of the following are true:

- normalization state is `resolved`;
- the game is one of the seven supported canonical games;
- retrieval permission is `granted`;
- persistence permission is `granted`;
- redistribution permission is `granted`;
- source `trust_status` is `approved`;
- required onboarding evidence is complete;
- the observation passes the existing 5/90 validator.

Promotion creates or reuses the canonical draw and stages a pending revision. It does not publish automatically. Existing duplicate/conflict review rules still apply.

Until these conditions are met, observations remain private quarantine data and cannot appear in public APIs.

## Source health

For each configured source, administrators can inspect:

- adapter/version and enabled state;
- permission status by operation dimension;
- last probe and last successful acquisition;
- latest schema fingerprint and schema-drift warning;
- observed date coverage;
- counts by resolved, excluded, unresolved and invalid state;
- duplicate-event and correction-candidate counts;
- validation error rate;
- consecutive failures and most recent sanitized error;
- machine-number availability as supplied/not supplied/unknown.

Source health is descriptive. A health warning never causes guessed data to be inserted.

## Administration experience

Stage 2 adds protected source-management screens outside the public four-tab navigation.

### Source list

Show each source with trust status, permission summary, adapter state, last successful probe/acquisition, coverage range and health warning count.

### Source detail

Show:

- provider identity and configured endpoint reference;
- permission-event history and evidence references;
- explicit game mappings;
- recent sync runs;
- schema fingerprint history;
- coverage and row-state summary;
- correction candidates;
- latest parser/transport errors;
- whether machine numbers are supplied.

Administrators may run a transient probe. A persistent acquisition action is disabled unless the permission gate allows it. Promotion controls are disabled unless the full promotion boundary is satisfied.

No provider credential, authorization header or secret endpoint token may be returned to the browser.

## Server/API design

Add protected admin endpoints for:

- listing source health;
- reading source details and permission history;
- running a transient probe;
- running an allowed persistent acquisition;
- reading sync-run diagnostics;
- maintaining explicit source game mappings;
- appending permission decisions;
- previewing promotable observations;
- staging permitted observations into the existing review workflow.

Public endpoints remain unchanged except that future approved real revisions naturally appear through the existing published-only queries.

All source operations enforce authorization and permission checks server-side. UI-disabled buttons are convenience only, not security controls.

## Failure handling

Network timeout, non-2xx responses, invalid JSON, schema drift, malformed rows and unexpected game names must produce deterministic sync-run diagnostics without corrupting previous observations.

One bad row must not erase valid observations from the same allowed acquisition. Row-level failures are counted and inspectable.

A source outage does not clear Today/Archive data. Existing published revisions remain available.

Schema drift blocks automatic normalization for affected rows until the adapter or mapping is explicitly updated. Unknown fields may be tolerated only when required known fields retain their documented semantics.

Logs and API errors must not expose secrets or full upstream bodies.

## Security and evidence retention

Provider secrets live only in server/Worker secrets or equivalent deployment configuration.

Raw evidence is retained only when persistence/evidence permission allows it. When retention is not allowed, store only non-content operational metadata that is necessary to document the probe outcome.

Evidence objects use immutable content hashes so later reviews can prove which source payload produced an observation.

Admin audit events identify the actor for permission changes, mapping changes, acquisition, promotion and rejection actions.

## Stage 2 test contract

Automated coverage must include:

- adapter parsing of representative official-source payloads;
- exactly-five, unique, 1-90 winning-number validation;
- missing machine field remains `null` end-to-end;
- source-order preservation;
- explicit `Midweek` and `National Weekly` mappings;
- Noon Rush exclusion from the seven-game archive;
- unknown game names remain unresolved rather than fuzzy-matched;
- repeated identical sync is idempotent;
- changed content for the same source event creates a correction candidate;
- malformed payload and partial-row diagnostics;
- timeout/non-2xx handling;
- schema fingerprint drift detection;
- permission gates for probe, persistence, redistribution and training;
- pending/quarantined observations cannot leak through public APIs;
- promotion still requires explicit review/publish;
- secrets are absent from client bundles and sanitized API errors;
- responsive/keyboard coverage for source-health administration.

## Research references

The initial technical design is grounded in these public source surfaces as observed on 19 October 2026:

- NLA Winning Numbers: `https://www.nla.com.gh/winning-numbers`
- NLA 590Mobile results: `https://www.590mobile.com.gh/results`
- NLA 590Mobile terms and conditions: `https://www.590mobile.com.gh/tcs`
- project onboarding policy: `docs/data-source-onboarding.md`

The currently observed 590Mobile transport/payload is an implementation detail, not a contractual API. Adapter tests therefore pin the payload shape we support, schema drift is surfaced, and endpoint configuration can change without changing trust status.

## Source onboarding action

The project should request written clarification/permission from NLA and/or the licensed operator covering at minimum:

- historical and current winning-number access;
- whether official machine numbers are available and how they are defined;
- draw/event IDs and correction semantics;
- timestamp/timezone meaning;
- permitted retrieval frequency;
- permission to store result records and source evidence;
- permission to display/redistribute results in this application;
- permission to use historical records for statistical research/model training.

Until documented permission is available, the source remains `pending`. Technical probes may demonstrate compatibility but must not be presented as production authorization.

## Stage 2 acceptance

Stage 2 is accepted when:

1. source adapters are isolated behind a stable contract;
2. an administrator can probe the configured official-source candidate and see schema/coverage diagnostics without accidentally persisting restricted content;
3. permission events independently control retrieval, persistence, redistribution and training;
4. persistent acquisition is impossible without the corresponding permission grant;
5. normalized observations preserve source event IDs, raw game names, original winning-number order and raw timestamp text;
6. absent machine numbers remain absent throughout acquisition, quarantine and promotion;
7. Noon Rush and other unsupported games cannot leak into the seven-game archive;
8. repeated identical acquisition is idempotent and changed content becomes a correction candidate;
9. unapproved observations cannot appear in public Today/Archive APIs or future training exports;
10. approved/promotable observations enter the existing pending revision/review workflow rather than auto-publishing;
11. source-health administration exposes coverage, drift, failures and correction signals without exposing secrets;
12. unit, API, component and E2E tests cover the permission and provenance boundaries;
13. no UI or API claims that a source is live/trusted/authorized until the recorded permission and trust gates are satisfied.

## Explicitly deferred

The following remain outside Stage 2:

- prediction/model training;
- Ghanaian manual forecasting/calculation methods;
- probability/confidence scoring;
- My Book functionality;
- paid subscriptions or ticketing;
- automatic use of third-party machine-number websites as authoritative data;
- broad historical backfill from unlicensed archives;
- public launch of real data before source permission and review requirements are satisfied.
