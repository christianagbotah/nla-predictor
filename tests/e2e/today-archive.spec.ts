import { expect, test, type Page } from "@playwright/test";

const widths = [360, 390, 768, 1024, 1440];

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

for (const width of widths) {
  test(`Today and Archive remain usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");

    await expect(page.getByRole("status")).toContainText("Sample data — not live NLA results");
    await expect(page.getByRole("heading", { name: "National Weekly Lotto" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const archiveButton = page.getByRole("button", { name: "Archive" });
    await archiveButton.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Archive" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Sample data — not live NLA results");
    await expect(page.getByText(/missing dates can represent source or verification gaps/i)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
}

test("Today and Archive remain reachable at a 200% page scale", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });

  await expect(page.getByRole("heading", { name: "National Weekly Lotto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
  await page.getByRole("button", { name: "Archive" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Archive" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search archive" })).toBeVisible();
});
