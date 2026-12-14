import { Link } from 'react-router-dom';
import PlateArt from '../PlateArt';

export default function Home() {
  return (
    <>
      <section className="hero wrap">
        <div className="hero-l">
          <span className="eyebrow">Runes · etched on Bitcoin</span>
          <h1>Etch a rune.<br /><i>Leave your wallet out of it.</i></h1>
          <p className="lede">1A1z creates real Runes directly on Bitcoin. Each one is signed by a one-time key made in your browser, so the wallet that pays for it is never written on the rune.</p>
          <div className="acts"><Link className="btn primary" to="/etch">Etch a rune</Link><a className="btn" href="#how">How it works</a></div>
          <p className="fine">No account. No custody. Miner fees only.</p>
        </div>
        <div className="hero-r"><PlateArt name="QUIET•COPPER•PLATE" symbol="¤" note="1A1z · artist's proof" state="1 / 1" /></div>
      </section>

      <section className="wrap band" id="how">
        <header className="sh"><span className="eyebrow">The process</span><h2>Four steps, about an hour</h2></header>
        <ol className="how">
          <li><em>i</em><b>Draw it</b><p>Pick a name, a supply, and whether anyone else can mint. That is the whole design.</p></li>
          <li><em>ii</em><b>Lay the ground</b><p>Your browser makes a one-time key and an address that secretly commits to the name.</p></li>
          <li><em>iii</em><b>Let it bite</b><p>Pay that address once, from any wallet or exchange. Then Bitcoin makes everyone wait six blocks.</p></li>
          <li><em>iv</em><b>Pull the print</b><p>The one-time key signs the etching and the rune exists. The premine goes to the address you chose.</p></li>
        </ol>
      </section>

      <section className="wrap band two">
        <div>
          <header className="sh"><span className="eyebrow">Why bother</span><h2>Who etched it?</h2></header>
          <p>On most launchpads the creator's wallet sits on the token for good, with its whole history one click away.</p>
          <p>Here the etching is signed by a key that has never done anything else. Look the rune up and that is what you find.</p>
          <p>What sits behind that key is up to you. Pay from your own wallet and the payment can be followed back to it. Pay straight from an exchange and the trail on-chain ends at the exchange.</p>
          <p className="aside">This is not a mixer and it does not make you anonymous. It keeps your wallet off the rune. Nothing more is claimed.</p>
        </div>
        <div className="ledger">
          <div><span>Etching signed by</span><b>one-time key</b></div>
          <div><span>Its history</span><b>none</b></div>
          <div><span>Your wallet on the rune</span><b>no</b></div>
          <div><span>Your keys held by us</span><b>never</b></div>
          <div><span>Name visible before the last step</span><b>no</b></div>
        </div>
      </section>

      <section className="wrap band">
        <header className="sh"><span className="eyebrow">Plain terms</span><h2>What to know before you pay</h2></header>
        <div className="cards">
          <div><b>It costs miner fees</b><p>One payment covers the transaction that creates the rune, plus 546 sats that stay on your address with it. 1A1z adds nothing on top.</p></div>
          <div><b>It is permanent</b><p>A rune's name, supply and mint terms can never be changed or deleted. Check them twice.</p></div>
          <div><b>Short names are still locked</b><p>The protocol opens shorter names over time. The form tells you the shortest length allowed today.</p></div>
          <div><b>Keep the backup</b><p>The one-time key lives in your browser for about an hour. Lose it before the last step and the payment is stuck.</p></div>
          <div><b>Try it for free first</b><p>Switch to Signet, a test copy of Bitcoin with free coins, and run the whole thing end to end.</p></div>
          <div><b>These are real Runes</b><p>Nothing here is wrapped or issued by us. They show up in any wallet or explorer that reads Runes.</p></div>
        </div>
      </section>

      <section className="wrap band name">
        <header className="sh"><span className="eyebrow">The name</span><h2>1A1z</h2></header>
        <p className="addr"><b>1A1z</b>P1eP5QGefi2DMPTfTL5SLmv7DivfNa</p>
        <p>That is the first Bitcoin address ever used. It received the reward from block zero on 3 January 2009. Nobody knows who holds its key, and it has never spent a coin.</p>
        <p>We borrowed its first four characters because the idea here is the same in miniature: an address appears, makes one thing, and has no history behind it.</p>
      </section>

      <section className="wrap close"><h2>Draw the first line.</h2><Link className="btn primary" to="/etch">Etch a rune</Link></section>
    </>
  );
}
