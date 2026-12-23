import { test, expect } from "@playwright/test";

// Workout note snippet picker (roadmap backlog #5): while writing the session
// note, your own recent note text is offered back as wrap-chips; one tap
// appends the full text. Sample data carries note history to render from.
test("session summary offers recent notes and taps one into the field", async ({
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

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first()
    .click();
  const runner = page.getByRole("dialog", { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });

  const group = runner.getByRole("group", { name: "Reuse a recent note" });
  await group.scrollIntoViewIfNeeded();
  await expect(group).toBeVisible();
  const chips = group.getByRole("button");
  const count = await chips.count();
  expect(count).toBeGreaterThanOrEqual(1);
  expect(count).toBeLessThanOrEqual(3);

  // Tap targets stay at the 44px floor.
  const box = await chips.first().boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);

  // One tap appends the chip's full text after what is already written.
  const snippet = await chips.first().getAttribute("title");
  expect(snippet && snippet.trim().length).toBeGreaterThan(0);
  const noteField = runner.getByLabel("Session notes");
  await noteField.fill("Felt heavy");
  await chips.first().click();
  await expect(noteField).toHaveValue(`Felt heavy. ${snippet}`);
});

test("snippet list stays hidden when history has no notes", async ({
  page,
}) => {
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

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first()
    .click();
  const runner = page.getByRole("dialog", { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });

  // A fresh profile has no notes yet: no reuse group, no broken surface.
  await expect(
    runner.getByRole("group", { name: "Reuse a recent note" }),
  ).toHaveCount(0);
  await expect(runner.getByLabel("Session notes")).toBeVisible();
});

test("long recent notes stay fully visible in reuse chips at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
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
  await page.getByRole("button", { name: /Get stronger/i }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Gym" }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel(/Dumbbells/i).click();
  await page.getByLabel(/Bench/i).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Intermediate" }).click();
  await page.getByRole("button", { name: "3×" }).click();
  await page.getByRole("button", { name: "45 min" }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: /Save & continue/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const longNote = "Left shoulder still sore after the press; use less load and keep the last rep slow";
  const header = "Date,Workout Name,Duration,Exercise Name,Set Order,Weight (kg),Reps,Distance,Seconds,Notes,Workout Notes,RPE";
  const row = `2026-12-10 18:00:00,"Recent session",40m,Bench Press,1,70,5,0,0,,"${longNote}",8`;
  await page.getByRole("button", { name: "More", exact: true }).click();
  const input = page
    .locator("label", { hasText: "Import from other apps (CSV)" })
    .locator('input[type="file"]');
  await input.setInputFiles({
    name: "long-note.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([header, row].join("\n"), "utf8"),
  });
  await page
    .getByRole("status")
    .filter({ hasText: /from Strong|imported/i })
    .first()
    .waitFor({ state: "visible", timeout: 10_000 });

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", { name: /Start workout|Start this session/ })
    .first()
    .click();
  const runner = page.getByRole("dialog", { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });
  const chip = runner.getByRole("group", { name: "Reuse a recent note" }).getByRole("button").first();
  await expect(chip).toHaveText(longNote);
  const geometry = await chip.evaluate((el) => ({
    clipped: el.scrollWidth > el.clientWidth + 1,
    unicodeEllipsis: /…/.test(el.textContent || ""),
    width: el.getBoundingClientRect().width,
  }));
  expect(geometry.clipped).toBe(false);
  expect(geometry.unicodeEllipsis).toBe(false);
  expect(geometry.width).toBeGreaterThanOrEqual(43.5);
});
