# Arise user guide

Everything in Arise lives on your device. There is no account, no server and
no sync unless you deliberately configure one. This guide walks the app the
way you will actually use it: first run → training day → reading your
progress → taking care of your data.

---

## First five minutes

1. **Onboarding** asks goal, training location, available equipment, level,
   days per week and session length. Answer honestly rather than ambitiously —
   every recommendation is filtered through these answers, and the equipment
   answer is a hard honesty gate (a bodyweight-only user is never shown a
   barbell lift as "recommended"). Barbell users can optionally enter their
   plate inventory, which makes load targets achievable-by-construction.
   Saving builds your first programme from these answers — the days-per-week,
   session-length and liked/avoided-movement answers all apply. If you train
   fewer days than the programme was written for, its sessions **rotate**
   week to week (a 3-day user on a 4-day upper/lower gets every upper and
   lower session in turn) rather than one session being dropped for good.
   The last step, **Fine-tune preferences**, is where you mark movements to
   **Like** (preferred when substituting) or **Avoid** (never prescribed).
   Exercises are grouped by muscle — tap a group to open it; each header
   shows how many you've liked and avoided. Type in the search box to find a
   lift by name, muscle or kit; gym shorthand works too (`db` for dumbbell,
   `rdl` for Romanian deadlift, `lat` for pulldowns, `pec`/`chest`). Muscle
   chips narrow the list, and **Show my picks** lists only what you've marked.
   Liking a movement clears an Avoid on it and vice versa.
2. **Today** is the home screen. It shows the session scheduled for today —
   or "up next" on rest days — and nothing else competes with it.
3. **Train → pick a program** creates a dated schedule. The schedule lives
   locally; missed days simply stay missed, nothing silently reshuffles.
   Life happens, though: **Train → Current programme → Take a break** pauses
   the programme for 1, 2 or 4 weeks. While paused, Today shows a quiet
   "Programme paused" card instead of the workout and the missed-session
   prompts, quick workouts still count, and nothing counts as missed.
   **Resume programme** (on Today or in Train) folds any overdue sessions
   forward in their original order — same lifts, same spacing, no doubling up.

## Training day

- Open the session from **Today**. Sets are logged inline: reps, load, RPE
  (leave load blank for bodyweight). Every barbell, dumbbell, machine and
  cable lift has a load field and the plate/stack keypad.
- **Gym Mode** (session header toggle) is the one-thumb layout: focus on one
  exercise at a time, large touch targets, swipe right to complete / left to
  mark a set failed, long-press to edit, and a load numpad with equipment-aware
  quick-add buttons (plates, dumbbell steps, machine increments).
- First time on a loaded lift with no history? Tap **Not sure what weight? Find it** on the exercise: do one easy set, enter weight, reps and how many you had left, and you get a starting weight (an estimate, rounded down to what your kit can load).
- **Setup notes**: on any lift tap **Add setup (seat, pin, grip)** to save the seat height, pin or stack position, grip and bench/back angle (plus one free note). It shows under the target the next time you do that lift in Gym Mode, the session runner and Guided mode. Each logged session remembers the setup you used, the lift's history sheet shows it, and if today's note differs from last time's you get a "Changed since last time (was …)" line. Notes stay on your device, ride along in your backup and sync (the newest edit per lift wins), and **Clear** removes one.
- **Rest timer** auto-starts after a completed set (configurable in More).
  It announces the last seconds with sound/haptics/voice per your settings,
  keeps running in a dock while you browse, and can hold the screen awake.
- The runner shows **last time's sets** per exercise and the engine's target
  with its reason ("+2.5 kg — reps target hit twice at this load").
- Notes are free-text; quick tags capture pain, soreness and session quality
  in one tap. Pain/discomfort tags actively soften future recommendations.

## My programme: edit the plan you are running

Tap **Train → Edit programme** to make the running programme yours without
rebuilding it as a template.

- Pick a day (its tab shows **•** once edited). Each exercise shows its
  **sets × reps**, with controls to **Swap**, change **sets** (1–8) and the
  **rep range** (bottom/top steppers; timed holds step in 5-second jumps),
  **move up/down** and **remove** (a day always keeps at least one exercise).
- **Swap** lists the closest alternatives your kit supports (same muscle and
  movement first, liked exercises lifted, avoided ones never shown). After a
  swap the original is always first in the list, so swapping back is one tap.
- **Rest** has its own stepper per exercise (15-second steps, 15 s to 5 min).
  The rest timer in the session uses exactly that value (a rest you saved
  for a lift in Gym Mode still wins).
- **Pair with next** turns an exercise and the one below it into a
  **superset** (shown as Superset A / B; **Unpair** splits them). In the
  session, Gym Mode and Guided mode you alternate A1 → B1, then get **one rest** (the
  longer of the two rests), then A2 → B2, and so on. Moving or removing one
  half splits the pair; swapping either half keeps it. Session-length
  estimates count one rest per round.
- **+ Add exercise** searches the exercises your kit supports; **Rename day**
  changes the name everywhere it shows.
- Changes apply to **every upcoming session of that day**, across all weeks.
  Completed sessions are never rewritten. Values you did not touch keep each
  week's own template progression (week 2's extra reps survive a swap).
- Customised days and exercises carry an **Edited** badge; the Train card
  says **Customised**, and Today marks **your swap**.
- **Undo** reverses the last change. **Reset this day** or **Reset all to
  template** puts the programme back exactly as generated (with confirmation,
  and undoable).
- Progress and the load engine follow the **exercise**, not the slot: history
  logged on a lift is still there when you swap back to it.
- Edits belong to this programme. Starting a different programme (or
  clearing the schedule) asks first, because it clears them, and offers
  **Save as my template** so you keep a copy. They are stored on this device
  with the programme and travel in backups, exports and sync.
- **Save as my template** (bottom of the editor) turns the programme as it
  stands now (your edits included, every week of the block) into a template
  under **Train → Build my own & my templates**. After saving, **Copy share
  code** gives you a code a friend can import.
- When a block ends with customised days, Today offers **Start next block from
  my edits**: it saves the template and starts a fresh block from it in one
  tap, so the next block begins with your changes already in place.

## Block plan: see the whole block

Train → **Block plan** lays out every week of your current block: the sessions, their sets, and how many hard sets each muscle gets that week (main muscle of each exercise only; a rough 6–20 range is shown as a guide, not a rule).

- **Make deload week** cuts that week's planned sets by the same factor the weekly review uses and leaves your loads alone. **Make normal week** puts the exact original sets back. Weeks you have already finished cannot be changed.
- **Add a week** copies your latest normal week onto the same weekdays when the block runs out. **Remove the week I added** takes it back while nothing in it is done.
- A build week with more than about 20 sets for one muscle is flagged. Low volume is not: it is the right call when you are protecting a muscle on purpose, such as legs before big rides.

## Choose your training days

On Train, the weekday card lets you pick which days you lift. Upcoming sessions re-date onto those days and avoid your ride days. Tap Move on any session to shift it to another day; if that day is taken, the two sessions swap.

**Add to calendar.** Under the weekday card, pick a start time and reminder, then tap Add to calendar. You get a calendar file with your next planned sessions (exercises, sets, reps, estimated length). Moved a session? Export again: your calendar updates the same events rather than adding copies.

**Export for Hevy.** More → Data → Export for Hevy turns your Arise workouts into a CSV in Hevy's own layout. Choose how far back to go (or everything since your last export), then share or download the file. Workouts you imported from Hevy stay out unless you tick them in, so Hevy never gets its own sessions back as duplicates. Lifts Hevy has no name for are listed first; Hevy will show them as custom exercises. Nothing is uploaded, and if Hevy won't take the file any spreadsheet will open it.

**Import from Strong or Hevy.** More → Data → **Import from other apps (CSV)** brings your history over from Hevy's export or Strong's own data export (Strong: Settings → Export Strong Data). Workouts keep their real names and dates, and the result message tells you what was left out: warm-up sets are not imported (they would fake a low working load), drop sets stay marked as drop sets, and lift names Arise does not know are listed rather than guessed. Strong files that do not label their weight unit ask you once whether the numbers are kilograms or pounds before anything is imported; strongly-typed files convert on their own. Importing the same file twice does not duplicate sessions. The file never leaves your device.

## Reading your progress

Mistyped a set? Progress → **Edit logged workouts** lets you fix the load, reps or RPE, delete a set, or delete a whole session. It stays on your device.

- **Progress** shows weekly volume, estimated strength trend, streak and
  consistency, PRs (with fake-PR filtering — jitter and technique-change PRs
  are flagged, not celebrated), and per-muscle volume-balance advice.
- Under the estimated-strength chart in **Exercise history**, **Show the
  numbers** opens a small table of every session's estimated one-rep max, with
  the date. The same numbers screen readers already get.
- **Weekly Review** is the defining weekly interaction: adherence, what the
  engine noticed, the graduated recovery read from your own readiness
  check-ins, and the directives for next week. Skim it once a week;
  ignore it daily. "Export as Markdown" below the review hands the whole week
  (including the engine's verdicts and the evidence behind them) to the
  platform share sheet or your clipboard — your record, your format,
  generated entirely on-device.
- **Ask the coach** (Today, after the Weekly Review; also on Progress): a
  plain-language question about your training — "explain my week", "am I
  improving?", "why did my bench press stall?" — answered on-device from the
  engines' own findings, with reasons and evidence. Nothing leaves the device;
  the optional cloud coach stays an explicit opt-in under More → Privacy &
  integrations.
- Attributes (Strength / Endurance / Consistency / Technique) derive only
  from your logged history — never from program labels.

## Body weight and strength for your size

Progress → **Body weight** is optional. Log a weigh-in (or type it in the Today check-in) and Arise shows the trend and, for each lift you trained lately, your estimated max as a multiple of your body weight, compared with the 8 weeks before. That answers "did I get stronger, or just heavier?" — handy when you also ride or run and weight matters. Pull-ups, chin-ups and dips count your body weight plus any added load minus assistance. Machine and cable stacks are not comparable between gyms, so treat the multiple as a way to compare yourself with you. Day-to-day swings of 1–2 kg are water; the trend waits for entries a week apart. Stays on your device; Export and sync carry it.

**Measurements**, on the same card, logs waist, chest, arm, thigh (cm, or inches if you use pounds) and body-fat %, with the latest value and the change since your first entry. They are saved on the same day as that day's weigh-in; removing the weigh-in keeps them.

## Set types

In a workout, tap a set's number to cycle **Normal → W (warm-up) → D (drop set) → F (to failure)**. Warm-ups are saved but never count as work: not in volume, PRs, fatigue or the next prescription. A drop set counts as a work set. A failure set with no effort logged is saved as RPE 10. **Export for Hevy** keeps the types.

## Notes on a programme day

On **Today**, tap **Add a note for this day** under the session name to leave a note on that day of your programme, such as "use the far cable stack". It comes back every week that day is scheduled and shows at the top of the workout. Save it empty to remove it.

## Gym tag and effort colours

When you finish a workout you can say which gym you trained at; it fills in the last one and suggests the others you have used. Machine stacks differ between gyms, so the tag shows in Progress history and you can search it in Training notes. While logging, the reps-in-reserve box tints by effort: red at 0 (to failure), amber at 1–2, green at 3–4.

## Reusing a recent note

Under the session note field, your own last notes come back as chips (up to three, newest first, duplicates removed). Tap one to add its full text after what you have written, so recurring notes ("seat 4, pin one lower") cost one tap. The chips appear once you have saved a note, and stay on your device like the notes themselves.

## Changing your setup later

More → **Edit onboarding** reopens the setup screens with your answers filled in. When you are editing, buttons at the bottom (Goal, Place, Kit, Schedule, Fine-tune) jump straight to the screen you want, and **Save changes** applies your edits from any screen, so fixing one thing no longer means walking through all five. First-time setup is unchanged.

## Finding an exercise in the library

The **Exercises** search is forgiving: capital letters, hyphens, accents and plurals do not matter, so "push up", "pushups" and "squats" all work, and gym shorthand (db, bb, kb, rdl, ohp) expands to full words. If nothing matches, a **Clear filters** button resets the list instead of leaving you with silence. The same search runs in the onboarding preference picker and Quick workout.

## Your own exercises

**Exercises → Your exercises** adds a lift the library does not have: a name, its main muscle and the kit it needs. It then shows in the library, Quick workout and My Programme, and progression, records and volume treat it like any other lift. Names must be new (a built-in with the same name is offered instead). **Remove** takes it out of the pickers but keeps every set you logged with it. Stays on your device; backup and sync carry it.

## Muscle recovery

When you trained in the last 72 hours, **Today** shows a **Muscle recovery** card: each muscle's freshness from the hard sets it got, fading back to 100% over three days. It is a rough guide (sleep, food and the lift all matter), useful for picking what to train in a Quick workout.

## Estimated rep maxes

In a workout, a lift's **History** sheet shows estimated rep maxes: the load you could likely lift for 1, 3, 5, 8, 10 and 12 reps, worked out from your best recent sets, with each as a percentage of the 1-rep load. Handy for picking a working weight for a new rep range. It is an estimate, not a test.

## Records wall

**Progress → Records** shows your three most recent lifts and opens the **records wall**: for every lift you have logged with a load, the heaviest weight you have lifted for 1, 3, 5, 8 and 12+ reps (a heavier set for more reps also fills the lighter columns), plus your best estimated max and your PR count. Search by name or filter by muscle. A PR has to beat an earlier like-for-like set by about 1 kg for that rep count, so the first time you log a lift is a baseline, and ties are not PRs. Assisted sets, skipped or failed sets, deleted sessions and sessions you noted as a ROM, paused, tempo, partial, band or technique change are left out. Today shows a **New PR** card for three days after the session; tap Nice to dismiss it. Once your log spans more than one year, chips at the top switch between All time and each year's own bests. The wall is worked out from your history each time, so correcting a set in Edit workouts corrects your records.

## Weekly volume: what you actually did

Progress → **Weekly volume** shows the last eight weeks as bars of hard sets, split by muscle. Tap a week to see each muscle's sets and the sessions behind it. On finished weeks each muscle is marked Below guide, In range or Above guide against the same rough 6–20 sets range as the Block plan. It is a guide, not a target: fewer leg sets around cycling is fine.

**Muscle priority**, under the card, lets you mark each muscle Emphasize (12–20 sets a week), Grow (6–20, the default) or Maintain (4–10). The Below guide / In range / Above guide labels and the Today note use that band; Maintain muscles never get the note, and legs only do if you chose Emphasize.

What counts: finished sets with reps or a load, nothing you skipped, and nothing logged under RPE 5 (warm-ups). Each lift counts toward its main muscle. If chest, back, shoulders or arms were trained recently but got under 6 sets last week (after a normal training week), Today shows a note once a week; "Got it" hides it. Everything is worked out on your device from your log.

## Training calendar and Repeat

Progress → **Consistency** shows a calendar of the days you trained; the arrows step back and forward a month. Select an underlined training day to see its sessions and sets. Select it again to close the list. On narrow screens only trained dates are listed. Repeat uses your full history for load targets. In **History** at the bottom of Progress, **Repeat** on any session starts the same lifts as a Quick workout (with load targets from your history), without touching your programme.

## Quick workout

On **Today**, **Quick workout** is for the day you train something the programme did not plan: a machine session while travelling, an extra upper-body day. Tap a shortcut (**Same as last time**, **Rested muscles** or **Upper body only**, which never adds leg work), pick from **Recently logged** (your newest completed lifts, kit permitting, shown until you search or filter), or search and add up to 10 lifts, then **Start**. It runs in the normal workout screen with the usual load targets from your history, counts toward Progress and your progression, and leaves your programme exactly as it was: no scheduled session is ticked off, skipped or moved.

## Lift goals

On **Progress**, **Lift goals** lets you set a target for a lift you have logged, such as 100 kg × 8 on lat pulldown, with an optional date. Arise draws a straight line through your last 12 weeks of estimated 1RM and tells you if you are **Ahead**, **On track**, **Behind** or **Flat**, with a projected date. It needs three sessions over two weeks on that lift first, and it will not give a date more than two years away. A goal counts as **Hit** only when you actually log a set at that load for those reps; Today then shows a one-time "Goal hit" card. Goals stay on your device, ride along in your backup and sync, and **Remove** deletes one.

## Your data

- **More → Data:** export (JSON backup, optionally passphrase-encrypted;
  partial exports for history / settings / events only), import with preview
  and conflict handling, CSV export for spreadsheets.
- **Automatic local backups:** rolling snapshots are kept on-device; the
  diagnostics screen shows storage health and can restore a snapshot.
- **Old history, kept but tucked away:** sessions older than a year can be
  archived (More → Storage health & maintenance → Archive old sessions) so
  everyday loading stays fast. Archived sessions ride along in every backup
  and sync, and **Browse archived sessions** lists them (newest first, with a
  title/date filter) so you can restore exactly the one you want — each
  restore asks first, and nothing else moves.
- **Cross-device sync (optional):** More → Sync. You provide your own WebDAV
  storage (Nextcloud, Fastmail, Synology…). See `docs/SYNC_GUIDE.md`.
- Clearing local data is total and immediate — export first.

## Settings that matter (More)

| Setting                                | Effect                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| Sound cues / voice coach / speech rate | Rest-countdown audio; voice announces exercise and rep targets                  |
| Haptics                                | Vibration patterns (Android; iOS Safari has no vibration API)                   |
| Gym mode preferences                   | Focus mode, auto rest start, wake lock                                          |
| Units, theme                           | kg/lb; system / light / dark                                                    |
| Consent center                         | Telemetry (off by default), Pulse, health summary — each independent, revocable |
| Accessibility                          | Large text, high contrast, reduced motion                                       |

## Where to go deeper

- How the engine thinks: `docs/METHODOLOGY.md`
- What the app refuses to claim: `docs/CANNOT_PROVE.md`
- Every stored field: `docs/DATA_DICTIONARY.md`
- When things go wrong: `docs/TROUBLESHOOTING.md`

## Training notes (More → Training notes)
Search everything you have written: session notes, the tag chips you tapped (Pain / discomfort, Felt strong…) and your machine setup notes. Type words ("left shoulder", "seat 4"); every word must start a word in the note. Filter by Sessions or Machine setups, or by one tag. Everything is searched on your device.
