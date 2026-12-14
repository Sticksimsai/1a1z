import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { chain, explorer, sats, btc as fmtBtc, short } from '../api';
import { buildReveal, COMMIT_CONFIRMATIONS, DUST, hex } from '../rune/etch';
import type { Etching } from '../rune/runestone';
import { plates, usePlates, download, units, type Plate } from '../store';
import PlateArt from '../PlateArt';
import KeyCard from '../KeyCard';
import { toast } from '../fx';
import { etchy, type EtchyRune } from '../etchy';
import { wallApi } from '../api';

export const etchingOf = (p: Plate): Etching => ({
  rune: BigInt(p.rune), spacers: p.spacers, symbol: p.symbol || undefined, divisibility: p.divisibility, premine: units(p.premine, p.divisibility), turbo: p.turbo || undefined,
  terms: p.mint ? { amount: units(p.mint.amount, p.divisibility), cap: BigInt(p.mint.cap), heightStart: p.mint.heightStart, heightEnd: p.mint.heightEnd } : undefined,
});
function Copy({ text, label }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="copy" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); toast('Copied'); setTimeout(() => setOk(false), 1400); }).catch(() => {})}>{ok ? 'Copied' : label || 'Copy'}</button>;
}
const QR = ({ text }: { text: string }) => { const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }, [text]); return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />; };

function OnEtchy({ name }: { name: string }) {
  const [r, setR] = useState<EtchyRune | null | undefined>(undefined), [asked, setAsked] = useState(false);
  useEffect(() => { let live = true; const load = () => etchy.rune(name).then((x) => { if (live) { setR(x); setAsked(true); } }); load(); const t = setInterval(load, 60000); return () => { live = false; clearInterval(t); }; }, [name]);
  return (
    <li className="now etchy-step"><em>→</em><div><b>Take it to Etchy</b>
      {r ? <><p>{name} is listed on Etchy{r.priceSats != null ? <> at <b>{r.priceSats} sats</b>{r.priceUsd != null ? ` ($${r.priceUsd})` : ''} each</> : ''}{r.marketCapUsd ? `, market cap $${Math.round(r.marketCapUsd).toLocaleString('en-GB')}` : ''}.</p>
          <div className="acts"><a className="btn primary" href={r.url || 'https://etchy.fun/runes'} target="_blank" rel="noreferrer">Open it on Etchy ↗</a></div></>
        : <><p>Etchy trades Runes on Solana in about a second, each token backed 1:1 by the rune on Bitcoin. Apply there with the name below and the wallet that holds the premine. Etchy reviews every application.</p>
          <div className="acts"><a className="btn primary" href={etchy.migrate} target="_blank" rel="noreferrer">Bring it to Etchy ↗</a><button className="btn" onClick={() => navigator.clipboard?.writeText(name).then(() => toast('Rune name copied'))}>Copy the name</button></div>
          <p className="hint">{!asked ? 'Checking Etchy…' : r === null ? 'Not listed on Etchy yet. This page checks every minute.' : 'Could not reach Etchy just now.'}</p></>}
    </div></li>
  );
}

export default function PlatePage() {
  const { id = '' } = useParams(), nav = useNavigate(); usePlates();
  const p = plates.get(id);
  const [conf, setConf] = useState(0), [busy, setBusy] = useState(false), [note, setNote] = useState(''), [saved, setSaved] = useState(false);
  const revealing = useRef(false);

  const reveal = async (plate: Plate) => {
    if (revealing.current || !plate.commit) return; revealing.current = true; setBusy(true); setNote('');
    try {
      const fee = BigInt(plate.commit.value) - DUST;
      if (fee < BigInt(plate.vsize)) throw new Error(`The address was sent ${sats(plate.commit.value)} sats, which is too little to pay for the etching. It needed ${sats(plate.commitSats)}.`);
      const taken = await chain.rune(plate.net, plate.name.replace(/•/g, '')).catch(() => ({ exists: null as boolean | null }));
      if (taken.exists === true) throw new Error(`${plate.name} was etched by someone else while this was waiting. Revealing now would burn the fee for nothing, so it has been stopped.`);
      const r = buildReveal({ secret: hex.decode(plate.secret), etching: etchingOf(plate), net: plate.net, commit: { txid: plate.commit.txid, vout: plate.commit.vout, value: BigInt(plate.commit.value) }, destination: plate.destination });
      plates.patch(plate.id, { revealHex: r.hex });
      const sent = await chain.broadcast(plate.net, r.hex);
      plates.patch(plate.id, { status: 'revealed', revealTxid: sent.txid || r.txid, error: undefined });
      if (plate.listed !== false) wallApi.add(plate.net, sent.txid || r.txid);
    } catch (e) { const m = (e as Error).message; setNote(m); plates.patch(plate.id, { error: m }); }
    finally { revealing.current = false; setBusy(false); }
  };

  useEffect(() => {
    if (!p) return; let stop = false;
    const tick = async () => {
      const cur = plates.get(id); if (!cur || stop) return;
      try {
        if (cur.status === 'awaiting' || cur.status === 'committed') {
          const { utxos } = await chain.utxos(cur.net, cur.commitAddress);
          const u = utxos.sort((a, b) => b.value - a.value)[0];
          if (u) { setConf(u.confirmations); plates.patch(cur.id, { status: 'committed', commit: { txid: u.txid, vout: u.vout, value: u.value, height: u.height } });
            if (u.confirmations >= COMMIT_CONFIRMATIONS - 1 && !cur.error) await reveal({ ...cur, commit: { txid: u.txid, vout: u.vout, value: u.value, height: u.height } }); }
        } else if (cur.status === 'revealed' && cur.revealTxid) {
          const s = await chain.tx(cur.net, cur.revealTxid); if (s.confirmed) { plates.patch(cur.id, { status: 'etched' }); if (cur.listed !== false) wallApi.add(cur.net, cur.revealTxid); }
        }
      } catch { /* try again on the next tick */ }
    };
    tick(); const t = setInterval(tick, 20_000); return () => { stop = true; clearInterval(t); };
  }, [id, p?.status]);

  if (!p) return <div className="wrap page"><header className="ph"><h1>No such plate</h1><p>It is not in this browser. Plates are stored on the device that made them. <Link to="/plates">See your plates</Link> or restore one from its backup file there.</p></header></div>;
  const step = p.status === 'awaiting' ? (p.backedUp ? 2 : 1) : p.status === 'committed' ? 3 : p.status === 'revealed' ? 4 : p.status === 'etched' ? 5 : 3;
  const uri = `bitcoin:${p.commitAddress}?amount=${fmtBtc(p.commitSats)}`;
  const uni = (window as unknown as { unisat?: { requestAccounts: () => Promise<string[]>; sendBitcoin: (a: string, s: number, o?: object) => Promise<string> } }).unisat;
  const payUni = async () => { try { setNote(''); await uni!.requestAccounts(); await uni!.sendBitcoin(p.commitAddress, Number(p.commitSats)); } catch (e) { setNote((e as Error).message || 'The wallet did not send it.'); } };
  const state = p.status === 'etched' ? 'printed' : p.status === 'revealed' ? 'in the press' : p.status === 'committed' ? `biting · ${Math.min(conf, 6)}/6` : 'ground laid';
  const Step = ({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) => (
    <li className={step === n ? 'now' : step > n ? 'done' : ''}><em>{step > n ? '✓' : `0${n}`}</em><div><b>{title}</b>{step === n && children}</div></li>);
  return (
    <div className="wrap page">
      <header className="ph"><span className="eyebrow">Plate · {p.net === 'mainnet' ? 'Bitcoin' : 'Signet'}</span><h1>{p.name}</h1>
        <p>{p.status === 'etched' ? 'Etched. It exists on Bitcoin now.' : 'Keep this page, or come back to it on this device. It picks up where it left off.'}</p></header>
      <div className="etch">
        <ol className="steps sheet">
          <Step n={1} title="Save the backup">
            <p>This plate's one-time key lives in this browser only. If the browser data is cleared before the rune is etched, whatever you paid is stuck. The backup file restores it.</p>
            <div className="acts"><button className="btn" onClick={() => { download(p); setSaved(true); toast('Backup saved to your downloads'); }}>Download backup</button>
              <button className="btn primary" disabled={!saved} onClick={() => plates.patch(p.id, { backedUp: true })}>I saved it</button></div>
          </Step>
          <Step n={2} title="Pay the plate">
            <p>Send <b>exactly</b> this amount to this address, in one payment, from any wallet or exchange.</p>
            <div className="pay">
              <QR text={uri} />
              <div className="payd">
                <div><span>Amount</span><b>{sats(p.commitSats)} sats</b><i>{fmtBtc(p.commitSats)} BTC</i><Copy text={fmtBtc(p.commitSats)} label="Copy BTC" /></div>
                <div><span>Address</span><code>{p.commitAddress}</code><Copy text={p.commitAddress} /></div>
              </div>
            </div>
            <div className="acts">{uni && <button className="btn" onClick={payUni}>Pay with UniSat</button>}<a className="btn" href={uri}>Open in a wallet app</a></div>
            <p className="hint">Paying from your own wallet links that wallet to this payment on-chain. Paying straight from an exchange withdrawal does not. Either way, the wallet that pays is not written on the rune.</p>
            <p className="hint">Waiting for the payment to show up. This page checks every 20 seconds.</p>
          </Step>
          <Step n={3} title="Wait six blocks">
            <div className="blocks">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < conf ? 'on' : i === conf ? 'next' : ''} />)}<span>{Math.min(conf, 6)} of 6</span></div>
            <p>The payment is in. The protocol makes every etching wait six blocks, about an hour, so nobody can jump the queue on a name. You can close this page and come back.</p>
            {p.commit && <p className="hint">Payment: <a href={explorer.tx(p.net, p.commit.txid)} target="_blank" rel="noreferrer">{short(p.commit.txid, 8)}</a> · {sats(p.commit.value)} sats</p>}
            {p.error && <><p className="msg bad">{p.error}</p><div className="acts"><button className="btn" disabled={busy || conf < COMMIT_CONFIRMATIONS - 1} onClick={() => { plates.patch(p.id, { error: undefined }); reveal({ ...p, error: undefined }); }}>Try the reveal again</button></div></>}
            {!p.error && conf >= COMMIT_CONFIRMATIONS - 1 && <p className="hint">{busy ? 'Signing and sending the etching…' : 'Ready. Sending the etching.'}</p>}
          </Step>
          <Step n={4} title="The etching is sent">
            <p>The transaction that creates {p.name} is on its way to miners. It becomes final when it lands in a block.</p>
            {p.revealTxid && <p className="hint">Etching: <a href={explorer.tx(p.net, p.revealTxid)} target="_blank" rel="noreferrer">{short(p.revealTxid, 8)}</a></p>}
          </Step>
          <Step n={5} title="Etched">
            <p>{p.name} exists. The premine is at <a href={explorer.address(p.net, p.destination)} target="_blank" rel="noreferrer">{short(p.destination, 8)}</a>.</p>
            <div className="acts"><a className="btn primary" href={explorer.rune(p.net, p.name.replace(/•/g, ''))} target="_blank" rel="noreferrer">See it on ordinals.com</a>{p.revealTxid && <a className="btn" href={explorer.tx(p.net, p.revealTxid)} target="_blank" rel="noreferrer">The transaction</a>}</div>
          </Step>
          {p.status === 'etched' && p.net === 'mainnet' && <OnEtchy name={p.name} />}
          {note && !p.error && <p className="msg bad">{note}</p>}
          <div className="foot"><button className="link" onClick={() => { download(p); toast('Backup saved to your downloads'); }}>Download backup</button>
            {p.status === 'awaiting' && <button className="link danger" onClick={() => { if (confirm('Discard this plate? Only do this if you have not paid it.')) { plates.remove(p.id); nav('/plates'); } }}>Discard</button>}</div>
        </ol>
        <aside className="proof"><PlateArt name={p.name} symbol={p.symbol} state={state} note={`${p.premine || '0'} premine${p.mint ? ` · ${p.mint.cap} mints of ${p.mint.amount}` : ''}`} animate={p.status !== 'awaiting'} />
          <KeyCard address={p.commitAddress} no={Math.max(1, plates.all().length - plates.all().findIndex((x) => x.id === p.id))} state={p.status === 'etched' ? 'retired' : p.status === 'revealed' ? 'signed' : p.status === 'committed' ? 'funded' : 'unused'} signs={p.name} />
          <dl className="spec">
            <dt>Decimals</dt><dd>{p.divisibility}</dd><dt>Premine to</dt><dd>{short(p.destination, 8)}</dd><dt>Fee rate</dt><dd>{p.feeRate} sat/vB</dd><dt>Made</dt><dd>{new Date(p.createdAt).toLocaleString()}</dd>
          </dl></aside>
      </div>
    </div>
  );
}
