import { test, expect } from "@playwright/test";

// Faster profile re-editing (roadmap backlog #4): reopening "Edit onboarding"
// used to force a linear walk through all five steps with Save only on the
// last one. Editors now get jump chips and a "Save changes" button on every
// step. First-run users see neither: nothing changes about onboarding itself.
test("editing jumps straight to a step and saves from there", async ({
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

  // First run: no jump chips, no save shortcut, the classic walk.
  await expect(dialog.getByTestId("onboarding-step-jumps")).toHaveCount(0);
  await expect(dialog.getByTestId("onboarding-save-changes")).toHaveCount(0);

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

  // Reopen as an editor: chips appear and the current step is marked.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Edit onboarding" }).click();
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const jumps = dialog.getByTestId("onboarding-step-jumps");
  await expect(jumps).toBeVisible();
  const chips = jumps.getByRole("button");
  expect(await chips.count()).toBe(5);
  await expect(chips.first()).toHaveAttribute("aria-current", "step");
  await expect(dialog.getByText("New to training? Start here")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Explore with sample data/i })).toHaveCount(0);
  for (let i = 0; i < await chips.count(); i += 1) {
    const box = await chips.nth(i).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  }

  // Jump straight to the kit step, change one answer, save from there.
  await chips.filter({ hasText: "Kit" }).click();
  await expect(dialog.getByRole("heading", { name: "What kit do you have?" })).toBeFocused();
  await expect(
    dialog.getByText(/Pick everything you can use today/),
  ).toBeVisible();
  await dialog.getByLabel(/Barbell/i).check();
  await expect(dialog.getByLabel(/Bodyweight/i)).toBeChecked();
  await dialog.getByTestId("onboarding-save-changes").click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Edit onboarding" })).toBeFocused();

  // The change really stuck, alongside the answers that were not touched.
  await page.getByRole("button", { name: "Edit onboarding" }).click();
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog
    .getByTestId("onboarding-step-jumps")
    .getByRole("button")
    .filter({ hasText: "Kit" })
    .click();
  await expect(dialog.getByLabel(/Barbell/i)).toBeChecked();
  await expect(dialog.getByLabel(/Bodyweight/i)).toBeChecked();

  await dialog
    .getByTestId("onboarding-step-jumps")
    .getByRole("button")
    .filter({ hasText: "Fine-tune" })
    .click();
  await expect(dialog.getByRole("button", { name: /Skip these/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Save & continue" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit onboarding" })).toBeFocused();
});
