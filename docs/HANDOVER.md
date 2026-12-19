# Arise build handover

Updated: 2026-12-18. Appendices D, E, F and G of the specific-design skill.
This is a local handover, not a release approval. Final full-suite results are
recorded in section 5 and in `docs/DESIGN.md`; pending cells are not passes.

## 1. What was delivered

| Page or flow | What changed | Primary action |
|---|---|---|
| Today, Train, Exercises, Progress, More | Per-tab scroll restoration, active-tab root return, keyboard focus repairs, simpler honest settings copy | Choose and review training, then manage it without losing context |
| Standard and Guided session runners | Save-pending guards, durable-save ordering, recovered-draft confirmation, persistent error alerts, accurate set/rest haptics | Complete and save a workout without false success or silent draft loss |
| Offline connectivity | Probe the real `logo.svg`, require an SVG response, and scope offline copy | Show offline status from the asset that actually exists |
| History editing | First-field focus, inline Escape cancellation, safe cancel and post-edit/delete focus | Correct or remove a logged set/session by keyboard |
| Evidence dashboard | Readable-summary failure alert, persistent export errors, successful retry | Understand or export evidence without silent failure |
| Motion and illustrations | OS/app reduced-motion arbitration, off-screen/page-hidden pause, frame-1 hold, light-theme contrast fix | Review exercise guidance with less motion and readable artwork |
| Landing page | Static main landmark and skip link, bounded privacy/install copy, two synthetic-data captions, full attribution | Open or install the app with accurate expectations |
| Install assets | Reproducible master-derived icons and eight nonblank light/dark splashes | Recognise and launch the installed app |
| Screenshot gallery | Stable locators, cleaned state, scroll/image/alert/duplicate gates, atomic dual-gallery writes | Publish accurate real-build illustrations only after approval |
| Privacy and accessibility records | Actual coach/CSP/payload boundary, local validator, no screen-reader detection or completed-device-pass claims | Inspect what the build really does |

**Not built:** a generic redesign, custom CSP hosts, a canonical deployment,
store listing, notifications, review prompts, new analytics, a measurement
routine, or a second helper wave. No user data was deleted or retired.

## 2. Where everything lives

| Item | Real path or link |
|---|---|
| Temporary working copy | Agent-local working directory; not a canonical deployment |
| Project remote | `https://github.com/henrygoldsmith07-wq/arise` |
| Design overview and dated feature evidence | `docs/DESIGN.md` |
| Product backlog and promotion gates | `docs/ROADMAP.md` |
| Full-skill audit ledger | Agent-local dated ledger, retained outside the public repository |
| Design tokens | `src/le-studio.css`, `src/index.css` |
| Brand master and use sheet | `public/logo.svg`, `docs/brand-use-sheet.html` |
| Brand evidence | `docs/BRANDING.md` |
| Brand generator | `scripts/generate-brand-assets.mjs` |
| Screenshot generator and galleries | `scripts/screenshots.mjs`, `docs/screenshots/`, `public/screenshots/` |
| Privacy, security and network boundary | `docs/PRIVACY.md`, `docs/THREAT_MODEL.md`, `docs/NETWORK_BOUNDARY.md` |
| Accessibility and device evidence | `docs/ACCESSIBILITY.md`, `docs/device-test-matrix.md` |
| Backup and recovery | `docs/BACKUP_RECOVERY.md`, `docs/IMPORT_EXPORT.md` |
| This handover | `docs/HANDOVER.md` |

The temporary working-copy path is not a canonical deployment. No verified
production URL is recorded here.

## 3. Signature move and safe forms

The ascent rule is a horizon with an amber fill driven by a real logged
fraction: programme sessions done, sets completed, or progress into a level.
The landing ascent is explicitly decorative and carries no number.

- **Normal form:** `src/index.css` and the app components render the real fraction.
- **Reduced-motion form:** no smooth scroll; illustrations hold frame 1 and pause
  off screen or while the page is hidden.
- **No-script form:** `public/landing.html` and `docs/brand-use-sheet.html` keep
  their text and images readable without JavaScript. The training workflows
  themselves require JavaScript and are not claimed to work without it.
- **Text form:** prescriptions include reasons, charts have summaries/tables,
  and controls have accessible names. Real screen-reader speech remains unchecked.

## 4. Everyday facts and their sources

| Fact | Source of truth and change rule |
|---|---|
| Product name and install description | `public/manifest.webmanifest`; also update `index.html` and `public/landing.html`, which are separate publication surfaces |
| Colour, radius, type and motion tokens | `src/le-studio.css` and `src/index.css`; record changes in `docs/DESIGN.md` |
| Logo and install images | Edit only `public/logo.svg`, then run `npm run brand:generate` and `npm run brand:check` |
| Exercise frame registry | Generated `src/lib/exerciseImages.js`; change `scripts/generate-exercise-images.mjs` or its package input, not the generated file by hand |
| Attribution and adaptation notice | `public/landing.html`, `docs/BRANDING.md`, and the upstream package notice; keep all three consistent |
| Privacy and coach payload | `src/lib/aiCoach.js` and `scripts/gen-csp.cjs` are implementation truth; update `docs/PRIVACY.md` and `docs/NETWORK_BOUNDARY.md` with them |
| Prices, opening hours and contact details | Not applicable: no prices, opening hours, account support desk, or contact profile is invented |
| Support and feedback links | Existing GitHub project links in `src/components/MoreView.jsx` and `public/landing.html` |

There is not yet one shared metadata source for every publication surface.
That consolidation is parked rather than hidden behind a claimed single source.

## 5. Run and re-check

Commands read from `package.json`:

```bash
npm run dev
npm run build
npm test
npm run test:integrations
npm run type-check
npm run format:check
npm run lint:content
npm run lint:encoding
npm run brand:generate
npm run brand:check
npm run screenshots
npm run bundle:budget
npm run e2e
npm run e2e:pwa
npm run verify
```

`npm run verify` includes content, encoding, type, screenshot-syntax, brand,
exercise-image, unit, integration, build and bundle checks. It does not prove a
hosted CI run, real devices, Firefox/WebKit, or a deployment.

### Evidence current at this writing

- Production build exit 0; bundle **419.9/420 kB**, boot **54.7/120 kB**, largest
  lazy **34.4/35 kB**. The cap was not raised.
- Brand check: all 11 PNGs byte-reproducible, opaque, nonblank and inside the
  icon safe zone. Contact sheet reviewed at actual 32, 48 and 64 px.
- Illustration contrast regression failed before at desktop light **1.15:1**,
  then passed after at **3.84:1**; dark stayed **4.89:1**. Mobile passed at
  **14.94:1** dark and **17.08:1** light.
- Landing production tests **10/10** across desktop and mobile Chromium,
  including skip link, captions and 390 px overflow.
- Seven final app frames are distinct and byte-identical across both galleries;
  all were visually inspected at 390 px. Brand use sheet was inspected at 390
  and 1440 with JavaScript disabled.
- Final tree, 2026-12-18 20:45 UTC: unit **2337/2337**, integrations
  **2361/2361**, content/encoding/type/format/screenshot-syntax/brand/
  exercise-image gates clean, production build exit 0, bundle **419.9/420 kB**
  (boot **54.7/120**, largest lazy **34.4/35**), public-honesty contracts
  **11/11**, brand assets **11/11** byte-reproducible.
- Final production-browser evidence on the rebuilt bundle: **32/32** across
  desktop and mobile Chromium (haptics, illustration contrast, reduced motion,
  weekly volume, five landing tests), history-edit **10/10**, and the evidence
  export-retry test on both projects. On the dev server, evidence-error
  **4/4** and the recovery grep **3/3** passed. The unreadable-summary spec
  reads the store through a dev-only dynamic import, so its production run
  passed the alert assertions and failed only that import; it is dev-server
  evidence, not production evidence (round-19 entry in `docs/DESIGN.md`).
- Earlier full-skill evidence (keyboard **19/19** desktop and **6/6** mobile,
  honesty/motion **9/9**) predates this tree. No complete `npm run e2e` sweep
  was executed on the final tree; the focused suites above are the final
  browser evidence.

**Final verification appendix:** complete at 2026-12-18 20:45 UTC with the
results above. This handover is still not a release approval; section 9's
unchecked release cells remain open.

**Round-20 test-harness addendum (2026-12-18 22:12 UTC):** the unreadable
summary history read and active-workout onboarding no longer depend on dev-only
module imports. Direct IndexedDB reads now prove the canonical rows, and the
active-workout group blocks service workers so its save-module routes are
observable in production. The general later-write `awaitPersisted()` helper and
the resilience theme tests remain dev-only. Final focused production evidence
is **14/14** across desktop and mobile Chromium for the two evidence journeys
and five active-workout recovery journeys. Syntax, format, type, content and
encoding checks passed; the production build exited 0 and bundle stayed
**419.9/420 kB** (boot **54.7/120**, largest lazy **34.4/35**). Unit and
integration suites were not rerun because app source did not change. An earlier
dev run under 100% CPU load timed out and crashed a browser target and is not
counted as passing evidence. No complete e2e sweep, real device, screen reader,
Firefox/WebKit, hosted CI or independent blind review was run.

## 6. Measurement start (Appendix D)

**Primary activation event:** `session:complete`. In `src/App.jsx`, the completed
workout is queued and awaited in IndexedDB, the canonical store is refreshed,
and only then `recordWorkoutEvents` calls the existing consent-gated
`recordEvent`. Success UI and event recording do not precede that commit. No new
tracker, script, account, or routine was added.

**No baseline possible** because there is no verified canonical deployment,
connected analytics or store console, approved measurement route, or aggregate
real-user dataset. Screenshots, checklist scores, bundle sizes and browser tests
are not conversion, retention, ranking, or revenue baselines.

| Flow | Event and baseline | Guardrails beside it | Keep/change/remove window |
|---|---|---|---|
| Durable session activation | Existing `session:complete`; **No baseline possible** for the reasons above | Failed saves, recovered-draft loss, persistent errors, measurement opt-out | Repo owner to set a release + 4 week review date; currently unset |
| Landing/install | No install event exists and none was invented; **No baseline possible** without canonical URL or store console | Permission declines, support contacts, uninstall feedback if the owner later supplies it | Owner to set after a real install baseline exists |
| Accessibility, motion and brand | No new event; **No baseline possible** without a connected support/device evidence route | Focus errors, complaints, reduced-motion and haptic off-switch use, device-pass gaps | Review after the unchecked device/screen-reader cells are run; date unset |
| Evidence/study | Existing consent-gated local records and manual exports; **No baseline possible** without participants and an approved analysis route | Withdrawals, export errors, complaints, small-sample warnings | `docs/EVIDENCE.md` analysis gates and owner recruitment decision; no date promised |
| Loops/routines | No measurement loop ran; attempts, accepted rate and cost are unmeasured | No scheduled routine or hidden worker | Only a fresh owner-approved manual-first proposal can promote this |

After an owner activates a real baseline, read the same sheet weekly for the
first month, then monthly, using comparable weekdays and window lengths. Test
one material change per window. **The first weekly read is not scheduled**, and
no check-in or routine was created.

## 7. Features shipped, parked, and retired

Material feature evidence lives in the dated `docs/DESIGN.md` entries and the
full-skill ledger. Small fixes did not all have a separate product card written
before building; that process requirement is only partially met and is not
claimed as passed. Pre-fix regression evidence is named in those entries.

| Feature | Shipped slice, setting and data | Export/delete route |
|---|---|---|
| Durable save and recovery | Pending-disabled exits, canonical commit before success, recovered-draft confirmation; workout/history in IndexedDB, recoverable local draft | Versioned JSON/encrypted backup; erase route below |
| Keyboard/history/evidence | Focus repair, inline edit cancel, readable error and retry; edits/tombstones in canonical storage | History export and selective archive restore |
| Motion/haptics/contrast | OS/app reduced motion, off-switchable haptics, transparent light-theme image background; preferences local | Included in settings backup; erase clears local data |
| Landing/brand/install | Static accessible landing, master-derived assets, bounded claims and attribution; no personal data created by the generator | Static files are replaceable; no user data to retire |
| Privacy/documentation | Actual default request gate, contextVersion 4 allowlist, local schema and host limits | Documentation is versioned with the repo |

**Parked with promotion triggers:**

- Custom WebDAV and remote-coach CSP hosts: only after the owner chooses a
  deliberate policy change or withdraws the features. No widening was made.
- Canonical deployment and `arise-site/` remediation: only after the owner
  identifies the canonical site and approves the separate stale-site work.
- Native widgets/shortcuts: only with an approved Capacitor route and a real need.
- Cohort report scheduling: only if operators ask; the CLI remains manual.
- Field-study cohort: participant recruitment plus `docs/EVIDENCE.md` gates.
- Notifications and social/hosted identity: only through a charter/ADR change;
  nutrition remains out of scope.
- Another helper wave or blind review: fresh owner approval and proven isolation.

**Retired:** no feature or user data was retired in this pass. Blank generated
splash files were replaced as assets, not user data. Earlier endpoint migration
logic remains in `src/lib/aiCoach.js`; it is not presented as a current vendor
integration.

## 8. Lifecycle and store facts

- **Notifications:** none are designed or requested. There are no categories,
  frequency cap, quiet hours, permission-priming screen, or review prompt.
  Backup and weekly-review nudges are local UI only. Notification decline,
  opt-out, no-re-ask, and official review-prompt routes are not applicable yet.
- **Offline and updates:** the service worker precaches the app shell. Workout
  success waits for IndexedDB and canonical refresh. A real connectivity-kill
  mid-queue/relaunch/conflict/expiry walk and a physical-device SW-update walk
  remain unchecked. Custom WebDAV hosts are currently CSP-blocked.
- **Export:** More → Backup & portability offers full JSON (live + archived),
  optional encrypted backup, and live-history CSV. Share/download handoff does
  not prove what the receiving app did with the file.
- **Import/restore:** import previews before Apply. Replace asks “Replace this
  device with the backup?”, with “Replace everything” and “Go back”. Snapshot
  and selective archive restore live under More → Storage & diagnostics;
  `docs/BACKUP_RECOVERY.md` is the playbook.
- **Delete:** the route is “Erase all Arise data from this device”. Its dialog
  shows history/archive/schedule/onboarding/readiness/event counts, warns that
  erasing cannot be undone without a backup, and offers “Erase everything” or
  “Keep my data”. Failure does not reload, so a backup remains possible. No
  destructive erase was walked in this pass.
- **Crash reporting:** no remote crash service. Opt-in error records are local,
  capped and excluded from exports as described in More. No store console or
  crash-reporting account is connected.
- **Store facts:** no verified store listing, beta route, rollout route, live
  rollback owner, pricing, account deletion route, or submitted privacy
  declaration exists in the evidence reviewed here.

## 9. Release and rollback (Appendix G)

**Not safe to launch yet because canonical deployment evidence, physical-device
and screen-reader cells, live rollback ownership, and owner approvals are missing.**

| Release cell | Current evidence | Unchecked / required before release |
|---|---|---|
| Master icon and home-screen size | SVG master, reproducible PNGs, 32/48/64 px contact sheet | Actual device home screens and store rendering |
| Listing copy and screenshots | Bounded draft and real-build synthetic frames | Owner-approved listing, live claim review, store consent where required |
| Privacy declaration | Repo documents match current code and payload | Datum-by-datum deployed declaration and submission date/source |
| Privacy, terms, restore, support, export/delete routes | Real source routes named above | Walk every required route in the release candidate |
| Notification and review prompt | Not built | Full official flow if either is later added |
| Offline queue, conflicts, expiry, permission denial | Automated save/recovery and selected offline evidence | Manual connectivity, conflict, expiry and denial walks |
| Device/OS/text/appearance/screen reader | Desktop and emulated mobile Chromium; some 320/390 px states | Physical matrix, largest text, VoiceOver, TalkBack, Firefox/WebKit |
| Cold start, app size, motion on slowest device | Local bundle and browser checks only | Release-build measurement on the slowest supported device |
| Beta, rollout and rollback | No approved live route read | Beta feedback owner, rollout/rollback route and named owner read live |
| Submission approval | Not granted | **Owner approval**, date and outcome recorded without promises |

## 10. Unchecked or unproven, and what unblocks it

| Item | What unblocks it |
|---|---|
| VoiceOver and TalkBack speech, focus and live regions | Real devices and a recorded assistive-technology pass |
| Haptic feel, silent/reduced settings and every no-fire case | Physical Android and other supported devices; iOS has no Vibration API |
| Full-motion recording, drag/back paths and slow-device frame rate | Simulator/device route and a release-build recording reviewed twice |
| Firefox and WebKit | Installed browser projects and equivalent core-flow runs |
| Hosted CI and required release checks | Owner-run CI with readable results |
| Independent cold/blind review | Fresh isolated reviewer and, for another helper wave, fresh owner approval |
| Live robots, redirects, headers, indexing and AI visibility | Canonical URL, live reads, owner-approved Search Console/Bing access and a baseline |
| Real-world conversion, retention, ranking and revenue | Approved measurement route and comparable real-world windows; never inferred from screenshots |
| Slow-connection first-screen experience | Supported throttled device/route and field or lab evidence labelled by type |
| Full no-script app operation | Not claimed; only static landing and brand sheet were checked without JavaScript |
| Full restore drill from the build backup | Disposable restore, install, build and behavior verification |

## 11. Backup point

Pre-brand snapshot created at 2026-12-18 19:20:55 UTC:

- Agent-local snapshot files: `tracked.patch` and `untracked.tar.gz`; exact paths are retained in the local agent checkpoint.
- Base HEAD: `aa3b2d0a7735a787ff225b7c18e332815c28db58`

The binary patch passed `git apply --check` against a clean archive of that HEAD,
and the untracked tar passed its readability check. A full restore build was not
run.

Final snapshot created at 2026-12-18 20:45:46 UTC, after all round-19 repo
edits:

- Agent-local final snapshot files: `tracked.patch` and `untracked.tar.gz`; exact paths are retained in the local agent checkpoint.
- Base HEAD: `aa3b2d0a7735a787ff225b7c18e332815c28db58`; 124 changed or new
  paths at snapshot time.

The final binary patch passed `git apply --check` against a clean archive of
that HEAD, and the untracked tar passed its readability check. A full restore
build was not run for either snapshot. Restore only in a disposable clean
worktree, never over unreviewed work.

## 12. Rejected options filed

- Generic visual redesign: no reproduced user need and would destroy the Dawn
  Ledger evidence already accumulated.
- Wider CSP by default: custom hosts are an owner security decision, not a
  convenient test fix.
- New analytics or a measurement routine: no approved route or baseline.
- New dependency for icons or screenshots: existing Playwright was sufficient.
- Raising the bundle cap: duplicated copy was consolidated instead; 419.9/420.
- Claiming screen-reader detection, completed device passes, live SEO, or a
  canonical URL: evidence does not exist.
- Another helper wave: no fresh approval and no proven blind isolation.

## 13. Owner approval still needed

**Owner approval** is still required for commit, push, PR, merge, deploy,
publish, store submission, sending, payment, deletion of user data, new
accounts, new dependencies, custom CSP changes, canonical-site remediation,
measurement routines, and another helper wave. Nothing in this handover grants
those approvals. All current work remains local and uncommitted.
