#!/usr/bin/env node
// scripts/gen-offline.cjs — generate public/offline.html at build time.
//
// The offline fallback page must live in the service worker's precache, but
// a build timestamp would churn the SW cache version every build for a file
// almost nobody fetches. So the page is static apart from its title, and this
// generator exists only to keep the SW's SHELL list and the file in lockstep.
// Regenerating is idempotent and safe to run on every build.
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'public', 'offline.html');

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Arise — offline</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center;
         font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #f7f2e7; color: #211a13; }
  @media (prefers-color-scheme: dark) {
    body { background: #141210; color: #f5eee3; }
    .card { background: #201b17 !important; border-color: #3d352c !important; }
  }
  .card { max-width: 26rem; margin: 1rem; padding: 2rem; text-align: center;
          border: 1px solid #ddd2bd; border-radius: 1rem; background: #fffdf7; }
  h1 { font-size: 1.125rem; font-weight: 800; margin: .75rem 0 .25rem; }
  p { font-size: .8125rem; opacity: .72; line-height: 1.5; margin: .25rem 0; }
  .button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; margin-top: 1rem; padding: .65rem 1.25rem; border: 0; border-radius: .75rem;
           background: #211a13; color: #fffdf7; font-weight: 700; font-size: .8125rem; cursor: pointer; text-decoration: none; }
  .button:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
  @media (prefers-color-scheme: dark) {
    .button { background: #f5eee3; color: #211a13; }
  }
</style>
</head>
<body>
  <main class="card">
    <img src="./logo.svg" alt="" width="56" height="56" style="border-radius:14px">
    <h1>You're offline</h1>
    <p>This page needs the network, but the app itself keeps working from its
       cached shell — your training data is stored on this device.</p>
    <p>Close this tab and reopen Arise from your home screen, or retry below.</p>
    <a class="button" href="./">Open Arise</a>
  </main>
</body>
</html>
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, PAGE, 'utf8');
console.log(`gen-offline: wrote ${path.relative(process.cwd(), OUT)} (${PAGE.length} bytes)`);
