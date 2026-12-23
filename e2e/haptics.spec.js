import { test, expect } from '@playwright/test';

async function bootDemo(page) {
  await page.addInitScript(() => {
    window.__vibrations = [];
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern) => { window.__vibrations.push(pattern); return true; },
    });
  });
  await page.goto('/');
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    sessionStorage.clear();
    const request = indexedDB.deleteDatabase('arise-idb-v1');
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  }));
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: /Explore with sample data/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}

const vibrations = (page) => page.evaluate(() => window.__vibrations);
const clearVibrations = (page) => page.evaluate(() => { window.__vibrations = []; });

test('standard completion emits one set cue and manual rest does not duplicate it', async ({ page }) => {
  await bootDemo(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('checkbox', { name: /Automatic rest timer/ }).uncheck();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  const runner = page.getByRole('dialog', { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 10_000 });

  const done = runner.getByRole('button', { name: 'Done', exact: true }).first();
  await done.click();
  expect(await vibrations(page)).toEqual([45]);

  await clearVibrations(page);
  const manualRest = runner.getByRole('button', { name: 'Start rest', exact: true }).first();
  await expect(manualRest).toBeVisible();
  await manualRest.click();
  expect(await vibrations(page)).toEqual([]);
});

test('guided completion emits one set cue, not a premature rest-complete cue', async ({ page }) => {
  await bootDemo(page);
  await page.getByRole('button', { name: 'Options', exact: true }).click();
  await page.getByRole('button', { name: 'Guided mode', exact: true }).click();
  const runner = page.getByRole('dialog', { name: /Guided session/ });
  await expect(runner).toBeVisible({ timeout: 10_000 });

  await runner.getByRole('button', { name: 'Done — next' }).click();
  await expect(runner.getByRole('button', { name: 'Skip rest' })).toBeVisible();
  expect(await vibrations(page)).toEqual([45]);
});

test('haptics stay silent on load and scroll and honour the off switch', async ({ page }) => {
  await bootDemo(page);
  expect(await vibrations(page)).toEqual([]);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect(await vibrations(page)).toEqual([]);

  await page.getByRole('checkbox', { name: /Haptic feedback/ }).uncheck();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  const runner = page.getByRole('dialog', { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 10_000 });
  await runner.getByRole('button', { name: 'Done', exact: true }).first().click();
  expect(await vibrations(page)).toEqual([]);
});
