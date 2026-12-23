import { test, expect } from '@playwright/test';
import { measureHitArea, gateVerdict } from './hit-target.js';
import { makeDemoStore } from '../src/lib/demoData.js';
import { reviewCompletedWeek } from '../src/lib/mesocycle.js';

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

/** Demo data with normal saves enabled: demo mode intentionally skips them. */
async function bootToPersistentShell(page) {
  await bootToShell(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('arise-idb-v1');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('profile', 'readwrite');
      const store = tx.objectStore('profile');
      const get = store.get('profile');
      get.onsuccess = () => store.put({ ...get.result, demo: false });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

function makeDirectiveReviewStore() {
  const store = makeDemoStore();
  const options = () => ({
    schedule: store.activeSchedule,
    history: store.history || [],
    readinessLog: store.readinessLog || [],
    availableEquipment: store.onboarding?.equipment || [],
    policy: store.preferences?.progressionPolicy || 'standard',
  });
  const initial = reviewCompletedWeek(options());
  if (!initial.ready || initial.targetWeekNumber == null) throw new Error('Directive fixture needs a reviewable week');
  store.activeSchedule.mesocycle = { ...(store.activeSchedule.mesocycle || {}), deloadWeek: initial.targetWeekNumber };
  store.demo = false;
  store.preferences = { ...store.preferences, telemetryEnabled: false };
  return store;
}

async function bootWithStore(page, store) {
  await page.goto('/');
  await WIPE(page);
  await page.evaluate((value) => localStorage.setItem('arise.store.v1', JSON.stringify(value)), store);
  await page.reload();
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
  // 2026-12-13: the shell brand is the page h1 (measured: no h1 on any
  // app screen before — every view opened at h2).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arise');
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

// 2026-12-12 deep pass: the fixes a browser audit proved — non-active
// reps fields must not squeeze into the 26px set-number column, native
// <summary> disclosure rows are 44px targets, the set-type badge passes
// the house 44px gate through its ::before expansion, the landing is
// the ledger cover (real logo, dimensioned shots, serif display), the
// onboarding kit step gates Next when nothing is ticked, and the More
// settings-search jump honours reduced motion.

test('non-active reps fields stay wide at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  const reps2 = page.getByLabel(/Reps set 2/).first();
  await expect(reps2).toBeVisible({ timeout: 15_000 });
  const box = await reps2.boundingBox();
  expect(box.width).toBeGreaterThan(100);
});

test('summary disclosure rows are 44px targets', async ({ page }) => {
  await bootToShell(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.waitForTimeout(800);
  const heights = await page.$$eval('summary', (els) => els.map((el) => el.getBoundingClientRect().height).filter((h) => h > 0));
  expect(heights.length).toBeGreaterThan(0);
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(43.5);
});

test('set-type badge passes the 44px gate (size and cover)', async ({ page }) => {
  await bootToShell(page);
  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  const badge = page.getByRole('button', { name: /Change set type/ }).first();
  await expect(badge).toBeVisible({ timeout: 15_000 });
  expect(gateVerdict(await measureHitArea(page, badge))).toBe('pass');
});

test('landing is the ledger cover', async ({ page }) => {
  await page.goto('/landing.html');
  await expect(page.locator('h1')).toBeVisible();
  const font = await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font).toMatch(/Charter|Georgia|Iowan|Palatino/);
  const logo = page.locator('header img[src$="logo.svg"]');
  await expect(logo).toHaveCount(1);
  const shots = page.locator('figure.shot img');
  await expect(shots).toHaveCount(2);
  for (const attr of ['width', 'height']) {
    expect(await shots.first().getAttribute(attr)).toBeTruthy();
  }
  expect(await page.locator('figure.shot img').first().getAttribute('width')).toBe('780');
});

test('onboarding kit step gates Next when nothing is ticked', async ({ page }) => {
  await page.goto('/');
  await WIPE(page);
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await next.click();
  await next.click();
  // Kit step: bodyweight is ticked by default, so Next is enabled…
  await expect(next).toBeEnabled();
  // …untick everything and the gate must close.
  const boxes = dialog.getByRole('checkbox');
  const count = await boxes.count();
  for (let i = 0; i < count; i += 1) {
    if (await boxes.nth(i).isChecked()) await boxes.nth(i).uncheck({ force: true });
  }
  await expect(next).toBeDisabled();
});

test('settings-search jump honours reduced motion', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await bootToShell(page);
  await page.evaluate(() => {
    window.__scrollCalls = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (opts) { window.__scrollCalls.push(opts ? opts.behavior : String(opts)); return orig.call(this, opts); };
  });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByLabel('Search settings').fill('voice');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Guided mode', exact: true }).click();
  await page.waitForTimeout(700);
  const calls = await page.evaluate(() => window.__scrollCalls);
  expect(calls).toContain('auto');
  expect(calls).not.toContain('smooth');
  await ctx.close();
});

// 2026-12-12 deeper pass: progress fills settle by transform in ~150ms,
// never by animating width for 700ms; the training-model summary rows wrap
// instead of clipping label/value text that is restated nowhere; the
// coach-export section checkboxes are 44px label targets (their labels
// measured 16px tall before); the landing ships robots.txt + full meta.
test('progress fill animates transform, not width', async ({ page }) => {
  await bootToShell(page);
  const fill = page.getByRole('progressbar', { name: 'Programme sessions completed' }).locator('.ascent-fill');
  const style = await fill.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { prop: cs.transitionProperty, dur: cs.transitionDuration, transform: cs.transform };
  });
  expect(style.prop).toContain('transform');
  expect(style.prop).not.toContain('width');
  expect(parseFloat(style.dur)).toBeLessThanOrEqual(0.2);
});

test('training model summary text is not clipped at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const section = page.getByRole('region', { name: 'Your training model' });
  await expect(section).toBeVisible({ timeout: 15_000 });
  const clipped = await section.locator('summary span').evaluateAll((els) =>
    els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText));
  expect(clipped).toEqual([]);
});

test('coach-export checkbox labels are 44px targets', async ({ page }) => {
  await bootToShell(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.evaluate(() => {
    const s = [...document.querySelectorAll('summary')].find((x) => x.innerText.includes('Share more'));
    if (s && !s.parentElement.open) s.click();
  });
  await page.waitForTimeout(500);
  const heights = await page.$$eval('label', (els) =>
    els.filter((el) => el.querySelector('input[type="checkbox"]')).map((el) => el.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(43.5);
});

// 2026-12-12 deeper pass: landing nav links must clear the 44px gate in
// BOTH dimensions (they measured 44 tall but 30-36 wide), primary
// exercise names wrap instead of ellipsizing at 390px, and the skip
// link moves focus to <main> (tabindex -1), not just the scroll position.
test('landing nav links are 44px targets in both dimensions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/landing.html');
  const links = page.locator('header nav a');
  await expect(links).toHaveCount(4);
  for (let i = 0; i < 4; i += 1) {
    const box = await links.nth(i).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  }
});

test('exercise titles are not clipped at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  await page.getByRole('button', { name: 'Exercises', exact: true }).click();
  await page.waitForTimeout(800);
  const clipped = await page.$$eval('li button span.block', (els) =>
    els.filter((el) => el.clientWidth > 40 && el.scrollWidth > el.clientWidth + 1)
       .map((el) => `${el.innerText} (${el.scrollWidth}>${el.clientWidth})`));
  expect(clipped).toEqual([]);
});

test('skip link moves focus to main', async ({ page }) => {
  await bootToShell(page);
  await page.locator('.skip-link').evaluate((el) => el.click());
  await page.waitForTimeout(300);
  const active = await page.evaluate(() => document.activeElement && document.activeElement.id);
  expect(active).toBe('main');
});

test('landing ships robots.txt and complete social meta', async ({ page }) => {
  const robots = await page.request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain('Allow: /');
  await page.goto('/landing.html');
  expect(await page.locator('meta[property="og:type"]').getAttribute('content')).toBe('website');
  expect(await page.locator('meta[name="twitter:card"]').getAttribute('content')).toBe('summary');
});

// 2026-12-13 deeper pass: findings from the hidden-state audit — the demo
// toast title clipped at 320px (measured 201>180), placeholder text rested
// at Chrome's 50% alpha (measured 2.43:1 on field inputs, dark), gym mode's
// skip-to-exercise search was 42px and the completed set's tick button 30px
// wide, the rest-dock exercise label ellipsized, sheet "All" filter chips
// were 40-41px wide, and the runner header title truncated. The theme in
// this harness follows the OS/headless scheme, so the placeholder test
// cycles the app's own theme control to force each scheme explicitly.

test('toast title wraps instead of truncating at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await bootToShell(page);
  const data = await page.evaluate(() => {
    const title = [...document.querySelectorAll('[role="status"] p')].find((p) => (p.textContent || '').includes('Demo loaded'));
    return title
      ? { found: true, clipped: title.scrollWidth > title.clientWidth + 1, cls: title.className }
      : { found: false };
  });
  expect(data.found).toBe(true);
  expect(data.clipped).toBe(false);
  expect(data.cls).not.toContain('truncate');
});

const placeholderRatiosInPage = () => {
  const lum = (p) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]); };
  const ratio = (fg, bg) => {
    const c = document.createElement('canvas'); c.width = c.height = 2;
    const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 2, 2);
    const bgPx = [...x.getImageData(0, 0, 1, 1).data];
    x.fillStyle = fg; x.fillRect(0, 0, 2, 2);
    const fgPx = [...x.getImageData(1, 1, 1, 1).data];
    const l1 = lum(fgPx), l2 = lum(bgPx);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const measure = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el, '::placeholder');
    return { ratio: ratio(cs.color, getComputedStyle(el).backgroundColor), opacity: cs.opacity };
  };
  return {
    search: measure(document.querySelector('input[placeholder^="Push-up"]')),
    custom: measure(document.querySelector('[data-testid="custom-exercise-name"]')),
  };
};

async function cycleThemeTo(page, wantDark) {
  for (let i = 0; i < 6; i++) {
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    if (isDark === wantDark) return;
    await page.getByRole('button', { name: /Change theme/ }).click();
    await page.waitForTimeout(500);
  }
}

test('placeholder text meets AA contrast in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  await page.getByRole('button', { name: 'Exercises', exact: true }).click();
  await page.waitForTimeout(800);
  for (const wantDark of [true, false]) {
    await cycleThemeTo(page, wantDark);
    await page.waitForTimeout(400);
    const ratios = await page.evaluate(placeholderRatiosInPage);
    expect(ratios.search, `search placeholder missing (${wantDark ? 'dark' : 'light'})`).toBeTruthy();
    expect(ratios.custom, `custom-name placeholder missing (${wantDark ? 'dark' : 'light'})`).toBeTruthy();
    for (const [key, m] of Object.entries(ratios)) {
      expect(m.ratio, `${key} placeholder contrast ${m.ratio.toFixed(2)}:1 (${wantDark ? 'dark' : 'light'})`).toBeGreaterThanOrEqual(4.5);
      expect(m.opacity).toBe('1');
    }
  }
});

test('form control borders meet 3:1 in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  await page.getByRole('button', { name: 'Exercises', exact: true }).click();
  const search = page.getByLabel('Search exercises');
  await expect(search).toBeVisible();
  for (const wantDark of [true, false]) {
    await cycleThemeTo(page, wantDark);
    const ratio = await search.evaluate((el) => {
      const rgb = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = (p) => {
        const f = (v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]);
      };
      const cs = getComputedStyle(el);
      const a = lum(rgb(cs.borderTopColor));
      const b = lum(rgb(cs.backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(ratio, `control border contrast ${wantDark ? 'dark' : 'light'}`).toBeGreaterThanOrEqual(3);
  }
});

test('landing metadata and accent stay on the Dawn Ledger lock-in', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/landing.html');
  await expect(page).toHaveTitle('Arise — Training log and coach');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Arise — Training log and coach');
  const colors = await page.evaluate(() => ({
    label: getComputedStyle(document.querySelector('.row .k')).color,
    check: getComputedStyle(document.querySelector('ul.checks li'), '::before').color,
    quote: getComputedStyle(document.querySelector('blockquote')).borderLeftColor,
  }));
  expect(colors).toEqual({
    label: 'rgb(81, 71, 58)',
    check: 'rgb(81, 71, 58)',
    quote: 'rgb(81, 71, 58)',
  });
});

test('landing skip link, synthetic-data captions and small-screen flow stay keyboard readable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/landing.html');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('figcaption').filter({ hasText: /Synthetic app data/ })).toHaveCount(2);
  await expect(page.getByText(/Bryl Lim/)).toBeVisible();
  await expect(page.getByText(/Everkinetic/)).toBeVisible();
  const widths = await page.evaluate(() => ({ viewport: window.innerWidth, content: document.documentElement.scrollWidth }));
  expect(widths.content, `landing horizontal overflow: ${JSON.stringify(widths)}`).toBeLessThanOrEqual(widths.viewport);
});

test('gym mode search, completed tick and rest dock label fit their targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  const runner = page.getByRole('dialog', { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });
  // Runner header title wraps (long user session names must not ellipsize).
  const headerCls = await runner.evaluate((rootEl) => {
    const p = [...rootEl.querySelectorAll('p')].find((x) => (x.textContent || '').includes('•') && (x.textContent || '').match(/\d{4}-\d{2}-\d{2}/));
    return p ? p.className : '';
  });
  expect(headerCls).toContain('break-words');
  expect(headerCls).not.toContain('truncate');
  // Gym (focus) mode on, via its title-bearing toggle.
  await runner.evaluate((rootEl) => {
    const b = [...rootEl.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || x.title || '').toLowerCase().includes('gym mode'));
    if (b) b.click();
  });
  await page.waitForTimeout(500);
  const searchBox = await runner.getByLabel('Skip to exercise').boundingBox();
  expect(searchBox.height).toBeGreaterThanOrEqual(43.5);
  // Complete set 1: the tick-only Done button must stay 44px wide, and the
  // rest dock's next-exercise label must not ellipsize.
  await runner.getByLabel(/Reps set 1/).first().fill('8');
  const done = runner.locator('button[aria-describedby^="done-desc-"]').first();
  await done.click();
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  const doneBox = await done.boundingBox();
  expect(doneBox.width).toBeGreaterThanOrEqual(43.5);
  await expect.poll(() => runner.evaluate((rootEl) => {
    const dock = [...rootEl.querySelectorAll('.bg-ink')].find((el) => el.querySelector('p.break-words'));
    const el = dock && dock.querySelector('p.break-words');
    return el ? el.scrollWidth <= el.clientWidth + 1 : false;
  }), { timeout: 15_000 }).toBe(true);
});

test('sheet filter chips are 44px targets in both dimensions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToShell(page);
  // Records wall (Progress): year/muscle "All" chips measured 40px wide.
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.waitForTimeout(900);
  await page.getByTestId('records-open').click();
  const wall = page.getByRole('dialog', { name: 'Records wall' });
  await expect(wall).toBeVisible({ timeout: 15_000 });
  const wallChip = await wall.getByRole('button', { name: 'All', exact: true }).boundingBox();
  expect(wallChip.width).toBeGreaterThanOrEqual(43.5);
  expect(wallChip.height).toBeGreaterThanOrEqual(43.5);
  await page.keyboard.press('Escape');
  await expect(wall).toBeHidden({ timeout: 10_000 });
  // Training notes (More): kind "All" chip measured 41px wide.
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /training notes|notes journal/i.test(x.textContent || ''));
    if (b) b.click();
  });
  const notes = page.getByRole('dialog', { name: 'Training notes' });
  await expect(notes).toBeVisible({ timeout: 15_000 });
  const notesChip = await notes.getByRole('button', { name: 'All', exact: true }).boundingBox();
  expect(notesChip.width).toBeGreaterThanOrEqual(43.5);
  expect(notesChip.height).toBeGreaterThanOrEqual(43.5);
  await page.keyboard.press('Escape');
  await expect(notes).toBeHidden({ timeout: 10_000 });
  // Quick workout (Today): muscle "All" chip measured 41px wide.
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Quick workout/ }).click();
  const quick = page.getByTestId('quick-sheet');
  await expect(quick).toBeVisible({ timeout: 15_000 });
  const quickChip = await quick.getByRole('button', { name: 'All', exact: true }).boundingBox();
  expect(quickChip.width).toBeGreaterThanOrEqual(43.5);
  expect(quickChip.height).toBeGreaterThanOrEqual(43.5);
});

test('why-explainer nested summary is a 44px target', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1');
  await WIPE(page);
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: /Get stronger/i }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Gym' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel(/Dumbbells/i).click();
  await dialog.getByLabel(/Bench/i).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Intermediate' }).click();
  await dialog.getByRole('button', { name: '3×' }).click();
  await dialog.getByRole('button', { name: '45 min' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /Save & continue/i }).click();
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  await page.waitForTimeout(1500);
  // Completing onboarding auto-starts the recommended plan on this build,
  // so explicit scheduling is only needed when none is showing yet.
  const currentVisible = await page.locator('[aria-label="Current programme"]').isVisible().catch(() => false);
  if (!currentVisible) {
    const recStart = page.locator('[aria-label="Recommended for you"]').getByRole('button', { name: 'Start programme' });
    let scheduled = false;
    try { await recStart.click({ timeout: 15_000 }); scheduled = true; } catch { /* browse fallback below */ }
    if (!scheduled) {
      await page.getByRole('button', { name: 'Browse programmes' }).click();
      await page.waitForTimeout(800);
      await page.getByRole('button', { name: /Schedule this program/i }).first().click({ timeout: 15_000 });
    }
  }
  await expect(page.locator('[aria-label="Current programme"]')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    const s = [...document.querySelectorAll('summary')].find((x) => (x.textContent || '').includes('Which answers chose it'));
    if (s && !s.parentElement.open) s.click();
  });
  await page.waitForTimeout(500);
  const working = page.locator('summary', { hasText: 'Show the working' });
  await expect(working.first()).toBeVisible({ timeout: 15_000 });
  const heights = await working.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height).filter((h) => h > 0));
  expect(heights.length).toBeGreaterThan(0);
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(43.5);
});

test('larger text preference persists and bumps the smallest type', async ({ page }) => {
  test.setTimeout(180_000);
  // Real (non-demo) profile: demo mode deliberately never re-persists the
  // store (App.jsx persistence effect), so preference persistence can only
  // be proven on a profile built through onboarding.
  await page.goto('/?e2e=1');
  await WIPE(page);
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: /Get stronger/i }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Gym' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel(/Dumbbells/i).click();
  await dialog.getByLabel(/Bench/i).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Intermediate' }).click();
  await dialog.getByRole('button', { name: '3×' }).click();
  await dialog.getByRole('button', { name: '45 min' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /Save & continue/i }).click();
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.waitForTimeout(700);
  await page.getByLabel(/Larger text/).first().click();
  await page.waitForTimeout(1200);
  await expect(page.locator('html.large-text')).toHaveCount(1);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.locator('html.large-text')).toHaveCount(1);
  const minSize = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.text-\\[10px\\]')].filter((el) => el.getBoundingClientRect().height > 0);
    if (!els.length) return null;
    return Math.min(...els.slice(0, 20).map((el) => parseFloat(getComputedStyle(el).fontSize)));
  });
  if (minSize !== null) expect(minSize).toBeGreaterThanOrEqual(11.5);
});

test('unilateral side selects keep 44px targets at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?e2e=1');
  await WIPE(page);
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: /Get stronger/i }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Gym' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel(/Dumbbells/i).click();
  await dialog.getByLabel(/Bench/i).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Intermediate' }).click();
  await dialog.getByRole('button', { name: '3×' }).click();
  await dialog.getByRole('button', { name: '45 min' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /Save & continue/i }).click();
  await expect(dialog).toBeHidden({ timeout: 10_000 });

  await page.getByRole('button', { name: /Start workout|Start this session/ }).first().click();
  const runner = page.getByRole('dialog', { name: /Session —/ });
  await expect(runner).toBeVisible({ timeout: 15_000 });
  const sides = runner.locator('select[aria-label^="Side set"]');
  expect(await sides.count()).toBeGreaterThan(0);
  for (let i = 0; i < await sides.count(); i += 1) {
    const box = await sides.nth(i).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(false);
});

test('settings search moves keyboard focus to the jumped setting', async ({ page }) => {
  await bootToShell(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Search settings' });
  await search.focus();
  await search.fill('voice');
  await expect(page.getByRole('button', { name: 'Guided mode', exact: true })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sec-guided h3').first()).toBeFocused();
});

test('weekly review accept restores focus when the card dismisses', async ({ page }) => {
  await bootToShell(page);
  const card = page.getByRole('region', { name: 'Weekly review' });
  await expect(card).toBeVisible({ timeout: 15_000 });
  const accept = card.getByRole('button', { name: 'Accept week' });
  await accept.focus();
  await page.keyboard.press('Enter');
  await expect(card).toBeHidden();
  await expect(page.locator('#main')).toBeFocused();
});

test('weekly review acknowledgement survives reload with persistence enabled', async ({ page }) => {
  await bootToPersistentShell(page);
  const card = page.getByRole('region', { name: 'Weekly review' });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Accept week' }).click();
  await expect(card).toBeHidden();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole('region', { name: /Today's workout|No program scheduled/ })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  await expect(card).toHaveCount(0);
});

test('weekly review hides an empty reasons control', async ({ page }) => {
  await bootToShell(page);
  const card = page.getByRole('region', { name: 'Weekly review' });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByRole('button', { name: /reasons/i })).toHaveCount(0);
});

test('weekly review programmed deload wording and reason controls stay truthful', async ({ page }) => {
  await bootWithStore(page, makeDirectiveReviewStore());
  const card = page.getByRole('region', { name: 'Weekly review' });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByText(/Deload week ahead/)).toBeVisible();
  await expect(card.getByText(/Programme: deload planned/)).toBeVisible();
  const why = card.getByRole('button', { name: /Why\?$/ });
  const count = await why.count();
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count; i += 1) {
    const box = await why.nth(i).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  }
  const first = why.first();
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(card.locator('p.mt-1:visible')).toHaveCount(0);
  await first.click();
  await expect(card.getByRole('button', { name: /Hide reason$/ }).first()).toHaveAttribute('aria-expanded', 'true');
  await expect(card.locator('p.mt-1:visible')).toHaveCount(1);
  const showAll = card.getByRole('button', { name: 'Show reasons', exact: true });
  await expect(showAll).toHaveAttribute('aria-expanded', 'false');
  await showAll.click();
  await expect(card.locator('p.mt-1:visible')).toHaveCount(count);
  const hideAll = card.getByRole('button', { name: 'Hide reasons', exact: true });
  await expect(hideAll).toHaveAttribute('aria-expanded', 'true');
  await hideAll.click();
  await expect(card.locator('p.mt-1:visible')).toHaveCount(0);
});

test('weekly review accept with directives dismisses without crashing and stays dismissed', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await bootWithStore(page, makeDirectiveReviewStore());
  const card = page.getByRole('region', { name: 'Weekly review' });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Accept week' }).click();
  await expect(card).toBeHidden();
  await expect(page.getByText('Something broke', { exact: true })).toHaveCount(0);
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole('region', { name: /Today's workout|No program scheduled/ })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});
