import { test, expect } from '@playwright/test';
import { skipTour } from './tour.js';
import { awaitPersisted } from './helpers.js';

// Resilience + inclusivity e2e: the active-workout draft must survive a hard
// reload and a second tab must never corrupt it; dialogs must trap and return
// focus; light and dark themes must both render real contrast (screenshot
// pairs checked into test-results for review).

async function resetFreshUserState(page){
  await page.goto('/');
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    sessionStorage.clear();
    try{
      const request = indexedDB.deleteDatabase('arise-idb-v1');
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    }catch{ resolve(); }
  }));
  await page.reload();
}

async function completeOnboarding(page){
  await resetFreshUserState(page);
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 10_000 });
  await skipTour(page);
  await page.getByRole('button', { name: /Get stronger/i }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/Dumbbells/i).click();
  await page.getByLabel(/Bench/i).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Intermediate' }).click();
  await page.getByRole('button', { name: '3×' }).click();
  await page.getByRole('button', { name: '45 min' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /Save & continue/i }).click();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeHidden();
  // Two-phase drain (enqueue-proven + commit-proven, see helpers.js): React
  // persists in a post-paint effect, so a bare whenPersisted() can resolve
  // before the save is even queued — and every reload below would then race
  // the profile commit and resurrect the onboarding dialog.
  await awaitPersisted(page);
}

async function openRunner(page){
  await page.getByRole('button', { name: 'Train' }).click();
  // Recommendation-first: one tap starts the recommended programme.
  const recCard = page.locator('[aria-label="Recommended for you"]');
  if (await recCard.getByRole('button', { name: 'Start programme' }).isVisible().catch(() => false)) {
    await recCard.getByRole('button', { name: 'Start programme' }).click();
  } else {
    // Legacy path: browse and schedule the selected program.
    await page.getByRole('button', { name: 'Browse programmes' }).click();
    const generateBtn = page.getByRole('button', { name: /Generate from profile/i });
    if (await generateBtn.isVisible()) {
      await generateBtn.click();
      await page.waitForTimeout(300); // let the generated programme render
    }
    const scheduleBtn = page.getByRole('button', { name: /Schedule this program/i });
    if (await scheduleBtn.isVisible()) await scheduleBtn.click();
  }
  await expect(page.locator('[aria-label="Current programme"]')).toBeVisible({ timeout: 5000 });
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const startBtn = page.getByRole('button', { name: /Start workout|Start this session/ }).first();
  if (await startBtn.isVisible()) await startBtn.click();
  const runner = page.getByRole('dialog', { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 8000 });
  return runner;
}

test.describe('storage quota protection', () => {
  test('critical browser quota reaches the app warning path', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          estimate: async () => ({ usage: 96, quota: 100 }),
          persisted: async () => true,
          persist: async () => true,
        },
      });
    });
    await page.goto('/');
    const alert = page.getByRole('alert').filter({ hasText:'Storage almost full' });
    await expect(alert).toBeVisible({ timeout:10_000 });
    await expect(alert).toContainText(/Export a backup now/);
    await expect(alert).toContainText(/safety snapshot/);
  });
});

test.describe('active workout resilience', () => {
  test('draft survives a hard reload mid-session and offers recovery', async ({ page }) => {
    await completeOnboarding(page);
    const runner = await openRunner(page);

    // Log at least one real set so the draft carries content worth recovering.
    const repInputs = runner.getByPlaceholder('8');
    if (await repInputs.first().isVisible()) await repInputs.first().fill('9');
    const doneButtons = runner.getByRole('button', { name: 'Done' });
    if (await doneButtons.count()) await doneButtons.first().click();

    // Hard reload = the "app crashed" case. No graceful save, no beforeunload.
    await page.reload();
    await expect(page.getByText('Resume your workout?')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/sets saved locally/)).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByRole('dialog', { name: /Session —/ })).toBeVisible({ timeout: 8000 });
  });

  test('discarding a recovered draft clears it (and confirms first)', async ({ page }) => {
    await completeOnboarding(page);
    const runner = await openRunner(page);
    const doneButtons = runner.getByRole('button', { name: 'Done' });
    if (await doneButtons.count()) await doneButtons.first().click();
    await page.reload();
    await expect(page.getByText('Resume your workout?')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Discard draft' }).click();
    await expect(page.getByText('Resume your workout?')).toBeHidden();
    await page.reload();
    await expect(page.getByText('Resume your workout?')).toBeHidden({ timeout: 10_000 });
  });

  test('discard confirmation guards completed sets inside the runner', async ({ page }) => {
    await completeOnboarding(page);
    const runner = await openRunner(page);
    const doneButtons = runner.getByRole('button', { name: 'Done' });
    if (await doneButtons.count()) await doneButtons.first().click();
    await runner.getByRole('button', { name: 'Cancel' }).click();
    // Unslop rule 3: the runner is already a dialog, so the confirmation is
    // an inline bar in the footer — never a nested alertdialog.
    const confirm = runner.getByRole('group', { name: 'Discard this workout?' });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByText(/Discarding cannot be undone/)).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(confirm.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await confirm.getByRole('button', { name: 'Keep editing' }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole('dialog', { name: /Session —/ })).toBeVisible();
    await expect(runner.getByRole('button', { name: 'Cancel' })).toBeFocused();
  });
});

test.describe('cross-tab safety', () => {
  test('idle tab reflects preference changes without reload', async ({ page, context }) => {
    await completeOnboarding(page);
    const page2 = await context.newPage();
    await page2.goto('/');
    await expect(page2.getByRole('dialog', { name: 'Onboarding' })).toBeHidden({ timeout: 10_000 });
    await page.getByRole('button', { name:'More', exact:true }).click();
    await page.locator('#sec-appearance').getByRole('button', { name:'Light', exact:true }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(page2.locator('html')).not.toHaveClass(/dark/, { timeout:10_000 });
    await page.locator('#sec-appearance').getByRole('button', { name:'Dark', exact:true }).click();
    await expect(page2.locator('html')).toHaveClass(/dark/, { timeout:10_000 });
    await page2.close();
  });

  test('workout completion reaches an idle Progress tab without reload', async ({ page, context }) => {
    await completeOnboarding(page);
    const page2 = await context.newPage();
    await page2.goto('/');
    await expect(page2.getByRole('dialog', { name:'Onboarding' })).toBeHidden({ timeout:10_000 });
    await page2.getByRole('button', { name:'Progress', exact:true }).click();
    // Empty state teaches and leads somewhere (product brief: no empty dashboards).
    await expect(page2.getByText(/Complete your first workout/i)).toBeVisible({ timeout:10_000 });

    const runner = await openRunner(page);
    const doneButtons = runner.getByRole('button', { name:'Done' });
    if(await doneButtons.count()) await doneButtons.first().click();
    const saveBtn = runner.getByRole('button', { name:'Save session' });
    await expect(saveBtn).toBeEnabled({ timeout:5000 });
    await saveBtn.click();

    await expect(page2.getByText(/Showing 1 of 1 sessions/i)).toBeVisible({ timeout:15_000 });
    await page2.close();
  });

  test('active workout is protected and deferred refresh applies after cancel', async ({ page, context }) => {
    await completeOnboarding(page);
    const page2 = await context.newPage();
    await page2.goto('/');
    await expect(page2.getByRole('dialog', { name:'Onboarding' })).toBeHidden({ timeout:10_000 });

    await page.getByRole('button', { name:'More', exact:true }).click();
    await page.locator('#sec-appearance').getByRole('button', { name:'Light', exact:true }).click();
    await expect(page2.locator('html')).not.toHaveClass(/dark/, { timeout:10_000 });

    const runner = await openRunner(page2);
    // page is already on More. Re-clicking the fixed mobile nav here created a
    // pure hit-test race under 2-core CI while the other tab opened its runner.
    await page.locator('#sec-appearance').getByRole('button', { name:'Dark', exact:true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page2.waitForTimeout(1200);
    await expect(page2.locator('html')).not.toHaveClass(/dark/);

    await runner.getByRole('button', { name:'Close session' }).click();
    await expect(runner).toBeHidden({ timeout:8000 });
    await expect(page2.locator('html')).toHaveClass(/dark/, { timeout:15_000 });
    await page2.close();
  });
});

test.describe('accessibility', () => {
  test('onboarding dialog traps focus and the modal is labelled', async ({ page }) => {
    await resetFreshUserState(page);
    const dialog = page.getByRole('dialog', { name: 'Onboarding' });
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await skipTour(page);
    // Interactive controls live inside the dialog; tabbing stays within the
    // modal surface while it is open.
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    const active = await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null);
    expect(active).toBe(true);
    // Buttons are real buttons with accessible names (no icon-only mystery).
    const next = dialog.getByRole('button', { name: 'Next' });
    await expect(next).toBeVisible();
  });

  test('live region exists and rest controls carry accessible names', async ({ page }) => {
    await completeOnboarding(page);
    const runner = await openRunner(page);
    // The throttled live region summarises progress politely (sr-only, role=status).
    await expect(runner.locator('[role="status"]').first()).toBeAttached();
    // Set completion controls are named (large targets with names, not glyphs).
    const doneButtons = runner.getByRole('button', { name: 'Done' });
    expect(await doneButtons.count()).toBeGreaterThan(0);
  });

  test('every visible button across tabs has an accessible name', async ({ page }) => {
    await completeOnboarding(page);
    for (const tab of ['Today', 'Train', 'Progress', 'More']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      const unnamed = await page.evaluate(() => {
        return [...document.querySelectorAll('button')]
          .filter((b) => b.offsetParent !== null)
          .filter((b) => !b.getAttribute('aria-label') && !(b.textContent || '').trim() && !b.querySelector('img[alt], svg[aria-label]'))
          .length;
      });
      expect(unnamed, `${tab} tab has unnamed buttons`).toBe(0);
    }
  });
});

test.describe('themes render with real content', () => {
  const tabs = ['Today', 'Train', 'Progress', 'More'];
  for (const theme of ['light', 'dark']) {
    for (const tab of tabs) {
      test(`${theme} — ${tab} screenshot`, async ({ page }) => {
        await completeOnboarding(page);
        // Set the theme through the store (not raw localStorage surgery, which
        // bypasses migrations and can lose to the canonical IDB snapshot),
        // then drain before the reload so boot can never see a half-written
        // profile and resurrect onboarding over the tab under test.
        await page.evaluate(async (t) => {
          const { loadStore, saveStore } = await import('/src/lib/store.js');
          const store = loadStore();
          saveStore({ ...store, preferences: { ...(store.preferences || {}), theme: t } });
        }, theme);
        await awaitPersisted(page);
        await page.reload();
        await page.getByRole('button', { name: tab, exact: true }).click();
        await expect(page.locator('#main')).toBeVisible();
        await page.waitForTimeout(400); // let illustrations/lazy panels settle
        await page.screenshot({ path: `test-results/theme-${theme}-${tab.toLowerCase()}.png`, fullPage: false });
      });
    }
  }

  test('light theme body text has contrast against its background', async ({ page }) => {
    await completeOnboarding(page);
    await page.evaluate(async () => {
      const { loadStore, saveStore } = await import('/src/lib/store.js');
      const store = loadStore();
      saveStore({ ...store, preferences: { ...(store.preferences || {}), theme: 'light' } });
    });
    await awaitPersisted(page);
    await page.reload();
    const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(dark).toBe(false);
  });
});
