# NLA Predictor — execution backlog
Last audited: 2026-12-03 UTC. Owner: project development team.
Canonical file: main/docs/EXECUTION_BACKLOG.md. Read this before work in every session.
Statuses: [ ] open; [x] verified; BLOCKED means dependency is documented. P0 release-blocking, P1 core product, P2 expansion. No task is complete merely because code exists.

## Execution checkpoint
- [x] B-001 Confirmed private repository, main default branch, authorized write access.
- [x] B-002 Initial audit: main baseline 0ac903d4dae94ee136ff17ab3cd63d7ce22271ea; PR #1 head dd1ebb5731c2385e8d68e42da3478bceb981f460; stacked PR #2 head 4d205f100511de16ef616ee231bd3168cdbe38cb. Read README, package and workflow on Stage 2 and enumerated both PRs' changed files.
- [x] B-003 Verified Actions failures: Stage 1 run 39301904170 job 118228975548; Stage 2 run 39498204452 job 118888653771. Both historical job logs returned BlobNotFound. PR descriptions report 87/7 and 142/8 unit/E2E passes respectively; these are historical claims, not current CI certification.
- [x] B-004 Attempted historical retry: GitHub returned 403 because run is over a month old; old job steps empty. Created documentation-only fresh CI trigger commit 9867a42748e26b3c75e754d6e51ee35c5b19fece on feat/stage1-verified-records. No application behavior changed.
- [x] B-005 Fresh Stage 1 run [45794967314](https://github.com/christianagbotah/nla-predictor/actions/runs/45794967314): install/typecheck passed; 86/87 tests passed; admin-auth tamper test failed because decoder accepts noncanonical base64url signature encodings. Build/E2E skipped.
- [x] B-007 Verified 2026-12-03 (see latest checkpoint): validate [CI run 45795206880](https://github.com/christianagbotah/nla-predictor/actions/runs/45795206880) for head f084882323b6e5e49d26a650f5d87d8a5620dc00. Auth decoder patch 68002a869faec597062c6e1214d0fe4e7f48dd9b rejects alternate encodings; regression commit f084882323b6e5e49d26a650f5d87d8a5620dc00 changes real signature bytes and tests equivalent noncanonical alias plus padding. Run observed in progress; no merge or deployment yet.
- [ ] B-008 Partial Stage 1 source audit: public D1 queries explicitly filter published revisions and bind user inputs; schema enforces one published revision per draw and per-kind unique number/position. Admin middleware checks signed sessions, cookies HttpOnly/SameSite Strict, Secure on HTTPS. Remaining risks: preview credential is shared, caller-supplied review actor is not authenticated identity, raw error messages, no explicit request size cap in admin routes, review precheck outside transaction and unconditional events may allow stale concurrent decisions, source trust not rechecked at commit/publish. Add regressions and fix before production; inspect Stage 2 changes before duplicating work. No runtime integration test evidence yet.
- [x] B-006 Reviewed Stage 2 onboarding and operations documents and wrangler config. All four permissions bootstrap as unknown; no actual approval evidence verified. Remote D1 ID all zeros, DATA_MODE synthetic, R2 named but provisioning unverified. Production blocked by source rights, verified records and runtime provisioning.
- Next independent task while CI runs: review Stage 2 source permissions, review races and import limits; add targeted tests and hardening. Recheck PR #1 mergeability and green CI before integrating; retarget Stage 2 only after Stage 1 lands.
- Deployment: unverified; README specifies placeholder D1 ID and synthetic mode. No production release asserted. No VPS deletion or deployment authorized by technical evidence yet.
- Evidence links: [PR 1](https://github.com/christianagbotah/nla-predictor/pull/1), [PR 2](https://github.com/christianagbotah/nla-predictor/pull/2), [CI 1](https://github.com/christianagbotah/nla-predictor/actions/runs/39301904170), [CI 2](https://github.com/christianagbotah/nla-predictor/actions/runs/39498204452).

## 2026-11-27 — VPS consolidation checkpoint (UTC)

- [x] VPS storage emergency audit: initial shared filesystem 94%, 289 GiB used and approximately 22 GiB available. Scanned requested project directory roots to depth four, excluding generated dependency trees; no additional NLA-named checkout/release found. Checked process cwd/open file references and named service/config references; no project runtime identified.
- [x] Source recovery: local HEAD 4d205f100511de16ef616ee231bd3168cdbe38cb matched the exact remote ref [feat/stage2-source-acquisition](https://github.com/christianagbotah/nla-predictor/tree/4d205f100511de16ef616ee231bd3168cdbe38cb) before removal. Local main was 20 ahead/3 behind GitHub main f7cd5f37a7fe5230f345fc3b46478c2145e208e9; no tracked/untracked changes or stashes. Local design branch 9a2d8a4 is an ancestor of recovered HEAD. Reviewed two unreachable schema revisions: cd23b826 has identical tree to c275630; 92b12048 is superseded by c275630, which adds game seeding and its regression test. No upload or force push; private visibility unchanged. Limited common credential-pattern history scan found no matches; not a comprehensive secret audit.
- [x] Removed generated dependencies and empty nested worktree directory; pruned Git metadata. Then removed obsolete local checkout: 118 tracked files, source/test/docs/fixture/script/migration/.github trees, .git and test-results. Exact top-level removed paths under /home/lightworld/webapps/nla-predictor: node_modules, .worktrees, src, tests, docs, fixtures, scripts, migrations, .github, .git, test-results. No separate registered old worktrees or releases found. Both deletion commands exited zero; final application directory entries are only dist and .wrangler.
- [x] Storage evidence (allocated bytes from du): 530399232 before; 12296192 after first cleanup; 8560640 after consolidation. Reduction 521838592 bytes (~497.66 MiB; ~98.39%). Shared filesystem free-space changes immediately surrounding the two cleanup operations: +66719744 and +5623808 bytes respectively; concurrent shared activity and pnpm hardlinks prevent exact project-only attribution. Initial 94%, latest 93% (24,175,013,888 available bytes). Do not represent shared filesystem delta as uniquely caused by NLA.
- [x] Database protection: retained .wrangler state and WALs in place; root-only mode-0600 archive and SHA256 sidecar in project-specific secure backup area; archive comparison and checksum passed. Independently extracted snapshot; all seven SQLite databases passed PRAGMA quick_check. Temporary restore directory removed by trap. Shared PostgreSQL backup service Result=success, ExecMainStatus=0; does not certify off-host backup of NLA state.
- [ ] VPS-01 Verify actual public domain/Cloudflare Worker, D1/R2 provisioning and production credentials; no verified active VPS runtime or rollback release identified; existing dist retained conservatively pending topology review. Public web/API/auth/admin/workers/integrations cannot be certified without a verified live environment. No service restarted or deployment attempted.
- [ ] VPS-02 Confirm off-host secure backup and restore of NLA state; local verified snapshot is not an off-site backup. Review permission/data-retention requirements before any state transfer.
- [ ] VPS-03 GitHub-first retention implementation: for future VPS deployment only, use a shared per-project deployment/cleanup lock and immutable release manifest (commit, Actions run, release artifact URL and SHA256). Retain the service-resolved active release and one smoke-tested compatible rollback; verify both against GitHub artifact checksums and migration compatibility; fail closed if any references, recovery proof, backup status, active service, mount/path boundary or lock are unknown. Dry-run inventory, refuse paths outside project-owned release root, reject symlinks or active process references, delete only verified superseded candidates after successful health checks and record byte counts, paths and results. No automated destructive retention enabled yet because runtime topology and release pipeline are unverified; if Cloudflare-only, use provider deployment versions rather than creating VPS release directories. No builds, worktrees or source checkouts on production VPS.
- Next: verify CI checkpoint B-007; resolve Stage 1/2 integration, source rights and production provisioning; build checksum-verified runtime via GitHub Actions before deploying. Do not recreate VPS checkout.

## 2026-12-03 — storage policy and development resumption

- [x] Repeat VPS audit: app 8,560,640 allocated bytes unchanged since November 27; protected backup directory 937,984 bytes; Wrangler registry metadata 4,096 allocated bytes retained. Named release roots absent; no named Docker images/containers or systemd runtime, no matching inspected service configs, no active cwd/exe/open-file references and no permission-denied results. Bounded directory scan only; unidentified copies not ruled out. Initial root used 297,798,893,568 bytes, available 34,723,160,064 (90%); final used 298,067,341,312, available 34,454,712,320 (90%). No safe deletion candidate or project bytes removed today; shared usage fluctuated independently. Prior cleanup recovered 521,838,592 allocated directory bytes.
- [x] Existing NLA local backup checksum passed again. Shared PostgreSQL, uploads and backup verification services report Result=success/ExecMainStatus=0; these are not proof of NLA off-site recovery. Preserve local state, existing dist, backup and tiny registry metadata. Authenticated GitHub release inventory returned []: no durable production artifact or compatible rollback release verified.
- [x] Added [VPS_STORAGE_POLICY.md](https://github.com/christianagbotah/nla-predictor/blob/92c54eb107d9037135b6c4e828bc9dd6104a7191/docs/VPS_STORAGE_POLICY.md) and [read-only storage preflight](https://github.com/christianagbotah/nla-predictor/blob/92b85439975428d276a9f8576592fe46cb52d24b/scripts/vps-storage-audit.py). Downloaded exact revision through authenticated GitHub API into temporary file; seven self-test assertion groups passed, apply refused as designed, dry-run showed zero candidates and critical 90%; temporary file removed by trap. No permanent VPS checkout or competing job. Existing central monitor reports advisory critical alert. Added hosted workflow at 04d627c2068802a0530d5800b390db2fbb895d09; Initial hosted run 47171879973 failed because unprivileged runner could not lstat root-owned registry. Fixed in eae0f6657a68fc7c68aaacfc60656ab464e74fb0: explicitly report inaccessible paths as blocked, no permission escalation; added access-denial regression. Eight assertion groups passed and repeat VPS dry-run returned zero candidates; hosted run [47172047940](https://github.com/christianagbotah/nla-predictor/actions/runs/47172047940), job 144487741384, completed success. Latest shared disk reading 90%, available 34,745,425,920 bytes; no project bytes removed.
- [ ] Permanent destructive retention activation remains BLOCKED (VPS-01/02/03): no certified production runtime, active/rollback release anchors, durable release checksums, off-host recovery evidence or deployment lock adapter. Read-only preflight does not rotate logs, expire temp files, acquire deployment lock, or delete releases; implement those only for certified paths and deployment workflow. No public service health claimed.
- [x] Resumed B-007: GitHub Actions run 45795206880 job verify completed success, including install, typecheck, unit/component, production build and responsive E2E. PR #1 remains open, head f084882323b6e5e49d26a650f5d87d8a5620dc00, reported mergeable=false; PR #2 remains open, head 4d205f100511de16ef616ee231bd3168cdbe38cb. Follow-up gh pr view: PR #1 mergeability UNKNOWN (both checks SUCCESS), PR #2 MERGEABLE but UNSTABLE (both checks FAILURE); connector false flags are not proof of conflicts. No merge/deployment attempted. Next: reconcile branch divergence and review security gaps B-008 before merge; re-run CI on updated branch. No source-rights or production gate bypass.

## Operating contract
- Work sequentially on next highest-priority unblocked item within active execution capacity; do not wait for routine approval or substitute hourly automation.
- Each vertical slice: inspect repository and risks, implement DB/API/UI, add unit/integration/E2E tests, review secrets/security, commit, run GitHub Actions, package versioned checksum-verified runtime, deploy only after applicable release gates, smoke-test, update this checkpoint with commit/run/release URLs and results.
- Keep VPS free of duplicate builds/worktrees. Preserve active and verified rollback, inventory before cleanup, verify recovery first. Existing Cloudflare Worker/D1 architecture retained pending verified deployment review; no unnecessary VPS migration.
- Mark complete only with actual supporting evidence. Record blocked items with next independent action; never invent results, source permissions, model accuracy or deployment.
- Scientific boundary: lottery draws are designed to be random. Historical analysis is exploratory, not a promise of future outcomes. No guaranteed wins, wagering automation, or unsupported accuracy claims. Missing data remains missing.

## P0 — foundation and integration
- [ ] F-01 Reproduce CI #1 with fresh logs; validate Node/pnpm/Corepack setup, lockfile, cache and package registry resolution before making changes.
- [ ] F-02 Review PR #1 files for secrets, data leakage, migration safety, validation, authorization, public-only-published rules; fix findings.
- [ ] F-03 Verify typecheck, unit/component, migration, build and responsive E2E on PR #1 current head; merge only green.
- [ ] F-04 Retarget stacked PR #2 to main after #1; reconcile merge conflicts without losing stage changes.
- [ ] F-05 Reproduce CI #2, review permission boundaries and idempotency, fix defects, run full matrix; merge only green.
- [ ] F-06 Verify clean main CI; establish dependency review, secret scanning, pinned action policy, lockfile reproducibility, branch protections where available.
- [ ] F-07 Add issue/PR templates and release evidence checklist, rollback protocol and changelog.

## P0 — verified draw archive and database
- [ ] D-01 Audit D1 migrations 0001–0005, constraints, unique game/date/source identities, foreign keys, transactional revision workflows and rollback/restore.
- [ ] D-02 Confirm authoritative game names, provider aliases, schedule/timezone Africa/Accra; do not alias Sunday Special or Sunday Bonanza to Sunday Aseda without evidence.
- [ ] D-03 Validate 5/90 values, duplicates, source ordering, draw dates, distinct winning/machine fields; test null machine values and conflicting records.
- [ ] D-04 Verify CSV preview/commit, per-row errors, duplicate detection, corrections, review/publish/reject, provenance and immutable audit history; test unauthorized access.
- [ ] D-05 Implement coverage/freshness metrics by game, historical date gaps and missing fields; distinguish synthetic, unverified and trusted data in all APIs/UI.
- [ ] D-06 Add indexed date/game/number queries, pagination, bounded export and performance tests; export only permission-cleared data.
- [ ] D-07 Verify backup, migration rehearsal, restoration, data retention and incident recovery.

## P0 — source acquisition and governance
- [ ] S-01 Inventory candidate official/provider sources and terms; confirm retrieval, storage, redistribution and separate research/training rights with documentary evidence. BLOCKED for production use until rights established.
- [ ] S-02 Review NLA/590Mobile-compatible adapter, strict schema and mapping, timeouts, TLS/host restrictions, payload limits, malformed inputs and source drift.
- [ ] S-03 Verify transient probes, no unauthorized retention, permitted acquisition, hashes, immutable snapshots, deduplication, corrections and quarantine.
- [ ] S-04 Implement scheduled ingestion as a product function (not development scheduling) only for permitted sources; idempotent retries, bounded backoff, locking, freshness alerting, monitoring and replay.
- [ ] S-05 Verify mapping/admin approval and promotion require independent rights plus approved source; keep unpublished observations out of public API.
- [ ] S-06 Onboard authentic records, reconcile samples against independent authoritative results, record coverage and observed refresh latency. No live claims before verification.
- [ ] S-07 Add source outage handling, audit/export controls, permission revocation, retention/purge and operational handbook.

## P0 — security, privacy and operations
- [ ] SEC-01 Replace preview-only authentication for production with individual accounts, secure session lifecycle, role-based access, least privilege and admin MFA.
- [ ] SEC-02 Verify CSRF, XSS, injection, CORS, security headers, rate limits, brute-force protection, session expiration/revocation and audit events.
- [ ] SEC-03 Enforce secret isolation by environment; scan history and artifacts; rotate exposed credentials if any.
- [ ] SEC-04 Validate input/file limits and error redaction; test isolation between public/admin environments and synthetic/trusted records.
- [ ] SEC-05 Publish privacy, terms, independent/non-endorsement notice, responsible-use and data correction policy; verify applicable Ghana requirements before launch.
- [ ] SEC-06 Add structured logs without secrets, uptime/latency/error dashboards, alert routing and runbooks; test incident response.

## P1 — public web portal and accessibility
- [ ] W-01 Complete Today and Archive with provenance, freshness, real/synthetic labels, game/date/number filters, pagination and graceful empty/error states.
- [ ] W-02 Design accessible responsive layout; verify touch targets, keyboard, focus, contrast, screen reader, 200% zoom, 360/390/768/1024/1440px and slow network.
- [ ] W-03 Archive detail: separate ordered winning/machine sets, source, correction history, accessible copy and authorized export.
- [ ] W-04 Add historical research dashboard: descriptive counts, distributions, coverage, missingness, date/game filters and methodology; avoid predictive claims.
- [ ] W-05 Add personal archive bookmarks/research notes if needed; no betting slips or wagering integrations; secure account ownership and deletion.
- [ ] W-06 Optimize bundle, cache, loading states, metadata and browser compatibility; test end-to-end with verified fixtures.

## P1 — statistical research and model evaluation
- [ ] R-01 Define research questions and data dictionary; assess sample sufficiency and permission for research/training.
- [ ] R-02 Implement reproducible historical frequency, co-occurrence and distribution diagnostics with uncertainty and multiple-testing controls; explain random fluctuations.
- [ ] R-03 Establish fair random baseline and chronological holdout; prevent future leakage and train/test overlap; compare metrics to chance, document uncertainty.
- [ ] R-04 Version approved datasets, experiment definitions, seeds, metrics and model cards; record negative results; no fabricated accuracy.
- [ ] R-05 Independently review evaluation, bias, stability and calibration. Do not publish actionable picks or claim a reliable edge without compelling independent evidence; default to descriptive research.
- [ ] R-06 Build transparent methodology pages and regression tests for historical calculations; display limits and data gaps.

## P1 — administration
- [ ] A-01 Verify import/review/source health workflows, responsive tables, permissions, evidence and correction paths.
- [ ] A-02 Add audit event search, filters, import history, failed sync diagnosis, health indicators and user/role administration.
- [ ] A-03 Implement operational dashboards, safe retries, reconciliation and export permission gates.
- [ ] A-04 Document daily operations, onboarding, recovery, support and accessible admin flows.

## P0/P1 — GitHub-first CI, releases and deployment
- [ ] REL-01 Verify existing runtime topology and authorized project paths read-only; do not touch unrelated apps.
- [ ] REL-02 Decide Cloudflare production configuration based on existing architecture; obtain authorized D1/R2/Worker resources and scoped deploy credentials (BLOCKED if unavailable).
- [ ] REL-03 Configure separate preview/staging/production, migrations and secrets. Fail closed on placeholder IDs or synthetic production mode.
- [ ] REL-04 Build immutable release artifact from green commit on Actions; manifest, SHA256, version, dependency inventory, provenance, minimal runtime only.
- [ ] REL-05 Staging deploy from exact artifact; run API, auth, real/synthetic separation, freshness, responsive UI and migration smoke tests.
- [ ] REL-06 Release approval gates: green CI, security, rights, actual data verification, restore rehearsal; production deployment with rollback.
- [ ] REL-07 Verify domain/TLS, health, application version, artifact checksum and monitoring after deployment; record URLs and rollback evidence.
- [ ] REL-08 Audit VPS usage and remove only verified inactive recoverable project copies after preserving legitimate work and rollback. If Cloudflare-only, document no VPS runtime required.
- [ ] REL-09 Maintain release notes, operational runbook, support and periodic restore drills.

## P2 — native applications (only if product scope requires)
- [ ] N-01 Web-first responsive delivery; assess installable PWA and read-only cached archives with explicit freshness.
- [ ] N-02 Evaluate Android/iOS native need after web readiness; shared API/auth, accessibility, privacy, offline and sync behavior; confirm store requirements.
- [ ] N-03 Desktop not assumed required; evaluate demand and approval before Windows/macOS implementation.
- [ ] N-04 If approved, establish GitHub platform CI, signed packaging, store review, secure updates and device tests. No new paid services or distribution accounts without authorization.

## Final certification
- [ ] Q-01 Verify all P0 items, agreed P1 scope, defects and acceptance criteria; cross-browser/device, load, security and backup tests.
- [ ] Q-02 User acceptance with authenticated admin and public research flows; document limitations, no guaranteed prediction.
- [ ] Q-03 Release certificate: commit, workflow, artifact, checksums, environment, smoke results, data provenance, monitoring and rollback evidence.
- [ ] Q-04 Update checkpoint with next actionable item and evidence even if session ends before completion.
