// Shared structured session-note tags. Standard and Guided mode persist the
// same ids so analytics can compare modes without parsing free-text notes.
export const NOTE_PROMPTS = [
  { id: 'felt-strong', label: 'Felt strong' },
  { id: 'felt-heavy', label: 'Felt heavy' },
  { id: 'poor-sleep', label: 'Poor sleep' },
  { id: 'short-on-time', label: 'Short on time' },
  { id: 'form-focus', label: 'Form focus' },
  { id: 'pain-discomfort', label: 'Pain / discomfort' },
];

// Roadmap backlog #5, workout note snippet picker: the user's own recent note
// text, newest first, deduped, for one-tap reuse in the session summary.
// Notes are personal data on-device; snippets only ever fill the note field.
export function recentNoteSnippets(history, limit = 3){
  const rows = Array.isArray(history) ? history : [];
  const out = [];
  const seen = new Set();
  for (let i = rows.length - 1; i >= 0 && out.length < limit; i--){
    const raw = rows[i]?.note;
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text, label: text });
  }
  return out;
}

// Insert a picked snippet after what is already written.
export function appendSnippet(note, snippet){
  const base = typeof note === 'string' ? note : '';
  const add = typeof snippet === 'string' ? snippet.trim() : '';
  if (!add) return base;
  if (!base.trim()) return add;
  const trimmed = base.replace(/\s+$/, '');
  const separator = /[.!?]$/.test(trimmed) ? ' ' : '. ';
  return `${trimmed}${separator}${add}`;
}
