import { useState } from 'react';
import { Churn, Tilt } from './fx';

const VALID: Record<string, string> = { unused: 'ONE USE', funded: 'FUNDED', signed: 'SIGNED', retired: 'USED' };

/** The one-time key as a bank card: chip, number, cardholder John Doe. Click to turn it over. */
export default function KeyCard({ address, no = 1, state = 'unused', signs = 'one etching' }: { address?: string; no?: number; state?: string; signs?: string; sample?: boolean }) {
  const [back, setBack] = useState(false);
  const flip = () => setBack((b) => !b);
  const groups = address ? [address.slice(0, 4), address.slice(4, 8), '••••', address.slice(-4)] : null;
  return (
    <Tilt className={`kc dc ${back ? 'back' : ''} s-${state}`} max={10}>
      <div className="dc-in" role="button" tabIndex={0} aria-label={back ? 'Card back. Press to turn over.' : 'John Doe key card. Press to turn over.'} onClick={flip} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } }}>
        <div className="dc-f dc-front">
          <i className="dc-holo" /><i className="dc-sheen" />
          <div className="dc-top"><b>John Doe</b><span>one-time key</span>
            <svg className="dc-nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8.5a6 6 0 0 1 0 7M9.5 6a10 10 0 0 1 0 12M13 3.5a14 14 0 0 1 0 17" /></svg></div>
          <svg className="dc-chip" viewBox="0 0 50 38" aria-hidden="true"><rect x=".5" y=".5" width="49" height="37" rx="6" /><path d="M0 13h17M0 25h17M33 13h17M33 25h17M17 0v38M33 0v38M17 19h16" /></svg>
          <div className="dc-num">{groups ? groups.map((g, i) => <span key={i}>{g}</span>) : <><span>1A1z</span><span>••••</span><span>••••</span><span><Churn n={4} /></span></>}</div>
          <div className="dc-row">
            <div><em>Cardholder</em><b>JOHN DOE</b></div>
            <div><em>Valid</em><b>{VALID[state] || state.toUpperCase()}</b></div>
            <div className="dc-mark" aria-hidden="true"><i /><i>₿</i></div>
          </div>
        </div>
        <div className="dc-f dc-back">
          <i className="dc-stripe" />
          <div className="dc-sign"><span>John Doe</span><b>N° {String(no).padStart(4, '0')}</b></div>
          <dl><dt>Signs</dt><dd>{signs}</dd><dt>History</dt><dd>none</dd><dt>Status</dt><dd>{state}</dd><dt>Address</dt><dd>{address ? `${address.slice(0, 8)}…${address.slice(-6)}` : 'made at etching'}</dd></dl>
          <p>A key, not a bank card. It signs one etching and is never used again.</p>
        </div>
      </div>
    </Tilt>
  );
}
