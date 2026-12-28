import { useState } from 'react';
import { useDialogs } from './Dialog.jsx';

/**
 * The demo-mode banner: fixed under the app header while `store.demo` is
 * true. Two jobs, both honesty:
 *   1. LABEL — nothing on screen pretends to be the user's data; every
 *      session in a demo store carries a `demo-` id and this banner says
 *      "sample data" in words, not just vibes.
 *   2. EXIT — one tap wipes the demo and boots a genuinely empty app,
 *      guarded by a confirm and preceded by a forced snapshot (so even the
 *      demo itself is recoverable via More → diagnostics if someone exits
 *      by accident and changes their mind before the wipe completes).
 *
 * 2026-12-28 UI pass: one compact row instead of a 3-line card that pushed
 * the hero below the fold; wraps cleanly at 200% text (flex-wrap + basis).
 */
export default function DemoBanner({ onExitDemo }){
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const dialogs = useDialogs();

  const exitDemo = async () => {
    const ok = await dialogs.confirm({
      title:'Exit demo mode?',
      description:'All sample data is erased and Arise starts empty.',
      confirmLabel:'Erase sample data',
      cancelLabel:'Stay in demo',
      destructive:true,
    });
    if(!ok) return;
    setBusy(true); setErr(null);
    try{
      await onExitDemo?.();
      window.location.reload();
    }catch(e){
      setErr(e?.message || 'Exit failed — try More → Erase all Arise data.');
      setBusy(false);
    }
  };

  return (
    <div role="region" aria-label="Demo mode banner" className="px-4 pt-2">
      {dialogs.node}
      <div className="rounded-xl bg-surface2 px-3 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-xs text-ink2 leading-snug min-w-0 flex-1 basis-40">
          <span className="font-bold text-ink">Demo — sample data.</span> Nothing here is yours.
        </p>
        <button onClick={exitDemo} disabled={busy} className="btn btn-secondary min-h-11 shrink-0 rounded-lg px-3 text-xs disabled:opacity-40">
          {busy ? 'Erasing…' : 'Start fresh'}
        </button>
      </div>
      {err && <p className="text-[11px] text-review mt-1">{err}</p>}
    </div>
  );
}
