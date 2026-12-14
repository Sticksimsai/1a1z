import { Churn, Tilt } from './fx';

/** The one-time key, drawn as an identity card with nothing on it: no face, no name, no history. */
export default function KeyCard({ address, no = 1, state = 'unused', signs = 'one etching', sample = false }: { address?: string; no?: number; state?: string; signs?: string; sample?: boolean }) {
  const a = address || 'bc1p0000000000000000000000000000000000000000000000000000000000';
  const bars = Array.from(a.slice(-36)).map((ch) => 1 + (ch.charCodeAt(0) % 4));
  const cells = Array.from({ length: 21 }, (_, i) => 0.25 + ((a.charCodeAt(8 + (i % 40)) * (i + 3)) % 60) / 100);
  return (
    <Tilt className="kc">
      <div className="kc-sheen" />
      <div className="kc-top"><span>1A1z · one-time key</span><span>N° {String(no).padStart(4, '0')}</span></div>
      <div className="kc-body">
        <div className="kc-mug">
          <svg viewBox="0 0 96 116" aria-hidden="true">
            <rect width="96" height="116" fill="#080706" />
            <circle cx="48" cy="44" r="21" fill="#3b2a1f" /><path d="M10 116c2-26 18-38 38-38s36 12 38 38z" fill="#3b2a1f" />
            <g>{cells.map((o, i) => <rect key={i} x={20 + (i % 7) * 8} y={32 + Math.floor(i / 7) * 8} width="8" height="8" fill="#c8794a" opacity={o} />)}</g>
          </svg>
          <i className="kc-scan" /><em>No subject</em>
        </div>
        <dl>
          <dt>Holder</dt><dd>{sample ? <Churn n={9} /> : <span className="red" />}</dd>
          <dt>Address</dt><dd>{address ? `${address.slice(0, 6)}…${address.slice(-5)}` : <Churn n={11} />}</dd>
          <dt>History</dt><dd className="hl">none</dd>
          <dt>Signs</dt><dd>{signs}</dd>
          <dt>Status</dt><dd className="hl">{state}</dd>
        </dl>
      </div>
      <div className="kc-foot"><span className="kc-bars">{bars.map((w, i) => <i key={i} style={{ width: w }} />)}</span><span className="kc-mrz">{a.slice(0, 18).toUpperCase()}&lt;&lt;1A1Z&lt;&lt;</span></div>
    </Tilt>
  );
}
