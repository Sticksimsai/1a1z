import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import KeyCard from '../KeyCard';
import Aurora from '../Aurora';
import Doe from '../Doe';
import Coins from '../Coins';
import { EtchyFeed, etchy } from '../etchy';
import Film from '../seal/Film';
import { ArtBlocks, ArtKey, ArtReveal, ArtSeal } from './How';
import { Burn, Churn, Count, Modal, Reveal, Scramble } from '../fx';
import { chain, wallApi, type RuneRow, type WallRune } from '../api';
import PlateArt from '../PlateArt';
import { minimumLength } from '../rune/name';

function Stats({ rows, total }: { rows: RuneRow[]; total: number }) {
  const [tip, setTip] = useState(0), [fee, setFee] = useState(0);
  useEffect(() => { chain.tip('mainnet').then(setTip).catch(() => {}); chain.fees('mainnet').then((f) => setFee(f.halfHourFee || f.fastestFee || 0)).catch(() => {}); }, []);
  const named = rows.filter((x) => !/^A{12,}/.test(x.name)).slice(0, 16), line = named.map((r) => <span key={r.id}><i>{r.symbol || '¤'}</i>{r.name}</span>);
  return (
    <div className="wrap stats">
      <div className="stat"><em>Bitcoin block</em><b><Count to={tip} /></b><span><u className="live" />live from the chain</span></div>
      <div className="stat"><em>Fee right now</em><b><Count to={fee} dur={900} /><small> sat/vB</small></b><span>what miners are charging</span></div>
      <div className="stat"><em>Runes etched so far</em><b><Count to={total} /></b><span>by everyone, on Bitcoin</span></div>
      <div className="stat"><em>Shortest name today</em><b><Count to={tip ? minimumLength('mainnet', tip) : 0} dur={700} /><small> letters</small></b><span>shorter names unlock over time</span></div>
      {named.length > 2 && <div className="ticker" aria-label="Latest named runes etched on Bitcoin"><b>Just etched</b><div><p>{line}{line}</p></div></div>}
    </div>
  );
}

const STAGES = [['The key', 'A one-time key is rolled in your browser.'], ['The seal', 'The name is hidden inside an address.'], ['Six blocks', 'Bitcoin makes everyone wait.'], ['The reveal', 'The key signs once. The rune exists.']] as const;
const TIMES = [3400, 3800, 4200, 5600];
function Demo() {
  const [raw, setRaw] = useState('SIGNED JOHN DOE'), [stage, setStage] = useState(-1), [run, setRun] = useState(0), ref = useRef<HTMLDivElement>(null), seen = useRef(false);
  const name = (raw.toUpperCase().replace(/[^A-Z ]/g, '').trim().split(/\s+/).filter(Boolean).join('•') || 'YOUR•RUNE').slice(0, 28);
  const start = () => { setStage(0); setRun((x) => x + 1); };
  useEffect(() => { if (stage < 0 || stage > 3) return; const t = setTimeout(() => setStage((s) => s + 1), TIMES[stage]); return () => clearTimeout(t); }, [stage, run]);
  useEffect(() => { const el = ref.current; if (!el) return; const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !seen.current) { seen.current = true; start(); } }, { threshold: 0.45 }); io.observe(el); return () => io.disconnect(); }, []);
  const shown = Math.min(3, Math.max(0, stage));
  return (
    <div className="demo" ref={ref}>
      <div className="demo-l">
        <label><span>Try a name</span><input value={raw} maxLength={30} onChange={(e) => setRaw(e.target.value)} spellCheck={false} aria-label="Rune name for the demo" /></label>
        <button className="btn primary" onClick={start}>{stage < 0 ? 'Run it' : stage > 3 ? 'Run it again' : 'Restart'}<i>→</i></button>
        <ol>{STAGES.map(([t, d], k) => <li key={t} className={k === stage ? 'now' : k < stage ? 'done' : ''}><em>0{k + 1}</em><div><b>{t}</b><p>{d}</p></div>{k === stage && <u key={run} style={{ animationDuration: `${TIMES[k]}ms` }} />}</li>)}</ol>
        <p className="demo-note">{stage > 3 ? 'That was a demo. Nothing was sent. The real thing takes about an hour, almost all of it waiting.' : 'A demo. Nothing is created or sent.'}</p>
      </div>
      <div className="demo-r"><div key={`${run}-${shown}`} className="scene on demo-stage">
        {shown === 0 && <ArtKey />}{shown === 1 && <ArtSeal name={name} />}{shown === 2 && <ArtBlocks />}{shown === 3 && <ArtReveal name={name} loop={false} />}
      </div></div>
    </div>
  );
}

function Wall() {
  const [rows, setRows] = useState<WallRune[] | null>(null);
  useEffect(() => { let live = true; const load = () => wallApi.list().then((r) => live && setRows(r.runes)).catch(() => live && setRows([])); load(); const t = setInterval(load, 60000); return () => { live = false; clearInterval(t); }; }, []);
  const tx = (r: WallRune) => `https://mempool.space/${r.net === 'signet' ? 'signet/' : ''}tx/${r.txid}`;
  return (
    <section className="wrap band" id="wall">
      <Reveal as="header" className="sh"><span className="eyebrow">The wall</span><h2><Burn text="Signed," /> <i><Burn text="John Doe" delay={250} /></i></h2><p className="sub2">Runes etched through this site. Each one shows the rune and the one-time key that signed it. Nothing else is recorded.</p></Reveal>
      {rows && rows.length > 0 ? <div className="gallery wallg">{rows.map((r, i) => (
        <Reveal key={r.txid} delay={(i % 3) * 80}><a className="gcard" href={tx(r)} target="_blank" rel="noreferrer">
          <PlateArt name={r.name} symbol={r.symbol || '¤'} animate={false} state={r.confirmed ? `block ${r.height}` : 'confirming'} note={r.net === 'signet' ? 'Signet test' : 'Bitcoin'} />
          <div className="gmeta"><b>{r.name}</b><em>{r.confirmed ? 'Etched' : 'Confirming'}</em></div>
          <div className="wmeta"><span>Signed by</span><code>{r.etcher ? `${r.etcher.slice(0, 8)}…${r.etcher.slice(-6)}` : 'one-time key'}</code><span>Supply</span><code>{Number(r.premine).toLocaleString('en-GB')}{r.mintable ? ' + mint' : ''}</code></div>
        </a></Reveal>))}</div>
        : <Reveal className="wall-empty"><div className="we-plate"><i /><i /><i /></div><div><b>{rows ? 'Nothing on the wall yet.' : 'Reading the wall…'}</b><p>The first rune etched here goes in this spot.</p><Link className="btn primary" to="/etch">Etch the first one<i>→</i></Link></div></Reveal>}
    </section>
  );
}

export default function Home() {
  const [file, setFile] = useState(false), [rows, setRows] = useState<RuneRow[]>([]), [total, setTotal] = useState(0);
  useEffect(() => { chain.runes('mainnet').then((r) => { setRows(r.runes); setTotal(r.total || 0); }).catch(() => {}); }, []);
  return (
    <>
      <section className="hero2"><Aurora /><Coins set="hero" />
        <div className="wrap hero2-in">
          <span className="chip rise" style={{ animationDelay: '.05s' }}><u className="live" />Real Runes, etched on Bitcoin</span>
          <h1><Burn text="Etch a rune." delay={150} step={28} /><br /><i><Burn text="Sign it John Doe." delay={650} step={28} /></i></h1>
          <p className="lede rise" style={{ animationDelay: '1s' }}>Every rune is signed by a one-time key made in your browser. The wallet that pays for it is never written on the rune.</p>
          <div className="acts rise" style={{ animationDelay: '1.15s' }}><Link className="btn primary" to="/etch">Etch a rune<i>→</i></Link><Link className="btn" to="/how">See how it works</Link></div>
          <p className="fine rise" style={{ animationDelay: '1.3s' }}>No account · No custody · Miner fees only</p>
        </div>
      </section>
      <Stats rows={rows} total={total} />
      <section className="wrap band film-band" id="sealed">
        <Reveal as="header" className="sh"><span className="eyebrow">New · Sealed conversations</span><h2><Burn text="Private conversations," /> <i><Burn text="sealed on Bitcoin" delay={300} /></i></h2>
          <p className="sub2">Talk to one person. Every message is encrypted in your browser and signed with a one-time key. Seal it when you are done, and nobody can change a word after that.</p></Reveal>
        <Reveal className="film"><Film /></Reveal>
        <div className="acts film-acts"><Link className="btn primary" to="/sealed">Open a conversation<i>→</i></Link><Link className="btn" to="/sealed/verify">Check a transcript</Link></div>
      </section>

      <section className="wrap band" id="how">
        <Reveal as="header" className="sh mid"><span className="eyebrow">Watch one get etched</span><h2><Burn text="An hour of Bitcoin," /> <i><Burn text="in fifteen seconds" delay={500} /></i></h2></Reveal>
        <Reveal><Demo /></Reveal>
        <Reveal><p className="more"><Link to="/how">Read the full walkthrough, step by step →</Link></p></Reveal>
      </section>

      <Wall />

      <section className="wrap band two">
        <Reveal>
          <header className="sh"><span className="eyebrow">The key that signs</span><h2><Burn text="Meet" /> <i><Burn text="John Doe" delay={200} /></i></h2></header>
          <p>Every etching gets its own key. It is made in your browser, it signs one transaction, and it is never used again.</p>
          <p>We call it a John Doe. It has no name of its own, no balance and no past, and it is the only signer that ends up on the rune.</p>
          <p className="aside">The key lives on your device until the etching is done. Our server never sees it.</p>
          <p><button className="btn" onClick={() => setFile(true)}>Open his file</button></p>
        </Reveal>
        <Reveal delay={140} className="kc-wrap"><div className="kc-stack"><KeyCard no={1} state="unused" /></div><span className="hint2">Move over it. Click to turn it over.</span></Reveal>
      </section>

      <section className="wrap band two flip">
        <Reveal delay={120} className="lookup">
          <div className="lk-top"><i /><i /><i /><span>lookup · who etched this rune?</span></div>
          <div className="lk-row"><span>Etched by</span><b><Scramble text="bc1p9x4…k7w2e" /></b></div>
          <div className="lk-row"><span>Address age</span><b><Scramble text="about an hour" hold={300} /></b></div>
          <div className="lk-row"><span>Other etchings</span><b><Scramble text="0" hold={600} /></b></div>
          <div className="lk-row"><span>Other payments</span><b><Scramble text="0" hold={800} /></b></div>
          <div className="lk-row"><span>Funded by</span><b><Scramble text="exchange withdrawal" hold={1000} /></b></div>
          <div className="lk-row who"><span>Who is behind it</span><b><Churn n={14} /></b></div>
        </Reveal>
        <Reveal>
          <header className="sh"><span className="eyebrow">Why bother</span><h2><Burn text="Who etched it?" /></h2></header>
          <p>On most launchpads the creator's wallet sits on the token for good, with its whole history one click away.</p>
          <p>Here the etching is signed by a key that has never done anything else. Look the rune up and that is what you find.</p>
          <p>What sits behind that key is up to you. Pay from your own wallet and the payment can be followed back to it. Pay straight from an exchange and the trail on-chain ends at the exchange.</p>
          <p className="aside">This is not a mixer and it does not make you anonymous. It keeps your wallet off the rune. Nothing more is claimed.</p>
        </Reveal>
      </section>

      <section className="wrap band">
        <Reveal as="header" className="sh"><span className="eyebrow">On the record</span><h2><Burn text="What the chain gets to see" /></h2></Reveal>
        <div className="seen">
          {[['The rune', 'Name, supply, mint terms', true], ['The key that signed it', 'One address, one use', true], ['Where the premine went', 'The address you chose', true],
            ['The wallet that paid', 'Only as a payment to an unnamed address', false], ['The name, before the last step', 'Hidden inside the commit', false], ['Your key', 'Never leaves your browser', false]].map(([t, d, shown], k) => (
            <Reveal key={t as string} delay={k * 70} className={`seen-c ${shown ? 'yes' : 'no'}`}><em>{shown ? 'Public' : 'Not on the rune'}</em><b>{t}</b><p>{d}</p><span className="bar" /></Reveal>))}
        </div>
      </section>

      <section className="wrap band two etchy-band">
        <Reveal>
          <header className="sh"><span className="eyebrow">After the etching</span><h2><Burn text="Etch it here." /> <i><Burn text="Trade it on Etchy." delay={350} /></i></h2></header>
          <p>A rune etched with John Doe is an ordinary Bitcoin rune, so it can go wherever Runes go. Etchy is where they trade fast: it puts the rune on Solana, backed 1:1 by the real one held on Bitcoin.</p>
          <ol className="route">
            <li><em>01</em><div><b>Etch it with John Doe</b><p>Your name, your supply, your wallet off the rune.</p></div></li>
            <li><em>02</em><div><b>Apply to bring it to Etchy</b><p>Etchy checks the rune and sets up its Solana market. Their review, their call.</p></div></li>
            <li><em>03</em><div><b>It trades in about a second</b><p>Every plate page here shows when your rune is listed, with its live price.</p></div></li>
          </ol>
          <div className="acts"><Link className="btn primary" to="/etch">Etch a rune<i>→</i></Link><a className="btn" href={etchy.migrate} target="_blank" rel="noreferrer">Bring a rune to Etchy ↗</a></div>
          <p className="aside">Etchy is a separate service. John Doe cannot list a rune there for you, and nothing here is a promise it will be accepted or find buyers.</p>
        </Reveal>
        <Reveal delay={140}><EtchyFeed /></Reveal>
      </section>

      <section className="wrap band lore2">
        <Reveal className="lore-doe"><Doe /></Reveal>
        <div>
          <Reveal as="header" className="sh"><span className="eyebrow">The lore</span><h2>1A1z</h2></Reveal>
          <Reveal><p className="addr"><b>1A1z</b><Scramble text="P1eP5QGefi2DMPTfTL5SLmv7DivfNa" /></p></Reveal>
          <div className="lore">
            <Reveal delay={80}><em>3 January 2009</em><b>Block zero</b><p>The first Bitcoin block is mined. Its reward goes to an address beginning 1A1z, the first Bitcoin address ever used.</p></Reveal>
            <Reveal delay={170}><em>Ever since</em><b>Never moved</b><p>That address has never spent a coin. The reward from block zero cannot be spent at all, by the way the first block was written.</p></Reveal>
            <Reveal delay={260}><em>To this day</em><b>Nobody knows</b><p>Whoever held the key wrote as Satoshi Nakamoto and then stopped posting. No one has shown who that was. People still send coins to 1A1z as a tribute.</p></Reveal>
          </div>
          <Reveal delay={120}><p className="lore-end">Bitcoin was started by a John Doe. Every rune etched here is signed the same way, in miniature.</p></Reveal>
        </div>
      </section>

      <section className="wrap band">
        <Reveal as="header" className="sh"><span className="eyebrow">Plain terms</span><h2><Burn text="What to know before you pay" /></h2></Reveal>
        <div className="cards">
          {[['It costs miner fees', 'One payment covers the transaction that creates the rune, plus 546 sats that stay on your address with it. John Doe adds nothing on top.'],
            ['It is permanent', "A rune's name, supply and mint terms can never be changed or deleted. Check them twice."],
            ['Short names are still locked', 'The protocol opens shorter names over time. The form tells you the shortest length allowed today.'],
            ['Keep the backup', 'The one-time key lives in your browser for about an hour. Lose it before the last step and the payment is stuck.'],
            ['Try it for free first', 'Switch to Signet, a test copy of Bitcoin with free coins, and run the whole thing end to end.'],
            ['These are real Runes', 'Nothing here is wrapped or issued by us. They show up in any wallet or explorer that reads Runes.']].map(([t, d], k) => (
            <Reveal key={t} delay={(k % 3) * 90}><em>0{k + 1}</em><b>{t}</b><p>{d}</p></Reveal>))}
        </div>
      </section>

      <Modal open={file} onClose={() => setFile(false)} label="The John Doe file">
        <span className="eyebrow">Sample file · what a lookup finds</span><h3>John Doe</h3>
        <div className="file">{[['Name', 'JOHN DOE'], ['Known wallets', 'none'], ['First seen', 'the hour it etched'], ['Earlier etchings', '0'], ['Earlier payments', '0'], ['Used again', 'never'], ['Key kept by', 'your browser only']].map(([k, v], n) => (
          <div key={k} style={{ animationDelay: `${0.25 + n * 0.12}s` }}><span>{k}</span><b><Scramble text={v} hold={300 + n * 160} /></b></div>))}
          <div className="who" style={{ animationDelay: '1.2s' }}><span>Who he is</span><b><Churn n={12} /></b></div></div>
        <p className="aside">The payment into this key is still public. Pay from your own wallet and it links back to you. Not a mixer.</p>
        <div className="acts"><Link className="btn primary" to="/etch">Etch as John Doe<i>→</i></Link><button className="btn" onClick={() => setFile(false)}>Close</button></div>
      </Modal>

      <section className="close-wrap"><Aurora hole={0.6} /><Coins set="close" /><Reveal className="wrap close"><h2><Burn text="Burn it into Bitcoin." /></h2><Link className="btn primary" to="/etch">Etch a rune<i>→</i></Link></Reveal></section>
    </>
  );
}
