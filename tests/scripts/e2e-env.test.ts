import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installE2eDevVars, restoreE2eDevVars } from "../../scripts/e2e-env";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function root() {
  const value = mkdtempSync(join(tmpdir(), "nla-e2e-vars-"));
  roots.push(value);
  return value;
}

describe("E2E dev-var lifecycle", () => {
  it("removes E2E-only vars when no local dev vars existed before the run", () => {
    const cwd = root();
    installE2eDevVars(cwd, "TOKEN=test\nSECRET=value\n");
    expect(readFileSync(join(cwd, ".dev.vars"), "utf8")).toContain("TOKEN=test");

    restoreE2eDevVars(cwd);
    expect(existsSync(join(cwd, ".dev.vars"))).toBe(false);
  });

  it("restores pre-existing local dev vars after the E2E run", () => {
    const cwd = root();
    writeFileSync(join(cwd, ".dev.vars"), "REAL_LOCAL_SECRET=keep-me\n", "utf8");

    installE2eDevVars(cwd, "TOKEN=test\n");
    expect(readFileSync(join(cwd, ".dev.vars"), "utf8")).toBe("TOKEN=test\n");

    restoreE2eDevVars(cwd);
    expect(readFileSync(join(cwd, ".dev.vars"), "utf8")).toBe("REAL_LOCAL_SECRET=keep-me\n");
  });
});
