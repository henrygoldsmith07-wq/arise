import { useEffect, useRef, useState } from 'react';
import { DATA_BASE } from '../lib/exercise3d/config.js';
import { threeDMeta } from '../lib/exercise3d/catalog.js';

// Interactive 3D form demo for one exercise: play/pause, 0.5× slow-mo, frame
// scrub, male/female model, per-muscle highlight (chips or tap the body) and
// mistake-vs-correct comparison with the camera moved to the spot.
// three.js + the vendored TalktoFit player are imported only when this panel
// mounts, so they never touch the boot bundle. Clips stream from the pinned
// TalktoFit release (or ./exercise3d/data when fetched locally) — nothing is
// committed to the repo.

const SEX_KEY = 'arise.exercise3d.sex';

function readSex(){
  try { return localStorage.getItem(SEX_KEY) === 'female' ? 'female' : 'male'; } catch { return 'male'; }
}

function prefersStill(){
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function accentColour(){
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--ascent-fill').trim();
    return raw || '#d99a3a';
  } catch { return '#d99a3a'; }
}

const SEG = 'min-h-11 px-3 text-xs font-bold transition-colors';

export default function Exercise3D({ exerciseId }){
  const canvasRef = useRef(null);
  const playerRef = useRef(null);
  const sliderRef = useRef(null);
  const frameLabelRef = useRef(null);
  const framesRef = useRef(0);
  const loadedSexRef = useRef(null);
  const [attempt,setAttempt] = useState(0);
  const [status,setStatus] = useState('loading');
  const [meta,setMeta] = useState(null);
  const [sex,setSex] = useState(readSex);
  const [playing,setPlaying] = useState(true);
  const [speed,setSpeed] = useState(1);
  const [frames,setFrames] = useState(0);
  const [frame,setFrame] = useState(0);
  const [muscle,setMuscle] = useState(0);
  const [mistakeId,setMistakeId] = useState(null);
  const [wrong,setWrong] = useState(true);

  // Frames tick 30 times a second; write the scrubber and counter straight to
  // the DOM instead of re-rendering the panel on every frame.
  const showFrame = (f)=>{
    const total = Math.max(1, framesRef.current);
    if(sliderRef.current && document.activeElement !== sliderRef.current) sliderRef.current.value = String(f);
    if(frameLabelRef.current) frameLabelRef.current.textContent = `${f + 1} / ${total}`;
  };

  useEffect(()=>{
    let cancelled = false;
    setStatus('loading'); setMeta(null); setMuscle(0); setMistakeId(null); setWrong(true); setFrame(0); setFrames(0);
    framesRef.current = 0;
    loadedSexRef.current = null;
    (async ()=>{
      try {
        const entry = await threeDMeta(exerciseId);
        if(cancelled) return;
        if(!entry) throw new Error('No 3D demo is mapped for this exercise.');
        setMeta(entry);
        const mod = await import('../lib/exercise3d/player/player.ts');
        if(cancelled || !canvasRef.current) return;
        const player = new mod.ExercisePlayer(canvasRef.current, {
          data: DATA_BASE,
          accent: accentColour(),
          background: null,
          onFrame: showFrame,
          onMuscle: (index)=> setMuscle(prev=> (prev === index ? 0 : index)),
        });
        playerRef.current = player;
        const currentSex = readSex();
        setSex(currentSex);
        const ok = await player.load(entry.id, currentSex, entry.muscles.map(m=> m.share));
        if(cancelled || !ok) return;
        loadedSexRef.current = currentSex;
        framesRef.current = player.frames;
        setFrames(player.frames);
        if(prefersStill()){ player.pause(); setPlaying(false); } else { player.play(); setPlaying(true); }
        setStatus('ready');
      } catch {
        if(!cancelled) setStatus('error');
      }
    })();
    return ()=>{
      cancelled = true;
      const player = playerRef.current;
      playerRef.current = null;
      if(player){ try { player.dispose(); } catch { /* context already gone */ } }
    };
  }, [exerciseId, attempt]);

  useEffect(()=>{
    const player = playerRef.current;
    if(!player || status !== 'ready') return;
    if(playing) player.play(); else player.pause();
  }, [playing, status]);

  useEffect(()=>{
    const player = playerRef.current;
    if(!player || status !== 'ready') return;
    player.speed = speed;
  }, [speed, status]);

  useEffect(()=>{
    const player = playerRef.current;
    if(!player || status !== 'ready') return;
    player.select(muscle);
  }, [muscle, status]);

  useEffect(()=>{
    const player = playerRef.current;
    if(!player || status !== 'ready' || !meta) return;
    const mistake = mistakeId ? meta.mistakes.find(m=> m.id === mistakeId) : null;
    player.compare(mistake ? { id: mistake.id, region: mistake.region } : null, wrong);
  }, [mistakeId, wrong, meta, status]);

  useEffect(()=>{
    const player = playerRef.current;
    if(!player || status !== 'ready' || !meta || loadedSexRef.current === sex) return;
    let cancelled = false;
    loadedSexRef.current = sex;
    (async ()=>{
      try {
        const ok = await player.load(meta.id, sex, meta.muscles.map(m=> m.share));
        if(cancelled || !ok) return;
        framesRef.current = player.frames;
        setFrames(player.frames);
        player.speed = speed;
        player.select(muscle);
        const mistake = mistakeId ? meta.mistakes.find(m=> m.id === mistakeId) : null;
        player.compare(mistake ? { id: mistake.id, region: mistake.region } : null, wrong);
        if(playing) player.play(); else player.pause();
      } catch {
        if(!cancelled) setStatus('error');
      }
    })();
    return ()=>{ cancelled = true; };
  }, [sex]);

  const seek = (value)=>{
    const next = Math.max(0, Math.min(Math.max(0, frames - 1), Number(value) || 0));
    setFrame(next);
    setPlaying(false);
    playerRef.current?.seek(next);
    showFrame(next);
  };

  const pickSex = (next)=>{
    setSex(next);
    try { localStorage.setItem(SEX_KEY, next); } catch { /* private mode */ }
  };

  const pickMistake = (id)=>{
    if(mistakeId === id && wrong){ setMistakeId(null); setWrong(true); return; }
    setMistakeId(id);
    setWrong(true);
  };

  return (
    <section className="rounded-lg border border-line bg-surface overflow-hidden" aria-label="3D form demo" data-testid="exercise-3d">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-2">
        <p className="text-xs font-bold">3D form demo</p>
        <a href="https://github.com/cihataykas/talktofit-3d-exercises" target="_blank" rel="noreferrer" className="text-[10px] text-ink3 underline underline-offset-2">Models: TalktoFit 3D (MIT)</a>
      </div>
      <div className="relative aspect-[4/3] max-h-80 w-full bg-surface2">
        <canvas key={`${exerciseId}-${attempt}`} ref={canvasRef} role="img" aria-label="Interactive 3D exercise demonstration. Drag to rotate, pinch or scroll to zoom." className="absolute inset-0 h-full w-full touch-none" />
        {status === 'loading' && (
          <div className="absolute inset-0 grid place-items-center bg-surface2 animate-pulse" role="status" aria-label="Loading 3D demo">
            <div className="text-center space-y-2">
              <div className="mx-auto h-16 w-16 rounded-full bg-line" aria-hidden="true" />
              <p className="text-[11px] text-ink3">Loading 3D demo…</p>
            </div>
          </div>
        )}
        {status === 'error' && (
          <div className="absolute inset-0 grid place-items-center p-4 text-center bg-surface2">
            <div className="max-w-xs space-y-2">
              <p className="text-xs font-semibold">3D demo didn't load</p>
              <p className="text-[11px] text-ink3">It streams from the web the first time you open it. Check your connection and try again.</p>
              <button type="button" onClick={()=> setAttempt(a=> a + 1)} className="btn btn-secondary min-h-11 rounded-lg px-4 text-xs font-bold">Try again</button>
            </div>
          </div>
        )}
      </div>
      {status === 'ready' && meta && (
        <div className="p-3 space-y-3 border-t border-line">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={()=> setPlaying(p=> !p)} aria-label={playing ? 'Pause animation' : 'Play animation'} className="btn btn-primary min-h-11 rounded-lg px-4 text-xs font-bold">{playing ? 'Pause' : 'Play'}</button>
            <div className="flex rounded-lg border border-line overflow-hidden" role="group" aria-label="Playback speed">
              {[0.5,1].map(v=> (
                <button key={v} type="button" onClick={()=> setSpeed(v)} aria-pressed={speed===v} className={`${SEG} ${speed===v ? 'bg-surface2 text-ink' : 'text-ink3 hover:text-ink'}`}>{v}×</button>
              ))}
            </div>
            <div className="flex rounded-lg border border-line overflow-hidden ml-auto" role="group" aria-label="Body model">
              {[['male','Male'],['female','Female']].map(([v,label])=> (
                <button key={v} type="button" onClick={()=> pickSex(v)} aria-pressed={sex===v} className={`${SEG} ${sex===v ? 'bg-surface2 text-ink' : 'text-ink3 hover:text-ink'}`}>{label}</button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="flex items-center justify-between text-[11px] text-ink3">
              <span>Frame</span>
              <span ref={frameLabelRef} className="font-mono tabular-nums">{frame + 1} / {Math.max(1, frames)}</span>
            </span>
            <input ref={sliderRef} type="range" min={0} max={Math.max(0, frames - 1)} step={1} defaultValue={0} onChange={e=> seek(e.target.value)} aria-label="Scrub frames" className="w-full min-h-11 accent-[var(--ascent-fill)]" />
          </label>

          <div>
            <p className="text-[11px] font-semibold text-ink3">Working muscles <span className="font-normal">· tap to isolate, tap again for all</span></p>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Highlight a muscle">
              {meta.muscles.map((m, i)=> {
                const active = muscle === i + 1;
                return (
                  <button key={m.name} type="button" onClick={()=> setMuscle(active ? 0 : i + 1)} aria-pressed={active}
                    className={`min-h-11 rounded-full border px-3 text-[11px] font-bold transition-colors ${active ? 'bg-ascentsoft border-ascent text-ascent' : 'bg-surface border-line text-ink2 hover:border-ink3'}`}>
                    {m.name} <span className="font-mono tabular-nums text-ink3">{Math.round(m.share * 100)}%</span>
                  </button>
                );
              })}
            </div>
          </div>

          {meta.mistakes.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-ink3">Form check <span className="font-normal">· watch one mistake against the correct form</span></p>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Compare a common mistake">
                {meta.mistakes.map(m=> {
                  const active = mistakeId === m.id;
                  return (
                    <button key={m.id} type="button" onClick={()=> pickMistake(m.id)} aria-pressed={active}
                      className={`min-h-11 rounded-full border px-3 text-[11px] font-bold transition-colors ${active ? 'bg-surface2 border-ink text-ink ring-1 ring-ink' : 'bg-surface border-line text-ink2 hover:border-ink3'}`}>
                      {m.label}
                    </button>
                  );
                })}
              </div>
              {mistakeId && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <div className="flex rounded-lg border border-line overflow-hidden" role="group" aria-label="Form shown">
                    <button type="button" onClick={()=> setWrong(true)} aria-pressed={wrong} className={`${SEG} ${wrong ? 'bg-surface2 text-ink' : 'text-ink3 hover:text-ink'}`}>Mistake</button>
                    <button type="button" onClick={()=> setWrong(false)} aria-pressed={!wrong} className={`${SEG} ${!wrong ? 'bg-surface2 text-ink' : 'text-ink3 hover:text-ink'}`}>Correct form</button>
                  </div>
                  <button type="button" onClick={()=> setMistakeId(null)} className="min-h-11 px-2 text-[11px] font-bold underline underline-offset-2 text-ink3">Show whole body</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
