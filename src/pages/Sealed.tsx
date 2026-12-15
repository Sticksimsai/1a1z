import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Burn, Reveal, toast } from '../fx';
import { sealApi, type Config } from '../seal/api';
import { seals, useSeals, type Seal } from '../seal/store';
import { openInvite, joinInvite } from '../seal/session';
import { fingerprint } from '../seal/crypto';
import { Mark, when } from '../seal/ui';

export function useSealConfig() {
  const [cfg, setCfg] = useState<Config | null>(null);
  useEffect(() => { let live = true; sealApi.config().then((c) => live && setCfg(c)).catch(() => {}); return () => { live = false; }; }, []);
  return cfg;
}
/** The explainer film. Plays silently while it is on screen; stays paused for anyone who asked for less motion. */
function Film() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = ref.current; if (!v || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.35 }); io.observe(v); return () => io.disconnect(); }, []);
  return <video ref={ref} src="/sealed.mp4" poster="/sealed-poster.jpg" width={1280} height={720} muted loop playsInline controls preload="metadata" aria-label="Animation: a sealed conversation is opened with a one-use link, messages pass through the server as ciphertext, both people sign the closing seal, the seals are written to Bitcoin, and the transcript is checked." />;
}
const state = (s: Seal) => (s.sealedAt ? 'Sealed' : s.sid ? 'Open' : 'Waiting for them to join');

export default function Sealed() {
  const nav = useNavigate(), all = useSeals(), cfg = useSealConfig(), file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const start = async () => { setBusy(true); setErr(''); try { const { seal } = await openInvite(); nav(`/sealed/c/${seal.id}`); } catch (e) { setErr((e as Error).message); setBusy(false); } };
  const restore = async (f?: File) => { if (!f) return; setErr(''); try { const j = JSON.parse(await f.text()); seals.import(j.conversation || j); toast('Conversation keys restored'); } catch (e) { setErr((e as Error).message || 'Could not read that file.'); } };
  return (
    <div className="sealed">
      <section className="wrap page sealed-hero">
        <header className="ph"><span className="eyebrow">Sealed conversations{cfg && cfg.net !== 'mainnet' ? ' · Signet' : ''}</span>
          <h1><Burn text="A mark on Bitcoin when it opens." /> <i><Burn text="Another when it closes." delay={500} /></i></h1>
          <p>Talk to one person. Every message is encrypted in your browser and signed with a one-time key. When you are done, the conversation is sealed: nobody can add, remove or change a word after that, and either of you can prove it.</p></header>
        <div className="acts"><button className="btn primary" disabled={busy} onClick={start}>{busy ? 'Making your keys…' : 'Open a conversation'}<i>→</i></button><Link className="btn" to="/sealed/verify">Check a transcript</Link></div>
        {err && <p className="msg bad">{err}</p>}
        <p className="hint2">No account. No wallet needed to talk. Keys are made on this device and stay on it.</p>
      </section>

      <section className="wrap band film-band" id="film">
        <Reveal as="header" className="sh"><span className="eyebrow">37 seconds</span><h2>Watch one conversation, <i>start to seal</i></h2></Reveal>
        <Reveal className="film"><Film /></Reveal>
        <p className="hint2">An animation of the real steps. The messages, codes and block numbers in it are examples.</p>
      </section>

      <section className="wrap band bracket-band">
        <Reveal className="bracket">
          <div className="sealbar"><Mark edge="open" lit /><b>Opening seal</b><span>commits to both people's keys</span></div>
          <ol>
            <li><em>01</em><div><b>Open</b><p>You get a link that works once. Send it to one person, privately. It carries the secret that keeps the server out of the middle.</p></div></li>
            <li><em>02</em><div><b>Talk</b><p>Each message is encrypted, signed by its sender and chained to the one before. The server relays what it cannot read and refuses anything out of order.</p></div></li>
            <li><em>03</em><div><b>Seal</b><p>Either of you closes it. Both sign the final state. From then on the record is fixed.</p></div></li>
            <li><em>04</em><div><b>Prove</b><p>Download the transcript. Anyone can check it against Bitcoin without trusting John Doe, and read it only if you include the keys.</p></div></li>
          </ol>
          <div className="sealbar end"><Mark edge="close" lit /><b>Closing seal</b><span>commits to every message between the two</span></div>
        </Reveal>
      </section>

      <section className="wrap band">
        <Reveal as="header" className="sh"><span className="eyebrow">On Bitcoin</span><h2>Two ways the seals get <i>written down</i></h2></Reveal>
        <div className="cards two-up">
          <Reveal><em>Default · free</em><b>Batched</b><p>Seals from many conversations are folded into one hash and written in a single transaction{cfg?.batch.on ? `, about every ${cfg.batch.everyMinutes >= 120 ? `${Math.round(cfg.batch.everyMinutes / 60)} hours` : `${cfg.batch.everyMinutes} minutes`}` : ''}. Nobody watching the chain can tell how many conversations are inside or when each happened. It proves each seal existed no later than that block.</p>
            {cfg && !cfg.batch.on && <p className="hint">Batching is not switched on yet on this site. Seals are recorded and will be anchored once it is.</p>}</Reveal>
          <Reveal delay={90}><em>Optional · you pay the fee</em><b>Your own pair of transactions</b><p>The opening seal {cfg?.rune ? `mints one unit of ${cfg.rune.name || 'the seal rune'}` : 'is written'} in its own transaction. The closing seal spends that exact output{cfg?.rune ? ' and burns the unit' : ''}. Each end gets its own block and time, and anyone can see the two are linked. It also shows publicly that a conversation happened and when.</p></Reveal>
        </div>
      </section>

      <section className="wrap band">
        <Reveal as="header" className="sh"><span className="eyebrow">Read this first</span><h2>What it is <i>not</i></h2></Reveal>
        <div className="cards">
          <Reveal><em>Signed</em><b>Not deniable</b><p>Every message carries your one-time signature. That is what makes the record tamper-proof, and it means you cannot later say you did not write it. Signal is built the other way round.</p></Reveal>
          <Reveal delay={80}><em>One key per conversation</em><b>No rolling keys</b><p>If this device is taken while the conversation's keys are still on it, that conversation can be read. Delete it here when you no longer need it.</p></Reveal>
          <Reveal delay={160}><em>Metadata</em><b>The server sees the outside</b><p>It never sees a word, but it does see that two browsers talked, when, and roughly how much. Message lengths are rounded up to hide their exact size.</p></Reveal>
        </div>
      </section>

      <section className="wrap band" id="yours">
        <header className="sh"><span className="eyebrow">This browser</span><h2>Your conversations</h2></header>
        {!all.length && <div className="sheet empty"><p>None yet. Conversations live on the device that made them.</p></div>}
        <div className="slist">{all.map((s) => (
          <Link key={s.id} to={`/sealed/c/${s.id}`} className={`srow ${s.sealedAt ? 'sealed' : ''}`}>
            <Mark edge={s.sealedAt ? 'close' : 'open'} lit={!!s.sid} />
            <b>{s.label || (s.sid ? fingerprint(s.sid) : 'Invite not used yet')}</b><span>{when(s.createdAt)}</span><span>{s.sealedAt ? `${s.count ?? 0} messages` : s.role === 0 ? 'You opened it' : 'You joined'}</span><em>{state(s)}</em>
          </Link>))}</div>
        <div className="acts" style={{ marginTop: 18 }}><button className="link" onClick={() => file.current?.click()}>Restore a conversation from its key backup</button><input ref={file} type="file" accept="application/json" hidden onChange={(e) => restore(e.target.files?.[0])} /></div>
      </section>
    </div>
  );
}

/** Where an invite link lands. The part after the # never reaches the server. */
export function SealedJoin() {
  const nav = useNavigate(), [err, setErr] = useState(''), [busy, setBusy] = useState(false), invite = location.hash.slice(1);
  const join = async () => { setBusy(true); setErr(''); try { const s = await joinInvite(invite); nav(`/sealed/c/${s.id}`, { replace: true }); } catch (e) { setErr((e as Error).message); setBusy(false); } };
  return (
    <div className="wrap page"><header className="ph"><span className="eyebrow">Sealed conversation</span><h1>You have been invited</h1>
      <p>Someone sent you a one-use link to a private conversation. Joining makes a fresh key on this device. Every message is encrypted here and signed by you, and once the conversation is sealed neither of you can change it.</p></header>
      <div className="sheet narrow">
        {!invite ? <p className="msg bad">This link is missing the part after the #. Ask for it again and copy the whole thing.</p> : <>
          <ul className="facts"><li><b>It works once.</b> If someone else already used this link, you will be told, and you should ask for a new one.</li><li><b>You will be signing.</b> What you write here can be proven to be yours by anyone holding the transcript.</li><li><b>It stays on this device.</b> Open the conversation again from this browser. Other devices will not have the key.</li></ul>
          <div className="acts" style={{ marginTop: 22 }}><button className="btn primary" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join the conversation'}<i>→</i></button><Link className="link" to="/sealed">What is this?</Link></div></>}
        {err && <p className="msg bad">{err}</p>}
      </div>
    </div>
  );
}
