import { test, expect } from "@playwright/test";

// Round 11: per-session archive browsing with selective restore. Bulk
// archive/restore already shipped; this pins the new More → Storage health →
// "Browse archived sessions" flow: only old sessions are listed, the filter
// narrows the list, and restoring one session returns exactly that session
// to live history while the rest stay archived.
async function completeOnboarding(page) {
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "Onboarding" })).toBeVisible({ timeout: 15_000 });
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

const HEAD = "Date,Workout Name,Duration,Exercise Name,Set Order,Weight (kg),Reps,Distance,Seconds,Notes,Workout Notes,RPE";
// Two sessions older than a year and one recent one: only the old pair may
// ever be offered for archiving.
const ROWS = [
  '2024-06-01 18:30:00,"Old push day with a deliberately long title that must wrap",45m,Bench Press,1,60,8,0,0,,,8',
  '2024-06-01 18:30:00,"Old push day with a deliberately long title that must wrap",45m,Bench Press,2,60,6,0,0,,,9',
  '2024-08-15 19:00:00,"Old legs day",50m,Leg Press,1,120,10,0,0,,,7',
  '2026-12-10 18:00:00,"Recent session",40m,Bench Press,1,70,5,0,0,,,8',
];
const CSV = [HEAD, ...ROWS].join("\n");

async function importCsv(page, csv) {
  const input = page
    .locator("label", { hasText: "Import from other apps (CSV)" })
    .locator('input[type="file"]');
  await input.setInputFiles({ name: "old-history.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await expect(page.getByRole("status").filter({ hasText: /from Strong|imported/i }).first()).toBeVisible({ timeout: 10_000 });
}

test("archived sessions can be browsed and restored one at a time", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await completeOnboarding(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await importCsv(page, CSV);

  const storage = page.getByRole("heading", { name: "Storage health & maintenance" });
  await expect(storage).toBeVisible({ timeout: 15_000 });

  // Archive everything older than a year: exactly the two old sessions move.
  await page.getByRole("button", { name: "Archive old sessions" }).click();
  await expect(page.getByText(/Archived 2 sessions? older than a year/)).toBeVisible({ timeout: 10_000 });

  // The panel reloads; open the archive browser and check the contents.
  await expect(storage).toBeVisible({ timeout: 15_000 });
  await page.getByText(/Browse archived sessions \(2\)/).click();
  const filter = page.getByLabel("Filter archived sessions");
  await expect(filter).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Old push day with a deliberately long title that must wrap \(Strong\) · 2 sets/)).toBeVisible();
  await expect(page.getByText(/Old legs day \(Strong\) · 1 set/)).toBeVisible();
  await expect(page.getByText(/Recent session/)).toHaveCount(0);

  // The filter narrows the list.
  await filter.fill("legs");
  await expect(page.getByText(/Old push day with a deliberately long title that must wrap/)).toHaveCount(0);
  await expect(page.getByText(/Old legs day \(Strong\) · 1 set/)).toBeVisible();
  await filter.fill("push");

  const longTitle = page.getByTestId("archived-session-title").filter({ hasText: "Old push day with a deliberately long title" });
  await expect(longTitle).toBeVisible();
  const titleGeometry = await longTitle.evaluate((el) => ({
    clipped: el.scrollWidth > el.clientWidth + 1,
    cls: el.className,
  }));
  expect(titleGeometry.clipped).toBe(false);
  expect(titleGeometry.cls).toContain("break-words");

  // Restore just the push session, behind its confirmation.
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Restore this session to live history?" })).toBeVisible();
  await page.getByRole("button", { name: "Restore session" }).click();
  await expect(page.getByText(/Restored 1 session to live history/)).toBeVisible({ timeout: 10_000 });

  // After the reload the session is live again: two sessions in Progress,
  // and exactly one still archived.
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByText("Showing 2 of 2 sessions")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(storage).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/1 archived session kept on this device/)).toBeVisible();
});
