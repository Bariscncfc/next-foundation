import { expect, test } from "@playwright/test";

test.describe("home page", () => {
  test("exposes theme controls and does not index by default", async ({ page }) => {
    await page.goto("/en");

    await expect(page.getByRole("button", { name: /Change theme|theme/i })).toBeVisible();
    const robots = await page.locator('meta[name="robots"]').getAttribute("content");
    expect(robots).toMatch(/noindex/i);
  });
});
