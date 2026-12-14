import { useEffect, useRef, type CSSProperties } from 'react';

type C = [x: number, y: number, size: number, depth: number, delay: number];
const SETS: Record<string, C[]> = {
  hero: [[7, 30, 74, 1, 0], [15, 68, 46, .5, 1.4], [26, 16, 30, .3, .6], [90, 26, 86, 1, .8], [82, 66, 52, .6, 2], [71, 13, 28, .3, 1.1], [94, 84, 34, .4, .3], [4, 88, 38, .4, 1.8], [61, 80, 24, .25, 2.4]],
  close: [[12, 28, 80, 1, 0], [24, 72, 44, .5, 1.2], [8, 82, 30, .3, .5], [86, 30, 70, 1, .9], [76, 74, 50, .6, 1.7], [93, 66, 28, .3, .2], [36, 14, 26, .3, 2.1], [66, 16, 34, .4, 1.4]],
};

/** Bitcoin coins that float, turn and drift away from the pointer. Decorative. */
export default function Coins({ set = 'hero' }: { set?: 'hero' | 'close' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const f = (e: PointerEvent) => { const r = el.getBoundingClientRect(); el.style.setProperty('--cx', String((e.clientX - r.left) / r.width - 0.5)); el.style.setProperty('--cy', String((e.clientY - r.top) / r.height - 0.5)); };
    addEventListener('pointermove', f, { passive: true }); return () => removeEventListener('pointermove', f); }, []);
  return <div ref={ref} className="coins" aria-hidden="true">{SETS[set].map(([x, y, s, d, dl], i) => (
    <span key={i} className="coin3" style={{ left: `${x}%`, top: `${y}%`, '--s': `${s}px`, '--d': d, '--dl': `${-dl * 3}s`, '--sp': `${7 + (i % 4) * 2.5}s`, filter: d < .45 ? `blur(${(0.5 - d) * 5}px)` : undefined, opacity: 0.35 + d * 0.65 } as CSSProperties}>
      <i><b>₿</b><b>₿</b></i></span>))}</div>;
}
