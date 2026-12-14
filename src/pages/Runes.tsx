import { useEffect, useState } from 'react';
import { chain, explorer, big, type RuneRow } from '../api';
import type { Net } from '../rune/etch';

export default function Runes() {
  const [net, setNet] = useState<Net>('mainnet'), [rows, setRows] = useState<RuneRow[] | null>(null);
  useEffect(() => { setRows(null); chain.runes(net).then((r) => setRows(r.runes)).catch(() => setRows([])); }, [net]);
  return (
    <div className="wrap page">
      <header className="ph"><span className="eyebrow">Fresh off the press</span><h1>Latest runes</h1><p>The most recent runes etched on Bitcoin, by anyone, read from a public indexer. Names that are a long run of A's were etched without choosing a name.</p></header>
      <div className="seg" style={{ maxWidth: 360, marginBottom: 18 }}>{(['mainnet', 'signet'] as const).map((n) => <button key={n} className={net === n ? 'on' : ''} onClick={() => setNet(n)}>{n === 'mainnet' ? 'Bitcoin' : 'Signet'}</button>)}</div>
      {rows === null && <p className="hint">Reading the chain…</p>}
      {rows && !rows.length && <div className="sheet empty"><p>The indexers did not answer just now. Try again in a minute.</p></div>}
      {rows && !!rows.length && <div className="rtable"><div className="rhead"><span>Rune</span><span>N°</span><span>Block</span><span>Premine</span><span>Mint</span></div>
        {rows.map((r) => <a key={r.id} className="rrow" href={explorer.rune(net, r.name.replace(/•/g, ''))} target="_blank" rel="noreferrer">
          <b>{r.symbol ? <i>{r.symbol}</i> : null}{r.name}</b><span>{r.number ?? '—'}</span><span>{r.block ?? '—'}</span><span>{big(r.premine, r.divisibility)}</span><span>{r.cap ? `${big(r.cap)} × ${big(r.amount, r.divisibility)}` : 'closed'}</span></a>)}</div>}
    </div>
  );
}
