import { test, expect } from '@playwright/test';
import { makeDemoStore } from '../src/lib/demoData.js';
import { readPersistedRows } from './helpers.js';

const MALFORMED_RECORD = {
  id: 'bad-evidence-record',
  recommendation: { reason: 1 },
  recommendedAction: 'hold',
  provenance: { origin: 'live-engine' },
  outcome: { followed: true },
  outcomeProvenance: { origin: 'live-engine' },
};

async function openEvidence(page, ledger = []) {
  const store = makeDemoStore();
  store.demo = false;
  store.preferences = { ...store.preferences, telemetryEnabled: true };
  store.evaluationLedger = ledger;
  await page.goto('/');
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    sessionStorage.clear();
    const request = indexedDB.deleteDatabase('arise-idb-v1');
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  }));
  await page.addInitScript((value) => localStorage.setItem('arise.store.v1', JSON.stringify(value)), store);
  await page.reload();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const section = page.locator('#sec-evidence');
  await section.scrollIntoViewIfNeeded();
  await section.locator('summary').filter({ hasText: /Study status/ }).click();
  return section;
}

test('an unreadable evidence summary says so and preserves logged history', async ({ page }) => {
  await openEvidence(page, [MALFORMED_RECORD]);
  const alert = page.getByRole('alert').filter({ hasText: /could not read this evidence summary/i });
  await expect(alert).toBeVisible({ timeout: 10_000 });
  await expect(alert.getByRole('button', { name: 'Reload app' })).toBeVisible();
  const historyCount = (await readPersistedRows(page, 'sessions')).length;
  expect(historyCount).toBeGreaterThan(0);
});

test('a failed report export is persistent and dismissible, then retries honestly', async ({ page }) => {
  await openEvidence(page);
  const exportButton = page.getByRole('button', { name: 'Export report (.md)' });
  await expect(exportButton).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => {
    window.__originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = () => { throw new Error('blocked for regression'); };
  });
  await exportButton.click();
  const alert = page.getByRole('alert').filter({ hasText: /could not create the report/i });
  await expect(alert).toBeVisible();
  await page.waitForTimeout(2_800);
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: 'Dismiss' }).click();
  await expect(alert).toHaveCount(0);

  await page.evaluate(() => { URL.createObjectURL = window.__originalCreateObjectURL; });
  const downloadPromise = page.waitForEvent('download');
  await exportButton.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^arise-evidence-.*\.md$/);
  await expect(page.getByRole('status').filter({ hasText: 'Report downloaded.' })).toBeVisible();
});
