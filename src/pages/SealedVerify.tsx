import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { explorer, short } from '../api';
import { sealApi, type TxView } from '../seal/api';
import { readTranscript, checkTranscript, type Transcript, type Report, type Claim } from '../seal/transcript';
import { Mark, clock, when } from '../seal/ui';
import { useSealConfig } from './Sealed';

type Found = { claim: Claim; tx: TxView | null; ok: boolean; why: string };
const EDGE = { open: 'Opening seal', close: 'Closing seal' }, MODE = { batch: 'batched', own: 'own transaction' };

/** Compares what the file claims with what the chain says. */
async function lookUp(claims: Claim[]): Promise<Found[]> {
  const out: Found[] = [];
  for (const claim of claims) {
    let tx: TxView | null = null; try { tx = await sealApi.tx(claim.txid); } catch { /* shown as unreachable */ }
    const hit = !!tx?.seen && tx.marker?.kind === claim.kind && tx.marker.commit === claim.commit;
    out.push({ claim, tx, ok: hit && !!tx?.confirmed, why: !tx ? 'Could not reach the chain to check.' : !tx.seen ? 'Bitcoin has no such transaction.' : !hit ? 'That transaction exists but does not carry this seal.' : !tx.confirmed ? 'Found, not in a block yet.' : '' });
  }
  // an individual closing seal must spend the individual opening seal
  const o = out.find((f) => f.claim.edge === 'open' && f.claim.mode === 'own'), c = out.find((f) => f.claim.edge === 'close' && f.claim.mode === 'own');
  if (c?.ok && !(o && c.tx?.spends?.[0] === `${o.claim.txid}:1`)) { c.ok = false; c.why = 'It does not spend the opening seal it should be paired with.'; }
  return out;
}

export default function SealedVerify() {
  const cfg = useSealConfig(), input = useRef<HTMLInputElement>(null);
  const [t, setT] = useState<Transcript | null>(null), [rep, setRep] = useState<Report | null>(null), [found, setFound] = useState<Found[] | null>(null), [err, setErr] = useState(''), [name, setName] = useState(''), [over, setOver] = useState(false);
  const load = async (f?: File | null) => { if (!f) return; setErr(''); setT(null); setRep(null); setFound(null); setName(f.name);
    try { if (f.size > 12_000_000) throw new Error('That file is too large to be a transcript.'); const tr = readTranscript(await f.text()); setT(tr); setRep(await checkTranscript(tr)); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { if (!rep || !t || !cfg) return; if (!rep.claims.length || cfg.net !== t.net) return setFound([]); let live = true; lookUp(rep.claims).then((f) => live && setFound(f)); return () => { live = false; }; }, [rep, cfg?.net]);
  const chainBad = !!found?.some((f) => !f.ok && f.tx?.seen !== undefined && !/not in a block|reach/.test(f.why));
  const verdict = !rep ? null : !rep.ok || chainBad ? 'bad' : rep.sealedBy && found?.some((f) => f.ok && f.claim.edge === 'close') ? 'good' : 'part';
  return (
    <div className="wrap page">
      <header className="ph"><span className="eyebrow">Sealed conversations</span><h1>Check a transcript</h1>
        <p>Drop in a transcript file. It is checked on this device: every signature, the order of the messages, the closing seal, and that the marks it names are really on Bitcoin. Nothing about the file is uploaded.</p></header>
      <div className={`sheet drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files?.[0]); }}>
        <p>{name ? <>Checked <b>{name}</b>.</> : 'Drop a transcript here, or'}</p>
        <button className="btn" onClick={() => input.current?.click()}>{name ? 'Check another file' : 'Choose a file'}</button>
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {err && <p className="msg bad">{err}</p>}
      {rep && t && <div className="etch chat verify">
        <div className="sheet">
          <div className={`verdict ${verdict}`}><Mark edge="close" lit={verdict === 'good'} />
            <div><b>{verdict === 'bad' ? 'This transcript does not hold up' : verdict === 'good' ? 'Genuine, sealed and anchored on Bitcoin' : !rep.sealedBy ? 'Genuine so far, but not sealed' : 'Genuine and sealed. Not confirmed on Bitcoin yet'}</b>
              <span>{verdict === 'bad' ? 'At least one check failed. See below.' : verdict === 'good' ? 'Nothing has been added, removed or changed since it was sealed.' : !rep.sealedBy ? 'The messages are authentic, but the conversation was still open when this was saved.' : 'Every check that can be made from the file passes.'}</span></div></div>
          <ul className="checks">{rep.checks.map((c, i) => <li key={i} className={c.state}><i aria-hidden="true">{c.state === 'ok' ? '✓' : c.state === 'bad' ? '✕' : '·'}</i><span>{c.text}</span></li>)}
            {cfg && cfg.net !== t.net && rep.claims.length > 0 && <li className="note"><i aria-hidden="true">·</i><span>This transcript is from {t.net === 'mainnet' ? 'Bitcoin' : 'Signet'}, and this site is on {cfg.net === 'mainnet' ? 'Bitcoin' : 'Signet'}, so the chain lookups were skipped. The transactions are listed on the right to check by hand.</span></li>}
            {found === null && rep.claims.length > 0 && <li className="note"><i aria-hidden="true">·</i><span>Looking the transactions up on Bitcoin…</span></li>}
            {found?.map((f, i) => <li key={`f${i}`} className={f.ok ? 'ok' : /not in a block|reach/.test(f.why) ? 'note' : 'bad'}><i aria-hidden="true">{f.ok ? '✓' : /not in a block|reach/.test(f.why) ? '·' : '✕'}</i>
              <span>{EDGE[f.claim.edge]}, {MODE[f.claim.mode]}: {f.ok ? <>on Bitcoin in block {f.tx?.height?.toLocaleString('en-GB')}{f.tx?.time ? `, ${when(f.tx.time * 1000)}` : ''}{f.claim.mode === 'batch' ? '. Existed no later than that.' : f.tx?.marker?.mint ? `. Mints rune ${f.tx.marker.mint}.` : f.claim.edge === 'close' ? '. Spends the opening seal.' : '.'}</> : f.why} <a href={explorer.tx(t.net, f.claim.txid)} target="_blank" rel="noreferrer">{short(f.claim.txid, 6)}</a></span></li>)}</ul>
          {rep.texts && <><div className="sealbar"><Mark edge="open" lit={!!found?.some((f) => f.ok && f.claim.edge === 'open')} /><b>Opened</b></div>
            <div className="lines">{t.msgs.map((m, i) => <div key={i} className={`line ${m.from === 0 ? 'mine' : ''} ${i > 0 && t.msgs[i - 1].from === m.from ? 'same' : ''}`}><p>{rep.texts![i]}</p><time>{m.from === 0 ? 'Opener' : 'Joiner'} · {clock(m.ts)}</time></div>)}</div>
            {t.close && <div className="sealbar end"><Mark edge="close" lit={!!found?.some((f) => f.ok && f.claim.edge === 'close')} /><b>Sealed</b><span>{when(t.close.at)}</span></div>}</>}
        </div>
        <aside className="proof">
          <dl className="spec"><dt>Session</dt><dd className="fp">{rep.fingerprint}</dd><dt>Messages</dt><dd>{rep.count}</dd><dt>Sealed by</dt><dd>{rep.sealedBy === 'both' ? 'Both' : rep.sealedBy === 'a' ? 'Opener only' : rep.sealedBy === 'b' ? 'Joiner only' : 'Nobody yet'}</dd><dt>Readable</dt><dd>{rep.texts ? 'Yes, keys included' : 'No'}</dd><dt>Network</dt><dd>{t.net === 'mainnet' ? 'Bitcoin' : 'Signet'}</dd></dl>
          <p className="hint">Message times are each sender's own clock, signed by them. The block times come from Bitcoin. The session code is the one both people saw in their conversation.</p>
          <p className="hint">You are trusting the code this page runs. To check without John Doe at all, the format and the checks are in the project's source.</p>
        </aside>
      </div>}
      <p className="hint2"><Link to="/sealed">Back to sealed conversations</Link></p>
    </div>
  );
}
