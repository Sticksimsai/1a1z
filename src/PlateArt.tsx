import { useId } from 'react';

/** The plate: the rune's name cut into a black ground, copper showing through the lines. */
export default function PlateArt({ name, symbol, note, state = 'draft', animate = true, cycle }: { name: string; symbol?: string; note?: string; state?: string; animate?: boolean; cycle?: number }) {
  const id = useId().replace(/:/g, ''), words = (name || 'YOUR•RUNE').split('•');
  const longest = Math.max(...words.map((w) => w.length), 4), size = Math.min(84, Math.max(26, 540 / longest)), lh = size * 1.02;
  const h = Math.max(300, words.length * lh + 150), top = (h - words.length * lh) / 2 + size * 0.36;
  return (
    <svg key={cycle} className={`plate ${animate ? 'cut' : ''}`} viewBox={`0 0 720 ${h}`} role="img" aria-label={`Plate for ${name || 'a rune'}`}>
      <defs>
        <pattern id={`h${id}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><line x1="0" y1="0" x2="0" y2="5" stroke="#c8794a" strokeWidth="1.1" /></pattern>
        <pattern id={`g${id}`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(-52)"><line x1="0" y1="0" x2="0" y2="3" stroke="#e9a06f" strokeWidth=".35" opacity=".5" /></pattern>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1c1814" /><stop offset=".5" stopColor="#0e0c0b" /><stop offset="1" stopColor="#171310" /></linearGradient>
        <linearGradient id={`t${id}`} x1="0" x2="1"><stop offset="0" stopColor="#ff6a1a" stopOpacity="0" /><stop offset="1" stopColor="#ff8a3c" stopOpacity=".55" /></linearGradient>
        <clipPath id={`c${id}`}><rect className="plate-wipe" x="0" y="0" width="720" height={h} /></clipPath>
      </defs>
      <rect x="1" y="1" width="718" height={h - 2} fill={`url(#b${id})`} stroke="#2a231d" />
      <rect x="18" y="18" width="684" height={h - 36} fill="none" stroke="#3a2f26" strokeWidth="1" />
      <rect x="22" y="22" width="676" height={h - 44} fill="none" stroke="#120f0d" strokeWidth="2" />
      {[[34, 34], [686, 34], [34, h - 34], [686, h - 34]].map(([x, y], i) => <g key={i} stroke="#6b4a33" strokeWidth=".8"><line x1={x - 7} y1={y} x2={x + 7} y2={y} /><line x1={x} y1={y - 7} x2={x} y2={y + 7} /></g>)}
      <g clipPath={`url(#c${id})`}>
        {words.map((w, i) => (
          <g key={i}>
            <text x="360" y={top + i * lh} textAnchor="middle" fontSize={size} className="plate-word" fill={`url(#h${id})`} stroke="#e9a06f" strokeWidth=".9">{w}</text>
            <text x="360" y={top + i * lh} textAnchor="middle" fontSize={size} className="plate-word" fill={`url(#g${id})`} stroke="none">{w}</text>
            <text x="360" y={top + i * lh} textAnchor="middle" fontSize={size} className="plate-word plate-heat" fill="#ff8a3c" stroke="#ffd9a0" strokeWidth="1.4">{w}</text>
          </g>
        ))}
      </g>
      <g className="plate-scratch" stroke="#8b5a3c" strokeWidth=".5" fill="none">{[0.18, 0.31, 0.47, 0.62, 0.78].map((f, i) => <path key={i} d={`M${60 + i * 37} ${h * f} q ${180 + i * 30} ${i % 2 ? -14 : 12} ${420 + i * 22} ${i % 2 ? 6 : -8}`} style={{ animationDelay: `${0.5 + i * 0.35}s` }} />)}</g>
      <g className="plate-burin"><rect x="-26" y="26" width="26" height={h - 52} fill={`url(#t${id})`} /><line x1="0" y1="26" x2="0" y2={h - 26} stroke="#ffe2b0" strokeWidth="1.6" /></g>
      <text x="40" y={h - 44} className="plate-note" fill="#8b6a52">{note || 'John Doe · unsigned proof'}</text>
      <text x="680" y={h - 44} textAnchor="end" className="plate-note" fill="#8b6a52">{symbol ? `${symbol}  ·  ` : ''}{state}</text>
    </svg>
  );
}
