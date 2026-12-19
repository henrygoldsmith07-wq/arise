#!/usr/bin/env node
// scripts/screenshots.mjs — regenerate the docs and public screenshot galleries.
//
// Drives the REAL app through onboarding and a scheduled program (same flow
// as e2e/arise.spec.js) and captures the screens the docs reference, in both
// themes. Output: docs/screenshots/*.png + public/screenshots/*.png and the
// docs index. Every PNG buffer is written once to both galleries.
//
// The data on screen is the synthetic fixture this script creates — the
// gallery is illustrative, never a user's data. Re-run after meaningful UI
// changes:
//
//   npm run screenshots
//
// With no SHOT_URL, this command runs the real `npm run build`, starts a
// temporary Vite preview server, waits until it is reachable, captures the
// gallery, then shuts the server down. Set SHOT_URL to capture an already-
// running deployment instead.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';

const EXTERNAL_BASE = process.env.SHOT_URL?.replace(/\/$/, '');
let BASE = EXTERNAL_BASE || '';
const OUT = path.resolve('docs/screenshots');
const PUBLIC_OUT = path.resolve('public/screenshots');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(PUBLIC_OUT, { recursive: true });

const SHOTS = [];
const SHOT_BUFFERS = new Map();

function run(command, args){
  return new Promise((resolve, reject)=>{
    const child = spawn(command, args, { stdio: 'inherit', env: process.env });
    child.once('error', reject);
    child.once('exit', (code, signal)=>{
      if(code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with ${signal || code}`));
    });
  });
}

async function waitForServer(url, timeoutMs = 30_000){
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while(Date.now() < deadline){
    try{
      const response = await fetch(url, { redirect: 'manual' });
      if(response.status < 500) return;
      lastError = new Error(`HTTP ${response.status}`);
    }catch(error){
      lastError = error;
    }
    await new Promise(resolve=> setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for screenshot server at ${url}: ${lastError?.message || 'unreachable'}`);
}

async function availablePort(){
  const server = createServer();
  await new Promise((resolve, reject)=>{
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise(resolve=> server.close(resolve));
  return port;
}

async function startPreview(){
  if(EXTERNAL_BASE){
    await waitForServer(BASE);
    return null;
  }

  console.log('Building production app for screenshots with npm run build…');
  if(process.platform === 'win32'){
    await run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm run build']);
  }else{
    await run('/bin/sh', ['-c', 'npm run build']);
  }
  const port = await availablePort();
  BASE = `http://127.0.0.1:${port}`;
  console.log(`Starting the isolated screenshot preview at ${BASE}`);
  const viteBin = path.resolve('node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [
    viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { stdio: ['ignore', 'inherit', 'inherit'], env: process.env });

  let onError;
  let onExit;
  const earlyExit = new Promise((_, reject)=>{
    onError = reject;
    onExit = (code, signal)=>{
      reject(new Error(`Screenshot preview exited before becoming ready (${signal || code})`));
    };
    child.once('error', onError);
    child.once('exit', onExit);
  });
  try{
    await Promise.race([waitForServer(BASE), earlyExit]);
    return child;
  }catch(error){
    await stopPreview(child);
    throw error;
  }finally{
    child.off('error', onError);
    child.off('exit', onExit);
  }
}

async function stopPreview(child){
  if(!child || child.exitCode != null) return;
  const exited = new Promise(resolve=> child.once('exit', resolve));
  child.kill('SIGTERM');
  await Promise.race([
    exited,
    new Promise(resolve=> setTimeout(resolve, 2_000)),
  ]);
  if(child.exitCode == null) child.kill('SIGKILL');
}

async function dismissConsent(page){
  const consent = page.getByRole('dialog', { name: 'Local measurement consent' });
  await consent.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => {});
  if(await consent.isVisible().catch(() => false)){
    await consent.getByRole('button', { name: 'No thanks' }).click();
  }
  await consent.waitFor({ state: 'hidden', timeout: 5_000 });
}

async function dismissSuccessfulToasts(page){
  const buttons = page.locator('[role="status"]').getByRole('button', { name: 'Dismiss', exact: true });
  for(let guard = 0; guard < 10; guard++){
    const visible = buttons.filter({ visible: true });
    if(await visible.count() === 0) break;
    await visible.first().click();
    await page.waitForTimeout(60);
  }
}

async function assertNoVisibleAlerts(page){
  const alerts = page.locator('[role="alert"]');
  for(let i = 0; i < await alerts.count(); i++){
    const alert = alerts.nth(i);
    if(await alert.isVisible().catch(() => false)){
      throw new Error(`Refusing screenshot with visible alert: ${(await alert.innerText()).slice(0, 300)}`);
    }
  }
}

async function assertVisibleImagesLoaded(page){
  const broken = await page.evaluate(async () => {
    const visibleImages = () => [...document.images].filter((img) => {
      const rect = img.getBoundingClientRect();
      const style = getComputedStyle(img);
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
        rect.top < window.innerHeight && rect.left < window.innerWidth &&
        style.display !== 'none' && style.visibility !== 'hidden';
    });
    const unloaded = () => visibleImages()
      .filter((img) => !img.complete || !img.naturalWidth)
      .map((img) => img.currentSrc || img.src);
    const deadline = Date.now() + 15_000;
    while(Date.now() < deadline){
      const current = unloaded();
      if(!current.length) return [];
      await new Promise(resolve=> setTimeout(resolve, 100));
    }
    return unloaded();
  });
  if(broken.length) throw new Error(`Refusing screenshot with unloaded visible images: ${broken.join(', ')}`);
}

async function resetScroll(page){
  await page.evaluate(() => {
    if(document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0);
    if(document.scrollingElement) document.scrollingElement.scrollTop = 0;
    for(const dialog of document.querySelectorAll('dialog, [role="dialog"]')){
      for(const element of [dialog, ...dialog.querySelectorAll('*')]){
        element.scrollTop = 0;
        element.scrollLeft = 0;
      }
    }
  });
  await page.evaluate(() => new Promise(resolve=> requestAnimationFrame(()=> requestAnimationFrame(resolve))));
}

async function shot(page, name, label){
  await dismissSuccessfulToasts(page);
  await assertNoVisibleAlerts(page);
  await resetScroll(page);
  await assertVisibleImagesLoaded(page);
  const buffer = await page.screenshot({ fullPage: false });
  for(const [otherName, otherBuffer] of SHOT_BUFFERS){
    if(buffer.equals(otherBuffer)) throw new Error(`Refusing duplicate gallery frame: ${name} duplicates ${otherName}`);
  }
  SHOT_BUFFERS.set(name, buffer);
  SHOTS.push({ name, label, file: path.join(OUT, `${name}.png`) });
  console.log(`  captured ${name}`);
}

async function completeOnboarding(page){
  await page.goto(BASE + '/?e2e=1');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.evaluate(() => new Promise((resolve) => {
    // The canonical store is IndexedDB (arise-idb-v1); delete it whole so the
    // gallery starts from a true first boot, then clear the flags layer.
    const req = indexedDB.deleteDatabase('arise-idb-v1');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  }));
  await page.reload();

  await page.getByRole('dialog', { name: 'Onboarding' }).waitFor({ timeout: 15_000 });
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
  await page.getByRole('dialog', { name: 'Onboarding' }).waitFor({ state: 'hidden', timeout: 10_000 });
  await dismissConsent(page);
}

async function clearAutoStartedProgramme(page){
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  const current = page.locator('[aria-label="Current programme"]');
  if(await current.isVisible().catch(() => false)){
    await page.getByRole('button', { name: 'Clear schedule', exact: true }).click();
    await current.waitFor({ state: 'hidden', timeout: 10_000 });
  }
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.locator('[aria-label="No program scheduled"]').waitFor({ timeout: 10_000 });
}

async function dismissInstallCard(page){
  const card = page.getByTestId('install-card');
  if(await card.isVisible().catch(() => false)){
    await card.getByRole('button', { name: /^(Dismiss|Not now)$/ }).click();
    await card.waitFor({ state: 'hidden', timeout: 5_000 });
  }
}

async function scheduleProgram(page){
  await page.getByRole('button', { name: 'Train' }).click();
  // Train is recommendation-first: one tap on the recommended programme
  // schedules it. Browse is the fallback for a profile with no match.
  const recCard = page.locator('[aria-label="Recommended for you"]');
  const recStart = recCard.getByRole('button', { name: 'Start programme' });
  if (await recStart.isVisible().catch(() => false)) {
    await recStart.click();
  } else {
    await page.getByRole('button', { name: 'Browse programmes' }).click();
    await page.waitForTimeout(400);
    const scheduleBtn = page.getByRole('button', { name: /Schedule this program/i }).first();
    if (await scheduleBtn.isVisible().catch(() => false)) await scheduleBtn.click();
  }
  // The scheduled programme is proven by its card; the start-date line lives
  // inside the collapsed "View programme" disclosure by design.
  await page.locator('[aria-label="Current programme"]').waitFor({ timeout: 10_000 });
}

async function logOneSession(page){
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const startBtn = page.getByRole('button', { name: /Start workout|Start this session|Start today.s session/ }).first();
  await startBtn.waitFor({ timeout: 10_000 });
  await startBtn.click();
  const runner = page.getByRole('dialog', { name: /Session —/ });
  await runner.waitFor({ timeout: 10_000 });
  // Stable accessible labels survive placeholder and copy changes. Save needs
  // EVERY set to carry reps; mark a handful complete for gallery volume.
  const repInputs = runner.locator('input[aria-label^="Reps set"]');
  const reps = await repInputs.count();
  const loadInputs = runner.locator('input[aria-label^="Load set"]');
  const loads = await loadInputs.count();
  if(!reps) throw new Error('No reps inputs found in the session runner');
  for (let i = 0; i < reps; i++){
    await repInputs.nth(i).fill(String(8 + (i % 2)));
    if (i < loads) await loadInputs.nth(i).fill(String(20 + 2.5 * (i % 6)));
  }
  // Rows re-render as sets complete, so query fresh each click instead of
  // pinning nth() indices.
  for (let guard = 0; guard < 10; guard++){
    const doneButtons = runner.getByRole('button', { name: /^Done/ });
    if (!(await doneButtons.count())) break;
    if (guard >= 4) break; // marking a handful is plenty for the gallery
    await doneButtons.first().click();
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(400);
  await shot(page, 'session-runner', 'Session runner — logging a set');
  // Saving navigates to Progress itself; the runner overlay blocks the tab
  // bar, so do not click the nav while it is open.
  await page.getByRole('button', { name: 'Save session' }).click();
  await page.getByRole('heading', { name: 'Progress' }).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(800);
}

async function gotoTab(page, tab){
  await page.getByRole('button', { name: tab, exact: true }).click();
  await page.getByRole('heading', { name: tab }).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(700); // let charts/illustrations settle
}

let preview = null;
let browser = null;
try {
  preview = await startPreview();
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();

  await completeOnboarding(page);
  await clearAutoStartedProgramme(page);
  await shot(page, 'today', 'Today — no program scheduled');
  await gotoTab(page, 'Train');
  await shot(page, 'train', 'Train — programs and templates');
  await gotoTab(page, 'Exercises');
  await shot(page, 'exercises', 'Exercises — library and filters');

  await scheduleProgram(page);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.locator('[aria-label="Today\'s workout"]').waitFor({ timeout: 10_000 });
  await dismissInstallCard(page);
  await shot(page, 'today-scheduled', 'Today with the scheduled session');

  await logOneSession(page);
  await shot(page, 'progress', 'Progress — volume, streaks, PRs');

  // Explicit "light" renders identically to system light, so only the dark
  // theme needs its own capture (Progress above is the light reference).
  for (let i = 0; i < 4; i++){
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    if (isDark) break;
    await page.getByRole('button', { name: /Change theme/ }).click();
    await page.waitForTimeout(700);
  }
  if (!(await page.evaluate(() => document.documentElement.classList.contains('dark')))) throw new Error('theme did not reach dark');
  await page.waitForTimeout(600);
  await shot(page, 'theme-dark', 'Theme — dark mode');

  await ctx.close();

  for(const captured of SHOTS){
    const buffer = SHOT_BUFFERS.get(captured.name);
    fs.writeFileSync(captured.file, buffer);
    fs.writeFileSync(path.join(PUBLIC_OUT, `${captured.name}.png`), buffer);
  }

  const md = [
    '# Screenshot gallery', '',
    'Captured from the real production app by `npm run screenshots` (Playwright drives',
    'onboarding, clears the auto-started plan, restarts it and logs a session; the data',
    'is the synthetic fixture the script creates). Identical PNG buffers are written to',
    '`docs/screenshots/` and `public/screenshots/` only after every frame passes.',
    'Visible alerts and duplicate frames fail the capture before either gallery is written.',
    'Re-run after meaningful UI changes.', '',
    ...SHOTS.flatMap((s) => [`## ${s.label}`, '', `![${s.label}](./${path.basename(s.file)})`, '']),
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'README.md'), md);
  console.log(`\n${SHOTS.length} screenshots + index written to both galleries`);
} finally {
  await browser?.close();
  await stopPreview(preview);
}
