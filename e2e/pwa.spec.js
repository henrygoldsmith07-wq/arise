import { test, expect } from '@playwright/test';

// PWA e2e: manifest contract, install-card platform behaviour, shortcut
// routing, and offline shell resilience. Real-device specifics (splash
// PNGs, haptics, safe-area pixels) live in docs/device-test-matrix.md.

test('manifest is served, valid, and carries the home-screen shortcuts', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBeTruthy();
  const manifest = await res.json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.id).toBe('/');
  const names = manifest.shortcuts.map((s) => s.name);
  expect(names).toContain("Start today's workout");
  expect(names).toContain('Quick log');
  for(const shortcut of manifest.shortcuts){
    const icon = await request.get(shortcut.icons[0].src.replace('./', '/'));
    expect(icon.ok()).toBeTruthy();
  }
  // maskable + any icons resolve
  for(const icon of manifest.icons){
    const res2 = await request.get(icon.src.replace('./', '/'));
    expect(res2.ok()).toBeTruthy();
  }
});

test('iOS splash images are linked and served', async ({ page, request }) => {
  await page.goto('/');
  const hrefs = await page.locator('link[rel="apple-touch-startup-image"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThanOrEqual(8);
  for(const href of hrefs){
    const res = await request.get(href);
    expect(res.ok()).toBeTruthy();
  }
});

test('install card shows browser guidance, hides when standalone is emulated', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => new Promise(resolve => { try{ const req = indexedDB.deleteDatabase('arise-idb-v1'); req.onsuccess = req.onerror = req.onblocked = () => resolve(); }catch{ resolve(); } }));
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Feel better/i }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /Gym/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/Bodyweight/i).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Beginner', exact: true }).click();
  await page.getByRole('button', { name: '3×' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /Save & continue/i }).click();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeHidden();

  // Desktop Chromium without a fired beforeinstallprompt → menu instructions.
  await expect(page.getByTestId('install-card')).toBeVisible();
  await expect(page.getByText(/Install from your browser menu/)).toBeVisible();
  // Dismiss persists for the session.
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByTestId('install-card')).toBeHidden();

  // Standalone (installed app) → card absent even after reload. Simulate the
  // installed display mode via the iOS-legacy flag the module honours.
  await context.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); });
  await page.reload();
  await expect(page.getByTestId('install-card')).toHaveCount(0);
});

test('iOS install guidance has scoped copy and a Not now route', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    sessionStorage.clear();
    const request = indexedDB.deleteDatabase('arise-idb-v1');
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  }));
  await page.reload();
  const onboarding = page.getByRole('dialog', { name: 'Onboarding' });
  await expect(onboarding).toBeVisible({ timeout: 10_000 });
  await onboarding.getByRole('button', { name: 'Close', exact: true }).click();

  const card = page.getByTestId('install-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText(/Safari/);
  await expect.soft(card).toContainText(/does not change your export, sync or coach settings/i);
  await expect.soft(card).not.toContainText('Everything stays on this device');
  const notNow = card.getByRole('button', { name: 'Not now', exact: true });
  await expect.soft(notNow).toBeVisible({ timeout: 2_000 });
  if (await notNow.isVisible().catch(() => false)) {
    await notNow.click();
    await expect(card).toHaveCount(0);
  }
  await context.close();
});

test('home-screen shortcut URLs route to the right tab and scrub themselves', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 10_000 });
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  await dialog.getByRole('button', { name: /Feel better/i }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /Gym/ }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel(/Bodyweight/i).check();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Beginner', exact: true }).click();
  await dialog.getByRole('button', { name: '3×' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /Save & continue/i }).click();

  // Now launch through the shortcut URL — the installed-app "Quick log" tap.
  await page.goto('/?shortcut=quick-log');
  await expect(page.getByRole('heading', { name: /Train/i }).first()).toBeVisible({ timeout: 8_000 });
  expect(new URL(page.url()).searchParams.get('shortcut')).toBeNull();
});

test('offline: a first visit is enough to boot offline afterwards', async ({ page, context }) => {
  // Fresh context = a genuinely first visit. The entry bundle loads before the
  // service worker controls the page, so only the build-time precache can
  // have stored it — and the worker must find it again for a module-script
  // request that carries an Origin header (the server sends Vary: Origin).
  // No warm-up reload in between: that step (the test below) let runtime
  // caching hide a blank offline screen on first visits.
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 10_000 });
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
  expect(await page.evaluate(async () => (await caches.match('./logo.svg'))?.ok)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
});

test('offline: cached shell still boots the app', async ({ page, context }) => {
  await page.goto('/');
  // The app boots from IndexedDB once hydrated — clearing only localStorage
  // leaves the IDB store alive, so the fresh-start onboarding dialog never
  // reappears. Clear both (same reset the install-card test uses).
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => new Promise(resolve => { try{ const req = indexedDB.deleteDatabase('arise-idb-v1'); req.onsuccess = req.onerror = req.onblocked = () => resolve(); }catch{ resolve(); } }));
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 10_000 });

  // Wait for the service worker to claim, then sever the network.
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
  await context.setOffline(true);
  await page.reload();
  // The shell must come from the SW cache — onboarding dialog renders again.
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
});

test.describe('connection probe', () => {
  test.use({ serviceWorkers: 'block' });

  test('a missing favicon does not cause a false offline warning', async ({ page }) => {
    await page.route('**/favicon.svg?probe=*', (route) => route.fulfill({ status: 404, contentType: 'text/html', body: 'not found' }));
    await page.route('**/logo.svg?probe=*', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
    await page.goto('/');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(500);
    await expect(page.getByText('Offline', { exact: true })).toHaveCount(0);
  });

  test('an HTML fallback cannot disguise a failed real-asset probe', async ({ page }) => {
    await page.route('**/favicon.svg?probe=*', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>fallback</html>' }));
    await page.route('**/logo.svg?probe=*', (route) => route.abort());
    await page.goto('/');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    const offline = page.getByText('Offline', { exact: true });
    await expect(offline).toBeVisible({ timeout: 2_000 });
    await expect(offline.locator('..')).not.toContainText('everything still works');
  });

  test('a failed real-asset probe is reported on the initial check', async ({ page }) => {
    await page.route('**/logo.svg?probe=*', (route) => route.abort());
    await page.goto('/');
    await expect(page.getByText('Offline', { exact: true })).toBeVisible({ timeout: 2_000 });
  });
});
