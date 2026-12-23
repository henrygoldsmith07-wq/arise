import { useEffect, useRef, useState } from 'react';
import { getExerciseImage, hasExerciseImage, getImageFrames } from '../lib/exerciseImages.js';

const SIZE = { sm: 44, md: 72, lg: 128 };

// Animated exercise illustration. The workout-guide package ships 3 SVG
// frames per lift (start → mid → bottom); cycling them plays like a short
// video so users can see the movement, not just a frozen pose. Renders
// nothing for exercises without a mapped illustration. Reduced motion, an
// off-screen image or a hidden page holds frame 1 and stops the timer.
export default function ExerciseIllustration({ exerciseId, size = 'md', animate = true, className = '' }){
  const frames = getImageFrames(exerciseId);
  const [frame, setFrame] = useState(1);
  const imgRef = useRef(null);

  useEffect(()=>{
    if(typeof document === 'undefined') return undefined;
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    let interval = null;
    let inView = true;
    let pageVisible = !document.hidden;
    const stop = ()=>{
      if(interval !== null){ clearInterval(interval); interval = null; }
    };
    const sync = ()=>{
      const reduced = media?.matches || root.classList.contains('reduce-motion');
      if(!animate || reduced || !inView || !pageVisible || frames.length <= 1){
        stop();
        setFrame(1);
        return;
      }
      if(interval === null) interval = setInterval(()=> setFrame(f => (f % frames.length) + 1), 550);
    };
    const intersections = typeof IntersectionObserver === 'function' && imgRef.current
      ? new IntersectionObserver(([entry])=>{ inView = entry?.isIntersecting ?? true; sync(); })
      : null;
    if(intersections && imgRef.current) intersections.observe(imgRef.current);
    const mutations = typeof MutationObserver === 'function' ? new MutationObserver(sync) : null;
    mutations?.observe(root, { attributes:true, attributeFilter:['class'] });
    const onVisibility = ()=>{ pageVisible = !document.hidden; sync(); };
    media?.addEventListener?.('change', sync);
    document.addEventListener('visibilitychange', onVisibility);
    sync();
    return ()=>{
      stop();
      intersections?.disconnect();
      mutations?.disconnect();
      media?.removeEventListener?.('change', sync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [animate, frames.length]);

  if(!hasExerciseImage(exerciseId)) return null;
  const img = getExerciseImage(exerciseId, play(frame, frames.length));
  const px = SIZE[size] || SIZE.md;
  return (
    <img
      ref={imgRef}
      src={img.url}
      alt={`${exAlt(img)} — illustration`}
      width={px}
      height={px}
      loading="lazy"
      decoding="async"
      title={`Illustration © ${img.creator} · ${img.license}`}
      className={`exercise-illustration shrink-0 rounded-lg border border-line bg-surface2 object-contain ${className}`}
    />
  );
}

function play(frame, total){
  return Math.max(1, Math.min(total, frame));
}
function exAlt(img){
  return `${img.primaryMuscle} exercise`;
}
