import { lazy, Suspense, useMemo, useState } from 'react';
import { STUDY_ARMS } from '../../lib/study.js';
import { enrollmentAudit } from '../../lib/studyEnrollment.js';
import { isValidStudyParticipantId } from '../../lib/studyIdentity.js';
import { participationCopy, participationStatus, studyEligibility } from '../../lib/participation.js';
import { buildEvidenceSnapshot, exportStudyDataFile, joinEvidenceStudy, withdrawEvidenceStudy } from '../../services/evidenceService.js';
import { useTransientMessage } from '../../hooks/useTransientMessage.js';
import { useDialogs } from '../Dialog.jsx';

const EvidenceDashboard = lazy(()=> import('../EvidenceDashboard.jsx'));

// The study export allowlist, spelled out at join time and under the export
// button. tests/study-export.test.js holds this copy to the actual serializer.
const SHARED_CATEGORIES = [
  ['Workout structure and performance', 'exercises, sets, reps, load, RPE, completed/skipped/failed, structured pain flags, session mode and duration.'],
  ['Recommendation evidence', 'the target that was shown before each workout, whether you met it, and any overrides.'],
  ['Readiness check-ins, structured only', 'date, score, sleep, soreness, motivation.'],
  ['Logging/timing measurements', 'how long sets took to log.'],
  ['Programme adjustment metadata', 'why the app substituted or adapted an exercise (written by the app, not you).'],
  ['Study lifecycle metadata', 'your pseudonymous ID, study status, enrollment and export date.'],
];

const NEVER_SHARED = 'Never included: free-text notes/session titles, onboarding profile, custom templates, health-platform data, crash diagnostics, or credentials.';

function StudyParticipationCard({ store, setStore, flash, dialogs }){
  const status = participationStatus(store);
  const eligibility = studyEligibility(store);
  const audit = status === 'enrolled' ? enrollmentAudit(store.studyEnrollment) : null;

  const join = ()=>{
    try{
      setStore(joinEvidenceStudy(store));
      flash(status === 'withdrawn' ? 'Rejoined the study — same pseudonymous id, same deterministic assignment.' : 'Joined the study — pseudonymous, on this device only.');
    }catch(err){ flash(`Could not enroll: ${String(err?.message || err)}`); }
  };
  const withdraw = async ()=>{
    const ok = await dialogs.confirm({
      title:'Withdraw from the study?',
      description:'New workouts stop getting study assignments (the normal engine takes over). Everything already recorded — sessions, measurements, export history — stays on this device exactly as it is. Files you already sent to the study team are copies the app cannot reach; ask the study team to delete those if you want. Deleting local data is a separate action and is never done by withdrawing.',
      confirmLabel:'Withdraw',
      cancelLabel:'Stay enrolled',
      destructive:true,
    });
    if(!ok) return;
    setStore(withdrawEvidenceStudy(store));
    flash('Withdrawn — new workouts are study-free; recorded history preserved.');
  };
  const exportStudy = async()=>{
    flash('Preparing study export…');
    try{
      await exportStudyDataFile(store);
      flash('Study data exported — send this file to the study team.');
    }catch(err){ flash(String(err?.message || err)); }
  };

  const stateLine = status === 'enrolled'
    ? `enrolled${audit?.ok ? '' : ' (assignment audit needs review)'} — new workouts get frozen arm assignments`
    : status === 'withdrawn'
      ? 'withdrawn — new workouts run on the normal engine with no study assignments'
      : eligibility.problems.length
        ? 'not yet eligible'
        : 'eligible to join';

  return (
    <div className="rounded-lg bg-surface2 px-3 py-2.5 space-y-2" aria-label="Study participation">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold">Study participation</p>
        <span className={`ml-auto min-w-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${status === 'enrolled' ? 'border-success text-success' : 'border-line text-ink3'}`}>{stateLine}</span>
      </div>
      <p className="text-[11px] text-ink3">
        Pseudonymous participant id:{' '}
        <span className="font-semibold text-ink2">{isValidStudyParticipantId(store.studyParticipantId) ? `${String(store.studyParticipantId).slice(0, 8)}…` : 'created when you join'}</span>
        {' · '}nothing leaves this device unless you export it yourself.
      </p>

      {/* Exactly what a join commits to, spelled out before the join button. */}
      {status !== 'enrolled' && (
        <div className="rounded-lg border border-line bg-surface px-2.5 py-2 space-y-1.5">
          <p className="text-[11px] font-semibold">What the study keeps, if you join</p>
          <ul className="text-[11px] text-ink3 list-disc pl-4 space-y-0.5">
            {SHARED_CATEGORIES.map(([title, detail])=> <li key={title} className="break-words"><span className="font-semibold text-ink2">{title}:</span> {detail}</li>)}
          </ul>
          <p className="text-[11px] text-ink3">{NEVER_SHARED}</p>
          <p className="text-[11px] text-ink3">You export the file yourself — the study team receives nothing automatically, and what you already sent stays with them until they delete it.</p>
        </div>
      )}

      {status === 'enrolled' ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-success">✓ Enrolled{audit?.ok ? '' : ' (assignment audit needs review)'} — train as normal; enrolment never changes what a good workout looks like. Export about once a week; repeated exports fold into one participant.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={exportStudy} className="btn btn-primary min-h-11 rounded-lg px-2.5 text-[11px]">Export study data</button>
            <button onClick={withdraw} className="btn btn-secondary min-h-11 rounded-lg px-2.5 text-[11px]">Withdraw from the study</button>
          </div>
          <details className="rounded-lg border border-line bg-surface px-2.5 py-1.5">
            <summary className="text-[11px] font-semibold cursor-pointer">What a study export contains</summary>
            <ul className="text-[11px] text-ink3 list-disc pl-4 mt-1 space-y-0.5">
              {SHARED_CATEGORIES.map(([title, detail])=> <li key={title} className="break-words"><span className="font-semibold text-ink2">{title}:</span> {detail}</li>)}
            </ul>
            <p className="text-[11px] text-ink3 mt-1">{NEVER_SHARED}</p>
          </details>
        </div>
      ) : status === 'withdrawn' ? (
        <div className="space-y-1.5">
          <p className="text-[11px] text-ink3">Recorded observations remain local until separately deleted. Withdrawal never deletes local data, and files you already sent are copies outside the app — ask the study team to delete their files.</p>
          {eligibility.eligible && <button onClick={join} className="btn btn-secondary min-h-11 rounded-lg px-2.5 text-[11px]">Rejoin the study</button>}
        </div>
      ) : eligibility.problems.length ? (
        <ul className="text-[11px] text-ink3 list-disc pl-5 space-y-0.5" aria-label="Study eligibility">{eligibility.problems.map((reason,i)=> <li key={i}>{reason}</li>)}</ul>
      ) : (
        <button onClick={join} className="btn btn-primary min-h-11 rounded-lg px-3 text-[11px]">Join the study</button>
      )}
    </div>
  );
}

export default function EvidenceSettings({ store, setStore }){
  const [open,setOpen]=useState(false);
  const { message, flash } = useTransientMessage();
  const dialogs = useDialogs();
  const data = useMemo(()=> {
    if(!open || store.preferences?.telemetryEnabled !== true) return null;
    try{ return buildEvidenceSnapshot(store); }catch{ return null; }
  },[open,store]);
  const summary = data ? `${data.coverage.totalResolved} pairs · ${data.coverage.exercisesTracked} exercises` : '';
  const pair = data?.comparative?.pairedVsArise?.['double-progression'];
  const pairedLine = pair?.pairs
    ? `Paired vs double progression on ${pair.pairs} shared sessions: Arise met target where it didn't ${pair.ariseWins}×; baseline won ${pair.baselineWins}× (both met ${pair.bothMetTarget}, neither ${pair.neitherMetTarget}).`
    : '';

  return (
    <section id="sec-evidence" className="rounded-xl border border-line bg-surface p-3 space-y-2">
      {dialogs.node}
      <h3 className="text-sm font-bold">Progression evidence</h3>
      <p className="text-xs text-ink3">Arise records each recommendation before the workout (with your measurement consent) and scores it against what you actually did next — compared against simple double progression, linear progression and a flat baseline on the same sessions. Until enough participants and sessions exist, reports say <span className="font-semibold">“Insufficient real-user evidence”</span> and rank nothing — synthetic tests are never presented as real-world results.</p>
      <div className="rounded-lg bg-surface2 px-3 py-2.5 space-y-2" aria-label="Real-world study onboarding">
        <p className="text-xs font-bold">Take part in the real-world study</p>
        <p className="text-[11px] text-ink3">
          Who can join: anyone training with Arise who has measurement consent on and at least 3 logged workouts. {participationCopy(store)}
        </p>
        <StudyParticipationCard store={store} setStore={setStore} flash={flash} dialogs={dialogs} />
        {message && <p role="status" className="text-[11px] font-semibold text-ink2">{message}</p>}
      </div>

      {store.preferences?.telemetryEnabled !== true ? (
        <p className="text-xs text-ink3">Enable local measurements above to start collecting recommendation→outcome pairs. Pairs stay on this device and are included in your backup file.</p>
      ) : (
        <details className="rounded-lg bg-surface2 px-3 py-2" onToggle={e=> setOpen(e.currentTarget.open)}>
          <summary className="text-sm font-semibold cursor-pointer">Study status{summary ? ` — ${summary}` : ''}</summary>
          {data && (
            <div className="mt-3 space-y-3">
              <Suspense fallback={null}><EvidenceDashboard records={data.ledger || []} archivedCount={data.archivedCount} /></Suspense>
              <div>
                <p className="text-xs font-bold">Coverage</p>
                <p className="text-[11px] text-ink3 mt-1">{data.coverage.totalResolved} resolved pairs · {data.coverage.openRecords} awaiting their workout · {data.coverage.exercisesTracked} exercises tracked. Segments need {data.coverage.minimumSamples}+ pairs to conclude.</p>
                {!!data.coverage.gaps.length && <ul className="text-[11px] text-ink3 list-disc pl-4 mt-1">{data.coverage.gaps.slice(0,3).map(gap=> <li key={`${gap.dimension}-${gap.key}`}>{gap.dimension === 'exercise' ? gap.key : `${gap.key} experience`}: needs {gap.deficit} more</li>)}</ul>}
              </div>
              <div>
                <p className="text-xs font-bold">Replay comparison ({data.comparative?.transitions || 0} transitions)</p>
                <div className="mt-1 space-y-1" role="table" aria-label="Progression arm comparison">
                  {STUDY_ARMS.map(arm=> {
                    const row = data.comparative?.overall?.[arm];
                    if(!row) return null;
                    const pct = value=> value == null ? '—' : `${Math.round(value * 100)}%`;
                    return <div key={arm} role="row" className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold w-36 truncate" role="cell">{arm}</span>
                      <span role="cell" className="text-ink3">met {pct(row.targetAchievementRate)} · success {pct(row.progressionSuccessRate)} · over-conservative {pct(row.unnecessaryConservatismRate)}</span>
                      <span className={`ml-auto px-1.5 py-0.5 rounded-full border ${row.conclusive ? 'border-success text-success' : 'border-line text-ink3'}`} role="cell">{row.conclusive ? `n=${row.n}` : `n=${row.n} · inconclusive`}</span>
                    </div>;
                  })}
                </div>
                {pairedLine && <p className="text-[11px] text-ink3 mt-1">{pairedLine}</p>}
              </div>
              <div>
                <p className="text-xs font-bold">Field-study contribution</p>
                <p className="text-[11px] text-ink3 mt-1">{data.fieldStudy.mode === 'enrolled' ? `Enrolled${data.fieldStudy.enrollmentOk ? '' : ' (enrollment needs review)'} · ` : data.fieldStudy.mode === 'observing' ? 'Observing (not enrolled) · ' : 'Off · '}{data.fieldStudy.samples.assigned} assigned transitions (arise {data.fieldStudy.samples.arise} · double progression {data.fieldStudy.samples.doubleProgression}) · {data.fieldStudy.samples.users} users · maturity: {data.fieldStudy.maturity}.</p>
                {!!data.fieldStudy.reasons.length && <p className="text-[11px] text-ink3 mt-1">{data.fieldStudy.reasons.join('; ')}.</p>}
                <p className="text-[11px] text-ink3 mt-1">{data.fieldStudy.note}</p>
              </div>
              <div>
                <p className="text-xs font-bold">Progression model capabilities</p>
                <div className="mt-1 flex flex-wrap gap-1" role="list" aria-label="Progression model capabilities">
                  {(data.model?.capabilities || []).map(cap=> <span key={cap.id} role="listitem" title={cap.detail}
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${cap.status==='active'||cap.status==='ready' ? 'border-success text-success' : cap.status==='existing' ? 'border-line text-ink3' : 'border-review/40 text-review bg-reviewsoft'}`}>{cap.label}: {cap.status}</span>)}
                </div>
                <p className="text-[11px] text-ink3 mt-1">{data.model?.activeOverrideCount > 0 ? `${data.model.activeOverrideCount} exercise-specific override${data.model.activeOverrideCount===1?'':'s'} currently shaping recommendations.` : 'No overrides active — capabilities stay inert until sample gates AND an observed baseline weakness open them.'}{data.model?.autoregulationApplied ? ' Autoregulation band shifted.' : ''}{data.model?.shortBreakEasing ? ' Short-break easing enabled.' : ''}</p>
              </div>
              <p className="text-[11px] text-ink3">Deloads: {data.deloads.decisions} decision{data.deloads.decisions === 1 ? '' : 's'} recorded{data.deloads.cutsObservedRate != null ? ` · volume actually cut in ${Math.round(data.deloads.cutsObservedRate * 100)}% of cases` : ''}. Every arm sees only prior sessions; nothing here feeds back into recommendations.</p>
            </div>
          )}
        </details>
      )}
    </section>
  );
}
