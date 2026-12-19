import { test, expect } from "@playwright/test";

// Weekly volume on Progress: hard sets per week from the logged history, a
// tappable bar per week and a muscle-by-muscle detail. Sample data supplies
// about five weeks of logged sessions.
test("weekly volume shows eight weeks and a detail for the tapped week", async ({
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
  await page
    .getByRole("button", { name: /^Progress$/ })
    .first()
    .click();

  const card = page.getByTestId("weekly-volume");
  await expect(card).toBeVisible({ timeout: 15_000 });
  const bars = card.getByTestId("weekly-volume-bar");
  await expect(bars).toHaveCount(8);
  // Newest week is selected first and says it is still in progress.
  await expect(card.getByTestId("weekly-volume-detail")).toContainText(
    "(so far)",
  );

  // An older week with sessions shows muscles and its sessions.
  const older = bars.nth(4);
  await older.click();
  await expect(older).toHaveAttribute("aria-pressed", "true");
  const detail = card.getByTestId("weekly-volume-detail");
  await expect(detail).not.toContainText("(so far)");
  await expect(detail).toContainText(/hard sets/);
  // Every bar is a 44px tap target in BOTH dimensions: the row scrolls
  // horizontally instead of shrinking bars below 44px on narrow screens.
  const sizes = await bars.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { w: r.width, h: r.height };
    }),
  );
  expect(sizes.length).toBe(8);
  for (const { w, h } of sizes) {
    expect(w).toBeGreaterThanOrEqual(43.5);
    expect(h).toBeGreaterThanOrEqual(44);
  }
});

test("weekly volume honours the in-app reduce-motion preference", async ({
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

  await page.getByRole("button", { name: "More", exact: true }).click();
  const reduce = page.getByRole("checkbox", { name: /Reduce motion/i });
  await expect(reduce).toBeVisible({ timeout: 10_000 });
  await reduce.check();
  await expect(page.locator("html")).toHaveClass(/reduce-motion/);

  await page.getByRole("button", { name: "Progress", exact: true }).click();
  const card = page.getByTestId("weekly-volume");
  await expect(card).toBeVisible({ timeout: 15_000 });
  const older = card.getByTestId("weekly-volume-bar").nth(4);
  const olderLabel = await older.getAttribute("aria-label");
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.__weeklyMotionCalls = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      window.__weeklyMotionCalls.push({
        label: this.getAttribute("aria-label"),
        behavior: options?.behavior,
      });
      return original.call(this, options);
    };
  });

  await older.click();
  await expect
    .poll(() =>
      page.evaluate(
        (label) =>
          window.__weeklyMotionCalls.some((call) => call.label === label),
        olderLabel,
      ),
    )
    .toBe(true);
  const behavior = await page.evaluate((label) => {
    const calls = window.__weeklyMotionCalls.filter(
      (call) => call.label === label,
    );
    return calls[calls.length - 1]?.behavior;
  }, olderLabel);
  expect(behavior).toBe("auto");
});
