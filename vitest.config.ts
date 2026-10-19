import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    passWithNoTests: false,
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".worktrees/**"],
  },
});
