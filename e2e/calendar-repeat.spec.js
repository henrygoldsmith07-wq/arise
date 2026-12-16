import { test, expect } from "@playwright/test";

// Progress: the training calendar marks trained days, and Repeat on a history
// row starts that session's lifts as a Quick workout.
test("training calendar and repeat-a-workout", async ({ page }) => {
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
  await page.getByRole("button", { name: /^Progress$/ }).first().click();

  const cal = page.getByTestId("training-calendar");
  await cal.scrollIntoViewIfNeeded();
  await expect(cal).toBeVisible();
  // Walk back until a month with training shows (demo history is recent).
  for (let i = 0; i < 3 && !(await cal.locator('[aria-label$=", trained"]').count()); i++) {
    await cal.getByRole("button", { name: "Previous month" }).click();
  }
  await expect(cal.locator('[aria-label$=", trained"]').first()).toBeVisible();
  expect((await cal.getByRole("button", { name: "Previous month" }).boundingBox()).height).toBeGreaterThanOrEqual(43.5);

  const day = cal.getByRole("button", { name: /, trained$/ }).first();
  const iso = (await day.getAttribute("aria-label")).split(",")[0];
  await day.press("Enter");
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await expect(cal.getByRole("listitem").first()).toContainText(iso);
  await expect(cal.getByRole("status")).toHaveText(/sessions? on/);
  if (process.env.CALENDAR_SHOTS) await expect(page.getByText(/Demo loaded/i)).toBeHidden({ timeout: 15000 });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    const box = await day.boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
    expect(await cal.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.CALENDAR_SHOTS) await cal.screenshot({ path: process.env.CALENDAR_SHOTS + "/day-" + width + ".png" });
  }
  await day.press("Space");
  await expect(cal.getByRole("list")).toHaveCount(0);
  await day.click();
  await cal.getByRole("button", { name: "Next month" }).click();
  await expect(cal.getByRole("list")).toHaveCount(0);
  await cal.getByRole("button", { name: "Previous month" }).click();
  await day.click();
  const repeat = cal.getByRole("button", { name: /^Repeat / }).first();
  await repeat.scrollIntoViewIfNeeded();
  await repeat.click();
  await expect(page.getByRole("dialog", { name: /Session — Quick workout/ })).toBeVisible({ timeout: 8_000 });
});
