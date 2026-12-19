// a11y.js — shared accessibility helpers.
//
// Two problems this module owns:
//
//   1. Live-region spam. A rest countdown re-renders every second; a naive
//      aria-live region re-announces every render, and screen readers queue
//      the backlog — an unusable wall of "47 seconds… 46 seconds…". The
//      announcer here collapses that: per-key dedupe (the same message is
//      never announced twice in a row), a minimum interval per key (minute
//      marks, not ticks), and a global cap so a burst settles into one
//      trailing announcement.
//
//   2. Dialog focus. Modals trapped Tab but never gave focus back, so closing
//      a session runner left keyboard users at <body>. useDialogA11y captures
//      the opener on mount, traps Tab inside the dialog, and restores focus
//      on close. It is the pattern SessionRunner/GuidedRunner already wired
//      by hand, extracted so every dialog gets it.

import { useEffect, useRef } from 'react';

const MIN_PER_KEY_MS = 2000;   // same key: at most one announcement per 2s
const MIN_GLOBAL_MS = 800;     // across all keys: throttle bursts to one

// Pure scheduling core (unit-testable without a DOM): `createAnnouncerState`
// + `planAnnouncement` decide WHAT gets announced; the LiveAnnouncer shell
// renders it. Two gates:
//   - an identical repeat is suppressed until the per-key window (2s) has
//     elapsed since its announcement — but IS re-announced later (rest rounds
//     legitimately repeat "2 minutes remaining" across exercises),
//   - different text is held only inside a global burst window (800ms), then
//     the newest held message is delivered so rapid UI churn settles into one
//     trailing announcement instead of a queue.
export function createAnnouncerState(){
  return { lastGlobal: 0, lastByKey: new Map(), lastMessage: '' };
}

// Returns the message to render into the live region, or '' to keep the
// previous one (rendering '' clears a live region — the caller keeps the old
// text instead so SR users never hear a cut-off sentence).
export function planAnnouncement(state, message, { key = 'default' } = {}, now = Date.now){
  if(!message) return '';
  const t = now();
  if(message === state.lastMessage){
    if(t - (state.lastByKey.get(key) || 0) < MIN_PER_KEY_MS) return '';
  } else if(t - state.lastGlobal < MIN_GLOBAL_MS){
    return '';
  }
  state.lastGlobal = t;
  state.lastByKey.set(key, t);
  state.lastMessage = message;
  return message;
}

// App binding: the app mounts exactly one <LiveAnnouncer/> (components/),
// which registers the render sink below; any component calls announce(text,
// { key, spoken }) through this module queue, keeping call sites free of
// context plumbing. `spoken` marks announcements a voice coach takes over —
// the screen reader does not repeat text the user explicitly asked to hear
// aloud (voice and SR read the same pane without double-speaking).
const announcerState = createAnnouncerState();
let sink = ()=> {};
let pendingAnnouncement = null;
let pendingTimer = null;

function clearPendingAnnouncement(){
  if(pendingTimer !== null) clearTimeout(pendingTimer);
  pendingTimer = null;
  pendingAnnouncement = null;
}

function schedulePendingAnnouncement(){
  const delay = Math.max(0, MIN_GLOBAL_MS - (Date.now() - announcerState.lastGlobal));
  if(pendingTimer !== null) clearTimeout(pendingTimer);
  pendingTimer = setTimeout(()=> {
    pendingTimer = null;
    const next = pendingAnnouncement;
    pendingAnnouncement = null;
    // Re-enter the planner so an early timer or a newer delivery cannot
    // bypass the same per-key and global gates.
    if(next) announce(next.message, { key: next.key, spoken: next.spoken });
  }, delay);
}

export function announce(message, { key = 'default', spoken = false } = {}){
  const planned = planAnnouncement(announcerState, message, { key });
  if(planned){
    clearPendingAnnouncement();
    sink(planned, spoken);
    return;
  }
  // Hold only the newest distinct message during the global burst window.
  // Identical repeats remain suppressed by the per-key gate above.
  if(!message || message === announcerState.lastMessage) return;
  pendingAnnouncement = { message, key, spoken };
  schedulePendingAnnouncement();
}

export function setLiveSink(fn){
  sink = typeof fn === 'function' ? fn : ()=> {};
  // Do not let an announcement from an unmounted live region leak into a
  // later mount. A replacement sink may still receive an already-pending one.
  if(typeof fn !== 'function') clearPendingAnnouncement();
}

export function _resetAnnouncerForTests(){
  clearPendingAnnouncement();
  const fresh = createAnnouncerState();
  announcerState.lastGlobal = fresh.lastGlobal;
  announcerState.lastByKey.clear();
  announcerState.lastMessage = '';
}

// ── Reduced-motion-aware scrolling ──────────────────────────────────────────
// `scrollIntoView({ behavior: 'smooth' })` ignores the user's OS reduced-motion
// preference (and the app's own `reduce-motion` class). Route every programmatic
// smooth scroll through here so that motion is suppressed when it was asked to
// be. `matchMedia` may be absent (older browsers, tests); the document-class
// check still works, and if neither is available the caller's requested
// behaviour is preserved. Reads from globalThis so tests can stub the browser.
export function scrollIntoViewWithReducedMotion(el, options = {}){
  if(!el || typeof el.scrollIntoView !== 'function') return;
  let reduce = false;
  try{
    const mm = globalThis.matchMedia;
    if(typeof mm === 'function' && mm('(prefers-reduced-motion: reduce)').matches) reduce = true;
  }catch{}
  try{
    const doc = globalThis.document;
    if(!reduce && doc?.documentElement?.classList?.contains('reduce-motion')) reduce = true;
  }catch{}
  el.scrollIntoView({ ...options, behavior: reduce ? 'auto' : options.behavior });
}

// ── Dialog focus management ─────────────────────────────────────────────────
// Trap Tab within the dialog root, focus the close control on open, and hand
// focus back to whoever opened it on close.

// Pure Tab-wrap decision (unit-testable): given the dialog's focusable
// elements and the active element, should Tab wrap, and to where?
export function focusTrapDecision(focusables, activeElement, shiftKey){
  if(!focusables || !focusables.length) return null;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if(shiftKey && activeElement === first) return 'last';
  if(!shiftKey && activeElement === last) return 'first';
  return null;
}

// Only controls the browser can actually focus belong at the trap boundary.
// Disabled and hidden controls are skipped by native Tab navigation; counting
// them as the last stop lets focus escape instead of wrapping to the first.
export function focusableElements(root){
  if(!root) return [];
  return [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]')]
    .filter(el => {
      if(el.disabled || el.tabIndex < 0) return false;
      if(typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
      const style = globalThis.getComputedStyle?.(el);
      return style?.display !== 'none' && style?.visibility !== 'hidden' && style?.visibility !== 'collapse';
    });
}

// A native button fires `click` on Enter/Space and when assistive technology
// activates it. Those clicks carry no click count (`detail <= 0`); a real
// pointer click carries one. Controls that step immediately on pointerdown use
// this to give keyboard/AT users the same single step without double-stepping
// pointer users (pointerdown already stepped them).
export function isKeyboardActivation(event){
  const detail = Number(event?.detail ?? 0);
  return !Number.isFinite(detail) || detail <= 0;
}

export function useDialogA11y({ active = true, onClose = null } = {}){
  const rootRef = useRef(null);
  const closeRef = useRef(null);
  const restoreRef = useRef(null);

  useEffect(()=>{
    if(!active) return;
    restoreRef.current = document.activeElement;
    if(closeRef.current) closeRef.current.focus();
    return ()=> {
      const el = restoreRef.current;
      if(el && typeof el.focus === 'function'){
        try{ el.focus({ preventScroll: true }); }catch{ el.focus(); }
      }
    };
  }, [active]);

  // Escape dismissal. The shared Dialog.jsx primitives have always closed on
  // Escape; this hook (used by TeachingPanel, the TrainView template builder
  // and any caller mounting its own modal) did not, so a keyboard user could
  // reach a dialog but not leave it. Escape only ever CANCELS — it never
  // invokes the caller's primary action.
  useEffect(()=>{
    if(!active || typeof onClose !== 'function') return undefined;
    const onKey = (e)=>{
      if(e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return ()=> window.removeEventListener('keydown', onKey, true);
  }, [active, onClose]);

  const trapTab = (e)=>{
    if(e.key !== 'Tab' || !rootRef.current) return;
    const focusables = focusableElements(rootRef.current);
    const wrap = focusTrapDecision(focusables, document.activeElement, e.shiftKey);
    if(wrap === 'first'){ e.preventDefault(); focusables[0].focus(); }
    else if(wrap === 'last'){ e.preventDefault(); focusables[focusables.length - 1].focus(); }
  };

  return { rootRef, closeRef, trapTab };
}
