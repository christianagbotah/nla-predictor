import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    passWithNoTests: false,
    maxWorkers: 4,
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".worktrees/**"],
  },
});
