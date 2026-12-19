// OfflineBanner.jsx — honest connection state.
//
// navigator.onLine alone lies in captive portals and some VMs, so it is only
// half the story here: the banner appears when the browser reports offline OR
// the real logo probe fails while online is claimed. Re-checks on mount, on
// every online/offline event and on a 30s interval.

import { useEffect, useState } from 'react';

async function probe(){
  try{
    // Cache-buster: the SW caches same-origin GETs, so bounce off a URL the
    // SW will pass through (cache:'no-store' also defeats any HTTP cache).
    // A SPA fallback can answer a missing asset with 200 HTML, so status alone
    // is not proof of connectivity: require the real SVG content type too.
    const res = await fetch(`./logo.svg?probe=${Date.now()}`, { cache: 'no-store', headers: { Accept: 'image/svg+xml' } });
    const contentType = (res.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
    return (res.ok && contentType === 'image/svg+xml') || res.type === 'opaque';
  }catch{ return false; }
}

export default function OfflineBanner(){
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);

  useEffect(() => {
    let alive = true;
    const recheck = async () => {
      const browserSaysOffline = navigator.onLine === false;
      const really = browserSaysOffline ? true : !(await probe());
      if(alive) setOffline(really);
    };
    void recheck();
    const onOnline = () => recheck();
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const interval = setInterval(recheck, 30_000);
    return () => {
      alive = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearInterval(interval);
    };
  }, []);

  if(!offline) return null;
  return (
    <div role="status" className="rounded-lg border border-review/40 bg-reviewsoft px-3 py-2 text-xs text-center mx-4 mt-2">
      <span className="font-bold">Offline</span> <span className="text-ink3">· Logging, history and programs stay on this device. Optional sync and remote coach features may wait until you reconnect.</span>
    </div>
  );
}
