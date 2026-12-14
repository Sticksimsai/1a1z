import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import KeyCard from '../KeyCard';
import PlateArt from '../PlateArt';
import { Burn, Churn, Reveal, Scramble, useCycle } from '../fx';
import Aurora from '../Aurora';

/** A step of the walkthrough. Its animation runs while it is on screen and resets when it leaves. */
function Scene({ n, kicker, title, children, art, time }: { n: string; kicker: string; title: string; children: ReactNode; art: ReactNode; time: string }) {
  const ref = useRef<HTMLElement>(null), [on, setOn] = useState(false);
  useEffect(() => { const el = ref.current; if (!el) return; const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.35 }); io.observe(el); return () => io.disconnect(); }, []);
  return (
    <section ref={ref} className={`scene ${on ? 'on' : ''}`} id={`step-${n}`}>
      <div className="scene-n"><em>{n}</em><i /></div>
      <div className="scene-t"><span className="eyebrow">{kicker} · {time}</span><h2>{on ? <Burn text={title} /> : title}</h2>{children}</div>
      <div className="scene-a">{art}</div>
    </section>
  );
}

export const ArtKey = () => (
  <div className="art a-key">
    <div className="a-noise"><span>Randomness from your device</span><p><Churn n={32} /><br /><Churn n={32} /></p></div>
    <svg className="a-drop" viewBox="0 0 40 70" aria-hidden="true"><path d="M20 0v58M8 46l12 14 12-14" /></svg>
    <KeyCard no={1} state="unused" />
  </div>
);
export const ArtSeal = ({ name = 'QUIET•COPPER•PLATE' }: { name?: string }) => (
  <div className="art a-seal">
    <div className="a-row"><span>Rune name</span><b className="a-name">{name}<i /></b></div>
    <div className="a-plus">+</div>
    <div className="a-row"><span>John Doe's key</span><b><Churn n={18} /></b></div>
    <svg className="a-drop" viewBox="0 0 40 70" aria-hidden="true"><path d="M20 0v58M8 46l12 14 12-14" /></svg>
    <div className="a-addr"><span>Sealed address · this is all anyone sees</span><b><Scramble text="bc1p9x4q7m2e…h3k7w2e" hold={900} /></b><u>sealed</u></div>
  </div>
);
const ArtPay = () => (
  <svg className="art a-pay" viewBox="0 0 520 300" role="img" aria-label="A payment travels from a wallet or an exchange to the sealed address">
    <path id="p1" className="wire" d="M150 78 C 250 78, 270 150, 372 150" /><path id="p2" className="wire" d="M150 222 C 250 222, 270 150, 372 150" />
    <g className="node"><rect x="20" y="50" width="130" height="56" /><text x="85" y="74" textAnchor="middle" className="t1">Your wallet</text><text x="85" y="92" textAnchor="middle" className="t2">links back to you</text></g>
    <g className="node"><rect x="20" y="194" width="130" height="56" /><text x="85" y="218" textAnchor="middle" className="t1">An exchange</text><text x="85" y="236" textAnchor="middle" className="t2">trail ends there</text></g>
    <g className="node hot"><rect x="372" y="112" width="130" height="76" /><text x="437" y="140" textAnchor="middle" className="t1">Sealed address</text><text x="437" y="158" textAnchor="middle" className="t2">bc1p9x4…k7w2e</text><text x="437" y="176" textAnchor="middle" className="t3">1,554 sats</text></g>
    <circle r="6" className="coin"><animateMotion dur="2.6s" repeatCount="indefinite"><mpath href="#p1" /></animateMotion></circle>
    <circle r="6" className="coin c2"><animateMotion dur="2.6s" begin="1.3s" repeatCount="indefinite"><mpath href="#p2" /></animateMotion></circle>
    <text x="262" y="24" textAnchor="middle" className="t4">this payment is public</text>
  </svg>
);
export const ArtBlocks = () => (
  <div className="art a-blocks">
    <div className="a-chain">{[1, 2, 3, 4, 5, 6].map((b) => <i key={b} style={{ animationDelay: `${b * 0.55}s` }}><b>{b}</b></i>)}</div>
    <div className="a-meter"><u /></div>
    <p><span>about ten minutes a block</span><span>nobody can skip the wait</span></p>
  </div>
);
export const ArtReveal = ({ name = 'QUIET•COPPER•PLATE', loop = true }: { name?: string; loop?: boolean }) => { const [, i] = useCycle([0, 1], loop ? 7000 : 3600_000); return (
  <div className="art a-rev">
    <svg viewBox="0 0 520 150" role="img" aria-label="The etching transaction: one input, two outputs">
      <g className="node"><rect x="8" y="46" width="150" height="58" /><text x="83" y="70" textAnchor="middle" className="t1">Sealed address</text><text x="83" y="88" textAnchor="middle" className="t2">signed by John Doe</text></g>
      <path className="wire draw" d="M158 75 H 250" /><path className="wire draw d2" d="M250 75 C 300 75, 300 32, 352 32" /><path className="wire draw d2" d="M250 75 C 300 75, 300 118, 352 118" /><circle cx="250" cy="75" r="5" className="coin still" />
      <g className="node hot"><rect x="352" y="6" width="160" height="52" /><text x="432" y="28" textAnchor="middle" className="t1">The rune</text><text x="432" y="45" textAnchor="middle" className="t2">name · supply · terms</text></g>
      <g className="node"><rect x="352" y="92" width="160" height="52" /><text x="432" y="114" textAnchor="middle" className="t1">Your address</text><text x="432" y="131" textAnchor="middle" className="t2">premine + 546 sats</text></g>
    </svg>
    <PlateArt name={name} symbol="¤" note="John Doe · the reveal" state="etched" cycle={i} />
  </div>); };
const ArtRetire = () => (<div className="art a-ret"><KeyCard no={1} state="retired" signs="QUIET•COPPER•PLATE" address="bc1p9x4q7m2ev0h3k7w2e" /><b className="stamp">Retired</b></div>);

export default function How() {
  const [p, setP] = useState(0);
  useEffect(() => { const f = () => { const h = document.documentElement; setP(Math.min(1, h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight))); }; f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  return (
    <div className="howp">
      <div className="fuse" aria-hidden="true"><i style={{ transform: `scaleX(${p})` }} /><b style={{ left: `${p * 100}%` }} /></div>
      <header className="how-hero"><Aurora hole={0.9} /><div className="wrap">
        <span className="eyebrow rise">How it works · the long version</span>
        <h1><Burn text="How John Doe" delay={120} /><br /><i><Burn text="etches a rune" delay={620} /></i></h1>
        <p className="lede rise" style={{ animationDelay: '.9s' }}>Six moves, about an hour, and one key that is used exactly once. Here is each move, what Bitcoin sees during it, and what it does not.</p>
        <nav className="how-toc rise" style={{ animationDelay: '1.1s' }}>{['The key', 'The seal', 'The payment', 'Six blocks', 'The reveal', 'Retired'].map((t, k) => <a key={t} href={`#step-0${k + 1}`}><em>0{k + 1}</em>{t}</a>)}</nav>
      </div></header>

      <div className="wrap scenes">
        <Scene n="01" kicker="In your browser" time="instant" title="A John Doe is born" art={<ArtKey />}>
          <p>When you press the button, your browser rolls a brand-new Bitcoin key from random numbers. That key is the John Doe: it has never held a coin and no one has ever seen it.</p>
          <p>It stays on your device. Our server never receives it, so we could not sign or stop your etching even if we wanted to.</p>
          <ul><li><b>Seen by Bitcoin</b>Nothing yet</li><li><b>Your job</b>Download the backup file. If the browser data is wiped before the end, that file is the only copy of the key.</li></ul>
        </Scene>
        <Scene n="02" kicker="In your browser" time="instant" title="The name is sealed" art={<ArtSeal />}>
          <p>Your rune's name and the John Doe key are folded together into one Bitcoin address. The address looks like any other. The name is inside it, but nobody can read it out.</p>
          <p>This is the "commit". It lets you prove later that you picked the name first, without showing the name to anyone who could race you to it.</p>
          <ul><li><b>Seen by Bitcoin</b>Still nothing. The address has not been used.</li><li><b>Hidden</b>The name, until the last step</li></ul>
        </Scene>
        <Scene n="03" kicker="From any wallet" time="one payment" title="Pay the sealed address" art={<ArtPay />}>
          <p>You send one small payment to that address. It covers the miner fee for the etching, plus 546 sats that end up back on your own address with the rune. John Doe adds no fee on top.</p>
          <p>This payment is an ordinary public Bitcoin transaction. If it comes from your own wallet, anyone can follow it back to that wallet. If it comes straight from an exchange withdrawal, the on-chain trail stops at the exchange.</p>
          <ul><li><b>Seen by Bitcoin</b>A payment into an address with no history</li><li><b>Not seen</b>What the address is for</li></ul>
        </Scene>
        <Scene n="04" kicker="On Bitcoin" time="about an hour" title="Wait six blocks" art={<ArtBlocks />}>
          <p>The Runes rules say a commit must be buried six blocks deep before the rune can be created. It is the protocol's guard against people copying a name out of the waiting room and jumping ahead of you.</p>
          <p>You can close the tab. The site picks up where it left off on this device, and it checks one more time that nobody etched your name while you waited. If someone did, it stops instead of burning your fee.</p>
          <ul><li><b>Seen by Bitcoin</b>The same payment, getting older</li><li><b>Your job</b>Nothing. Keep the backup.</li></ul>
        </Scene>
        <Scene n="05" kicker="Signed by John Doe" time="one transaction" title="The reveal" art={<ArtReveal />}>
          <p>Now the John Doe key signs its one and only transaction. It spends the sealed address, opens the seal to show the name, and writes the rune's details into Bitcoin for good: name, symbol, supply and mint terms.</p>
          <p>Any coins you set aside for yourself go to the address you gave at the start. From this block on it is a real rune that any Runes wallet or explorer can read.</p>
          <ul><li><b>Seen by Bitcoin</b>The rune, and that an hour-old key etched it</li><li><b>Not on the rune</b>The wallet that paid</li></ul>
        </Scene>
        <Scene n="06" kicker="Afterwards" time="for good" title="John Doe retires" art={<ArtRetire />}>
          <p>The key has nothing left to sign and nothing left to hold. It is never used again, and the next rune you etch gets a different John Doe.</p>
          <p>Look the rune up a year from now and the etcher is still one address that appeared, did one thing, and stopped.</p>
          <ul><li><b>Left behind</b>One rune, one retired key</li><li><b>Still public</b>The payment that funded it</li></ul>
        </Scene>
      </div>

      <section className="wrap band">
        <Reveal as="header" className="sh"><span className="eyebrow">The honest part</span><h2><Burn text="What this is not" /></h2></Reveal>
        <div className="cards">
          {[['Not a mixer', 'Nothing is pooled or shuffled. Every transaction here is a plain Bitcoin transaction anyone can read.'],
            ['Not anonymity', 'It keeps your wallet off the rune. It does not hide the payment, your IP address from your wallet provider, or what you do with the rune next.'],
            ['Not reversible', 'Once the reveal confirms, the name, supply and terms are permanent. Nobody, including us, can edit or delete them.'],
            ['Not custody', 'The key never leaves your browser. If you lose it and the backup before the reveal, the payment is stuck and we cannot recover it.'],
            ['Not a token sale', 'Etching creates a rune. It does not give it a price, buyers or liquidity.'],
            ['Not untested by you', 'Switch to Signet and run all six steps with free test coins before you spend real ones.']].map(([t, d], k) => <Reveal key={t} delay={(k % 3) * 90}><b>{t}</b><p>{d}</p></Reveal>)}
        </div>
      </section>
      <section className="close-wrap"><Reveal className="wrap close"><h2><Burn text="Burn it into Bitcoin." /></h2><Link className="btn primary" to="/etch">Etch a rune</Link></Reveal></section>
    </div>
  );
}
