// RunnerConfirmBar.jsx — the inline confirmation bar shared by the Standard
// and Guided runners (UI unslop rule 3: never nest modals).
//
// Both runners are already full-screen dialogs, so the discard and
// save-unfinished confirmations render inline in the footer instead of
// opening a second modal. The contract the old WorkoutDiscardDialog owned is
// unchanged: explicit copy, the safe action focused on open, Escape cancels
// (the runner's own handler), and focus returns to the opener — or to the
// footer control that replaced it — on close. Presentation only: confirming
// calls back into the caller's already-confirmed operation.

import { useEffect, useRef } from 'react';

let barSeq = 0;

export default function RunnerConfirmBar({
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  fallbackFocusRef = null,
  onConfirm,
  onCancel,
}){
  const cancelRef = useRef(null);
  const openerRef = useRef(null);
  const confirmedRef = useRef(false);
  const idsRef = useRef(null);
  if(!idsRef.current) idsRef.current = { titleId: `runner-confirm-title-${++barSeq}`, descriptionId: `runner-confirm-desc-${barSeq}` };
  useEffect(()=>{
    openerRef.current = document.activeElement;
    const target = cancelRef.current;
    if(target && typeof target.focus === 'function'){
      try{ target.focus({ preventScroll: true }); }catch{ target.focus(); }
    }
    return ()=>{
      // Confirming dismisses the whole runner, whose own dialog lifecycle
      // restores focus — a restore to the footer control would be a second,
      // competing focus move (and an extra focusin on the way out).
      if(confirmedRef.current) return;
      const opener = openerRef.current;
      const fallback = fallbackFocusRef?.current;
      const el = (opener && opener !== document.body && opener !== document.documentElement && opener.isConnected)
        ? opener
        : (fallback && fallback.isConnected ? fallback : null);
      if(el && typeof el.focus === 'function' && el !== document.activeElement){
        try{ el.focus({ preventScroll: true }); }catch{ el.focus(); }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  return (
    <div
      role="group"
      aria-labelledby={idsRef.current.titleId}
      aria-describedby={idsRef.current.descriptionId}
      className="rounded-lg border border-line bg-surface2 px-3 py-2 space-y-2"
    >
      <p id={idsRef.current.titleId} className="text-sm font-bold">{title}</p>
      <p id={idsRef.current.descriptionId} className="text-xs text-ink3">{description}</p>
      <div className="flex gap-2">
        <button ref={cancelRef} onClick={onCancel} className="btn btn-primary flex-1 min-h-11 rounded-lg">{cancelLabel}</button>
        <button onClick={()=>{ confirmedRef.current = true; onConfirm(); }} className={`btn btn-secondary flex-1 min-h-11 rounded-lg ${destructive ? 'text-danger' : ''}`}>{confirmLabel}</button>
      </div>
    </div>
  );
}
