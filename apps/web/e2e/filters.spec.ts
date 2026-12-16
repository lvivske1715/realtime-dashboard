import { expect, test } from "@playwright/test";

test("filters from the URL survive a page refresh", async ({ page }) => {
  await page.goto("/?sort=price&dir=desc&q=BTC");
  await page.reload();
  await expect(page.getByTestId("active-sort")).toHaveText("price desc");
  await expect(page.getByTestId("active-query")).toHaveText("BTC");
});

test("invalid filters in the URL fall back to defaults", async ({ page }) => {
  await page.goto("/?sort=nope&dir=sideways");
  await expect(page.getByTestId("active-sort")).toHaveText("symbol asc");
});
