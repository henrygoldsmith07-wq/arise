#!/usr/bin/env node
// Regenerate Arise's install icons and iOS splash images from public/logo.svg.
// Uses the existing Playwright Chromium dependency; no network or new package.
//
//   npm run brand:generate  # write all PNGs after every render passes inspection
//   npm run brand:check     # regenerate in memory and compare bytes; never writes
//
// The pixel inspection reads back each actual PNG buffer. It rejects blank or
// transparent output and checks that icon marks stay inside the maskable safe
// zone. Byte comparison makes generated-asset drift a verification failure.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const logo = fs.readFileSync(path.join(PUBLIC, 'logo.svg'), 'utf8');
const check = process.argv.includes('--check');

const ICONS = [
  { file: 'icon-192.png', width: 192, height: 192, kind: 'icon', safeZone: true },
  { file: 'icon-512.png', width: 512, height: 512, kind: 'icon', safeZone: true },
  { file: 'apple-touch-icon.png', width: 180, height: 180, kind: 'icon', safeZone: false },
];
const SPLASH_FILES = [
  'splash-dark-1170x2532.png',
  'splash-dark-1179x2556.png',
  'splash-dark-1284x2778.png',
  'splash-dark-1290x2796.png',
  'splash-light-1170x2532.png',
  'splash-light-1179x2556.png',
  'splash-light-1284x2778.png',
  'splash-light-1290x2796.png',
];
const SPLASHES = SPLASH_FILES.map(file=>{
  const match = /^splash-(dark|light)-(\d+)x(\d+)\.png$/.exec(file);
  if(!match) throw new Error(`Invalid splash filename: ${file}`);
  return { file, kind: 'splash', theme: match[1], width: Number(match[2]), height: Number(match[3]) };
});
const ASSETS = [...ICONS, ...SPLASHES];

const THEMES = {
  dark: { background: '#141210', ink: '#f5eee3', muted: '#c9bda9', line: '#3d352c', accent: '#fbbf24' },
  light: { background: '#f7f2e7', ink: '#211a13', muted: '#51473a', line: '#ddd2bd', accent: '#b45309' },
};

function documentFor(asset){
  if(asset.kind === 'icon'){
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}html,body{margin:0;width:${asset.width}px;height:${asset.height}px;overflow:hidden;background:#171513}
      main,svg{display:block;width:100%;height:100%}
    </style></head><body><main>${logo}</main></body></html>`;
  }
  const t = THEMES[asset.theme];
  const logoSize = Math.round(asset.width * 0.20);
  const wordSize = Math.round(asset.width * 0.095);
  const tagSize = Math.round(asset.width * 0.038);
  const smallSize = Math.round(asset.width * 0.025);
  const gap = Math.round(asset.width * 0.035);
  const ruleWidth = Math.round(asset.width * 0.52);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0;width:${asset.width}px;height:${asset.height}px;overflow:hidden;background:${t.background}}
    body{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:${t.ink}}
    main{width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-align:center}
    .lockup{display:flex;flex-direction:column;align-items:center;transform:translateY(-2%)}
    .logo{width:${logoSize}px;height:${logoSize}px}.logo svg{display:block;width:100%;height:100%}
    .word{margin-top:${gap}px;font-size:${wordSize}px;line-height:1;font-weight:800;letter-spacing:-0.045em}
    .tag{margin-top:${Math.round(gap * 0.65)}px;font-size:${tagSize}px;line-height:1.3;color:${t.muted}}
    .rule{position:relative;width:${ruleWidth}px;height:2px;margin-top:${gap}px;background:${t.line}}
    .rule::after{content:"";position:absolute;right:0;top:0;width:18%;height:2px;background:${t.accent}}
    .small{margin-top:${Math.round(gap * 0.7)}px;font-size:${smallSize}px;font-weight:700;letter-spacing:0.16em;color:${t.muted}}
  </style></head><body><main><div class="lockup">
    <div class="logo">${logo}</div><div class="word">Arise</div>
    <div class="tag">Training, levelled up.</div><div class="rule"></div>
    <div class="small">TRAINING LOG + COACH</div>
  </div></main></body></html>`;
}

async function render(page, asset){
  await page.setViewportSize({ width: asset.width, height: asset.height });
  await page.setContent(documentFor(asset), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(()=> true));
  await page.evaluate(() => new Promise(resolve=> requestAnimationFrame(()=> requestAnimationFrame(resolve))));
  return page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });
}

async function inspectPng(page, buffer, asset){
  const encoded = buffer.toString('base64');
  // The rounded rect and page have the same color, but antialiasing can round
  // an edge pixel by one 8-bit step. Exact deltas remain in the non-background
  // count; visible-foreground checks ignore only deltas up to two, as measured
  // on the debug renders. The amber/cream mark is orders of magnitude above it.
  const result = await page.evaluate(async ({ encoded, safeZone, safeZoneDelta })=>{
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const background = [data[0], data[1], data[2], data[3]];
    const colors = new Set();
    let changed = 0;
    let foregroundChanged = 0;
    let outsideSafeChanged = 0;
    let alphaMin = 255;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const safeRadius = Math.min(canvas.width, canvas.height) * 0.4;
    for(let y = 0; y < canvas.height; y++){
      for(let x = 0; x < canvas.width; x++){
        const i = (y * canvas.width + x) * 4;
        const rgba = [data[i], data[i+1], data[i+2], data[i+3]];
        alphaMin = Math.min(alphaMin, rgba[3]);
        if(colors.size < 256) colors.add(rgba.join(','));
        const delta = Math.max(...rgba.map((value, index)=> Math.abs(value - background[index])));
        if(delta === 0) continue;
        changed++;
        if(delta <= safeZoneDelta) continue;
        foregroundChanged++;
        if(safeZone && Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > safeRadius) outsideSafeChanged++;
      }
    }
    return {
      width: canvas.width,
      height: canvas.height,
      changed,
      foregroundChanged,
      outsideSafeChanged,
      alphaMin,
      colorCount: colors.size,
    };
  }, { encoded, safeZone: Boolean(asset.safeZone), safeZoneDelta: 2 });

  if(result.width !== asset.width || result.height !== asset.height){
    throw new Error(`${asset.file}: got ${result.width}x${result.height}, expected ${asset.width}x${asset.height}`);
  }
  const minimumChanged = Math.max(32, Math.floor(asset.width * asset.height * 0.001));
  if(result.foregroundChanged < minimumChanged || result.colorCount < 3){
    throw new Error(`${asset.file}: blank or nearly blank PNG (${result.foregroundChanged} visible pixels, ${result.colorCount} sampled colors)`);
  }
  if(result.alphaMin !== 255) throw new Error(`${asset.file}: transparent pixels found (minimum alpha ${result.alphaMin})`);
  if(asset.safeZone && result.outsideSafeChanged > 8){
    throw new Error(`${asset.file}: ${result.outsideSafeChanged} visible mark pixels outside the maskable safe zone`);
  }
  return result;
}

let browser;
let failed = false;
try{
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const generated = [];
  for(const asset of ASSETS){
    const buffer = await render(page, asset);
    const inspection = await inspectPng(page, buffer, asset);
    generated.push({ asset, buffer, inspection });
    console.log(`${asset.file}: ${buffer.length} bytes, ${inspection.foregroundChanged} visible pixels (${inspection.changed} exact non-background)${asset.safeZone ? `, ${inspection.outsideSafeChanged} outside safe zone` : ''}`);
  }

  if(check){
    for(const { asset, buffer } of generated){
      const file = path.join(PUBLIC, asset.file);
      if(!fs.existsSync(file)){
        console.error(`${asset.file}: missing; run npm run brand:generate`);
        failed = true;
      }else if(!fs.readFileSync(file).equals(buffer)){
        console.error(`${asset.file}: stale bytes; run npm run brand:generate`);
        failed = true;
      }
    }
  }else{
    for(const { asset, buffer } of generated) fs.writeFileSync(path.join(PUBLIC, asset.file), buffer);
  }
  await context.close();
}finally{
  await browser?.close();
}

if(failed){
  console.error('brand:check failed; generated assets are not reproducible from logo.svg');
  process.exitCode = 1;
}else{
  console.log(check ? 'brand:check passed; all 11 PNGs are byte-reproducible and nonblank' : 'Generated all 11 brand PNGs from public/logo.svg');
}
