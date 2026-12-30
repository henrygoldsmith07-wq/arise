import { test, expect } from '@playwright/test';
import { dismissConsent } from './helpers.js';

// Exercises tab: "Find by muscle" (body map + chips + Warm-up / Exercises /
// Stretch tabs), opening an exercise from the explorer into its detail card
// (where the 3D form demo mounts), "Your week" and "Pick your dumbbells".
//
// The 3D data is third-party and streamed on first open (or fetched locally),
// so the 3D assertions accept the honest error fallback when the data host is
// unreachable; when it does load, the controls are exercised for real.
test.use({ viewport: { width: 390, height: 844 } });

async function completeOnboarding(page){
  await page.goto('/');
  await expect(page.getByRole('dialog', { name:'Onboarding' })).toBeVisible({ timeout:15_000 });
  await page.getByRole('button', { name:/Get stronger/i }).click();
  await page.getByRole('button', { name:'Next', exact:true }).click();
  await page.getByRole('button', { name:'Gym' }).click();
  await page.getByRole('button', { name:'Next', exact:true }).click();
  await page.getByLabel(/Dumbbells/i).click();
  await page.getByLabel(/Bench/i).click();
  await page.getByRole('button', { name:'Next', exact:true }).click();
  await page.getByRole('button', { name:'Intermediate' }).click();
  await page.getByRole('button', { name:'3×' }).click();
  await page.getByRole('button', { name:'45 min' }).click();
  await page.getByRole('button', { name:'Next', exact:true }).click();
  await page.getByRole('button', { name:/Save & continue/i }).click();
  await expect(page.getByRole('dialog', { name:'Onboarding' })).toBeHidden();
  await dismissConsent(page);
}

async function openExercisesTab(page){
  const tab = page.getByRole('button', { name:'Exercises', exact:true });
  await tab.waitFor({ state:'visible', timeout:15_000 });
  await tab.click({ force:true });
  await expect(page.getByTestId('muscle-explorer')).toBeVisible({ timeout:15_000 });
}

test('find by muscle: body map chips, tabs and opening an exercise', async ({ page })=>{
  await completeOnboarding(page);
  await openExercisesTab(page);

  const explorer = page.getByTestId('muscle-explorer');
  await expect(explorer.getByText('Find by muscle')).toBeVisible();

  // Chips are the accessible controls; the body map is decorative.
  await explorer.getByRole('button', { name:'Chest', exact:true }).click();
  await expect(explorer.getByRole('button', { name:'Chest', exact:true })).toHaveAttribute('aria-pressed', 'true');

  const tabs = explorer.getByRole('tab');
  await expect(tabs).toHaveCount(3);
  await expect(explorer.getByRole('tab', { name:/Exercises/ })).toHaveAttribute('aria-selected', 'true');

  await explorer.getByRole('tab', { name:/Warm-up/ }).click();
  await expect(explorer.getByRole('tabpanel')).toContainText('Seal Jack');

  await explorer.getByRole('tab', { name:/Stretch/ }).click();
  await expect(explorer.getByRole('tabpanel')).toContainText('Doorway Chest Stretch');

  await explorer.getByRole('tab', { name:/Exercises/ }).click();
  const first = explorer.getByRole('tabpanel').getByRole('button').first();
  const name = (await first.locator('span.block').first().textContent())?.trim() || '';
  expect(name.length).toBeGreaterThan(2);
  await first.click();

  // The detail card opens in the list below, scrolled into view, with the 3D panel.
  const card = page.locator('li[id^="exercise-card-"]').filter({ has: page.getByTestId('exercise-3d') });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(name);
  const panel = card.getByTestId('exercise-3d');
  await expect(panel).toBeVisible({ timeout:15_000 });
  await expect(panel.getByText('3D form demo')).toBeVisible();
  await expect(panel.getByRole('link', { name:/TalktoFit 3D \(MIT\)/ })).toBeVisible();
  await expect(card.getByText('How to perform it')).toBeVisible();

  const play = panel.getByRole('button', { name:/Play animation|Pause animation/ });
  const fallback = panel.getByText("3D demo didn't load");
  await expect(play.or(fallback)).toBeVisible({ timeout:25_000 });
  if(await play.isVisible().catch(()=> false)){
    // Controls work when the clip loaded: pause, isolate a muscle, compare a mistake.
    await panel.getByRole('button', { name:'0.5×' }).click();
    await expect(panel.getByRole('button', { name:'0.5×' })).toHaveAttribute('aria-pressed', 'true');
    await panel.getByRole('button', { name:'Female' }).click();
    await expect(panel.getByRole('button', { name:'Female' })).toHaveAttribute('aria-pressed', 'true');
    const muscle = panel.getByRole('group', { name:'Highlight a muscle' }).getByRole('button').first();
    await muscle.click();
    await expect(muscle).toHaveAttribute('aria-pressed', 'true');
    const mistakeGroup = panel.getByRole('group', { name:'Compare a common mistake' });
    if(await mistakeGroup.getByRole('button').count() > 0){
      await mistakeGroup.getByRole('button').first().click();
      await panel.getByRole('button', { name:'Correct form' }).click();
      await expect(panel.getByRole('button', { name:'Correct form' })).toHaveAttribute('aria-pressed', 'true');
      await panel.getByRole('button', { name:'Show whole body' }).click();
    }
    await panel.getByRole('button', { name:'Play animation' }).click();
  }
});

test('your week and pick your dumbbells', async ({ page })=>{
  await completeOnboarding(page);
  await openExercisesTab(page);

  const week = page.getByTestId('week-panel');
  await expect(week).toBeVisible();
  await expect(week.getByText('Your week')).toBeVisible();
  // Either the onboarding plan already schedules this week, or the builder offers a preview.
  const hasWeek = await week.getByText(/done$/).isVisible().catch(()=> false);
  if(!hasWeek){
    await week.getByRole('button', { name:'Preview my week' }).click();
    await expect(week.getByRole('button', { name:'Start this week' })).toBeVisible({ timeout:15_000 });
    await expect(week).toContainText('Preview only');
  }

  const dumbbells = page.getByTestId('dumbbell-starter');
  await dumbbells.getByText('Pick your dumbbells').click();
  await dumbbells.getByTestId('dumbbell-body-input').fill('75');
  await dumbbells.getByTestId('dumbbell-suggest').click();
  await expect(dumbbells.getByText('light', { exact:true })).toBeVisible();
  await expect(dumbbells).toContainText('kg');
  await expect(dumbbells).toContainText('A starting guess only');
});
