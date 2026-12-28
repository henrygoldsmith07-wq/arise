// InstallCard.jsx — PWA install onboarding.
//
// Shows exactly one thing per platform:
//   - Chromium Android/desktop: a one-tap "Install app" button when the
//     browser's beforeinstallprompt is available.
//   - iOS/iPadOS Safari: the manual Share → Add to Home Screen steps (Apple
//     offers no prompt API).
//   - Android without the prompt event: Chrome menu → Install app fallback.
//   - In-app browsers (Instagram etc.): honest "open in your browser first".
//
// Hidden entirely once running standalone — an installed app must never
// advertise installing itself.
//
// 2026-12-28 UI pass: the card is a compact two-line banner, not a 260px
// block above the hero. The manual steps stay visible (pwa.spec.js asserts
// the "Install from your browser menu" line) but read as one sentence.

import { useEffect, useState } from 'react';
import { createInstallManager, isStandalone, platformNow } from '../lib/install.js';

const installManager = createInstallManager();

export function useCanInstall(){
  const [state, setState] = useState(() => ({ standalone: isStandalone(), promptable: installManager.isAvailable() }));
  useEffect(() => installManager.onChange((promptable) => setState((s) => ({ ...s, promptable }))), []);
  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const on = () => setState((s) => ({ ...s, standalone: isStandalone() }));
    mq?.addEventListener?.('change', on);
    return () => mq?.removeEventListener?.('change', on);
  }, []);
  return state;
}

export default function InstallCard(){
  const { standalone, promptable } = useCanInstall();
  const [result, setResult] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const platform = platformNow();

  if(standalone || dismissed) return null;

  const accept = async () => {
    const outcome = await installManager.prompt();
    setResult(outcome);
  };

  return (
    <div className="mx-4 mt-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs space-y-1.5" data-testid="install-card">
      <div className="flex items-center gap-2 min-h-11">
        <p className="font-bold min-w-0 flex-1">Install Arise as an app</p>
        {promptable && !platform.isWebview && !platform.isIOS ? (
          <button onClick={accept} className="btn btn-primary min-h-11 rounded-lg px-3 text-xs">Install app</button>
        ) : null}
        <button onClick={() => setDismissed(true)} aria-label="Dismiss" className="min-h-11 min-w-11 grid place-items-center rounded-lg text-ink3 hover:text-ink">✕</button>
      </div>
      {platform.isWebview ? (
        <p className="text-ink3 leading-snug">Open this page in your normal browser first, then install from there.</p>
      ) : platform.isIOS ? (
        <p className="text-ink3 leading-snug">
          In Safari: tap <span className="font-semibold text-ink">Share</span> (□↑) → <span className="font-semibold text-ink">Add to Home Screen</span> → <span className="font-semibold text-ink">Add</span>. No vibration on iPhone; logging works offline either way.
        </p>
      ) : promptable ? (
        <p className="text-ink3 leading-snug">Everything stays on this device — install just adds the app shell.</p>
      ) : (
        <p className="text-ink3 leading-snug">
          Install from your browser menu: <span className="font-semibold text-ink">⋮</span> → <span className="font-semibold text-ink">Install app</span> (or Add to Home screen). Fullscreen and offline-ready.
        </p>
      )}
      {result === 'dismissed' && <p className="text-ink3">You can install later from your browser's menu.</p>}
    </div>
  );
}
