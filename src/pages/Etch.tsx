import { useEffect, useMemo, useState } from 'react';
import { toast } from '../fx';
import { useNavigate } from 'react-router-dom';
import { chain, sats, btc as fmtBtc, type Fees } from '../api';
import { parseName, minimumAtHeight, minimumLength, type ParsedName } from '../rune/name';
import { checkEtching, type Etching } from '../rune/runestone';
import { commitAmount, commitPayment, isAddress, newAddress, newSecret, hex, type Net } from '../rune/etch';
import { plates, units, type Plate } from '../store';
import PlateArt from '../PlateArt';

const SYMBOLS = ['¤', '₿', 'Ð', 'J', 'D', '◊', '✕', '∴', '◉', '▲', '✦', '♦', '⚡', '🔥', '👤', '🕵', '🎩', '🗝', '🪙', '💀', '👻', '🌑', 'ᚱ', 'ᛃ', 'ᛞ'];
const U = (t: string, d: number) => { try { return units(t, d); } catch { return null; } };

export default function Etch() {
  const nav = useNavigate();
  const [net, setNet] = useState<Net>(() => (localStorage.getItem('1a1z.net') as Net) || 'mainnet');
  const [name, setName] = useState(''), [symbol, setSymbol] = useState(''), [div, setDiv] = useState(0);
  const [premine, setPremine] = useState('1000000000'), [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('1000'), [cap, setCap] = useState('21000');
  const [dest, setDest] = useState(''), [rate, setRate] = useState<number | null>(null), [custom, setCustom] = useState('');
  const [tip, setTip] = useState<number | null>(null), [fees, setFees] = useState<Fees | null>(null);
  const [listed, setListed] = useState(true), [made, setMade] = useState<{ address: string; wif: string } | null>(null);
  const makeAddr = () => { const a = newAddress(net); setMade(a); setDest(a.address);
    const blob = new Blob([`John Doe test address\n\nNetwork: ${net}\nAddress: ${a.address}\nPrivate key (WIF): ${a.wif}\n\nAnyone with this key controls whatever is sent to the address. Import it into UniSat (Import private key, Taproot) to use it.\n`], { type: 'text/plain' });
    const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = `johndoe-test-address-${a.address.slice(-6)}.txt`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 1000); toast('Address made. Its key was saved to your downloads'); };
  const [taken, setTaken] = useState<'checking' | 'free' | 'taken' | 'unknown' | null>(null), [err, setErr] = useState('');

  useEffect(() => { localStorage.setItem('1a1z.net', net); setTip(null); setFees(null); setRate(null);
    chain.tip(net).then(setTip).catch(() => {}); chain.fees(net).then((f) => { setFees(f); setRate(f.halfHourFee); }).catch(() => setRate(2)); }, [net]);

  const parsed = useMemo<{ ok: ParsedName | null; why: string }>(() => { if (!name.trim()) return { ok: null, why: '' }; try { return { ok: parseName(name), why: '' }; } catch (e) { return { ok: null, why: (e as Error).message }; } }, [name]);
  const locked = !!(parsed.ok && tip !== null && parsed.ok.value < minimumAtHeight(net, tip + 6));
  useEffect(() => {
    if (!parsed.ok || locked) return setTaken(null);
    setTaken('checking'); const letters = parsed.ok.letters;
    const t = setTimeout(() => chain.rune(net, letters).then((r) => setTaken(r.exists === true ? 'taken' : r.exists === false ? 'free' : 'unknown')).catch(() => setTaken('unknown')), 500);
    return () => clearTimeout(t);
  }, [parsed.ok?.letters, net, locked]);

  const pre = U(premine, div), amt = open ? U(amount, div) : 0n, capN = open ? (/^\d+$/.test(cap.replace(/[, ]/g, '')) ? BigInt(cap.replace(/[, ]/g, '')) : null) : 0n;
  const etching = useMemo<Etching | null>(() => {
    if (!parsed.ok || pre === null || amt === null || capN === null) return null;
    return { rune: parsed.ok.value, spacers: parsed.ok.spacers, symbol: symbol || undefined, divisibility: div, premine: pre, terms: open ? { amount: amt, cap: capN } : undefined };
  }, [parsed.ok, pre, amt, capN, symbol, div, open]);
  const supplyWhy = useMemo(() => { if (!etching) return pre === null || amt === null ? 'Use plain numbers for the amounts.' : capN === null ? 'The number of mints is a whole number.' : ''; try { checkEtching(etching); return ''; } catch (e) { return (e as Error).message; } }, [etching, pre, amt, capN]);
  const destOk = isAddress(dest, net), useRate = custom ? Number(custom) : rate;
  const cost = useMemo(() => { if (!etching || supplyWhy || !destOk || !useRate || useRate <= 0) return null; try { return commitAmount(etching, net, dest.trim(), useRate); } catch { return null; } }, [etching, supplyWhy, destOk, dest, net, useRate]);
  const total = etching ? etching.premine + (etching.terms ? etching.terms.amount * etching.terms.cap : 0n) : 0n;
  const pct = total > 0n && etching ? Number((etching.premine * 10000n) / total) / 100 : 0;
  const ready = !!(cost && parsed.ok && !locked && taken !== 'taken' && taken !== 'checking');

  const make = () => {
    setErr('');
    try {
      if (!etching || !parsed.ok || !cost) return;
      const secret = newSecret(), pay = commitPayment(secret, etching.rune, net);
      const p: Plate = { id: crypto.randomUUID(), net, createdAt: Date.now(), secret: hex.encode(secret), name: parsed.ok.display, rune: etching.rune.toString(), spacers: etching.spacers, symbol, divisibility: div,
        premine, mint: open ? { amount, cap: capN!.toString() } : null, turbo: false, destination: dest.trim(), feeRate: useRate!, commitAddress: pay.address, commitSats: cost.sats.toString(), vsize: cost.vsize, status: 'awaiting', listed };
      plates.add(p); toast('Plate made. One-time key created on this device'); nav(`/plate/${p.id}`);
    } catch (e) { setErr((e as Error).message); }
  };
  const note = etching && !supplyWhy ? `${total / 10n ** BigInt(div) > 0n ? (total / 10n ** BigInt(div)).toLocaleString('en-US') : '0'} supply${open ? ` · ${pct}% premine` : ''}` : 'unsigned proof';
  return (
    <div className="wrap page">
      <header className="ph"><span className="eyebrow">New plate</span><h1>Etch a rune</h1>
        <p>Fill this in, pay one Bitcoin transaction, wait six blocks. The rune is created by a one-time key made in this browser.</p></header>
      <div className="etch">
        <form className="sheet" onSubmit={(e) => { e.preventDefault(); if (ready) make(); }}>
          <div className="seg" role="tablist" aria-label="Network">
            {(['mainnet', 'signet'] as const).map((n) => <button type="button" key={n} className={net === n ? 'on' : ''} onClick={() => setNet(n)}>{n === 'mainnet' ? 'Bitcoin' : 'Signet (test coins)'}</button>)}
          </div>
          {net === 'signet' && <p className="hint">Signet is a test copy of Bitcoin. Coins are free from a faucet and worth nothing. Good for a dry run.</p>}

          <div className="preset"><div><b>Launching it on Etchy?</b><small>Etchy takes a finished rune you hold all of: 10 million to 1 billion supply, up to 6 decimals, mint closed.</small></div><button type="button" className="btn" onClick={() => { setPremine('1000000000'); setDiv(6); setOpen(false); toast('Set to 1,000,000,000 supply, 6 decimals, mint closed'); }}>Use Etchy settings</button></div>
          <label className="f"><span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="GHOST•IN•THE•BLOCK" autoCapitalize="characters" spellCheck={false} maxLength={60} />
            <small className={parsed.why || locked || taken === 'taken' ? 'bad' : taken === 'free' ? 'good' : ''}>
              {parsed.why || (!parsed.ok ? 'Letters A to Z. Put a space or a dot between words and it becomes •.' : locked ? `Names under ${tip !== null ? minimumLength(net, tip + 6) : '…'} letters are still locked by the protocol. Shorter ones open up over time.`
                : taken === 'checking' ? 'Checking if it is taken…' : taken === 'taken' ? `${parsed.ok.display} already exists. Names are first come, first served.` : taken === 'free' ? `${parsed.ok.display} is free.` : taken === 'unknown' ? 'Could not check if it is taken. Look it up before you pay.' : parsed.ok.display)}
            </small></label>
          <div className="row2">
            <div className="f" style={{ gridColumn: "1 / -1" }}><span>Symbol <i>optional</i></span><input value={symbol} onChange={(e) => setSymbol([...e.target.value].slice(-1).join(''))} placeholder="¤" aria-label="Symbol" />
              <div className="syms" role="group" aria-label="Pick a symbol">{SYMBOLS.map((c) => <button type="button" key={c} className={symbol === c ? 'on' : ''} onClick={() => setSymbol(symbol === c ? '' : c)} aria-pressed={symbol === c}>{c}</button>)}</div>
              <small>One character, shown next to amounts. Pick one, type your own, or leave it empty for ¤.</small></div>
            <label className="f"><span>Decimals</span><input type="number" min={0} max={38} value={div} onChange={(e) => setDiv(Math.max(0, Math.min(38, Math.floor(Number(e.target.value) || 0))))} /><small>0 means whole units only.</small></label>
          </div>
          <label className="f"><span>Premine</span><input value={premine} onChange={(e) => setPremine(e.target.value)} inputMode="decimal" /><small>Created with the rune and sent to your address below. Use 0 for none.</small></label>
          <label className="tog"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /><span><b>Open it to public mints</b><small>Anyone can mint a fixed amount until the mints run out.</small></span></label>
          {open && <div className="row2">
            <label className="f"><span>Each mint gives</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
            <label className="f"><span>Number of mints</span><input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="numeric" /></label>
          </div>}
          {supplyWhy && <p className="msg bad">{supplyWhy}</p>}
          <label className="f"><span>Your Bitcoin address</span><input value={dest} onChange={(e) => setDest(e.target.value)} placeholder={net === 'mainnet' ? 'bc1p…' : 'tb1p…'} spellCheck={false} />
            <small className={dest && !destOk ? 'bad' : ''}>{dest && !destOk ? `That is not a ${net === 'mainnet' ? 'Bitcoin' : 'signet'} address.` : 'The premine lands here. Use a taproot address (starts bc1p) from a wallet that shows Runes, such as Xverse or UniSat.'}</small></label>
          <div className="mkaddr">{made && made.address === dest.trim()
            ? <p><b>Test address made in this browser.</b> Its private key is in the file that just downloaded and nowhere else. Keep that file: whoever has it controls the rune. For a real launch, use an address from your own Xverse or UniSat wallet instead.</p>
            : <><span>No wallet yet?</span><button type="button" className="link" onClick={makeAddr}>Make a test address in this browser</button></>}</div>
          <div className="f"><span>Miner fee rate</span>
            <div className="chips">
              {fees && ([['Slow', fees.hourFee], ['Normal', fees.halfHourFee], ['Fast', fees.fastestFee]] as const).map(([l, v]) => <button type="button" key={l} className={!custom && rate === v ? 'on' : ''} onClick={() => { setRate(v); setCustom(''); }}>{l}<i>{v} sat/vB</i></button>)}
              <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Custom" inputMode="decimal" aria-label="Custom fee rate" />
            </div><small>Paid to Bitcoin miners for the transaction that creates the rune. John Doe takes nothing.</small></div>

          <div className="bill">
            <div><span>Creating transaction</span><b>{cost ? `${cost.vsize} vB × ${useRate} = ${sats(cost.fee)} sats` : '—'}</b></div>
            <div><span>Left on your address with the rune</span><b>546 sats</b></div>
            <div className="sum"><span>You will send</span><b>{cost ? <>{sats(cost.sats)} sats <i>{fmtBtc(cost.sats)} BTC</i></> : '—'}</b></div>
          </div>
          {err && <p className="msg bad">{err}</p>}
          <label className="tog"><input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} /><span><b>Show it on the John Doe wall</b><small>Once etched, the rune's name and symbol appear on the home page. Nothing about you or your payment is listed.</small></span></label>
          <button className="btn primary" disabled={!ready}>Make the plate</button>
          <p className="hint">Nothing is paid yet. The next screen gives you a backup to save and an address to pay.</p>
        </form>
        <aside className="proof"><PlateArt name={parsed.ok?.display || ''} symbol={symbol} note={note} state="draft" animate={false} />
          <ul className="facts">
            <li><b>The name is hidden until the last step.</b> Nobody can see it and etch it first.</li>
            <li><b>The paying wallet is not on the rune.</b> The etching is signed by the one-time key.</li>
            <li><b>It cannot be undone.</b> Name, supply and mint terms are fixed forever once etched.</li>
          </ul></aside>
      </div>
    </div>
  );
}
