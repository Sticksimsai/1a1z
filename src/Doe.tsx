import { useEffect, useRef, useState } from 'react';

const S = 520, N = 2600;
type Pt = [number, number, number];
const LABELS = ['John Doe · no name, no history', '1A1z · where Bitcoin began', 'Signed on Bitcoin'];

/** John Doe drawn in loose particles. He scatters from the pointer and reforms as the genesis address and the Bitcoin mark. */
export default function Doe() {
  const ref = useRef<HTMLCanvasElement>(null), [label, setLabel] = useState(0);
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const ctx = cv.getContext('2d'); if (!ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = S * dpr; ctx.scale(dpr, dpr);
    const off = document.createElement('canvas'); off.width = off.height = S; const o = off.getContext('2d', { willReadFrequently: true })!;
    const sample = (draw: (c: CanvasRenderingContext2D) => void, hot: (x: number, y: number) => boolean): Pt[] => {
      o.clearRect(0, 0, S, S); o.fillStyle = '#fff'; draw(o); const d = o.getImageData(0, 0, S, S).data, pts: Pt[] = []; let g = 0;
      while (pts.length < N && g++ < N * 80) { const x = (Math.random() * S) | 0, y = (Math.random() * S) | 0; if (d[(y * S + x) * 4 + 3] > 128) pts.push([x, y, hot(x, y) ? 1 : 0]); }
      while (pts.length < N) pts.push([S / 2, S / 2, 0]); return pts;
    };
    const build = () => [
      sample((c) => { c.beginPath(); c.arc(260, 205, 80, 0, 7); c.fill(); c.beginPath(); c.ellipse(260, 138, 128, 17, 0, 0, 7); c.fill(); c.beginPath(); c.roundRect(196, 60, 128, 82, [34, 34, 4, 4]); c.fill();
        c.beginPath(); c.moveTo(64, 480); c.bezierCurveTo(74, 350, 176, 312, 260, 312); c.bezierCurveTo(344, 312, 446, 350, 456, 480); c.closePath(); c.fill(); }, (x, y) => y > 186 && y < 214 && x > 190 && x < 330),
      sample((c) => { c.font = "700 168px 'JetBrains Mono', ui-monospace, monospace"; c.textAlign = 'center'; c.fillText('1A1z', 260, 318); }, (x) => x > 364),
      sample((c) => { c.font = "700 400px 'Onest Variable', 'Helvetica Neue', Arial, sans-serif"; c.textAlign = 'center'; c.fillText('₿', 260, 400); }, () => true),
    ];
    let shapes = build(), cur = 0, live = true, raf = 0, px = -999, py = -999, t = 0;
    document.fonts?.ready.then(() => { shapes = build(); });
    const ps = Array.from({ length: N }, () => ({ x: Math.random() * S, y: Math.random() * S, vx: 0, vy: 0 }));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = () => { t += 0.016; ctx.clearRect(0, 0, S, S); const sh = shapes[cur];
      for (let pass = 0; pass < 2; pass++) { ctx.fillStyle = pass ? '#ff7a2a' : 'rgba(255,255,255,.82)';
        for (let i = 0; i < N; i++) { const p = ps[i], tg = sh[i]; if (tg[2] !== pass) continue;
          if (!pass || true) { const jx = Math.sin(t * 1.3 + i) * 1.4, jy = Math.cos(t * 1.1 + i * 1.7) * 1.4; p.vx = (p.vx + (tg[0] + jx - p.x) * 0.05) * 0.84; p.vy = (p.vy + (tg[1] + jy - p.y) * 0.05) * 0.84;
            const dx = p.x - px, dy = p.y - py, dd = dx * dx + dy * dy; if (dd < 6400) { const f = (1 - dd / 6400) * 5 / (Math.sqrt(dd) + 1); p.vx += dx * f; p.vy += dy * f; } p.x += p.vx; p.y += p.vy; }
          ctx.fillRect(p.x, p.y, pass ? 2.2 : 1.5, pass ? 2.2 : 1.5); } }
      ctx.globalAlpha = 0.12; ctx.fillStyle = '#ff6a1a'; for (let i = 0; i < N; i += 2) { if (sh[i][2]) ctx.fillRect(ps[i].x - 3, ps[i].y - 3, 8, 8); } ctx.globalAlpha = 1;
      if (live && !still) raf = requestAnimationFrame(frame); };
    const swap = setInterval(() => { if (!live || still) return; cur = (cur + 1) % shapes.length; setLabel(cur); for (const p of ps) { p.vx += (Math.random() - 0.5) * 26; p.vy += (Math.random() - 0.5) * 26; } }, 5600);
    const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); px = ((e.clientX - r.left) / r.width) * S; py = ((e.clientY - r.top) / r.height) * S; };
    const out = () => { px = py = -999; };
    const io = new IntersectionObserver(([e]) => { live = e.isIntersecting; cancelAnimationFrame(raf); if (live) raf = requestAnimationFrame(frame); }); io.observe(cv);
    cv.addEventListener('pointermove', move); cv.addEventListener('pointerleave', out); if (still) { for (let i = 0; i < N; i++) { ps[i].x = shapes[0][i][0]; ps[i].y = shapes[0][i][1]; } frame(); }
    return () => { live = false; cancelAnimationFrame(raf); clearInterval(swap); io.disconnect(); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerleave', out); };
  }, []);
  return <figure className="doe"><canvas ref={ref} role="img" aria-label="John Doe, drawn in particles" /><figcaption key={label}>{LABELS[label]}</figcaption></figure>;
}
