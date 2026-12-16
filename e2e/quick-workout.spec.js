import { test, expect } from "@playwright/test";

// Quick workout: pick lifts on Today, start an unplanned session. Sample data
// supplies a history so "Same as last time" and "Rested muscles" have lifts.
test("a quick workout can be assembled from a shortcut and started", async ({ page }) => {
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
  await dialog.getByRole("button", { name: /Explore with sample data/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  await page.getByTestId("quick-workout-open").click();
  const sheet = page.getByTestId("quick-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("quick-start")).toBeDisabled();

  await sheet.getByTestId("quick-upper").click();
  await expect(sheet.getByTestId("quick-note")).toContainText(/Upper body/);
  const picked = sheet.getByTestId("quick-picked").getByRole("listitem");
  expect(await picked.count()).toBeGreaterThan(0);

  // Remove one, add one by search, start.
  await picked.first().getByRole("button", { name: /^Remove / }).click();
  await sheet.getByTestId("quick-search").fill("curl");
  await sheet.getByTestId("quick-results").getByRole("button").first().click();
  const count = await picked.count();
  await sheet.getByTestId("quick-start").click();

  await expect(sheet).toBeHidden();
  const runner = page.getByRole("dialog", { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 10_000 });
  await expect(runner).toContainText("Quick workout");
  expect(count).toBeGreaterThan(0);
});

// Hevy parity (Inspicado screens, 2026-12-15): the unfiltered picker leads
// with recently logged lifts; searching steps the group aside.
test("recently logged lifts lead the quick picker until a search starts", async ({ page }) => {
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
  await dialog.getByRole("button", { name: /Explore with sample data/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  await page.getByTestId("quick-workout-open").click();
  const sheet = page.getByTestId("quick-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("quick-recent-heading")).toBeVisible();
  const recent = sheet.getByTestId("quick-recent").getByRole("listitem");
  expect(await recent.count()).toBeGreaterThan(0);

  // A recent lift adds like any other, and then leaves the recent group.
  await recent.first().getByRole("button").click();
  await expect(sheet.getByTestId("quick-picked").getByRole("listitem")).toHaveCount(1);
  await expect(sheet.getByTestId("quick-start")).toContainText(/Start 1 lift/);

  // Searching replaces the recent group with plain ranked results.
  await sheet.getByTestId("quick-search").fill("curl");
  await expect(sheet.getByTestId("quick-recent-heading")).toBeHidden();
  await expect(sheet.getByTestId("quick-results").getByRole("button").first()).toBeVisible();
});

// Programme pause (2026-12-15): Train offers the break; Today swaps the hero
// for a paused card (no missed-session debt); resuming restores the hero.
test("pausing the programme swaps the Today hero for a paused card, resume restores it", async ({ page }) => {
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
  const onboarding = page.getByRole("dialog", { name: "Onboarding" });
  await expect(onboarding).toBeVisible({ timeout: 15_000 });
  await onboarding.getByRole("button", { name: /Explore with sample data/i }).click();
  await expect(onboarding).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Demo mode banner" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Train", exact: true }).click();
  await page.locator("summary", { hasText: "Take a break" }).click();
  await page.getByTestId("pause-1w").click();
  await expect(page.getByTestId("programme-paused-train")).toContainText(/Paused until/);

  await page.getByRole("button", { name: "Today", exact: true }).click();
  const paused = page.getByTestId("programme-paused");
  await expect(paused).toBeVisible({ timeout: 15_000 });
  await expect(paused.getByRole("heading", { name: "Programme paused" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Today's workout" })).toBeHidden();

  await paused.getByRole("button", { name: "Resume programme" }).click();
  await expect(paused).toBeHidden();
  await expect(page.getByRole("region", { name: "Today's workout" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Welcome back/)).toBeVisible();
});
