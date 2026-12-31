import { test, expect } from '@playwright/test';
import { dismissConsent, awaitPersisted } from './helpers.js';
import { skipTour } from './tour.js';

// Camera Coach end-to-end: entry from Today, privacy-first camera permission
// flow, manual fallback, the real self-hosted MediaPipe pose pipeline on a
// fake camera device, and logging sets into the normal Arise workout history.

async function completeOnboarding(page){
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => new Promise(resolve => {
    try{
      const req = indexedDB.deleteDatabase('arise-idb-v1');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    }catch{ resolve(); }
  }));
  await page.reload();

  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeVisible({ timeout: 15_000 });
  await skipTour(page);
  await page.getByRole('button', { name: /Feel better/i }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: /Gym/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel(/Bodyweight/i).check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Beginner', exact: true }).click();
  await page.getByRole('button', { name: '3×' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: /Save & continue/i }).click();
  await expect(page.getByRole('dialog', { name: 'Onboarding' })).toBeHidden({ timeout: 10_000 });
  await dismissConsent(page);
  await awaitPersisted(page);
}

async function openCameraCoach(page){
  const entry = page.getByRole('button', { name: /Camera Coach/ });
  await expect(entry).toBeVisible({ timeout: 10_000 });
  await entry.click();
  await expect(page.getByRole('dialog', { name: 'Camera Coach' })).toBeVisible({ timeout: 10_000 });
}

test.describe('Camera Coach — manual fallback and logging', ()=>{
  test('counts manually, logs reps and sets, and saves into the workout log', async ({ page })=>{
    await completeOnboarding(page);
    await openCameraCoach(page);

    // The permission card explains the on-device guarantee before any prompt.
    await expect(page.getByRole('heading', { name: 'Count reps with the camera' })).toBeVisible();
    await expect(page.getByText(/never recorded, never uploaded/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn on camera' })).toBeVisible();

    await page.getByRole('button', { name: 'Count manually instead' }).click();
    await expect(page.getByText('Manual counting')).toBeVisible();

    // Three reps → Log set opens the summary.
    const addRep = page.getByRole('button', { name: '+1 rep' });
    await addRep.click();
    await addRep.click();
    await addRep.click();
    await expect(page.getByTestId('rep-count')).toHaveText('3');
    await page.getByRole('button', { name: 'Log set' }).click();
    const summary = page.getByTestId('set-summary');
    await expect(summary).toBeVisible();
    await expect(summary.getByText('Set 1 logged')).toBeVisible();
    await expect(summary.getByText('3 reps')).toBeVisible();
    await expect(page.getByTestId('logged-sets').getByText('Set 1')).toBeVisible();

    // Next set: two reps, Log reps logs without the summary and keeps going.
    await summary.getByRole('button', { name: 'Next set' }).click();
    await addRep.click();
    await addRep.click();
    await page.getByRole('button', { name: 'Log reps' }).click();
    await expect(page.getByTestId('set-summary')).toBeHidden();
    await expect(page.getByTestId('logged-sets').locator('li')).toHaveCount(2);

    // A rep, an undo, then the load and estimated volume.
    await addRep.click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('rep-count')).toHaveText('0');
    await page.getByLabel('Load in kilograms').fill('20');
    await expect(page.getByText('100 kg estimated volume')).toBeVisible();

    // Switch exercise is locked while sets exist; the hint explains why.
    await expect(page.getByRole('button', { name: 'Bench press' })).toBeDisabled();
    await expect(page.getByText('Finish this workout to switch exercise.')).toBeVisible();

    await page.getByTestId('log-workout').click();
    await expect(page.getByRole('dialog', { name: 'Camera Coach' })).toBeHidden({ timeout: 15_000 });

    const saved = await page.evaluate(async ()=>{
      const { loadStore } = await import('/src/lib/store.js');
      const store = loadStore();
      return store.history.filter((entry)=> entry.mode === 'camera');
    });
    expect(saved.length).toBe(1);
    expect(saved[0].title).toContain('Camera Coach');
    expect(saved[0].blocks[0].exerciseId).toBe('bodyweight-squat');
    expect(saved[0].blocks[0].sets.map((set)=> set.reps)).toEqual(['3', '2']);
    expect(saved[0].blocks[0].sets[0].weightKg).toBe('20');
    expect(saved[0].blocks[0].sets[0].completed).toBe(true);

    // Persisted across a reload (IndexedDB is canonical) and visible in Progress.
    await page.reload();
    await expect.poll(async ()=> page.evaluate(async ()=>{
      const { loadStore } = await import('/src/lib/store.js');
      return loadStore().history.filter((entry)=> entry.mode === 'camera').length;
    }), { timeout: 10_000 }).toBe(1);
    await page.getByRole('button', { name: 'Progress', exact: true }).click();
    await expect(page.getByText(/Camera Coach · Bodyweight Squat/).first()).toBeVisible({ timeout: 10_000 });
  });

  test('closing with unsaved sets asks inline before discarding', async ({ page })=>{
    await completeOnboarding(page);
    await openCameraCoach(page);
    await page.getByRole('button', { name: 'Count manually instead' }).click();
    await page.getByRole('button', { name: '+1 rep' }).click();
    await page.getByRole('button', { name: 'Log set' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('Discard 1 logged set?')).toBeVisible();
    await page.getByRole('button', { name: 'Keep training' }).click();
    await expect(page.getByText('Discard 1 logged set?')).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Camera Coach' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Discard & close' }).click();
    await expect(page.getByRole('dialog', { name: 'Camera Coach' })).toBeHidden();
  });
});

test.describe('Camera Coach — camera denied', ()=>{
  test('falls back to manual counting with a plain explanation', async ({ page })=>{
    await page.addInitScript(()=>{
      const denied = ()=> Promise.reject(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
      if(navigator.mediaDevices){
        try{ Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: denied, configurable: true }); }catch{}
      } else {
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: denied }, configurable: true });
      }
    });
    await completeOnboarding(page);
    await openCameraCoach(page);
    await page.getByRole('button', { name: 'Turn on camera' }).click();
    await expect(page.getByText('Camera unavailable')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Camera permission was denied/)).toBeVisible();
    await expect(page.getByText('Manual counting')).toBeVisible();
    await page.getByRole('button', { name: '+1 rep' }).click();
    await page.getByRole('button', { name: '+1 rep' }).click();
    await expect(page.getByTestId('rep-count')).toHaveText('2');
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(page.getByTestId('set-summary').getByText('2 reps')).toBeVisible();
  });
});

test.describe('Camera Coach — on-device pose pipeline', ()=>{
  test('loads the self-hosted pose model from the same origin and tracks frames', async ({ page })=>{
    const baseURL = new URL(test.info().project.use.baseURL || 'http://127.0.0.1:5187').origin;
    const requests = [];
    const pageErrors = [];
    page.on('request', (req)=> requests.push(req.url()));
    page.on('pageerror', (err)=> pageErrors.push(String(err)));

    await completeOnboarding(page);
    await openCameraCoach(page);
    await page.getByRole('button', { name: 'Turn on camera' }).click();

    // The fake camera device starts a video stream; the self-hosted model
    // loads and the stage reaches the tracking prompt.
    await expect(page.getByText(/Step into frame/)).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText('Waiting for camera permission')).toBeHidden();
    await expect(page.getByText('Loading pose model')).toBeHidden();

    // Let a few detection frames run against the fake camera.
    await page.waitForTimeout(2000);
    await expect(page.getByTestId('rep-count')).toHaveText('0');

    // Every pose asset came from the app's own origin.
    const poseRequests = requests.filter((url)=> url.includes('/pose/'));
    expect(poseRequests.some((url)=> url.endsWith('/pose/pose_landmarker_lite.task'))).toBe(true);
    expect(poseRequests.some((url)=> url.includes('/pose/wasm/vision_wasm'))).toBe(true);
    expect(poseRequests.some((url)=> url.endsWith('/pose/vision_bundle.mjs'))).toBe(true);
    const external = requests.filter((url)=> !url.startsWith(baseURL) && !url.startsWith('data:') && !url.startsWith('blob:'));
    expect(external).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Switching exercise keeps the camera running and updates the lift + muscle map.
    await page.getByRole('button', { name: 'Push-up' }).click();
    await expect(page.getByLabel('Logs as')).toHaveValue('push-up');
    await expect(page.getByRole('img', { name: /Push-up muscle map/ })).toBeVisible();
    await expect(page.getByText(/Step into frame/)).toBeVisible();
    await page.getByRole('button', { name: 'Overhead press' }).click();
    await expect(page.getByLabel('Logs as')).toHaveValue('overhead-press');
    await expect(page.getByRole('img', { name: /Overhead press muscle map/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log reps' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Log set' })).toBeDisabled();
  });
});
