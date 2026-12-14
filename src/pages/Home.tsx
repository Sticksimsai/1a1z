import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PlateArt from '../PlateArt';
import KeyCard from '../KeyCard';
import { Burn, Churn, Embers, Modal, Reveal, Scramble, Stream, Tilt, useCycle } from '../fx';
import { chain, type RuneRow } from '../api';

const SAMPLES = [['QUIET•COPPER•PLATE', '¤'], ['NOBODY•IN•PARTICULAR', '◊'], ['BLOCK•ZERO•PROOF', '₿'], ['SIGNED•AND•GONE', '✕'], ['FIRST•LINE•CUT', '∴']];

function Ticker() {
  const [rows, setRows] = useState<RuneRow[]>([]);
  useEffect(() => { chain.runes('mainnet').then((r) => setRows(r.runes.filter((x) => !/^A{12,}/.test(x.name)).slice(0, 18))).catch(() => {}); }, []);
  if (rows.length < 3) return null;
  const line = rows.map((r) => <span key={r.id}><i>{r.symbol || '¤'}</i>{r.name}<em>block {r.block ?? '—'}</em></span>);
  return <div className="ticker" aria-label="Latest runes etched on Bitcoin"><b>Fresh off the press</b><div><p>{line}{line}</p></div></div>;
}

export default function Home() {
  const [[name, symbol], i] = useCycle(SAMPLES, 7000), [file, setFile] = useState(false);
  return (
    <>
      <section className="hero-wrap"><Stream rows={9} /><Embers />
        <div className="hero wrap">
          <div className="hero-l">
            <span className="eyebrow rise" style={{ animationDelay: '.05s' }}>Runes · etched on Bitcoin</span>
            <h1><Burn text="Etch a rune." delay={150} /><br /><i><Burn text="Signed, John Doe." delay={750} /></i></h1>
            <p className="lede rise" style={{ animationDelay: '.5s' }}>John Doe creates real Runes directly on Bitcoin. Each one is signed by a one-time key made in your browser. The wallet that pays for it is never written on the rune.</p>
            <div className="acts rise" style={{ animationDelay: '.64s' }}><Link className="btn primary" to="/etch">Etch a rune</Link><Link className="btn" to="/how">How it works</Link></div>
            <p className="fine rise" style={{ animationDelay: '.76s' }}>No account. No custody. Miner fees only.</p>
          </div>
          <Tilt className="hero-r" max={5}><PlateArt name={name} symbol={symbol} note="John Doe · artist's proof" state={`${i + 1} / ${SAMPLES.length}`} cycle={i} /></Tilt>
        </div>
        <Ticker />
      </section>

      <section className="wrap band" id="how">
        <Reveal as="header" className="sh"><span className="eyebrow">The process</span><h2><Burn text="Four steps, about an hour" /></h2></Reveal>
        <ol className="how">
          {[['i', 'Draw it', 'Pick a name, a supply, and whether anyone else can mint. That is the whole design.'],
            ['ii', 'Lay the ground', 'Your browser makes a one-time key and an address that secretly commits to the name.'],
            ['iii', 'Let it bite', 'Pay that address once, from any wallet or exchange. Then Bitcoin makes everyone wait six blocks.'],
            ['iv', 'Pull the print', 'The one-time key signs the etching and the rune exists. The premine goes to the address you chose.']].map(([n, t, d], k) => (
            <Reveal as="li" key={n} delay={k * 110}><em>{n}</em><b>{t}</b><p>{d}</p><u /></Reveal>))}
        </ol>
        <Reveal><p className="more"><Link to="/how">Read the full walkthrough, step by step →</Link></p></Reveal>
      </section>

      <section className="wrap band two">
        <Reveal>
          <header className="sh"><span className="eyebrow">The key that signs</span><h2><Burn text="Meet" /> <i><Burn text="John Doe" delay={200} /></i></h2></header>
          <p>Every etching gets its own key. It is made in your browser, it signs one transaction, and it is never used again.</p>
          <p>We call it a John Doe. It has no name of its own, no balance and no past, and it is the only signer that ends up on the rune.</p>
          <p><button className="btn" onClick={() => setFile(true)}>Open his file</button></p>
          <p className="aside">The key lives on your device until the etching is done. Our server never sees it.</p>
        </Reveal>
        <Reveal delay={140} className="kc-wrap"><button className="kc-btn" onClick={() => setFile(true)} aria-label="Open the John Doe file"><KeyCard no={1} state="unused" /></button></Reveal>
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

      <section className="wrap band">
        <Reveal as="header" className="sh"><span className="eyebrow">Plain terms</span><h2><Burn text="What to know before you pay" /></h2></Reveal>
        <div className="cards">
          {[['It costs miner fees', 'One payment covers the transaction that creates the rune, plus 546 sats that stay on your address with it. John Doe adds nothing on top.'],
            ['It is permanent', "A rune's name, supply and mint terms can never be changed or deleted. Check them twice."],
            ['Short names are still locked', 'The protocol opens shorter names over time. The form tells you the shortest length allowed today.'],
            ['Keep the backup', 'The one-time key lives in your browser for about an hour. Lose it before the last step and the payment is stuck.'],
            ['Try it for free first', 'Switch to Signet, a test copy of Bitcoin with free coins, and run the whole thing end to end.'],
            ['These are real Runes', 'Nothing here is wrapped or issued by us. They show up in any wallet or explorer that reads Runes.']].map(([t, d], k) => (
            <Reveal key={t} delay={(k % 3) * 90}><b>{t}</b><p>{d}</p></Reveal>))}
        </div>
      </section>

      <section className="wrap band name">
        <Reveal as="header" className="sh"><span className="eyebrow">The lore</span><h2>1A1z</h2></Reveal>
        <Reveal><p className="addr"><b>1A1z</b><Scramble text="P1eP5QGefi2DMPTfTL5SLmv7DivfNa" /></p></Reveal>
        <div className="lore">
          <Reveal delay={80}><em>3 January 2009</em><b>Block zero</b><p>The first Bitcoin block is mined. Its reward goes to an address beginning 1A1z. It is the first Bitcoin address ever used.</p></Reveal>
          <Reveal delay={170}><em>Ever since</em><b>Never moved</b><p>That address has never spent a coin. The reward from block zero cannot be spent at all, by the way the first block was written.</p></Reveal>
          <Reveal delay={260}><em>To this day</em><b>Nobody knows</b><p>Whoever held the key signed as Satoshi Nakamoto and then stopped posting. No one has shown who that was. People still send coins to 1A1z as a tribute.</p></Reveal>
        </div>
        <Reveal delay={120}><p className="lore-end">Bitcoin was started by a John Doe. An address appeared, made one thing, and left no one to ask. Every rune etched here is signed the same way, in miniature.</p></Reveal>
      </section>

      <Modal open={file} onClose={() => setFile(false)} label="The John Doe file">
        <span className="eyebrow">Sample file · what a lookup finds</span><h3>John Doe</h3>
        <div className="file">{[['Name', 'JOHN DOE'], ['Known wallets', 'none'], ['First seen', 'the hour it etched'], ['Earlier etchings', '0'], ['Earlier payments', '0'], ['Used again', 'never'], ['Key kept by', 'your browser only']].map(([k, v], n) => (
          <div key={k} style={{ animationDelay: `${0.25 + n * 0.12}s` }}><span>{k}</span><b><Scramble text={v} hold={300 + n * 160} /></b></div>))}
          <div className="who" style={{ animationDelay: '1.2s' }}><span>Who he is</span><b><Churn n={12} /></b></div></div>
        <p className="aside">The payment into this key is still public. Pay from your own wallet and it links back to you. Not a mixer.</p>
        <div className="acts"><Link className="btn primary" to="/etch">Etch as John Doe</Link><button className="btn" onClick={() => setFile(false)}>Close</button></div>
      </Modal>

      <section className="close-wrap"><Stream rows={5} /><Reveal className="wrap close"><h2><Burn text="Burn it into Bitcoin." /></h2><Link className="btn primary" to="/etch">Etch a rune</Link></Reveal></section>
    </>
  );
}
