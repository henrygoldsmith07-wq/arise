// haptics.js — named vibration patterns in one place.
//
// Replaces scattered `navigator.vibrate?.(...)` call sites with named,
// documented patterns, a single user preference (`preferences.haptics`, mirroring
// the soundCues/voiceCoach pattern), and a pure decision core so the policy is
// unit-testable. iOS Safari has no Vibration API — hapticEnabled() reports that
// honestly and call sites degrade to silence.

let cachedPref = null;

/** Read the user preference once per page (test hook can reset). */
export function setHapticsSource(fn){ getHapticsPref = fn; cachedPref = null; }
let getHapticsPref = () => true;

export function resetHapticsForTests(){ getHapticsPref = () => true; cachedPref = null; }

/** Named patterns (ms or [ms, pause, ms…]) — starting guesses, not device-verified feel. */
export const HAPTIC_PATTERNS = Object.freeze({
  tap: 15,               // a long-press is recognised
  setComplete: 45,       // a set is marked complete in the local workout draft
  restComplete: 180,     // standard rest finished — must cut through a pocket
  failedSet: [80, 40, 80],   // marked failed/skipped — distinct double-pulse
  guidedStep: 30,        // guided rest countdown tick
  guidedRestComplete: [140, 60, 140], // guided rest finished — distinct double-pulse
  swipe: 20,             // swipe gesture crossed the threshold
});

export function hapticSupported(){
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/** Effective enabled state: preference AND platform capability. */
export function hapticsEnabled(){
  if(!hapticSupported()) return false;
  return getHapticsPref() !== false;
}

/** Fire a named pattern. Safe everywhere; no-op without support/consent. */
export function haptic(name){
  if(!hapticsEnabled()) return false;
  const pattern = HAPTIC_PATTERNS[name] ?? HAPTIC_PATTERNS.tap;
  try{ return Boolean(navigator.vibrate(pattern)); }
  catch{ return false; }
}

// ── Pure core (unit-tested): which pattern, given a user event? ─────────────
// Keeps the mapping declarative and honest — call sites state the EVENT, this
// module decides the FEEL.

export function patternForEvent(event){
  const map = {
    'set-complete': 'setComplete',
    'rest-complete': 'restComplete',
    'set-failed': 'failedSet',
    'guided-step': 'guidedStep',
    'guided-rest-complete': 'guidedRestComplete',
    'swipe-threshold': 'swipe',
    'button-tap': 'tap',
  };
  return map[event] || 'tap';
}

export function vibrateForEvent(event){
  return haptic(patternForEvent(event));
}
