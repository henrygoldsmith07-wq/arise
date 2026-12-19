import { test, expect } from "@playwright/test";

async function bootDemo(page) {
  await page.goto("/");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        localStorage.clear();
        sessionStorage.clear();
        const r = indexedDB.deleteDatabase("arise-idb-v1");
        r.onsuccess = r.onerror = r.onblocked = () => resolve();
      }),
  );
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Onboarding" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: /Explore with sample data/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}

async function openFirstIllustration(page) {
  await page.getByRole("button", { name: "Exercises", exact: true }).click();
  const image = page.locator("img.exercise-illustration").first();
  await expect(image).toBeAttached({ timeout: 15_000 });
  await image.scrollIntoViewIfNeeded();
  return image;
}

async function expectAnimating(page, image) {
  await image.scrollIntoViewIfNeeded();
  const initial = await image.getAttribute("src");
  await expect.poll(() => image.getAttribute("src"), { timeout: 4_000 }).not.toBe(initial);
}

async function expectStatic(page, image) {
  await page.waitForTimeout(150);
  const held = await image.getAttribute("src");
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(600);
    expect(await image.getAttribute("src")).toBe(held);
  }
  return held;
}

async function expectReducedAtFirstFrame(page, image) {
  await expect.poll(() => image.getAttribute("src"), { timeout: 2_000 }).toMatch(/frame-1\.svg$/);
  const held = await expectStatic(page, image);
  expect(held).toMatch(/frame-1\.svg$/);

  // A fresh mount under the same preference must hold the identical first
  // frame, proving this is the reduced state rather than a coincidental pause.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Exercises", exact: true }).click();
  await expect(image).toBeAttached({ timeout: 15_000 });
  await expect(image).toHaveAttribute("src", held);
}

test("exercise illustrations honour the in-app reduce-motion preference", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await bootDemo(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  const reduce = page.getByRole("checkbox", { name: /Reduce motion/i });
  await expect(reduce).toBeVisible({ timeout: 10_000 });
  await reduce.check();
  await expect(page.locator("html")).toHaveClass(/reduce-motion/);

  const image = await openFirstIllustration(page);
  await expectReducedAtFirstFrame(page, image);
});

test("a mounted illustration follows live OS reduced-motion changes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await bootDemo(page);
  const image = await openFirstIllustration(page);
  await expectAnimating(page, image);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectReducedAtFirstFrame(page, image);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expectAnimating(page, image);
});

test("a mounted illustration follows live app reduce-motion class changes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await bootDemo(page);
  const image = await openFirstIllustration(page);
  await expectAnimating(page, image);

  await page.evaluate(() => document.documentElement.classList.add("reduce-motion"));
  await expectReducedAtFirstFrame(page, image);

  await page.evaluate(() => document.documentElement.classList.remove("reduce-motion"));
  await expectAnimating(page, image);
});

test("an illustration pauses off screen and resumes when it returns", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await bootDemo(page);
  const image = await openFirstIllustration(page);
  await expectAnimating(page, image);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expectStatic(page, image);

  await expectAnimating(page, image);
});

test("an illustration pauses while the page is hidden and resumes on return", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await bootDemo(page);
  const image = await openFirstIllustration(page);
  await expectAnimating(page, image);

  // Synthetic visibility is a deterministic handler regression, not a claim
  // that a physical-device background walk has been performed.
  await page.evaluate(() => {
    window.__testHidden = true;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__testHidden });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectStatic(page, image);

  await page.evaluate(() => {
    window.__testHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectAnimating(page, image);
});
