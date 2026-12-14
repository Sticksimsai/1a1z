import { useEffect, useRef, type CSSProperties } from 'react';

type C = [x: number, y: number, size: number, depth: number, delay: number];
const SETS: Record<string, C[]> = {
  hero: [[8, 32, 96, 1, 0], [17, 72, 54, .55, 1.4], [27, 15, 34, .3, .6], [90, 28, 112, 1, .8], [81, 68, 60, .6, 2], [70, 12, 32, .3, 1.1], [95, 86, 40, .4, .3]],
  close: [[12, 30, 104, 1, 0], [25, 74, 52, .5, 1.2], [8, 84, 34, .3, .5], [87, 32, 92, 1, .9], [76, 76, 58, .6, 1.7], [64, 14, 36, .35, 1.4]],
};
const mix = (t: number) => { const a = [0x6e, 0x22, 0x00], b = [0xff, 0xdc, 0xa2]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; };
const SIDES = 10, pt = (r: number, k: number, off = 0) => { const a = ((k + off) / SIDES) * Math.PI * 2 - Math.PI / 2; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };

/** A Bitcoin token cut like a gemstone: flat facets round the rim, a chiselled face, the mark carved in. */
function Token({ id }: { id: string }) {
  const rim = Array.from({ length: SIDES }, (_, k) => { const [a, b, c, d] = [pt(48, k), pt(48, k + 1), pt(37, k + 1, .08), pt(37, k, .08)], mid = ((k + .5) / SIDES) * Math.PI * 2 - Math.PI / 2;
    const lit = (Math.cos(mid) * -0.62 + Math.sin(mid) * -0.78 + 1) / 2; return <polygon key={k} points={[a, b, c, d].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} fill={mix(0.08 + lit * 0.92)} />; });
  const face = Array.from({ length: SIDES }, (_, k) => pt(37, k, .08)), hub = [44, 43];
  return (
    <svg viewBox="0 0 100 100"><defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffc56a" /><stop offset=".55" stopColor="#ff8a1c" /><stop offset="1" stopColor="#d95200" /></linearGradient></defs>
      {rim}<polygon points={face.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} fill={`url(#${id})`} />
      {face.map((p, k) => { const q = face[(k + 1) % SIDES]; return <polygon key={k} points={`${hub[0]},${hub[1]} ${p[0].toFixed(1)},${p[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`} fill={k % 2 ? '#fff' : '#5a1c00'} opacity={k % 2 ? 0.07 + (k % 3) * 0.03 : 0.05 + (k % 4) * 0.025} />; })}
      <g fontFamily="'Onest Variable', Arial, sans-serif" fontWeight="800" fontSize="50" textAnchor="middle"><text x="51.4" y="68.6" fill="#ffe3b3" opacity=".85">₿</text><text x="49.2" y="66.6" fill="#4a1700" opacity=".55">₿</text><text x="50" y="67.4" fill="#8f3200">₿</text></g>
    </svg>
  );
}

/** Carved Bitcoin tokens that hang in the air, tumble slowly and lean away from the pointer. Decorative. */
export default function Coins({ set = 'hero' }: { set?: 'hero' | 'close' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const f = (e: PointerEvent) => { const r = el.getBoundingClientRect(); el.style.setProperty('--cx', String((e.clientX - r.left) / r.width - 0.5)); el.style.setProperty('--cy', String((e.clientY - r.top) / r.height - 0.5)); };
    addEventListener('pointermove', f, { passive: true }); return () => removeEventListener('pointermove', f); }, []);
  return <div ref={ref} className="coins" aria-hidden="true">{SETS[set].map(([x, y, s, d, dl], i) => (
    <span key={i} className="coin3" style={{ left: `${x}%`, top: `${y}%`, '--s': `${s}px`, '--d': d, '--dl': `${-dl * 4}s`, '--sp': `${11 + (i % 4) * 3}s`, '--tz': `${(i % 2 ? -1 : 1) * (10 + i * 4)}deg`, filter: d < .45 ? `blur(${(0.5 - d) * 6}px)` : undefined, opacity: 0.3 + d * 0.7 } as CSSProperties}>
      <i><Token id={`tk-${set}-${i}`} /></i></span>))}</div>;
}
