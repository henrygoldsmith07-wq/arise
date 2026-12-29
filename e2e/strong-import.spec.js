import { test, expect } from "@playwright/test";
import { skipTour } from './tour.js';

// More → Import from other apps (CSV): a Strong export whose Weight column
// carries no unit is held back until the user says kilograms or pounds; a
// labelled export imports straight away. Either way nothing leaves the
// device and the file is parsed locally in the browser.
async function completeOnboarding(page) {
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "Onboarding" })).toBeVisible({ timeout: 15_000 });
  await skipTour(page);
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
  await expect(page.getByRole("dialog", { name: "Onboarding" })).toBeHidden();
}

const HEAD = "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE";
const STRONG_ROWS = [
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Bench Press,W,44,10,0,0,,,',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Bench Press,1,220,5,0,0,,,8',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Leg Press,1,180,12,0,0,,,',
];
const PLAIN_WEIGHT_CSV = [HEAD, ...STRONG_ROWS].join("\n");
const KG_LABELLED_CSV = PLAIN_WEIGHT_CSV.replace(",Weight,", ",Weight (kg),");

async function pickAppCsv(page, csv) {
  const input = page.locator("label", { hasText: "Import from other apps (CSV)" }).locator('input[type="file"]');
  await input.setInputFiles({ name: "strong-export.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
}

test("unlabelled Strong weights are held back until the user picks the unit", async ({ page }) => {
  await completeOnboarding(page);
  await page.getByRole("button", { name: "More", exact: true }).click();

  await pickAppCsv(page, PLAIN_WEIGHT_CSV);
  await expect(page.getByRole("dialog", { name: "Strong weight unit" })).toBeVisible();
  await expect(page.getByText(/Imported .* exercises/)).toHaveCount(0);

  await page.getByTestId("strong-unit-lb").click();
  await expect(page.getByRole("status").filter({ hasText: /from Strong/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /pounds converted to kilograms/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /1 warm-up set left out/ })).toBeVisible();

  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByText("Showing 1 of 1 sessions")).toBeVisible();
});

test("a Strong export labelled Weight (kg) imports without being asked", async ({ page }) => {
  await completeOnboarding(page);
  await page.getByRole("button", { name: "More", exact: true }).click();

  await pickAppCsv(page, KG_LABELLED_CSV);
  await expect(page.getByRole("status").filter({ hasText: /from Strong/ })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Strong weight unit" })).toHaveCount(0);

  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByText("Showing 1 of 1 sessions")).toBeVisible();
});
