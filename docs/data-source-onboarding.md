# Data Source Onboarding Policy

## Purpose

This policy controls when an NLA Predictor source may be treated as `trusted`. It exists to prevent an attractive interface or model pipeline from outrunning the evidence behind the draw archive.

No source is trusted merely because its numbers look plausible, match a paper archive, appear on social media, or agree with another unverified source.

## Permission dimensions

Source permission is recorded independently for four operations. A broad statement that data is "public" is not treated as a grant for every operation.

- **Retrieval** — permission to fetch/access the source.
- **Persistence** — permission to retain normalized records and source evidence.
- **Redistribution** — permission to display or redistribute source-derived records to application users.
- **Training** — permission to use the records in statistical research/model-training datasets.

Each dimension is append-only and uses `unknown`, `requested`, `granted`, or `denied`. Admin-entered decisions require a reviewer, evidence reference and notes. A later decision supersedes the earlier operational state without deleting the earlier evidence. Persistent acquisition requires retrieval + persistence grants; public promotion additionally requires redistribution; any future training export additionally requires training. Stage 2 performs no training.

## Required approval record

Before enabling trusted imports, record all of the following for the source:

1. **Provider identity** — legal/operator/provider name and contact or accountable owner.
2. **Permission and scope** — what data may be retrieved, stored, displayed, redistributed, corrected and retained.
3. **Delivery method** — API, export file, authorized manual publication, paper archive or other documented mechanism.
4. **Coverage** — games, dates, draw types and any excluded periods.
5. **Field dictionary** — exact meaning, type and nullability of every supplied field.
6. **Winning-number semantics** — count, allowed range, uniqueness and whether supplied order is authoritative.
7. **Machine-number provenance** — exact definition of “machine numbers,” whether they are officially supplied, their count/range/order rules and whether winning/machine overlap is possible.
8. **Event identity** — source event/draw ID and how corrections or re-publications retain or change that ID.
9. **Timestamps** — draw time, source publication time, correction time and timezone semantics.
10. **Correction policy** — how the source announces corrections, withdrawals or superseded results.
11. **Redistribution terms** — whether the raw numbers, metadata, source name, links and evidence may be shown to users.
12. **Evidence retention** — what raw evidence may be stored in R2 or referenced externally and for how long.
13. **Reconciliation sample** — a representative sample checked against another authoritative/independent source or source evidence.
14. **Operational owner** — who reviews import failures, conflicts and source outages.

## Machine-number requirement

Machine numbers must be handled independently from winning numbers.

If a source does not supply machine numbers, the stored value is absent (`null`) and no `draw_numbers` rows with `kind = 'machine'` are created. Never:

- copy winning numbers into the machine field;
- infer machine values from surrounding draws;
- pad missing values with zero;
- import machine values from a different provider without recording that provider as a separate source revision;
- label an analyst-created number set as an official machine-number set.

When source documentation does not clearly define the machine field, its overlap rule remains `unknown` and must not be guessed.

## Order requirement

The import must preserve the source-provided sequence. Record `order_status = 'confirmed'` only when the source establishes that the supplied order is the actual published/drawn order. Otherwise use `unknown`.

Sorted numbers may be offered as a presentation option, but sorting must never overwrite the original stored order.

## Validation sample

Before a source is approved, reconcile a sample that includes at minimum:

- records from each supported game supplied by the source;
- records with and without machine data when both cases exist;
- at least one source correction when available;
- adjacent draw dates to detect date/timezone shifts;
- source event IDs to confirm duplicate behavior;
- enough rows to expose column/order changes across the provider's historical format.

Document every mismatch. A mismatch is not resolved by choosing the value that appears most often; it must be traced to source evidence or escalated for review.

## Trust states

### `pending`

Use while permission, semantics, reconciliation or operating ownership is incomplete. Pending sources may be used for controlled review, but they cannot promote their rows to trusted data.

### `approved`

Use only after the required approval record is complete and the reconciliation sample is accepted. `trusted` imports are permitted only from an approved source.

### `blocked`

Use when permission is revoked, integrity is materially unreliable, credentials are compromised, redistribution is prohibited, or the source otherwise must not be imported.

## Import and conflict behavior

A new source row is validated before staging. Invalid rows remain visible with row-level reasons and are never published.

When a canonical draw has no current published revision, a valid incoming revision may be staged for review.

When a current published revision exists:

- an exact number-set match is still stored as a separate pending source revision and flagged for duplicate/source review;
- a disagreement is stored as a separate pending revision and creates a conflict review item;
- the current published revision remains unchanged until an administrator explicitly approves a correction.

No import may silently update or delete a published revision.

## Corrections

A correction creates a new revision. Publishing the correction changes the prior published revision to `superseded`, links the new revision to it, appends audit events and retains the older revision in history.

Rejections also remain in revision history. Do not delete rejected evidence solely to make the archive look cleaner.

## Source health

Operational monitoring should eventually track:

- last successful acquisition;
- expected vs received draw coverage;
- validation-error rate;
- conflict rate;
- correction frequency;
- event-ID duplication;
- schema/field changes;
- credentials and provider status.

A source-health warning must not be converted into guessed records.

## Promotion checklist

A source can be changed to `approved` only when all answers below are yes:

- [ ] Provider/source identity is documented.
- [ ] Retrieval and redistribution permission is documented.
- [ ] Supported games and historical coverage are documented.
- [ ] Winning-number field semantics are documented.
- [ ] Machine-number semantics or confirmed absence are documented.
- [ ] Source order semantics are documented.
- [ ] Draw/event identity behavior is documented.
- [ ] Timestamp/timezone behavior is documented.
- [ ] Correction/supersession behavior is documented.
- [ ] Evidence retention is permitted and configured appropriately.
- [ ] Reconciliation sample is completed and mismatches resolved.
- [ ] An operational owner is assigned.
- [ ] Source-specific overlap/order rules are configured.
- [ ] A test import passes validation without manual data fabrication.

## Production rule

A production screen may describe records as live/current/trusted only when those records came from an approved source and the displayed revision has been reviewed/published under the verified-record workflow.

Synthetic fixtures, analyst-created examples, guessed historical rows and unresolved source conflicts must never be included in training data, public accuracy claims or a production trusted archive.
