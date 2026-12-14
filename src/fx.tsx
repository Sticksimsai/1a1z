import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const rnd = (n: number) => Array.from({ length: n }, () => B58[(Math.random() * 58) | 0]).join('');
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fades and lifts its children in the first time they scroll into view. `delay` staggers siblings. */
export function Reveal({ children, delay = 0, as: Tag = 'div', className = '' }: { children: ReactNode; delay?: number; as?: 'div' | 'li' | 'section' | 'header'; className?: string }) {
  const ref = useRef<HTMLElement>(null), [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return; if (still()) return setOn(true);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.18 });
    io.observe(el); return () => io.disconnect();
  }, []);
  const T = Tag as 'div';
  return <T ref={ref as React.RefObject<HTMLDivElement>} className={`rv ${on ? 'in' : ''} ${className}`} style={{ '--d': `${delay}ms` } as CSSProperties}>{children}</T>;
}

/** Text that arrives as scrambled address characters and settles, left to right, when it scrolls into view. */
export function Scramble({ text, className = '', hold = 0 }: { text: string; className?: string; hold?: number }) {
  const ref = useRef<HTMLSpanElement>(null), [out, setOut] = useState(text);
  useEffect(() => {
    const el = ref.current; if (!el || still()) return; let raf = 0, t0 = 0, started = false;
    setOut(rnd(text.length));
    const run = (now: number) => { if (!t0) t0 = now + hold; const p = Math.max(0, (now - t0) / (38 * text.length + 260)), k = Math.floor(p * text.length);
      setOut(text.slice(0, k) + [...text.slice(k)].map((c) => (c === ' ' ? ' ' : B58[(Math.random() * 58) | 0])).join('')); if (k < text.length) raf = requestAnimationFrame(run); else setOut(text); };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; raf = requestAnimationFrame(run); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el); return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [text, hold]);
  return <span ref={ref} className={`scr ${className}`}>{out}</span>;
}

/** Characters that never settle: a redacted value. */
export function Churn({ n = 8, className = '' }: { n?: number; className?: string }) {
  const [s, setS] = useState(() => rnd(n));
  useEffect(() => { if (still()) return; const t = setInterval(() => setS(rnd(n)), 110); return () => clearInterval(t); }, [n]);
  return <span className={`scr churn ${className}`}>{s}</span>;
}

/** Tilts toward the pointer and tracks it for a sheen. */
export function Tilt({ children, className = '', max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => { const el = ref.current; if (!el || still()) return; const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${(0.5 - y) * max}deg`); el.style.setProperty('--ry', `${(x - 0.5) * max}deg`); el.style.setProperty('--px', `${x * 100}%`); el.style.setProperty('--py', `${y * 100}%`); };
  const leave = () => { const el = ref.current; if (!el) return; el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); };
  return <div ref={ref} className={`tilt ${className}`} onPointerMove={move} onPointerLeave={leave}>{children}</div>;
}

/** Slow rows of address-like characters behind a section. Decorative only. */
export function Stream({ rows = 7 }: { rows?: number }) {
  const lines = useRef(Array.from({ length: rows }, () => rnd(220))).current;
  return <div className="stream" aria-hidden="true">{lines.map((l, i) => <span key={i} style={{ animationDuration: `${90 + i * 17}s`, animationDirection: i % 2 ? 'reverse' : 'normal' }}>{l}{l}</span>)}</div>;
}

/** Cycles through values on a timer. */
export function useCycle<T>(items: T[], ms: number): [T, number] {
  const [i, setI] = useState(0);
  useEffect(() => { if (still()) return; const t = setInterval(() => setI((x) => (x + 1) % items.length), ms); return () => clearInterval(t); }, [items.length, ms]);
  return [items[i], i];
}
