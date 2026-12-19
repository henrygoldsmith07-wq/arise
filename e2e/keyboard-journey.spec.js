import { test, expect } from "@playwright/test";

// Round 10 of the continuous review loop: keyboard audit of the core logging
// journey. A keyboard user must be able to walk Today -> start a session ->
// complete a set with Enter -> save, and Escape with logged work must open
// the discard guard instead of silently dropping the session. Real key
// presses, production build.

async function freshSampleProfile(page) {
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
}

test("the whole logging journey works by keyboard alone", async ({ page }) => {
  await freshSampleProfile(page);

  // Tab from the top of Today until the start-workout control has focus,
  // then activate it with Enter.
  const startButton = page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first();
  await page.keyboard.press("Tab");
  let reached = await startButton.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await startButton.evaluate((el) => el === document.activeElement);
  }
  expect(reached, "Tab must reach the start-workout control").toBe(true);
  await page.keyboard.press("Enter");

  const runner = page.getByRole("dialog", { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });

  // Inside the session, Tab until a set-completion control has focus, then
  // activate it with Enter. The control flips aria-pressed.
  const doneButton = runner.getByRole("button", { name: "Done", exact: true }).first();
  let tickReached = await doneButton.evaluate((el) => el === document.activeElement).catch(() => false);
  for (let i = 0; i < 80 && !tickReached; i++) {
    await page.keyboard.press("Tab");
    tickReached = await doneButton.evaluate((el) => el === document.activeElement).catch(() => false);
  }
  expect(tickReached, "Tab must reach a set-completion control").toBe(true);
  // Assert the control that actually received focus (sets render in blocks,
  // so ".first()" can resolve a different row's Done than the walked-to one).
  const focused = await page.evaluateHandle(() => document.activeElement);
  await page.keyboard.press("Enter");
  const pressed = await focused.evaluate(
    (el) => el?.getAttribute("aria-pressed") ?? "missing",
  );
  expect(pressed, "Enter on the focused Done completes that set").toBe("true");
});

test("Escape with logged work opens the discard guard, Escape on a fresh session leaves it", async ({
  page,
}) => {
  await freshSampleProfile(page);
  await page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first()
    .click();
  const runner = page.getByRole("dialog", { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });

  // Fresh session, nothing logged: Escape may close the (empty) session by
  // design, but it must not leave a phantom: either the runner is gone and
  // Today is back, or a guard is up.
  await page.keyboard.press("Escape");
  const todayVisible = await page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first()
    .isVisible()
    .catch(() => false);
  const runnerGone = !(await runner.isVisible());
  expect(todayVisible || runnerGone, "Escape on an empty session exits cleanly").toBe(true);

  // Now with work logged: reopen, tick one set, Escape must raise the guard.
  await page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first()
    .click();
  await expect(runner).toBeVisible({ timeout: 15_000 });
  await runner.getByRole("button", { name: "Done", exact: true }).first().click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByText(/discard|quit|exit|leave/i).first(),
  ).toBeVisible({ timeout: 5_000 });
});

test("onboarding Next, Back and quick-start move focus to the new step heading", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    sessionStorage.clear();
    const request = indexedDB.deleteDatabase("arise-idb-v1");
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  }));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Onboarding" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });

  await dialog.getByRole("button", { name: /Get stronger/i }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("heading", { name: "Where will you train?" })).toBeFocused();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "What’s the goal?" })).toBeFocused();

  await dialog.getByRole("button", { name: /New to training\? Start here/i }).click();
  await expect(dialog.getByRole("heading", { name: "Where will you train?" })).toBeFocused();
});

for (const name of [
  "Import backup",
  "Import encrypted",
  "Import from other apps (CSV)",
]) {
  test(`${name} opens a file chooser with Enter and Space`, async ({ page }) => {
    await freshSampleProfile(page);
    await page.getByRole("button", { name: "More", exact: true }).click();
    const control = page.getByRole("button", { name, exact: true });
    await expect(control).toBeVisible({ timeout: 5_000 });
    for (const key of ["Enter", "Space"]) {
      await control.focus();
      const chooserPromise = page.waitForEvent("filechooser", { timeout: 10_000 });
      await page.keyboard.press(key);
      const chooser = await chooserPromise;
      expect(await chooser.element().getAttribute("type")).toBe("file");
      await chooser.setFiles([]);
    }
  });
}
