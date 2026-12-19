// SessionSummary.jsx — the post-workout summary strip of the standard runner:
// optional note prompts, a session-quality rating, and the free-text note.
// Extracted from SessionRunner; JSX and behaviour are unchanged (every
// interaction still funnels through the runner's markUserEdited contract).
import { NOTE_PROMPTS } from '../../lib/sessionNotes.js';
import { SESSION_QUALITY_OPTIONS } from '../../lib/gymMode.js';

export default function SessionSummary({
  note,
  noteTags = [],
  qualityRating = null,
  gym = '',
  gyms = [],
  onGymChange = null,
  onNoteChange,
  onToggleNoteTag,
  onQualityToggle,
  snippets = [],
  onSnippetPick = null,
}){
  return (
    <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">Session notes</span>
        <span className="text-[11px] text-ink3">Optional, useful for next targets</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {NOTE_PROMPTS.map(prompt=> <button key={prompt.id} onClick={()=> onToggleNoteTag(prompt.id)} aria-pressed={noteTags.includes(prompt.id)} className={`min-h-11 text-xs font-semibold px-2.5 py-1.5 rounded-full border ${noteTags.includes(prompt.id)?'bg-ink text-bg border-ink':'bg-surface2 border-line'}`}>{prompt.label}</button>)}
      </div>
      <div role="group" aria-label="How did the session feel?" className="flex flex-wrap gap-1.5">
        <span className="text-[11px] text-ink3 self-center mr-1">Session quality:</span>
        {SESSION_QUALITY_OPTIONS.map(opt=> (
          <button key={opt.id} onClick={()=> onQualityToggle(opt.id)} aria-pressed={qualityRating===opt.id}
            className={`min-h-11 text-xs font-semibold px-2.5 py-1.5 rounded-full border ${qualityRating===opt.id?'bg-ink text-bg border-ink':'bg-surface2 border-line'}`}>
            {opt.emoji} {opt.label}
          </button>
        ))}
      </div>
      {/* The section header above already reads "Session notes" in the DOM, so
          the textarea takes that as its accessible name directly. Adding a
          second (sr-only) copy would duplicate the text node and break
          text-based locators — aria-label is the one-node way to name a control
          whose sibling heading is not a <label>. */}
      {onGymChange && (
        <label className="flex items-center gap-2 text-[11px] text-ink3">
          <span className="shrink-0">Gym</span>
          <input value={gym} onChange={e=> onGymChange(e.target.value)} list="known-gyms" maxLength={40} placeholder="Where did you train? (optional)" data-testid="session-gym" className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface2 px-3 text-base text-ink" />
          <datalist id="known-gyms">{gyms.map(g=> <option key={g} value={g} />)}</datalist>
        </label>
      )}
      <textarea value={note} onChange={e=> onNoteChange(e.target.value)} rows={2} aria-label="Session notes" placeholder="What should change next time? Mention sleep, pain, technique, ROM, time or load." className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm" />
      {/* Roadmap #5: one-tap reuse of your own recent note text. Chips wrap
          (never truncate) and the full text rides into the note on tap. */}
      {onSnippetPick && snippets.length > 0 && (
        <div role="group" aria-label="Reuse a recent note" className="flex flex-wrap items-start gap-1.5">
          <span className="text-[11px] text-ink3 leading-[2.75rem] mr-1 shrink-0">Reuse:</span>
          {snippets.map(s => (
            <button key={s.text} type="button" title={s.text} onClick={()=> onSnippetPick(s.text)}
              className="min-h-11 min-w-11 max-w-full text-left text-xs font-semibold px-2.5 py-1.5 rounded-full border bg-surface2 border-line">
              {s.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
