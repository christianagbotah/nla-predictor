#!/usr/bin/env python3
"""Read-only NLA Predictor storage maintenance preflight. No removal capability."""
import argparse
import json
import os
import stat
import subprocess
import sys
from pathlib import Path

APP = Path("/home/lightworld/webapps/nla-predictor")
BACKUP = Path("/var/backups/nla-predictor")
REGISTRY = Path("/root/.config/.wrangler/registry/nla-predictor")
RELEASE_ROOTS = (Path("/home/lightworld/releases/nla-predictor"),
                 APP / "releases")
MONITOR = Path("/usr/local/sbin/lightworld-storage-watch")
LOCK = "/run/lock/nla-predictor-cleanup.lock"

def level(percent):
    return ("critical" if percent >= 90 else "mandatory-cleanup" if percent >= 85
            else "warning" if percent >= 75 else "monitor" if percent >= 65
            else "healthy")

def classify_releases(names, active=None, rollback=None, verified=()):
    """Only plan candidates if both distinct retention anchors and every recovery proof exist."""
    names, verified = set(names), set(verified)
    if not active or not rollback or active == rollback or not {active, rollback} <= names:
        return {"status": "blocked", "reason": "verified active and rollback anchors required", "candidates": []}
    if not names <= verified:
        return {"status": "blocked", "reason": "missing recovery evidence", "candidates": []}
    return {"status": "review-only", "retained": sorted([active, rollback]),
            "candidates": sorted(names - {active, rollback})}

def entry(path):
    try:
        st = path.lstat()
    except FileNotFoundError:
        return {"path": str(path), "exists": False}
    except OSError as exc:
        return {"path": str(path), "status": "blocked: cannot inspect", "errno": exc.errno}
    try:
        resolved = path.resolve(strict=True)
    except (OSError, RuntimeError):
        return {"path": str(path), "status": "blocked: cannot resolve"}
    if stat.S_ISLNK(st.st_mode) or resolved != path:
        return {"path": str(path), "status": "protected: symbolic path"}
    if stat.S_ISDIR(st.st_mode):
        r = subprocess.run(["du", "-s", "-x", "-B1", "--", str(path)],
                           capture_output=True, text=True, timeout=30)
        if r.returncode:
            return {"path": str(path), "status": "blocked: inventory error"}
        size = int(r.stdout.split()[0])
    else:
        size = st.st_blocks * 512
    return {"path": str(path), "exists": True, "allocated_bytes": size}

def inventory():
    v = os.statvfs("/")
    used = v.f_blocks - v.f_bfree
    denom = used + v.f_bavail
    percent = (100 * used + denom - 1) // denom if denom else 100
    data = {"project": "nla-predictor", "mode": "dry-run", "disk_percent": percent,
            "severity": level(percent), "protected": [entry(APP), entry(BACKUP), entry(REGISTRY)],
            "application_entries": [], "release_roots": [], "deletions": [],
            "deployment_lock": LOCK, "central_monitor": str(MONITOR)}
    if APP.is_dir() and APP.resolve() == APP:
        data["application_entries"] = [entry(p) for p in sorted(APP.iterdir())]
    names = []
    for root in RELEASE_ROOTS:
        record = entry(root)
        if record.get("exists") and root.is_dir() and root.resolve() == root:
            record["entries"] = [entry(p) for p in sorted(root.iterdir())]
            names += [str(p) for p in sorted(root.iterdir())]
        data["release_roots"].append(record)
    data["retention"] = classify_releases(names)
    data["activation"] = "blocked: no certified deployment adapter or durable release proofs; no deletion"
    return data

def self_test():
    assert [level(n) for n in (64,65,74,75,84,85,89,90,100)] == [
        "healthy","monitor","monitor","warning","warning","mandatory-cleanup",
        "mandatory-cleanup","critical","critical"]
    assert classify_releases([])["status"] == "blocked"
    assert classify_releases(["a","b","c"], "a","a", ["a","b","c"])["status"] == "blocked"
    assert classify_releases(["a","b","c"], "a","b", ["a","b"])["status"] == "blocked"
    assert classify_releases(["a","b","c"], "a","b", ["a","b","c"])["candidates"] == ["c"]
    assert classify_releases(["a","b"], "a","b", ["a","b"])["candidates"] == []
    assert classify_releases(["a","b"], "a","x", ["a","b"])["status"] == "blocked"
    from unittest.mock import patch
    with patch.object(Path, "lstat", side_effect=PermissionError(13, "denied")):
        result = entry(REGISTRY)
        assert result["status"] == "blocked: cannot inspect" and result["errno"] == 13
    print("PASS: 8 threshold/retention/access-denial assertion groups")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="inventory only (default)")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--apply", action="store_true", help="always refused until deployment adapter certified")
    args = parser.parse_args()
    if args.apply:
        parser.error("deletion disabled: deployment and recovery verification not certified")
    if args.self_test:
        self_test()
    else:
        print(json.dumps(inventory(), indent=2, sort_keys=True))
    return 0

if __name__ == "__main__":
    sys.exit(main())
