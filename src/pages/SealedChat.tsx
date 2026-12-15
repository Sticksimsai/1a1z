import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as S from '../../shared/seal.js';
import { Modal, toast } from '../fx';
import { explorer, sats, short } from '../api';
import { sealApi, type Config } from '../seal/api';
import { seals, useSeals, type Seal } from '../seal/store';
import { Conversation, awaitJoin, inviteOf, planOwn } from '../seal/session';
import { Copy, QR, Mark, EdgeLines, edgeStatus, clock, when, save } from '../seal/ui';
import { useSealConfig } from './Sealed';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The opener's view until the other person arrives: the link, and a watch on the lobby. */
function Waiting({ seal }: { seal: Seal }) {
  const [err, setErr] = useState(''), link = `${location.origin}/sealed/join#${inviteOf(seal)}`;
  useEffect(() => { const ac = new AbortController(); let live = true;
    (async () => { while (live) { try { if (await awaitJoin(seal, ac.signal)) { toast('They joined. The conversation is open'); return; } } catch (e) { if (!live) return; if (/invite link|malformed/.test((e as Error).message)) return setErr((e as Error).message); await sleep(4000); } } })();
    return () => { live = false; ac.abort(); }; }, [seal.id]);
  return (
    <div className="sheet invite">
      <div className="sealbar"><Mark edge="open" lit={false} /><b>Not open yet</b><span>waiting for the other person</span></div>
      {err ? <p className="msg bad">{err}</p> : <>
        <p>Send this link to <b>one person</b>, somewhere private. It works once. Whoever opens it first is who you will be talking to.</p>
        <div className="pay"><QR text={link} /><div className="payd"><div><span>Invite link</span><code>{link}</code><Copy text={link} label="Copy link" done="Link copied" /></div></div></div>
        <p className="hint">The part after the # holds a secret that never reaches John Doe's server. It is what stops anyone, including the server, from sitting between you. Do not post it anywhere public.</p>
        <p className="hint waitdots">Waiting for them to join<i>.</i><i>.</i><i>.</i> You can leave this page and come back on this device.</p></>}
    </div>
  );
}

/** The optional pair of on-chain transactions, paid from a one-time address whose key lives in this browser. */
function OwnSeal({ conv, seal, cfg }: { conv: Conversation; seal: Seal; cfg: Config }) {
  const mint = cfg.rune ? S.parseRuneId(cfg.rune.id) : null, own = conv.anchors.open.own, burnt = conv.anchors.close.own, f = seal.fund;
  const [rate, setRate] = useState<number | null>(null), [short_, setShort] = useState<bigint | null>(null), [err, setErr] = useState(''), busy = useRef(false);
  useEffect(() => { if (!f && !own && !conv.sealed) sealApi.feeRate(cfg.net).then(setRate).catch(() => setRate(2)); }, [!!f, !!own, conv.sealed]);
  const cost = useMemo(() => (rate ? S.sealCost(rate, mint) : null), [rate, cfg.rune?.id]);
  const address = conv.fundAddress(cfg.net);
  // watch the address until it holds enough, then send the opening seal
  useEffect(() => { if (!f || own || conv.sealed) return; let live = true;
    const look = async () => { if (busy.current) return; busy.current = true;
      try { const coins = await sealApi.coins(cfg.net, address); if (!live) return; const r = await conv.openOwn(cfg.net, mint, coins); if ('short' in r) setShort(r.short); else { setShort(null); setErr(''); toast('Opening seal sent to Bitcoin'); } }
      catch (e) { if (live) setErr((e as Error).message); } finally { busy.current = false; } };
    look(); const t = setInterval(look, 15_000); return () => { live = false; clearInterval(t); }; }, [!!f, !!own, conv.sealed, address]);
  // once the conversation is sealed, spend the opening seal
  const mineToBurn = !!own && f?.openTxid === own.txid && conv.sealed && !burnt;
  const burn = async () => { if (busy.current) return; busy.current = true; setErr(''); try { await conv.burnOwn(cfg.net); toast('Closing seal sent to Bitcoin'); } catch (e) { setErr((e as Error).message); } finally { busy.current = false; } };
  useEffect(() => { if (mineToBurn) burn(); }, [mineToBurn]);

  const unit = cfg.rune ? `one unit of ${cfg.rune.name || `rune ${cfg.rune.id}`}` : null;
  if (own) return (
    <div className="own"><b>Your own pair of transactions</b>
      <dl className="spec"><dt>Opening</dt><dd><a href={explorer.tx(cfg.net, own.txid)} target="_blank" rel="noreferrer">{short(own.txid, 6)}</a> · {own.status === 'confirmed' ? `block ${own.height?.toLocaleString('en-GB')}` : 'waiting for a block'}{own.mint ? ` · mints ${own.mint}` : ''}</dd>
        <dt>Closing</dt><dd>{burnt ? <><a href={explorer.tx(cfg.net, burnt.txid)} target="_blank" rel="noreferrer">{short(burnt.txid, 6)}</a> · {burnt.status === 'confirmed' ? `block ${burnt.height?.toLocaleString('en-GB')}` : 'waiting for a block'}</> : conv.sealed ? (f?.openTxid === own.txid ? 'Sending…' : 'Only the browser that made the opening seal can send this') : 'Sent when the conversation is sealed'}</dd></dl>
      {err && <><p className="msg bad">{err}</p>{mineToBurn && <button className="btn" onClick={burn}>Try the closing seal again</button>}</>}
    </div>);
  if (conv.sealed) return null;
  if (!f) return (
    <div className="own"><b>Your own pair of transactions</b>
      <p>Optional. Gives this conversation its own opening transaction{unit ? `, which mints ${unit},` : ''} and a closing one that spends it{unit ? ' and burns the unit' : ''}. Each end gets its own block and time.</p>
      {cost && <p className="hint">About <b>{sats(cost.total)} sats</b> at {rate} sat/vB: {sats(cost.openFee)} for the opening fee and {sats(cost.budget)} set aside for the closing one. It also shows publicly that a conversation took place.</p>}
      <button className="btn" disabled={!rate} onClick={() => { planOwn(seal, rate!, mint); }}>Set it up</button>
    </div>);
  const uri = `bitcoin:${address}?amount=${(Number(f.total) / 1e8).toFixed(8)}`;
  return (
    <div className="own"><b>Pay for the pair</b>
      <p>Send <b>{sats(f.total)} sats</b> to this one-time address. The opening seal goes out by itself as soon as the payment shows up. The rest stays in it until the conversation is sealed, then pays for the closing one.</p>
      <div className="pay small"><QR text={uri} /><div className="payd"><div><span>Amount</span><b>{sats(f.total)} sats</b></div><div><span>Address</span><code>{address}</code><Copy text={address} /></div></div></div>
      {short_ !== null && short_ < BigInt(f.total) && <p className="msg bad">Received some, but it is {sats(short_)} sats short.</p>}
      {err && <p className="msg bad">{err}</p>}
      <p className="hint">Checks every 15 seconds. The key for this address is part of this conversation's keys: back them up before paying if the amount matters to you. Whoever pays is visible on-chain as the payer.</p>
      <button className="link" onClick={() => seals.patch(seal.id, { fund: undefined })}>Cancel</button>
    </div>);
}

function Thread({ seal, cfg }: { seal: Seal; cfg: Config }) {
  const [, force] = useReducer((x: number) => x + 1, 0), nav = useNavigate();
  const made = useMemo(() => { try { return { conv: new Conversation(seal), err: '' }; } catch (e) { return { conv: null, err: (e as Error).message }; } }, [seal.id, seal.sid]);
  const conv = made.conv;
  const [text, setText] = useState(''), [sending, setSending] = useState(false), [note, setNote] = useState(''), [ask, setAsk] = useState(false), [sealing, setSealing] = useState(false), [offline, setOffline] = useState(false);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!conv) return; conv.onChange = force; const ac = new AbortController(); let live = true;
    (async () => { let first = true; while (live && !conv.broken) { try { await conv.pull(!first, ac.signal); first = false; setOffline(false); await sleep(250); } catch { if (!live) return; setOffline(true); await sleep(3500); } } })();
    return () => { live = false; ac.abort(); conv.onChange = () => {}; }; }, [conv]);
  const n = conv?.lines.length ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: n > 1 ? 'smooth' : 'auto' }); }, [n, conv?.sealed]);
  if (!conv) return <div className="sheet"><p className="msg bad">{made.err}</p></div>;

  const send = async () => { const t = text.trim(); if (!t || sending) return; setSending(true); setNote('');
    try { await conv.send(t); setText(''); box.current?.focus(); } catch (e) { setNote((e as Error).message); } finally { setSending(false); } };
  const sealIt = async () => { setSealing(true); setNote(''); try { await conv.sealNow(); setAsk(false); toast(conv.theirSig ? 'Countersigned. Sealed by both of you' : 'Sealed'); } catch (e) { setNote((e as Error).message); setAsk(false); } finally { setSealing(false); } };
  const open = edgeStatus(conv.anchors.open, cfg.batch.on), close = edgeStatus(conv.anchors.close, cfg.batch.on);
  const needMine = conv.sealed && !conv.mySig, file = `johndoe-sealed-${conv.fingerprint.replace(/ /g, '')}`;
  return (
    <div className="etch chat">
      <div className="sheet thread">
        <div className="sealbar"><Mark edge="open" lit={open.lit} /><b>Opened</b><span>{conv.startedAt ? when(conv.startedAt) : '…'}</span><span className="grow"><EdgeLines e={conv.anchors.open} net={cfg.net} batchOn={cfg.batch.on} /></span></div>
        <div className="lines" role="log" aria-live="polite" aria-label="Messages">
          {conv.dropped && <p className="hint">This conversation is older than {cfg.keepDays} days, so the server has let go of its encrypted messages. The seals and their proofs are still here. The transcript you downloaded is the record.</p>}
          {!conv.lines.length && !conv.dropped && !conv.sealed && <p className="hint center">Open. Say something. Only the two of you can read it.</p>}
          {conv.lines.map((l, k) => <div key={l.i} className={`line ${l.mine ? 'mine' : ''} ${k > 0 && conv.lines[k - 1].from === l.from ? 'same' : ''}`}><p>{l.text}</p><time dateTime={new Date(l.ts).toISOString()}>{clock(l.ts)}</time></div>)}
          <div ref={end} />
        </div>
        {conv.broken && <p className="msg bad"><b>Stopped.</b> {conv.broken} Nothing more will be sent or shown from this conversation in this browser.</p>}
        {conv.sealed ? (
          <div className="sealbar end"><Mark edge="close" lit={close.lit} /><b>Sealed</b><span>{when(conv.close!.at)} · {conv.close!.count} message{conv.close!.count === 1 ? '' : 's'} · {conv.mySig && conv.theirSig ? 'signed by both' : conv.mySig ? 'signed by you' : 'signed by them'}</span><span className="grow"><EdgeLines e={conv.anchors.close} net={cfg.net} batchOn={cfg.batch.on} /></span></div>
        ) : !conv.broken && (
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea ref={box} value={text} rows={1} maxLength={4000} placeholder="Write a message" aria-label="Message" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            <button className="btn primary" disabled={sending || !text.trim()}>{sending ? 'Sending…' : 'Send'}</button>
          </form>)}
        {needMine && !conv.broken && <div className="counter"><p>They sealed this conversation at <b>{conv.close!.count} message{conv.close!.count === 1 ? '' : 's'}</b>. This browser has checked that it holds the same {conv.close!.count}. Add your signature to confirm it.</p><button className="btn primary" disabled={sealing} onClick={sealIt}>{sealing ? 'Signing…' : 'Countersign'}</button></div>}
        {note && <p className="msg bad">{note}</p>}
        {offline && <p className="hint">Connection lost. Trying again…</p>}
        {!conv.sealed && !conv.broken && <div className="foot"><span className="hint">Enter sends. Shift+Enter for a new line.</span><button className="link" onClick={() => setAsk(true)}>Seal and close</button></div>}
      </div>

      <aside className="proof">
        <dl className="spec"><dt>Session</dt><dd className="fp">{conv.fingerprint}</dd><dt>You</dt><dd>{conv.me === 0 ? 'Opened it' : 'Joined'}</dd><dt>Messages</dt><dd>{conv.count}</dd><dt>Network</dt><dd>{cfg.net === 'mainnet' ? 'Bitcoin' : 'Signet'}</dd></dl>
        <p className="hint">Read the session code to each other over a call. If it matches, you are in the same conversation and nobody is in between.</p>
        <OwnSeal conv={conv} seal={seal} cfg={cfg} />
        <div className="own"><b>Keep a copy</b>
          <p>{conv.sealed ? 'The transcript is the record. Anyone can check it against Bitcoin.' : 'You can download the transcript now, but it is only final once sealed.'} The server lets go of the encrypted messages {cfg.keepDays} days after sealing.</p>
          <div className="acts col"><button className="btn" onClick={() => { save(`${file}.json`, conv.transcript(cfg.net, false)); toast('Transcript saved. It cannot be read without the keys'); }}>Transcript, locked</button>
            <button className="btn" onClick={() => { if (confirm('Anyone who gets this file can read every message. Save it?')) { save(`${file}-readable.json`, conv.transcript(cfg.net, true)); toast('Readable transcript saved'); } }}>Transcript, readable</button></div>
          <div className="acts"><button className="link" onClick={() => { save(`${file}-keys.json`, { app: 'johndoe', warning: 'Whoever holds this file can read this conversation and sign as you in it. Keep it private.', conversation: seals.get(seal.id) }); toast('Key backup saved'); }}>Back up this conversation's keys</button>
            <Link className="link" to="/sealed/verify">Check a transcript</Link></div>
        </div>
        <button className="link danger" onClick={() => { if (confirm(conv.sealed ? 'Remove this conversation and its keys from this browser? Download the transcript first if you want to keep it.' : 'This conversation is not sealed. Removing it deletes your keys, and you will not be able to read or seal it. Remove it?')) { seals.remove(seal.id); nav('/sealed'); } }}>Remove from this browser</button>
      </aside>

      <Modal open={ask} onClose={() => setAsk(false)} label="Seal the conversation">
        <h3>Seal it?</h3>
        <p className="aside">Sealing is final. No more messages can be sent by either of you. You sign the conversation as it stands, all {conv.count} message{conv.count === 1 ? '' : 's'}, and the other person is asked to countersign.</p>
        <div className="acts"><button className="btn primary" disabled={sealing} onClick={sealIt}>{sealing ? 'Sealing…' : 'Seal and close'}</button><button className="btn" onClick={() => setAsk(false)}>Keep talking</button></div>
      </Modal>
    </div>
  );
}

export default function SealedChat() {
  const { id = '' } = useParams(), cfg = useSealConfig(); useSeals();
  const seal = seals.get(id);
  if (!seal) return <div className="wrap page"><header className="ph"><h1>No such conversation</h1><p>It is not in this browser. Conversations live on the device that made them. <Link to="/sealed">See your conversations</Link> or restore one from its key backup there.</p></header></div>;
  return (
    <div className="wrap page">
      <header className="ph"><span className="eyebrow">Sealed conversation{cfg && cfg.net !== 'mainnet' ? ' · Signet' : ''}</span>
        <h1>{seal.sealedAt ? 'Sealed' : seal.sid ? 'Open' : 'Invite someone'}</h1>
        <input className="label" value={seal.label || ''} maxLength={60} placeholder="Add a private label, only you see it" aria-label="Private label" onChange={(e) => seals.patch(seal.id, { label: e.target.value })} /></header>
      {!seal.sid ? <Waiting seal={seal} /> : !cfg ? <div className="sheet empty"><p>Loading…</p></div> : <Thread seal={seal} cfg={cfg} />}
    </div>
  );
}
