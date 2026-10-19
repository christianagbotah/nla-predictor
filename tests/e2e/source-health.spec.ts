import { expect, test } from "@playwright/test";

const previewToken = "e2e-preview-token";

test("admin can inspect and transiently probe the pending source without leaking it publicly", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin");
  await page.getByLabel("Preview token").fill(previewToken);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Import draws" })).toBeVisible();

  await page.getByRole("button", { name: "Sources" }).click();
  await expect(page.getByRole("heading", { name: "Source health" })).toBeVisible();
  await expect(page.getByRole("button", { name: "NLA / 590Mobile results candidate" })).toBeVisible();

  const permissions = page.getByLabel("Permission status");
  await expect(permissions).toContainText("Retrieval");
  await expect(permissions).toContainText("Persistence");
  await expect(permissions).toContainText("Redistribution");
  await expect(permissions).toContainText("Training");

  await expect(page.getByText("Midweek", { exact: true })).toBeVisible();
  await expect(page.getByText("National Weekly", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Acquire results" })).toBeDisabled();

  await page.getByRole("button", { name: "Run transient probe" }).click();
  const probeStatus = page.getByRole("status").filter({ hasText: "Probe finished" });
  await expect(probeStatus).toContainText("Probe finished: 9 observed");
  await expect(probeStatus).toContainText("1 excluded");
  await expect(probeStatus).toContainText("1 unresolved");

  const publicResponse = await request.get("/api/v1/draws?pageSize=100");
  expect(publicResponse.ok()).toBeTruthy();
  const publicText = await publicResponse.text();
  expect(publicText).not.toContain("source-nla-590-candidate");
  expect(publicText).not.toContain("900008");

  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(noOverflow).toBe(true);
});
