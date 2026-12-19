import { test, expect } from '@playwright/test';

// Edit logged workouts: Progress → Edit logged workouts opens a sheet where a
// set can be corrected and a whole session deleted, all on device.
test('a logged set can be edited and a session deleted from Progress', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear(); sessionStorage.clear();
    const r = indexedDB.deleteDatabase('arise-idb-v1');
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  }));
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: /Explore with sample data/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await page.getByRole('button', { name: /^Progress$/ }).first().click();
  await page.getByRole('button', { name: 'Edit logged workouts' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit workout history' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: /exercises$/ }).first().click();
  await sheet.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await sheet.getByLabel('Reps').fill('9');
  await sheet.getByRole('button', { name: 'Save set' }).click();
  await expect(sheet.getByRole('status')).toContainText('Set updated');
  await sheet.getByRole('button', { name: 'Delete whole session' }).click();
  await sheet.getByRole('button', { name: 'Yes, delete session' }).click();
  await expect(sheet.getByRole('status')).toContainText('Session deleted');
});

async function openHistoryEditor(page) {
  await page.goto('/');
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    sessionStorage.clear();
    const request = indexedDB.deleteDatabase('arise-idb-v1');
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  }));
  await page.reload();
  const onboarding = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(onboarding).toBeVisible({ timeout: 15_000 });
  await onboarding.getByRole('button', { name: /Explore with sample data/i }).click();
  await expect(onboarding).toBeHidden({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: 'Edit logged workouts', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit workout history' });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.locator('button[aria-expanded]').first().click();
  return dialog;
}

test('delete confirmation focuses the safe cancel action', async ({ page }) => {
  const dialog = await openHistoryEditor(page);
  await dialog.getByRole('button', { name: 'Delete whole session' }).click();
  await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeFocused();
});

test('Escape cancels inline confirmation instead of closing the whole sheet', async ({ page }) => {
  const dialog = await openHistoryEditor(page);
  await dialog.getByRole('button', { name: 'Delete whole session' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Delete whole session' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Done', exact: true })).toBeFocused();
});

test('edit form focuses its first field and Escape cancels only the edit', async ({ page }) => {
  const dialog = await openHistoryEditor(page);
  await dialog.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await expect(dialog.getByLabel('Load in kg', { exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Load in kg', { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Done', exact: true })).toBeFocused();
});

test('confirmed session delete announces the result and keeps focus inside', async ({ page }) => {
  const dialog = await openHistoryEditor(page);
  await dialog.getByRole('button', { name: 'Delete whole session' }).click();
  await dialog.getByRole('button', { name: 'Yes, delete session' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: /Session deleted/ })).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Done', exact: true })).toBeFocused();
});
