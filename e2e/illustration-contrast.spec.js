import { test, expect } from '@playwright/test';

async function bootDemo(page, colorScheme) {
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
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

async function renderedContrast(page, image) {
  const buffer = await image.screenshot({ animations: 'disabled' });
  return page.evaluate(async (encoded) => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const luminance = (r, g, b) => {
      const channel = (value) => {
        const s = value / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const colors = new Map();
    // Exclude the outer border. The measurement is artwork against the surface
    // inside the image, not a high-contrast border giving a false pass.
    const inset = Math.max(3, Math.round(Math.min(canvas.width, canvas.height) * 0.06));
    for (let y = inset; y < canvas.height - inset; y++) {
      for (let x = inset; x < canvas.width - inset; x++) {
        const i = (y * canvas.width + x) * 4;
        if (data[i + 3] < 250) continue;
        const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
        const current = colors.get(key) || { rgb: [data[i], data[i + 1], data[i + 2]], count: 0 };
        current.count++;
        colors.set(key, current);
      }
    }
    const ranked = [...colors.values()].sort((a, b) => b.count - a.count);
    const background = ranked[0];
    if (!background) throw new Error('No opaque pixels inside illustration');
    const bgLum = luminance(...background.rgb);
    const minimumCount = Math.max(8, Math.floor([...colors.values()].reduce((sum, color) => sum + color.count, 0) * 0.001));
    let foreground = background;
    let ratio = 1;
    for (const color of ranked) {
      if (color.count < minimumCount) continue;
      const lum = luminance(...color.rgb);
      const candidate = (Math.max(lum, bgLum) + 0.05) / (Math.min(lum, bgLum) + 0.05);
      if (candidate > ratio) {
        ratio = candidate;
        foreground = color;
      }
    }
    return {
      ratio,
      background: { rgb: background.rgb, count: background.count },
      foreground: { rgb: foreground.rgb, count: foreground.count },
      width: canvas.width,
      height: canvas.height,
    };
  }, buffer.toString('base64'));
}

async function setTheme(page, theme) {
  for (let guard = 0; guard < 4; guard++) {
    const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    if (dark === (theme === 'dark')) return;
    await page.getByRole('button', { name: /Change theme/ }).click();
    await page.waitForTimeout(150);
  }
  throw new Error(`Could not reach ${theme} theme through the app control`);
}

test('expanded illustration artwork keeps at least 3:1 contrast in dark and light themes', async ({ page }) => {
  const results = {};
  for (const theme of ['dark', 'light']) {
    await bootDemo(page, theme);
    await setTheme(page, theme);
    await page.getByRole('button', { name: 'Exercises', exact: true }).click();
    const thumbnail = page.locator('img.exercise-illustration').first();
    await expect(thumbnail).toBeAttached({ timeout: 15_000 });
    await thumbnail.scrollIntoViewIfNeeded();
    // The 44 px list thumbnail is decorative beside a text title and is heavily
    // antialiased. Measure the expanded 128 px teaching illustration instead.
    await thumbnail.locator('..').click();
    const image = thumbnail.locator('xpath=ancestor::li[1]').locator('img.exercise-illustration').last();
    await expect(image).toBeVisible({ timeout: 15_000 });
    expect((await image.boundingBox()).width).toBeGreaterThanOrEqual(120);
    await expect.poll(() => image.evaluate((img) => img.complete && img.naturalWidth > 0), { timeout: 15_000 }).toBe(true);
    results[theme] = await renderedContrast(page, image);
  }
  console.log('illustration contrast', JSON.stringify(results));
  for (const theme of ['dark', 'light']) {
    expect(results[theme].ratio, `${theme} illustration contrast: ${JSON.stringify(results[theme])}`).toBeGreaterThanOrEqual(3);
  }
});
