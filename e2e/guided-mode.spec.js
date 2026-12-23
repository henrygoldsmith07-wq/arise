import { test, expect } from '@playwright/test';
import { dismissConsent } from './helpers.js';

// Guided workout mode end-to-end: the More-view settings section and a full
// guided workout from Today through to a saved session in Progress.

async function completeOnboarding(page){
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  // Also clear the IndexedDB cache — once hydrated it is canonical and would
  // resurrect a previous profile's data.
  await page.evaluate(() => new Promise(resolve => {
    try{
      const req = indexedDB.deleteDatabase('arise-idb-v1');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    }catch{ resolve(); }
  }));
  await page.reload();

  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 10_000 });

  // Step 1: goal
  await page.getByRole('button', { name: /Feel better/i }).click();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 2: location
  await page.getByRole('button', { name: /Gym/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 3: kit
  await page.getByLabel(/Bodyweight/i).check();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 4: level & schedule
  await page.getByRole('button', { name: 'Beginner', exact: true }).click();
  await page.getByRole('button', { name: '3×' }).click();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 5: optional preferences → save
  await page.getByRole('button', { name: /Save & continue/i }).click();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeHidden();
}

async function scheduleProgram(page){
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  // First-value onboarding auto-starts the recommended programme, so a fresh
  // profile may already carry a current programme — in which case there is
  // nothing left to pick. Wait for the Train view to settle before branching.
  const current = page.locator('[aria-label="Current programme"]');
  // Recommendation-first: one tap starts the recommended programme.
  const recCard = page.locator('[aria-label="Recommended for you"]');
  await expect(current.or(recCard)).toBeVisible({ timeout: 8_000 });
  if (await current.isVisible().catch(() => false)) {
    // Already scheduled by the first-plan auto-start.
  } else if (await recCard.getByRole('button', { name: 'Start programme' }).isVisible().catch(() => false)) {
    await recCard.getByRole('button', { name: 'Start programme' }).click();
  } else {
    await page.getByRole('button', { name: 'Browse programmes' }).click();
    await page.getByRole('button', { name: /Schedule this program/i }).click();
  }
  // Back to Today — the first session of a fresh schedule is today's.
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('button', { name: /Start workout|Start this session/ })).toBeVisible({ timeout: 8_000 });
}

/** Open the hero Options disclosure — guided and short live behind it. */
async function openOptions(page){
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.getByRole('button', { name: 'Guided mode' })).toBeVisible();
}

test.describe('Guided mode settings in More', () => {
  test('toggles sound cues and voice coach, picks a speech rate, and persists across reload', async ({ page }) => {
    await completeOnboarding(page);
    await dismissConsent(page);

    await page.getByRole('button', { name: 'More', exact: true }).click();
    const section = page.locator('section', { has: page.getByRole('heading', { name: 'Guided mode' }) });
    await expect(section).toBeVisible();

    // Sound cues default on, voice coach default off (speech is opt-in).
    const cues = section.getByRole('checkbox', { name: /Sound cues/ });
    const coach = section.getByRole('checkbox', { name: /Voice coach/ });
    await expect(cues).toBeChecked();
    await expect(coach).not.toBeChecked();

    // Flip both, pick Fast speech rate.
    await cues.click();
    await coach.click();
    await section.getByRole('button', { name: 'Fast' }).click();
    await expect(section.getByRole('button', { name: 'Fast' })).toHaveAttribute('aria-pressed', 'true');
    await expect(coach).toBeChecked();
    await expect(cues).not.toBeChecked();

    // Preferences survive a full reload (IndexedDB is canonical once hydrated).
    await page.reload();
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const sectionAfter = page.locator('section', { has: page.getByRole('heading', { name: 'Guided mode' }) });
    await expect(sectionAfter.getByRole('checkbox', { name: /Voice coach/ })).toBeChecked();
    await expect(sectionAfter.getByRole('checkbox', { name: /Sound cues/ })).not.toBeChecked();
    await expect(sectionAfter.getByRole('button', { name: 'Fast' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Full guided workout', () => {
  test('guided runner walks every set, chains rest, and saves into Progress', async ({ page }) => {
    await completeOnboarding(page);
    await dismissConsent(page);
    await scheduleProgram(page);

    // Launch the guided runner (one extra tap: Options reveals the alternates).
    await openOptions(page);
    await page.getByRole('button', { name: 'Guided mode' }).click();
    const runner = page.getByRole('dialog', { name: /Guided session/ });
    await expect(runner).toBeVisible({ timeout: 8_000 });

    // Header: elapsed timer ticking and the 0/N sets chip.
    await expect(runner.getByLabel(/Elapsed time/)).toBeVisible();
    const setsChip = runner.getByText(/\d+\/\d+ sets/).first();
    const initial = await setsChip.textContent();
    const totalSets = Number(initial.match(/\/(\d+)/)[1]);
    expect(totalSets).toBeGreaterThan(0);

    // Complete the first set: Done starts the rest countdown automatically.
    await runner.getByRole('button', { name: 'Done — next' }).click();
    const restCard = runner.getByRole('button', { name: 'Skip rest' });
    await expect(restCard).toBeVisible({ timeout: 5_000 });
    await expect(setsChip).toHaveText(/1\/\d+ sets/);

    // Sound + voice toggles are reachable in the runner (defaults per profile).
    await expect(runner.getByRole('button', { name: /Voice coach/ })).toBeVisible();
    await expect(runner.getByRole('button', { name: /Sound cues/ })).toBeVisible();

    // Burn through the rest, then skip the rest of the workout.
    await restCard.click();
    for(let i = 0; i < totalSets + 2; i++){
      const done = runner.getByRole('button', { name: 'Done — next' });
      const skipSet = runner.getByRole('button', { name: 'Skip', exact: true });
      if(await done.isVisible().catch(() => false)){
        await done.click();
      } else if(await skipSet.isVisible().catch(() => false)){
        await skipSet.click();
      }
      const rest = runner.getByRole('button', { name: 'Skip rest' });
      if(await rest.isVisible().catch(() => false)) await rest.click();
      if(await runner.getByText('Workout complete').isVisible().catch(() => false)) break;
    }

    // All sets resolved → celebration screen with notes.
    await expect(runner.getByText('Workout complete')).toBeVisible({ timeout: 8_000 });
    await runner.getByRole('button', { name: 'Felt strong' }).click();
    await expect(setsChip).toHaveText(new RegExp(`${totalSets}/${totalSets} sets`));

    // Save → the app switches to Progress and records the guided session.
    await runner.getByRole('button', { name: 'Save session' }).click();
    await expect(runner).toBeHidden({ timeout: 8_000 });
    await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
    await expect(page.getByText(/saved/i)).toBeVisible({ timeout: 5_000 });

    // The session survives a reload — it lives in the standard history.
    await page.reload();
    await page.getByRole('button', { name: 'Progress', exact: true }).click();
    await expect(page.getByText(/planned done|adherence/i).first()).toBeVisible({ timeout: 8_000 });
  });

  test('cancelling unfinished save restores focus and confirming still saves', async ({ page }) => {
    await completeOnboarding(page);
    await dismissConsent(page);
    await scheduleProgram(page);
    await openOptions(page);
    await page.getByRole('button', { name: 'Guided mode' }).click();
    const runner = page.getByRole('dialog', { name: /Guided session/ });
    await expect(runner).toBeVisible({ timeout: 8_000 });

    await runner.getByRole('button', { name: 'Done — next' }).click();
    await runner.getByRole('button', { name: 'Skip rest' }).click();
    const save = runner.getByRole('button', { name: 'Save session' });
    await save.click();
    const confirm = page.getByRole('dialog', { name: 'Save with unfinished sets?' });
    await expect(confirm).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    await expect(runner).toBeVisible();
    await expect(save).toBeFocused();

    await save.click();
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Save anyway' }).click();
    await expect(runner).toBeHidden({ timeout: 8_000 });
    await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
  });

  test('a delayed guided save blocks exit until the durable commit settles', async ({ page }) => {
    await completeOnboarding(page);
    await dismissConsent(page);
    await scheduleProgram(page);
    let releaseSave;
    const saveGate = new Promise((resolve) => { releaseSave = resolve; });
    await page.route('**/workoutService*', async (route) => {
      await saveGate;
      await route.continue();
    });
    await openOptions(page);
    await page.getByRole('button', { name: 'Guided mode' }).click();
    const runner = page.getByRole('dialog', { name: /Guided session/ });
    await expect(runner).toBeVisible({ timeout: 8_000 });
    await runner.getByRole('button', { name: 'Done — next' }).click();
    await runner.getByRole('button', { name: 'Skip rest' }).click();
    try{
      await runner.getByRole('button', { name: 'Save session' }).click();
      const confirm = page.getByRole('dialog', { name: 'Save with unfinished sets?' });
      await confirm.getByRole('button', { name: 'Save anyway' }).click();
      const saving = runner.getByRole('button', { name: /Saving/ });
      await expect(saving).toBeVisible();
      await expect(saving).toBeDisabled();
      await expect(runner.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      await expect(runner.getByRole('button', { name: 'Close guided session' })).toBeDisabled();
      await expect(runner.getByText(/Keep this screen open/)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(runner).toBeVisible();
    }finally{
      releaseSave();
    }
    await expect(runner).toBeHidden({ timeout: 15_000 });
  });
});
