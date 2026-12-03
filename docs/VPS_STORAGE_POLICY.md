# NLA Predictor — permanent VPS storage policy

Effective 2026-12-03 UTC. Repository remains private. Applies only to NLA Predictor, separately to each authorized deployment environment.

## Ownership and architecture

GitHub is canonical for source, reviews, CI, checksums, durable versioned Releases and rollback documentation. Build, typecheck, test, security review, package and publish on GitHub-hosted runners. Do not recreate a VPS source checkout or install build dependencies there. Existing Cloudflare Worker/D1/R2 design is retained until production topology is certified; do not invent a VPS deployment. Native installers, if ever approved, belong in durable GitHub Releases, not VPS build workspaces.

Canonical VPS entry: /home/lightworld/webapps/nla-predictor. Protect its .wrangler state, databases, WALs, uploads, credentials, configs and existing dist until runtime status is verified. Protect /var/backups/nla-predictor. No routine backup expiration. Preserve all customer/financial/audit/transaction data, secrets, certificates, necessary models/datasets and active dependencies. Never upload sensitive operational data or databases to GitHub. No global pruning or cross-project cleanup.

## Thresholds and central monitoring

| Root filesystem utilization | Action |
|---|---|
| <65% | Healthy |
| 65–<75% | Monitor |
| 75–<85% | Warning; proactive audit |
| 85–<90% | Mandatory verified cleanup |
| >=90% | Critical; defer discretionary VPS builds, escalate shared incident |

Read the existing central /usr/local/sbin/lightworld-storage-watch status and shared deployment policy. No new global cron or competing monitor. Report project allocated bytes separately from shared free-space changes.

## Retention and release gates

Keep current verified active production and previous compatible known-good production release per environment. Document temporary exceptions with reason, owner, review date and release IDs. A Git branch is source recovery, not a production rollback artifact. Require a durable GitHub Release asset for each candidate, downloadable using scoped credentials, independently verify SHA256 and commit/CI provenance, rehearse restoration and schema compatibility. Expiring Actions artifacts alone are insufficient. If fewer than two verified releases exist, preserve all candidates and refuse destructive retention.

Before apply, deployment and cleanup must share /run/lock/nla-predictor-cleanup.lock (or certified central lock adapter). Inventory exact resolved paths; reject unknown ownership, unexpected layouts, symlinks, mount/bind boundaries, dirty/unpushed work, active service references, deployment activity, or unverified backup/recovery. Inspect process cwd/exe/fds/maps, PM2, systemd, web/proxy/Webuzo, containers/volumes, cron, runners and active/rollback pointers. Require root-owned, immutable release manifest and health receipts, not caller-supplied unverified booleans. Recheck immediately before deletion; never use wildcards or global Docker prune. Git-aware removal for worktrees. Log each path, byte count, checksum/release evidence, reason, UTC, before/after usage and health outcome.

After deployment smoke tests (web/API/auth/admin/database/workers/schedules/media/integrations as applicable), execute the certified retention adapter under that same lock; stop on failure, preserve rollback and restore if needed. Cloudflare-only deployments use provider version/rollback controls; never create artificial VPS release roots.

## Maintenance implementation and activation status

Run `python3 scripts/vps-storage-audit.py --dry-run` on the authorized host using the reviewed GitHub revision; no persistent checkout needed. It inventories fixed project-owned roots, reports threshold severity and refuses apply. Run `--self-test` for threshold and two-anchor planning tests. Candidate planning is review-only; supplied IDs are not independent recovery evidence. It does not automatically delete, rotate logs, or expire files. Until topology and actual release artifacts are verified, this is the intended fail-closed mode, not a completed destructive retention adapter. No additional VPS cron is installed.

When a certified deployment is available, integrate this preflight with the existing deployment/central monitor, then implement and test the locked apply adapter with verified release downloads, recovery receipts, dependency checks, idempotent deletion/audit, and rollback drills. Expire only registered project-specific temporary artifacts with proven inactivity and recoverability. Rotate/compress only identified project logs under an approved retention policy; never erase essential audit records. No log path is presently certified. Require tests for lock contention, missing anchors, checksum failure, symlink/mount escape, active reference, backup failure, interrupted cleanup and repeat execution.

## Current status

2026-12-03: no verified NLA VPS service or named Docker runtime found; application directory remains 8,560,640 allocated bytes after prior consolidation. No GitHub Releases listed by authenticated gh release list. Preserve existing dist and local SQLite state. Root-only local backup checksum passed; shared backup/verification services succeeded, but NLA off-host recovery is not certified. No production health/rollback claim. See EXECUTION_BACKLOG.md for evidence and open gates.
