import { test, expect } from '@playwright/test';

// Dawn Ledger design pass (2026-12-11, docs/DESIGN.md): the browser contract
// the units cannot see —
//   * primary nav is inline SVG (one stroke family), never OS colour emoji,
//   * the Today hero title is set in the display face,
//   * progress is the amber ascent rule with real aria values,
//   * completing a set rules it off in ink (aria-pressed carries the state),
//     and the RIR field takes the ascent tint instead of borrowed hues.

const WIPE = (page) => page.evaluate(() => new Promise((resolve) => {
  localStorage.clear();
  sessionStorage.clear();
  try {
    const r = indexedDB.deleteDatabase('arise-idb-v1');
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  } catch { resolve(); }
}));

/** Fresh profile → demo data (a scheduled plan to render) → shell up. */
async function bootToShell(page) {
  await page.goto('/');
  await WIPE(page);
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: /Explore with sample data/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole('region', { name: 'Demo mode banner' })).toBeVisible({ timeout: 15_000 });
}

test('nav chrome is SVG, not emoji', async ({ page }) => {
  await bootToShell(page);
  const nav = page.getByRole('navigation', { name: 'Primary' });
  const buttons = nav.getByRole('button');
  await expect(buttons).toHaveCount(5);
  for (let i = 0; i < 5; i += 1) {
    await expect(buttons.nth(i).locator('svg')).toHaveCount(1);
  }
  const navText = await nav.innerText();
  expect(navText).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  const themeBtn = page.getByRole('button', { name: /Change theme/ });
  await expect(themeBtn.locator('svg')).toHaveCount(1);
});

test('today hero is display-set with an ascent progressbar', async ({ page }) => {
  await bootToShell(page);
  const hero = page.getByRole('region', { name: /Today's workout|No program scheduled/ });
  await expect(hero).toBeVisible({ timeout: 15_000 });
  const heading = hero.getByRole('heading', { level: 2 }).first();
  expect(await heading.getAttribute('class')).toContain('font-display');
  // Demo carries a live schedule, so the programme ascent rule renders.
  await expect(page.getByRole('progressbar', { name: 'Programme sessions completed' })).toBeVisible();
});

test('progress level bar is the ascent rule with aria values', async ({ page }) => {
  await bootToShell(page);
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const bar = page.getByRole('progressbar', { name: /Progress to level/ });
  await expect(bar).toBeVisible({ timeout: 15_000 });
  const max = Number(await bar.getAttribute('aria-valuemax'));
  const now = Number(await bar.getAttribute('aria-valuenow'));
  expect(max).toBeGreaterThan(0);
  expect(now).toBeGreaterThanOrEqual(0);
  expect(now).toBeLessThanOrEqual(max);
});

test('completing a set rules it off in ink; RIR takes the ascent tint', async ({ page }) => {
  await bootToShell(page);
  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  // Reps must be filled before a set can complete; the Done button's visible
  // name flips to a check glyph once pressed, so target the element itself
  // (via its aria-describedby hook) rather than re-querying by name.
  await page.getByLabel(/Reps set 1/).first().fill('8');
  const done = page.locator('button[aria-describedby^="done-desc-"]').first();
  await expect(done).toBeVisible({ timeout: 15_000 });
  await done.click();
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  expect(await done.getAttribute('class')).toContain('bg-ink');

  const rir = page.locator('#block-0').getByLabel(/Reps in reserve set 2/);
  await expect(rir).toBeVisible();
  await rir.fill('2');
  expect(await rir.getAttribute('class')).toContain('border-ascent/70');
  expect(await rir.getAttribute('class')).not.toContain('bg-successsoft');
});
