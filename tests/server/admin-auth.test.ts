import { describe, expect, it } from "vitest";
import {
  createAdminSessionValue,
  verifyAdminSessionValue,
} from "../../src/server/auth/admin-session";

const secrets = {
  previewToken: "preview-secret-token",
  sessionSecret: "session-signing-secret-with-enough-entropy",
};
const now = Date.UTC(2026, 9, 19, 12, 0, 0);

describe("admin session signing", () => {
  it("rejects an invalid preview token", async () => {
    await expect(createAdminSessionValue("wrong", secrets, now)).resolves.toBeNull();
  });

  it("creates a signed session value without returning the raw preview token", async () => {
    const value = await createAdminSessionValue(secrets.previewToken, secrets, now);

    expect(value).toBeTruthy();
    expect(value).not.toContain(secrets.previewToken);
    await expect(verifyAdminSessionValue(value!, secrets.sessionSecret, now + 1000)).resolves.toBe(true);
  });

  it("rejects a tampered session value", async () => {
    const value = await createAdminSessionValue(secrets.previewToken, secrets, now);
    const tampered = `${value!.slice(0, -1)}${value!.endsWith("a") ? "b" : "a"}`;

    await expect(verifyAdminSessionValue(tampered, secrets.sessionSecret, now + 1000)).resolves.toBe(false);
  });

  it("rejects an expired session value", async () => {
    const value = await createAdminSessionValue(secrets.previewToken, secrets, now, 60_000);
    await expect(verifyAdminSessionValue(value!, secrets.sessionSecret, now + 60_001)).resolves.toBe(false);
  });
});
