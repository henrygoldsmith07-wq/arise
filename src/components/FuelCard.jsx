import { useMemo, useState } from 'react';
import { GOALS } from '../lib/data.js';
import { FOOD_CATEGORIES, foodsByCategory, dailyTargets, plateTotals, fuelGap } from '../lib/fuel.js';
import { liveBodyweights } from '../lib/bodyweightLog.js';
import { kgToLb, lbToKg } from '../lib/units.ts';

// One-screen fuel estimate: what a day roughly needs (energy + protein) and
// what a few foods you already like add up to. Estimate only — never medical
// or dietary advice, and Arise still keeps no food diary.

const CM_PER_INCH = 2.54;

function numberFrom(text){
  const value = Number(String(text ?? '').replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function Stat({ label, value, unit }){
  return (
    <div className="rounded-lg border border-line bg-surface2 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-ink3">{label}</p>
      <p className="font-display text-2xl font-extrabold tabular-nums leading-tight text-ink mt-0.5">
        {value}<span className="text-xs font-sans font-semibold text-ink3 ml-1">{unit}</span>
      </p>
    </div>
  );
}

export default function FuelCard({ store = null }){
  const units = store?.preferences?.units === 'lb' ? 'lb' : 'kg';
  const onboarding = store?.onboarding || {};
  const weighIns = liveBodyweights(store?.bodyweightLog);
  const latestKg = weighIns.length ? weighIns[weighIns.length - 1].kg : null;
  const [sex,setSex] = useState('other');
  const [age,setAge] = useState('');
  const [height,setHeight] = useState('');
  const [weight,setWeight] = useState(()=> (latestKg ? String(Math.round((units === 'lb' ? kgToLb(latestKg) : latestKg) * 10) / 10) : ''));
  const [days,setDays] = useState(()=> Math.min(7, Math.max(0, Math.round(Number(onboarding.daysPerWeek) || 3))));
  const [goal,setGoal] = useState(()=> (GOALS.some(g=> g.id === onboarding.goal) ? onboarding.goal : 'general'));
  const [target,setTarget] = useState(null);
  const [error,setError] = useState('');
  const [picks,setPicks] = useState({});

  const totals = useMemo(()=> plateTotals(picks), [picks]);
  const gap = useMemo(()=> (target ? fuelGap(totals, target) : null), [totals, target]);

  const workOut = ()=>{
    const kg = numberFrom(weight);
    const cm = numberFrom(height);
    if(!kg || !cm){ setTarget(null); setError('Enter your body weight and height first.'); return; }
    const bodyKg = units === 'lb' ? lbToKg(kg) : kg;
    const heightCm = units === 'lb' ? cm * CM_PER_INCH : cm;
    const next = dailyTargets({ bodyKg, heightCm, ageYears: numberFrom(age) || 30, sex, activityDays: days, goal });
    if(!next){ setTarget(null); setError('Check the numbers — weight, height and age need to be realistic.'); return; }
    setError('');
    setTarget(next);
  };

  const toggle = (id)=> setPicks(prev=> {
    const next = { ...prev };
    if(next[id]) delete next[id];
    else next[id] = 1;
    return next;
  });

  const proteinPct = target ? Math.min(100, Math.round((totals.proteinG / Math.max(1, target.proteinG)) * 100)) : 0;
  const kcalPct = target ? Math.min(100, Math.round((totals.kcal / Math.max(1, target.kcal)) * 100)) : 0;

  return (
    <details className="rounded-xl border border-line bg-surface px-3" data-testid="fuel-card">
      <summary className="min-h-11 flex items-center text-sm font-bold cursor-pointer">How much to eat a day</summary>
      <div className="pb-3 space-y-4">
        <p className="text-[11px] text-ink3">A rough daily energy and protein estimate, and what a few foods you like add up to.</p>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Body weight ({units})</span>
            <input value={weight} onChange={e=> { setWeight(e.target.value); setTarget(null); setError(''); }} inputMode="decimal" type="number" min="1" step="0.1" placeholder={units === 'lb' ? 'e.g. 165' : 'e.g. 75'} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 text-sm" data-testid="fuel-weight" />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Height ({units === 'lb' ? 'in' : 'cm'})</span>
            <input value={height} onChange={e=> { setHeight(e.target.value); setTarget(null); setError(''); }} inputMode="decimal" type="number" min="1" step="0.1" placeholder={units === 'lb' ? 'e.g. 69' : 'e.g. 175'} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 text-sm" data-testid="fuel-height" />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Age</span>
            <input value={age} onChange={e=> { setAge(e.target.value); setTarget(null); setError(''); }} inputMode="numeric" type="number" min="14" max="100" placeholder="e.g. 25" className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 text-sm" data-testid="fuel-age" />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Formula for</span>
            <select value={sex} onChange={e=> { setSex(e.target.value); setTarget(null); setError(''); }} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2 text-sm">
              <option value="male">Man</option>
              <option value="female">Woman</option>
              <option value="other">Prefer not to say</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Training days a week</span>
            <select value={days} onChange={e=> { setDays(Number(e.target.value)); setTarget(null); setError(''); }} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2 text-sm">
              {[0,1,2,3,4,5,6,7].map(n=> <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Goal</span>
            <select value={goal} onChange={e=> { setGoal(e.target.value); setTarget(null); setError(''); }} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2 text-sm">
              {GOALS.map(g=> <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
        </div>
        <button type="button" onClick={workOut} className="btn btn-secondary w-full min-h-11 rounded-lg text-xs font-bold" data-testid="fuel-estimate">Work out my day</button>
        {error && <p role="status" className="text-xs text-danger">{error}</p>}

        {target && (
          <div className="grid grid-cols-2 gap-2" data-testid="fuel-targets">
            <Stat label="Energy a day" value={target.kcal.toLocaleString('en-GB')} unit="kcal" />
            <Stat label="Protein a day" value={target.proteinG} unit={`g · ${target.proteinPerKg} g/kg`} />
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold">Foods you like <span className="font-normal text-ink3">· tap to add one portion</span></p>
          {FOOD_CATEGORIES.map(cat=> (
            <div key={cat.id}>
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink3">{cat.label}</p>
              <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={`${cat.label} foods`}>
                {foodsByCategory(cat.id).map(food=> {
                  const active = Boolean(picks[food.id]);
                  return (
                    <button key={food.id} type="button" onClick={()=> toggle(food.id)} aria-pressed={active}
                      className={`min-h-11 rounded-full border px-3 text-[11px] font-bold transition-colors ${active ? 'bg-ascentsoft border-ascent text-ascent' : 'bg-surface border-line text-ink2 hover:border-ink3'}`}>
                      {food.name} <span className="font-normal text-ink3">· {food.portion}</span> <span className="font-mono tabular-nums font-normal text-ink3">{food.kcal}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {totals.portions > 0 && (
          <div className="rounded-lg border border-line bg-surface2 p-3 space-y-2" data-testid="fuel-totals" role="status" aria-live="polite">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-bold">{totals.portions} portion{totals.portions === 1 ? '' : 's'} picked</p>
              <p className="text-xs font-semibold tabular-nums text-ink2">{totals.kcal.toLocaleString('en-GB')} kcal · {totals.proteinG} g protein</p>
            </div>
            {target && (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-ink3"><span>Protein</span><span className="tabular-nums">{Math.round((totals.proteinG / Math.max(1, target.proteinG)) * 100)}% of {target.proteinG} g</span></div>
                  <div className="h-1.5 rounded-full bg-line overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-ascentfill" style={{ width: `${proteinPct}%` }} /></div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-ink3"><span>Energy</span><span className="tabular-nums">{Math.round((totals.kcal / Math.max(1, target.kcal)) * 100)}% of {target.kcal.toLocaleString('en-GB')} kcal</span></div>
                  <div className="h-1.5 rounded-full bg-line overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-ascentfill" style={{ width: `${kcalPct}%` }} /></div>
                </div>
                {gap && <p className="text-[11px] text-ink2">
                  {gap.kcalLeft >= 0 ? `${gap.kcalLeft.toLocaleString('en-GB')} kcal still to eat` : `${Math.abs(gap.kcalLeft).toLocaleString('en-GB')} kcal over the estimate`} · {gap.proteinLeft > 0 ? `${gap.proteinLeft} g protein short` : `${Math.abs(gap.proteinLeft)} g protein over`} — {gap.verdict}.
                </p>}
              </>
            )}
          </div>
        )}

        <p className="text-[11px] text-ink3">Estimate only: Mifflin–St Jeor resting estimate × activity factor and a goal adjustment; food values rounded from USDA FoodData Central (public domain). Not medical or dietary advice — and nothing here is stored or uploaded.</p>
      </div>
    </details>
  );
}
