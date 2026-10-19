# NLA Predictor Stage 1: Verified Records Specification

**Status:** Approved implementation slice derived from `2026-10-19-nla-predictor-design.md` in the project Library.

## Goal

Build the first private web preview around trustworthy Ghana lottery records before adding calculation methods or research models. Users must be able to see the latest trusted draw and search a trusted archive, while administrators can import, validate, review and reconcile source records without hiding conflicts or inventing missing fields.

## Product boundary

Stage 1 implements the verified-record foundation only. It does not sell tickets, take deposits, process payouts, claim privileged NLA access, train a prediction model, or advertise predictive accuracy. `NLA Predictor` remains a working project label and must not imply NLA ownership or endorsement.

The first supported game family is the NLA seven-day 5/90 series:

- Monday Special
- Lucky Tuesday
- Mid Week
- Fortune Thursday
- Friday Bonanza
- National Weekly Lotto
- Sunday Aseda

Do not alias `Sunday Special` or `Sunday Bonanza` to Sunday Aseda unless an authoritative source later confirms the mapping.

## Data integrity contract

Each source record must retain:

- operator ID and game ID;
- source/provider identity;
- source event ID when supplied;
- draw date and confirmed draw time when supplied;
- five winning numbers in original source order;
- machine numbers in their own nullable ordered field when supplied;
- whether order is source-confirmed or unknown;
- source-publication timestamp when known;
- acquisition timestamp;
- evidence reference or source URL where permitted;
- verification state;
- revision history.

Machine numbers are not winning numbers. Missing machine numbers remain `null` / absent. They must never be synthesized, copied from winning numbers, padded with zeroes, or inferred from another draw.

Validate all imported records for the configured game rule, including:

- number count;
- range 1-90;
- uniqueness within the winning set;
- uniqueness within the machine set when present;
- game/date consistency;
- duplicate source-event IDs;
- duplicate canonical draw candidates;
- winning/machine overlap only according to the configured source rule.

Conflicting sources must create a review item. A later import must never silently overwrite a currently published revision.

Only a revision in a trusted/published state may appear in public Today or Archive queries. Unverified user-entered, imported, conflicting or rejected records remain outside public results.

## Provenance and revisions

Model operators, publishers, games, sources and underlying draws separately. A paper seller or data provider may republish the same underlying draw and must not become a duplicate training observation.

A canonical draw can have multiple source records and multiple revisions. Publication points to one approved revision. Corrections append a new revision and preserve the previously published revision in history.

Every public record must expose a concise source/status summary and last verification/update time. Coverage gaps must be visible rather than filled with guessed records.

## Synthetic preview rule

Until an authorized historical/current source is connected, development and UI preview may use a small fixture only when every synthetic record is explicitly marked `synthetic` at storage/API level and the UI shows a persistent `Sample data — not live NLA results` notice.

Synthetic records must never be mixed into a production/trusted archive, training dataset, performance metric or forecast ledger.

## Public experience

Stage 1 implements the first two primary experiences and keeps future tabs visible but inactive/coming soon:

### Today

- Default to the most recent verified draw available.
- Show game, draw date/time if confirmed, five winning numbers in original order, machine numbers when actually supplied, and source/status/update information.
- When machine numbers are absent, show `Not supplied by this source`; do not show zeros or placeholders that look like numbers.
- If the current dataset is synthetic, show the sample-data notice prominently above results.
- Show an honest empty state when no verified result exists.

### Archive

- Filter by game and date range.
- Search for a number across winning numbers and, separately, machine numbers.
- Preserve original draw order by default.
- Allow a separately labelled sorted-number view without mutating source order.
- Provide result detail with provenance and revision status.
- Disclose gaps/conflicts that affect requested coverage.

### Navigation and accessibility

- Four labelled primary tabs: Today, Archive, Analyse, My Book.
- Analyse and My Book are `Coming soon` in Stage 1, not fake implementations.
- Mobile-first one-column experience with bottom navigation on phones.
- Desktop/tablet may expand to sidebar/detail panels.
- Body text target: 18px or larger for core reading.
- Primary touch controls: at least 48px.
- Clear text labels; no colour-only distinction for winning vs machine rows.
- Support keyboard navigation and 200% zoom without horizontal page overflow.
- Test widths: 360, 390, 768, 1024 and 1440px.

## Administration

Provide a protected private administration area for:

- operator/game/source registration;
- CSV import;
- import-batch validation summary;
- row-level errors;
- conflict/review queue;
- approve/publish, reject and supersede decisions;
- correction history;
- coverage/source-health summary.

Admin writes require server-side authorization. Provider credentials and admin secrets never reach the client bundle.

## Technical boundaries

- React + TypeScript web client.
- Server API kept separate from UI components.
- Relational persistence compatible with Cloudflare D1.
- Authorized raw evidence objects compatible with R2, but raw evidence is optional in the first synthetic preview.
- Source adapters and validation/domain rules live outside route/UI modules.
- Offline Python research/training is not part of Stage 1.
- No training or model inference in an interactive web request.

## Stage 1 acceptance

Stage 1 is accepted when:

1. every public record has traceable provenance and a published revision;
2. missing machine numbers remain missing end-to-end;
3. invalid 5/90 rows fail validation with actionable reasons;
4. duplicate/conflicting imports create review state rather than overwrite data;
5. unverified records never leak into public Today/Archive APIs;
6. synthetic fixtures are unmistakably labelled and isolated from trusted data;
7. Today and Archive work responsively at the required widths and remain usable at 200% zoom;
8. administrators can import, inspect, approve/reject and view revision history;
9. automated domain/API/component/E2E tests cover the high-risk integrity rules;
10. no screen claims the system is live, NLA-approved or predictively accurate without evidence.
