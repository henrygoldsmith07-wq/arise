// Offline shell + layered caching.
//
// Strategies (first match wins):
//   navigations      → network-first, cached-shell fallback (deploys land
//                      immediately; offline keeps working).
//   /assets/*        → cache-first, refresh-behind. Vite emits content-hashed
//                      filenames, so a hit is always the right version.
//   illustrations    → cache-first, refresh-behind, CORS-safe. Exercise
//                      illustrations are cross-origin SVGs from the
//                      workout-guide site; without caching here they are the
//                      first thing to vanish on a gym's dead Wi-Fi. Stored
//                      opaquely (cross-origin, no-cors) on first sight.
//   3D demos         → cache-first, refresh-behind. The TalktoFit player
//                      fetches its catalog, clips, rigs, skins and equipment
//                      from the pinned release on cdn.jsdelivr.net; once an
//                      exercise is opened its files stay available offline in
//                      their own cache (a new release tag is a new URL).
//   everything else  → cache-first with background refresh (SWR): instant,
//                      self-healing.
//
// Precache: the shell plus every built file. scripts/gen-sw.cjs fills
// PRECACHE and suffixes CACHE with a build hash after `vite build`, so a
// first visit is fully offline-capable (the entry bundle loads before this
// worker controls the page, so runtime caching alone never stored it).
//
// Update lifecycle: a new worker installs and then WAITS. The app shows an
// update banner and posts 'SKIP_WAITING' when the user accepts it — deferred
// while a workout is running — and reloads on controllerchange. activate
// drops the previous build's cache and claims clients.

const CACHE = 'arise-v6';
const PRECACHE = [];
const ILLUSTRATION_CACHE = 'arise-illustrations-v1';
const EXERCISE3D_CACHE = 'arise-3d-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './offline.html'];
// Lookups ignore Vary. Hosts commonly send `Vary: Origin`, module scripts are
// requested WITH an Origin header, and the precache stored them without one,
// so a Vary-respecting match missed every precached file offline. Cached
// files are content-hashed or the app shell, so the header never selects a
// different body.
const MATCH = { ignoreVary: true };
const ILLUSTRATION_ORIGIN = 'https://bryllim.github.io';
const EXERCISE3D_ORIGIN = 'https://cdn.jsdelivr.net';
const EXERCISE3D_PREFIX = '/gh/cihataykas/talktofit-3d-exercises@';

self.addEventListener('install', (e) => {
  // No skipWaiting() here: activation is the app's call (see header).
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...SHELL, ...PRECACHE])));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== ILLUSTRATION_CACHE && k !== EXERCISE3D_CACHE).map((k) => caches.delete(k)))).then(()=> self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Strict same-origin enforcement: the SW only ever answers for the app's own
  // origin. The sanctioned cross-origin fetches are the exercise illustration
  // host and the pinned 3D demo release — each handled by its own cache below
  // and never by the generic strategies. (Also matches the CSP allowlist.)
  const isIllustrationHost = url.origin === ILLUSTRATION_ORIGIN && url.hostname === 'bryllim.github.io' && url.pathname.includes('/frames');
  const isExercise3d = url.origin === EXERCISE3D_ORIGIN && url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith(EXERCISE3D_PREFIX);
  if (url.origin !== location.origin && !isIllustrationHost && !isExercise3d) return;
  if (req.mode === 'navigate') {
    // Network-first: fresh HTML when online, cached shell when offline.
    // (Cache-first navigations pinned stale HTML after every deploy.)
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(()=>{});
        return res;
      }).catch(async ()=> (await caches.match(req, MATCH)) || (await caches.match('./index.html', MATCH)) || (await caches.match('./offline.html', MATCH)) || Response.error())
    );
    return;
  }
  const isAsset = url.origin === location.origin && url.pathname.includes('/assets/');
  const isIllustration = isIllustrationHost;
  if (isAsset || isIllustration || isExercise3d) {
    // Cache-first + refresh-behind: content-hashed (or effectively immutable
    // SVG frames and pinned-release 3D assets), so the cached copy is
    // authoritative; the network copy updates the cache for next time.
    const cacheName = isExercise3d ? EXERCISE3D_CACHE : isIllustration ? ILLUSTRATION_CACHE : CACHE;
    e.respondWith(
      caches.open(cacheName).then(async (cache) => {
        const hit = await cache.match(req, MATCH);
        const refresh = fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone()).catch(()=>{});
          }
          return res;
        }).catch(()=> null);
        return hit || (await refresh) || Response.error();
      })
    );
    return;
  }
  e.respondWith(
    caches.match(req, MATCH).then((hit) => {
      const fetchPromise = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(()=>{});
        }
        return res;
      }).catch(()=> hit);
      return hit || fetchPromise;
    })
  );
});

self.addEventListener('message', (e)=>{
  if(e.data==='SKIP_WAITING') self.skipWaiting();
  if(e.data && e.data.type==='GET_VERSION') e.ports?.[0]?.postMessage({ version: CACHE });
});
