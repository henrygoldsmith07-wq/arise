import { test, expect } from "@playwright/test";

// Catalogue search quality: the Exercises tab's search used to miss what
// people actually type ("push up", "pushups", "squats"), because it matched
// raw substrings only. It now shares the onboarding picker's forgiving
// matcher, and an empty result offers a way out instead of a dead end.
test("catalogue search finds Push-up however it is spelled", async ({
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

  await page.getByRole("button", { name: "Exercises", exact: true }).click();
  const search = page.getByLabel("Search exercises");
  await expect(search).toBeVisible({ timeout: 15_000 });

  for (const spelling of ["push up", "pushups", "pressups"]) {
    await search.fill(spelling);
    await expect(page.getByText("Push-up", { exact: true })).toBeVisible();
  }
});

test("a dead-end search offers Clear filters instead of silence", async ({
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

  await page.getByRole("button", { name: "Exercises", exact: true }).click();
  const search = page.getByLabel("Search exercises");
  await expect(search).toBeVisible({ timeout: 15_000 });
  await search.fill("zzqxv");
  const empty = page.getByTestId("catalogue-empty");
  await expect(empty).toBeVisible();
  await expect(page.getByText(/No exercises match those filters/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(1);

  await empty.getByRole("button", { name: "Clear filters" }).click();
  await expect(empty).toBeHidden();
  await expect(search).toHaveValue("");
  await expect(page.getByText("Push-up", { exact: true })).toBeVisible();
});
