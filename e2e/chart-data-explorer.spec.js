import { test, expect } from "@playwright/test";

// Visible chart-data explorer (roadmap backlog #3): the e1RM trend chart
// already carries its numbers in an sr-only table for screen readers; a
// sighted disclosure now shows the same table on demand. The screen-reader
// table must remain (roadmap wording: "screen-reader data remains available").
test("trend chart offers a visible data table behind a disclosure", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        localStorage.clear();
        sessionStorage.clear();
        const r = indexedDB.deleteDatabase("arise-idb-v1");
        r.onsuccess = r.onerror = r.onblocked = () => resolve();
      }),
  );
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Onboarding" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog
    .getByRole("button", { name: /Explore with sample data/i })
    .click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();

  const explorer = page.getByTestId("trend-data-explorer");
  await explorer.scrollIntoViewIfNeeded();
  await expect(explorer).toBeVisible();

  // Closed by default: the visible table stays out of the layout until asked.
  const table = explorer.getByRole("table");
  await expect(table).not.toBeVisible();

  // The 44px touch floor applies to the disclosure control.
  const summary = explorer.locator("summary");
  const box = await summary.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);

  await summary.click();
  await expect(table).toBeVisible();
  const rows = table.getByRole("row");
  expect(await rows.count()).toBeGreaterThanOrEqual(2); // header + data

  // Every data row shows a session number, a real date and a weight estimate.
  const firstData = rows.nth(1);
  await expect(firstData.getByRole("rowheader")).toHaveText("1");
  await expect(firstData.getByRole("cell").first()).toHaveText(
    /^\d{4}-\d{2}-\d{2}$/,
  );
  await expect(firstData.getByRole("cell").nth(1)).toContainText(/\d/);

  // Screen-reader table still present with the same number of data rows.
  const figure = explorer.locator("..");
  const srRows = figure.locator(".sr-only table tbody tr");
  expect(await srRows.count()).toBe(await table.getByRole("row").count() - 1);
});

test("no explorer when there is nothing logged yet", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        localStorage.clear();
        sessionStorage.clear();
        try {
          const r = indexedDB.deleteDatabase("arise-idb-v1");
          r.onsuccess = r.onerror = r.onblocked = () => resolve();
        } catch {
          resolve();
        }
      }),
  );
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Onboarding" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /Feel better/i }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /Gym/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel(/Bodyweight/i).check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Beginner", exact: true }).click();
  await page.getByRole("button", { name: /3\u00d7/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /Save & continue/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();

  // Fresh profile, no history: no chart, no explorer, no broken surface.
  await expect(page.getByTestId("trend-data-explorer")).toHaveCount(0);
});
