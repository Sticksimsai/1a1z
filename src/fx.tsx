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

/** Letters that burn in one by one, glow, then cool into the carved heading. */
export function Burn({ text, delay = 0, step = 34 }: { text: string; delay?: number; step?: number }) {
  const ref = useRef<HTMLSpanElement>(null), [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return; if (still()) return setOn(true);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el); return () => io.disconnect();
  }, []);
  let n = 0; const words = text.split(' ');
  return <span ref={ref} className={`burn ${on ? 'in' : ''}`} aria-label={text}>{words.map((w, wi) => (
    <span key={wi} aria-hidden="true"><span className="bw">{[...w].map((c, ci) => <span key={ci} style={{ animationDelay: `${delay + n++ * step}ms` }}>{c}</span>)}</span>{wi < words.length - 1 ? ' ' : ''}</span>))}</span>;
}

/** Text that scrambles into cipher when hovered, then settles back. */
export function Glyph({ text }: { text: string }) {
  const [out, setOut] = useState(text), raf = useRef(0);
  const run = () => { if (still()) return; cancelAnimationFrame(raf.current); let t0 = 0;
    const tick = (now: number) => { if (!t0) t0 = now; const k = Math.floor((now - t0) / 32); setOut(text.slice(0, k) + [...text.slice(k)].map((c) => (c === ' ' ? ' ' : B58[(Math.random() * 58) | 0])).join('')); if (k < text.length) raf.current = requestAnimationFrame(tick); else setOut(text); };
    raf.current = requestAnimationFrame(tick); };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return <span className="glyph" onMouseEnter={run} aria-label={text}>{out}</span>;
}

/** Sparks rising off hot metal. Decorative; stops when off screen. */
export function Embers({ count = 46 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv || still()) return; const ctx = cv.getContext('2d'); if (!ctx) return;
    let w = 0, h = 0, raf = 0, live = true; const dpr = Math.min(2, devicePixelRatio || 1);
    const size = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }; size();
    const mk = (anyY = false) => ({ x: Math.random() * w, y: anyY ? Math.random() * h : h + 8, v: 0.25 + Math.random() * 0.8, r: 0.6 + Math.random() * 1.6, s: Math.random() * 6.28, life: 0.5 + Math.random() * 0.5 });
    const ps = Array.from({ length: count }, () => mk(true));
    const draw = () => { if (!live) return; ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
      for (const p of ps) { p.y -= p.v; p.s += 0.03; p.x += Math.sin(p.s) * 0.35; const a = Math.max(0, Math.min(1, (p.y / h) * 1.5 - 0.15)) * p.life * (0.6 + 0.4 * Math.sin(p.s * 5));
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5); g.addColorStop(0, `rgba(255,214,150,${a})`); g.addColorStop(0.25, `rgba(255,122,40,${a * 0.6})`); g.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 5, 0, 6.29); ctx.fill(); if (p.y < -10 || a <= 0.002 && p.y < h * 0.2) Object.assign(p, mk()); }
      raf = requestAnimationFrame(draw); };
    const io = new IntersectionObserver(([e]) => { live = e.isIntersecting; cancelAnimationFrame(raf); if (live) raf = requestAnimationFrame(draw); }); io.observe(cv);
    addEventListener('resize', size); return () => { live = false; cancelAnimationFrame(raf); io.disconnect(); removeEventListener('resize', size); };
  }, [count]);
  return <canvas ref={ref} className="embers" aria-hidden="true" />;
}

/* Pop-ups */
type T = { id: number; text: string; tone: 'ok' | 'bad' };
let toasts: T[] = [], seq = 0; const subs = new Set<() => void>();
export function toast(text: string, tone: T['tone'] = 'ok') { const id = ++seq; toasts = [...toasts.slice(-2), { id, text, tone }]; subs.forEach((f) => f()); setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); subs.forEach((f) => f()); }, 3600); }
export function Toaster() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}><i /><Scramble text={t.text} /><u /></div>)}</div>;
}
export function Modal({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open, onClose]);
  if (!open) return null;
  return <div className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}><div className="modal-box" onClick={(e) => e.stopPropagation()}><button className="modal-x" onClick={onClose} aria-label="Close">×</button>{children}</div></div>;
}

/** Lets cards light up under the pointer: sets --mx/--my on whichever card the pointer is over. */
export function useSpot() {
  useEffect(() => { const f = (e: PointerEvent) => { const el = (e.target as Element | null)?.closest?.('.seen-c, .cards > *, .lore > *, .stat, .lookup, .demo, .gcard, .sheet') as HTMLElement | null; if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`); };
    addEventListener('pointermove', f, { passive: true }); return () => removeEventListener('pointermove', f); }, []);
}
/** A number that counts up the first time it is seen. */
export function Count({ to, dur = 1400 }: { to: number; dur?: number }) {
  const ref = useRef<HTMLSpanElement>(null), [v, setV] = useState(0);
  useEffect(() => { const el = ref.current; if (!el || !to) return; if (still()) return setV(to); let raf = 0;
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect(); const t0 = performance.now(); const tick = (now: number) => { const p = Math.min(1, (now - t0) / dur); setV(Math.round(to * (1 - Math.pow(1 - p, 4)))); if (p < 1) raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); });
    io.observe(el); return () => { io.disconnect(); cancelAnimationFrame(raf); }; }, [to, dur]);
  return <span ref={ref}>{to ? v.toLocaleString('en-GB') : '—'}</span>;
}
