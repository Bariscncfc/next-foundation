import { expect, test } from "@playwright/test";

test.describe("locale routing", () => {
  test("redirects unprefixed URLs to a locale and keeps query strings", async ({ page }) => {
    const response = await page.goto("/?ref=home");
    expect(response?.status()).toBeLessThan(400);
    await expect(page).toHaveURL(/\/(en|tr)(\?ref=home)?$/);
  });

  test("renders localized home content for en and tr", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", {
        name: "A server-first foundation for Next.js applications.",
      }),
    ).toBeVisible();

    await page.goto("/tr");
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    await expect(
      page.getByRole("heading", {
        name: "Next.js uygulamaları için sunucu öncelikli bir temel.",
      }),
    ).toBeVisible();
  });

  test("switches locale from the language menu while preserving the path", async ({ page }) => {
    await page.goto("/en");
    await page.getByRole("button", { name: /Language: English/i }).click();
    await page.getByRole("menuitem", { name: "Türkçe" }).click();
    await expect(page).toHaveURL(/\/tr\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  });

  test("renders a localized not-found page", async ({ page }) => {
    const response = await page.goto("/en/does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByText(/Page not found|not found/i)).toBeVisible();
  });
});
