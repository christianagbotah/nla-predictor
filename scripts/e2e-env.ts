import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BACKUP = "e2e-dev-vars.backup";
const NONE_MARKER = "e2e-dev-vars.none";

function paths(root: string) {
  const stateDir = join(root, ".wrangler");
  return {
    stateDir,
    devVars: join(root, ".dev.vars"),
    backup: join(stateDir, BACKUP),
    noneMarker: join(stateDir, NONE_MARKER),
  };
}

export function restoreE2eDevVars(root: string): void {
  const target = paths(root);
  if (existsSync(target.backup)) {
    copyFileSync(target.backup, target.devVars);
    rmSync(target.backup, { force: true });
    rmSync(target.noneMarker, { force: true });
    return;
  }
  if (existsSync(target.noneMarker)) {
    rmSync(target.devVars, { force: true });
    rmSync(target.noneMarker, { force: true });
  }
}

export function installE2eDevVars(root: string, content: string): void {
  const target = paths(root);
  mkdirSync(target.stateDir, { recursive: true });

  // Recover from an interrupted prior E2E run before taking a fresh backup.
  if (existsSync(target.backup) || existsSync(target.noneMarker)) {
    restoreE2eDevVars(root);
  }

  if (existsSync(target.devVars)) {
    copyFileSync(target.devVars, target.backup);
  } else {
    writeFileSync(target.noneMarker, "no prior .dev.vars\n", "utf8");
  }
  writeFileSync(target.devVars, content, "utf8");
}
