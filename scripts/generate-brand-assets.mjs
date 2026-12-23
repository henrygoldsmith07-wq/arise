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

// Original stroke glyphs keep splash lettering independent of OS fonts. The
// coordinates use a 80-unit baseline and a 20-unit cap top; no font is loaded.
const GLYPHS = {
  A: { width: 64, paths: ['M4 80 L30 20 L56 80', 'M14 58 H46'] },
  r: { width: 38, paths: ['M7 80 V40', 'M7 52 C7 36 19 32 32 38'] },
  i: { width: 20, paths: ['M10 42 V80', 'M10 20 L10.01 20'] },
  s: { width: 48, paths: ['M42 36 C36 26 14 26 10 38 C6 50 42 48 42 62 C42 76 18 84 6 72'] },
  e: { width: 50, paths: ['M7 58 H44', 'M44 58 C44 40 34 32 22 34 C6 37 4 62 14 74 C22 84 38 82 44 72'] },
  T: { width: 60, paths: ['M4 20 H56', 'M30 20 V80'] },
  a: { width: 50, paths: ['M42 80 V42', 'M42 50 C42 34 26 32 16 38 C4 46 6 72 20 79 C30 84 42 76 42 64'] },
  n: { width: 52, paths: ['M7 80 V40', 'M7 52 C7 34 45 32 45 52 V80'] },
  g: { width: 52, paths: ['M45 80 V42', 'M45 50 C45 34 27 32 17 38 C5 46 7 70 21 76 C31 80 45 74 45 62', 'M45 80 C45 96 25 102 8 92'] },
  l: { width: 20, paths: ['M10 20 V80'] },
  v: { width: 48, paths: ['M5 40 L24 80 L43 40'] },
  d: { width: 52, paths: ['M45 20 V80', 'M45 50 C45 34 27 32 17 38 C5 46 7 72 21 79 C31 84 45 76 45 64'] },
  u: { width: 52, paths: ['M7 40 V62 C7 82 45 82 45 62 V40', 'M45 62 V80'] },
  p: { width: 52, paths: ['M7 100 V40', 'M7 50 C7 34 45 32 45 52 C45 70 7 72 7 58'] },
  R: { width: 60, paths: ['M6 80 V20 H32 C58 20 58 52 32 52 H6', 'M32 52 L56 80'] },
  I: { width: 20, paths: ['M10 20 V80'] },
  N: { width: 64, paths: ['M6 80 V20 L58 80 V20'] },
  G: { width: 64, paths: ['M56 34 C48 18 16 16 8 38 C0 60 12 84 34 82 C48 80 56 70 56 56 V50 H36'] },
  L: { width: 56, paths: ['M6 20 V80 H50'] },
  O: { width: 64, paths: ['M32 20 C8 20 8 80 32 80 C56 80 56 20 32 20 Z'] },
  C: { width: 60, paths: ['M54 32 C46 18 16 16 8 38 C0 60 12 82 32 82 C44 82 52 76 56 68'] },
  H: { width: 64, paths: ['M6 20 V80', 'M58 20 V80', 'M6 50 H58'] },
  '+': { width: 56, paths: ['M6 52 H50', 'M28 30 V74'] },
  ',': { width: 20, paths: ['M12 78 C12 88 8 94 4 98'] },
  '.': { width: 20, paths: ['M10 78 L10.01 78'] },
};
const logoInner = logo.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const rounded = value => Number(value.toFixed(3));

function vectorText(text, centerX, baseline, size, color, weight, tracking = 0){
  const scale = size / 80;
  const chars = [...text];
  const advances = chars.map(char => char === ' ' ? 32 : GLYPHS[char]?.width);
  if(advances.some(width => width === undefined)) throw new Error(`Missing vector glyph in: ${text}`);
  const width = advances.reduce((sum, value) => sum + value, 0) * scale + tracking * size * (chars.length - 1);
  let x = centerX - width / 2;
  const paths = [];
  chars.forEach((char, index) => {
    if(char !== ' '){
      const glyph = GLYPHS[char];
      paths.push(`<path d="${glyph.paths.join(' ')}" transform="translate(${rounded(x)} ${rounded(baseline - 80 * scale)}) scale(${rounded(scale)})" stroke-width="${rounded(weight * 80)}"/>`);
    }
    x += advances[index] * scale + tracking * size;
  });
  return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g>`;
}

function splashDocument(asset){
  const t = THEMES[asset.theme];
  const width = asset.width;
  const height = asset.height;
  const logoSize = Math.round(width * 0.20);
  const wordSize = Math.round(width * 0.095);
  const tagSize = Math.round(width * 0.038);
  const smallSize = Math.round(width * 0.025);
  const gap = Math.round(width * 0.035);
  const tagGap = Math.round(gap * 0.65);
  const smallGap = Math.round(gap * 0.7);
  const tagHeight = Math.round(tagSize * 1.3);
  const ruleWidth = Math.round(width * 0.52);
  const totalHeight = logoSize + gap + wordSize + tagGap + tagHeight + gap + 2 + smallGap + smallSize;
  const top = Math.round((height - totalHeight) / 2 - height * 0.02);
  const wordTop = top + logoSize + gap;
  const tagTop = wordTop + wordSize + tagGap;
  const ruleY = tagTop + tagHeight + gap;
  const smallTop = ruleY + 2 + smallGap;
  const ruleX = Math.round((width - ruleWidth) / 2);
  const accentWidth = Math.round(ruleWidth * 0.18);
  const center = width / 2;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${t.background}}svg{display:block}
  </style></head><body><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="${t.background}"/>
    <svg x="${Math.round((width - logoSize) / 2)}" y="${top}" width="${logoSize}" height="${logoSize}" viewBox="0 0 100 100">${logoInner}</svg>
    ${vectorText('Arise', center, wordTop + wordSize * 0.8, wordSize, t.ink, 0.11, -0.025)}
    ${vectorText('Training, levelled up.', center, tagTop + tagSize * 0.8, tagSize, t.muted, 0.055)}
    <rect x="${ruleX}" y="${ruleY}" width="${ruleWidth}" height="2" fill="${t.line}"/>
    <rect x="${ruleX + ruleWidth - accentWidth}" y="${ruleY}" width="${accentWidth}" height="2" fill="${t.accent}"/>
    ${vectorText('TRAINING LOG + COACH', center, smallTop + smallSize * 0.8, smallSize, t.muted, 0.09, 0.08)}
  </svg></body></html>`;
}

function documentFor(asset){
  if(asset.kind === 'icon'){
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}html,body{margin:0;width:${asset.width}px;height:${asset.height}px;overflow:hidden;background:#171513}
      main,svg{display:block;width:100%;height:100%}
    </style></head><body><main>${logo}</main></body></html>`;
  }
  return splashDocument(asset);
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
