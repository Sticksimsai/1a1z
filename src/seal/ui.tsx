import { useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { toast } from '../fx';
import { explorer, short } from '../api';
import type { Net } from '../../shared/seal.js';
import type { EdgeState } from './api';

export function Copy({ text, label = 'Copy', done = 'Copied' }: { text: string; label?: string; done?: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="copy" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); toast(done); setTimeout(() => setOk(false), 1400); }).catch(() => toast('Could not copy. Select it and copy by hand.', 'bad'))}>{ok ? done : label}</button>;
}
export const QR = ({ text }: { text: string }) => { const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }, [text]); return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />; };
export const when = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export function save(name: string, data: unknown) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** The mark at each end of a conversation: a cut diamond. `open` points down into the conversation, `close` points back up at it. */
export function Mark({ edge, lit }: { edge: 'open' | 'close'; lit: boolean }) {
  return <svg className={`mark ${lit ? 'lit' : ''}`} viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><path d="M14 2 26 14 14 26 2 14Z" /><path className="cut" d={edge === 'open' ? 'M14 7v14M9 16l5 5 5-5' : 'M14 21V7M9 12l5-5 5 5'} /></svg>;
}

/** Where one seal stands on Bitcoin, in words. */
export function edgeStatus(e: EdgeState | undefined, batchOn: boolean): { lit: boolean; lines: { text: string; txid?: string; block?: number | null }[] } {
  const lines: { text: string; txid?: string; block?: number | null }[] = []; let lit = false;
  if (e?.own) { lit ||= e.own.status === 'confirmed'; lines.push({ text: e.own.status === 'confirmed' ? 'Own transaction, in block' : 'Own transaction, waiting for a block', txid: e.own.txid, block: e.own.height }); }
  const b = e?.batch;
  if (b?.status === 'confirmed') { lit = true; lines.push({ text: 'Batched, in block', txid: b.txid, block: b.height }); }
  else if (b?.status === 'sent') lines.push({ text: 'Batched, waiting for a block', txid: b.txid });
  else if (b?.status === 'queued') lines.push({ text: batchOn ? 'Waiting for the next batch' : 'Recorded here. Batching to Bitcoin is not switched on yet' });
  return { lit, lines };
}
export function EdgeLines({ e, net, batchOn }: { e: EdgeState | undefined; net: Net; batchOn: boolean }) {
  const s = edgeStatus(e, batchOn);
  return <>{s.lines.map((l, i) => <span key={i}>{l.text}{l.block ? ` ${l.block.toLocaleString('en-GB')}` : ''}{l.txid && <> · <a href={explorer.tx(net, l.txid)} target="_blank" rel="noreferrer">{short(l.txid, 6)}</a></>}</span>)}</>;
}
