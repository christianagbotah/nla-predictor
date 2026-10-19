import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const sourceId = "source-synthetic-preview";
const previewToken = "e2e-preview-token";

async function previewAndCommit(page: import("@playwright/test").Page, fixture: string) {
  await page.getByLabel("Source ID").fill(sourceId);
  await page.getByLabel("Data status").selectOption("synthetic");
  await page.getByLabel("CSV file").setInputFiles(resolve(`fixtures/import/${fixture}`));
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByRole("button", { name: "Commit reviewed rows" })).toBeVisible();
  await page.getByRole("button", { name: "Commit reviewed rows" }).click();
  await expect(page.getByRole("status")).toContainText("staged");
}

test("admin can preview missing machines, stage a conflict and resolve it without hiding history", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("Preview token").fill(previewToken);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Import draws" })).toBeVisible();

  await page.getByLabel("Source ID").fill(sourceId);
  await page.getByLabel("Data status").selectOption("synthetic");
  await page.getByLabel("CSV file").setInputFiles(resolve("fixtures/import/valid-without-machines.csv"));
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText("Machine numbers: Not supplied")).toBeVisible();
  await page.getByRole("button", { name: "Commit reviewed rows" }).click();
  await expect(page.getByRole("status")).toContainText("1 staged");

  await previewAndCommit(page, "conflicting-source.csv");

  await page.getByRole("button", { name: "Reviews" }).click();
  await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  const conflictCard = page.locator(".review-card").filter({ hasText: "disagrees with the currently published number sets" });
  await expect(conflictCard).toBeVisible();
  await expect(conflictCard.getByText("Revision history")).toBeVisible();
  await expect(conflictCard.getByText("Currently published revision")).toBeVisible();

  await page.getByLabel("Review actor").fill("e2e-admin");
  await page.getByLabel("Decision reason").fill("Synthetic conflict intentionally rejected by E2E");
  await conflictCard.getByRole("button", { name: "Reject incoming revision" }).click();
  await page.getByRole("button", { name: "Confirm reject" }).click();
  await expect(page.getByRole("status")).toContainText("Revision rejected.");
});
