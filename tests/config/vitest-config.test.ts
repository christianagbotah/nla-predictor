import { describe, expect, it } from "vitest";
import config from "../../vitest.config";

describe("Vitest workspace isolation", () => {
  it("excludes nested git worktrees from test discovery", () => {
    const exclude = (config as { test?: { exclude?: string[] } }).test?.exclude ?? [];

    expect(exclude).toContain(".worktrees/**");
  });

  it("bounds worker concurrency to the four-CPU project runner", () => {
    const maxWorkers = (config as { test?: { maxWorkers?: number } }).test?.maxWorkers;

    expect(maxWorkers).toBe(4);
  });
});
