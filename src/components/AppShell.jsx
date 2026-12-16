// AppShell.jsx — header, skip link and the primary tab bar.
//
// Dawn Ledger pass (2026-12-11, docs/DESIGN.md): nav and theme controls use
// one inline SVG icon family (stroke 1.75, currentColor) instead of OS
// colour emoji, which rendered differently on every platform and could not
// take the ascent accent. The active tab's indicator is a short amber
// ascent segment — the signature move at small size. Icons are decorative:
// the text label beside each one names the tab.
const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

const ascentPath = (
  <>
    <path d="M7 20l5-11 5 11" />
    <path d="M3.5 20h17" />
  </>
);
const dumbbellPath = (
  <>
    <path d="M6.5 6.5v11" />
    <path d="M3.5 9.5v5" />
    <path d="M17.5 6.5v11" />
    <path d="M20.5 9.5v5" />
    <path d="M6.5 12h11" />
  </>
);
const searchPath = (
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.3 15.3L21 21" />
  </>
);
const chartPath = (
  <>
    <path d="M4 4v15.5h16" />
    <path d="M7.5 15l3.5-4.5 3 2.8L18.5 7" />
  </>
);
const morePath = (
  <>
    <circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none" />
  </>
);

const TABS = [
  ['today', 'Today', ascentPath],
  ['train', 'Train', dumbbellPath],
  ['exercises', 'Exercises', searchPath],
  ['progress', 'Progress', chartPath],
  ['more', 'More', morePath],
];

const THEME_LABEL = { light: 'Light', dark: 'Dark' };
const sunPath = (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.6 1.6M17.4 17.4L19 19M19 5l-1.6 1.6M6.6 17.4L5 19" />
  </>
);
const moonPath = <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a7 7 0 0 0 9.7 9.7z" />;
const systemPath = (
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4.5A7.5 7.5 0 0 1 12 19.5z" fill="currentColor" stroke="none" />
  </>
);
const THEME_ICON = { light: sunPath, dark: moonPath };

export default function AppShell({ children, tab, setTab, storeVersion, theme = null, onCycleTheme }){
  void storeVersion;
  const themeName = THEME_LABEL[theme] || 'System';
  return (
    <div className="min-h-dvh flex flex-col bg-bg text-ink">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 border-b border-line bg-surface/90 backdrop-blur">
        <img src="/logo.svg" alt="" width={28} height={28} className="rounded-lg" aria-hidden="true" />
        <h1 className="font-extrabold tracking-tight">Arise</h1>
        <span className="text-xs text-ink3 hidden sm:inline">Training, levelled up.</span>
        {onCycleTheme && (
          <button
            onClick={onCycleTheme}
            title={`Theme: ${themeName} — tap to change`}
            aria-label={`Theme: ${themeName}. Change theme`}
            className="ml-auto shrink-0 min-h-11 min-w-11 px-2 grid place-items-center rounded-full border border-line bg-surface2 text-ink3 hover:text-ink hover:border-ink3"
          >
            <svg {...ICON_PROPS} className="w-5 h-5">{THEME_ICON[theme] || systemPath}</svg>
          </button>
        )}
      </header>
      <main id="main" tabIndex={-1} className="flex-1 min-w-0 flex flex-col max-w-3xl w-full mx-auto">
        {children}
      </main>
      <nav className="sticky bottom-0 z-20 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]" aria-label="Primary">
        {TABS.map(([id,label,path])=> (
          <button key={id} onClick={()=> setTab(id)} aria-current={tab===id ? 'page' : undefined}
            className={`flex-1 flex flex-col items-center gap-1 py-2.5 min-h-14 text-[11px] font-semibold ${tab===id ? 'text-ink' : 'text-ink3 hover:text-ink2'}`}>
            <svg {...ICON_PROPS} className={`w-[22px] h-[22px] ${tab===id ? 'text-ascent' : ''}`}>{path}</svg>{label}
            <span aria-hidden className="h-1 w-7 rounded-full transition-opacity"
              style={tab===id
                ? { background: 'var(--ascent-fill)', clipPath: 'polygon(0 100%, 100% 0, 100% 100%)' }
                : { background: 'transparent' }} />
          </button>
        ))}
      </nav>
    </div>
  );
}
