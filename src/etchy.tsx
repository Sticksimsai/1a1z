import { useEffect, useRef, useState } from 'react';

/** Etchy's public read API. It is open to any website and needs no key. It cannot create launches: Etchy reserves that for its own site. */
const E = 'https://api.etchy.fun', SITE = 'https://etchy.fun';
type Coin = { mint: string; ticker: string; name: string; imageUrl?: string };
export type Item = { kind: 'TRADE' | 'LAUNCH' | 'BTC_PAID' | 'TO_SOLANA' | 'TO_BITCOIN' | string; at: string; coin?: Coin; side?: 'BUY' | 'SELL'; sats?: string; usd?: number; addresses?: number; runeId?: string | null; solanaSignature?: string; btcTxid?: string };
export type EtchyRune = { runeId: string; spacedRuneName?: string; ticker?: string; priceSats?: number; priceUsd?: number; marketCapUsd?: number | null; change24hPct?: number; url?: string };
const get = async (p: string) => { const r = await fetch(E + p, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status }); return r.json(); };
export type EtchyCoin = { mint: string; name: string; ticker: string; imageUrl?: string; runeId?: string | null; runeName?: string | null; status?: string; onBitcoin?: boolean; bridgeEnabled?: boolean; market?: { priceBtc?: number; marketCapUsd?: number | null; marketCapBtc?: number; progressPct?: number; graduated?: boolean; btcUsd?: number } };
export const etchy = {
  token: async (mint: string): Promise<EtchyCoin | null> => {
    try { const r = await fetch(`/api/etchy/coin/${mint}`, { signal: AbortSignal.timeout(9000) }); if (r.ok) { const c = await r.json(); if (c?.mint) return c; } } catch { /* fall back to the open feed */ }
    try { const j = await get(`/api/v1/runes/${mint}`), r = j.rune || j.runes?.[0] || j; if (!r?.runeId && !r?.ticker) return null;
      return { mint, name: r.name || 'John Doe', ticker: r.ticker || 'DOE', runeId: r.runeId, market: { priceBtc: r.priceSats != null ? r.priceSats / 1e8 : undefined, marketCapUsd: r.marketCapUsd } }; } catch { return null; } },
  migrate: `${SITE}/migrate`, create: `${SITE}/create`, coin: (mint: string) => `${SITE}/rune/${mint}`,
  activity: async (): Promise<Item[]> => (await get('/api/v1/activity')).items || [],
  stats: () => get('/api/v1/stats'),
  /** The rune's Etchy listing, `null` if Etchy does not list it, `undefined` if Etchy could not be reached. */
  rune: async (name: string): Promise<EtchyRune | null | undefined> => { try { const j = await get(`/api/v1/runes/${encodeURIComponent(name.replace(/•/g, ''))}`); const r = j.rune || j.runes?.[0] || j; return r?.runeId ? r : null; } catch (e) { return (e as { status?: number }).status === 404 ? null : undefined; } },
};

const ago = (at: string) => { const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000); return s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`; };
const usd = (n?: number) => (n == null ? '' : `$${n >= 100 ? Math.round(n).toLocaleString('en-GB') : n.toFixed(2)}`);
function Row({ it }: { it: Item }) {
  const href = it.btcTxid && !it.solanaSignature ? `https://mempool.space/tx/${it.btcTxid}` : it.coin ? etchy.coin(it.coin.mint) : it.solanaSignature ? `https://solscan.io/tx/${it.solanaSignature}` : SITE;
  const img = it.coin?.imageUrl ? <img src={E + it.coin.imageUrl} alt="" loading="lazy" width="30" height="30" /> : <i className="ef-btc">₿</i>;
  const body = it.kind === 'TRADE' ? <><b className={it.side === 'BUY' ? 'up' : 'down'}>{it.side === 'BUY' ? 'Bought' : 'Sold'} {usd(it.usd)}</b> of {it.coin?.ticker}</>
    : it.kind === 'LAUNCH' ? <><b className="hot">{it.coin?.name}</b> launched{it.runeId ? ` · Rune ${it.runeId}` : ' · Rune etching'}</>
    : it.kind === 'BTC_PAID' ? <><b className="hot">{usd(it.usd)}</b> paid in BTC to {it.addresses} addresses</>
    : <><b>{it.coin?.ticker}</b> bridged {it.kind === 'TO_SOLANA' ? 'to Solana' : 'to Bitcoin'}</>;
  return <a className={`ef-row k-${it.kind}`} href={href} target="_blank" rel="noreferrer">{img}<span>{body}</span><em>{ago(it.at)}</em></a>;
}

/** A live feed of what is happening on Etchy, refreshed every 15 seconds. */
export function EtchyFeed({ max = 9 }: { max?: number }) {
  const [items, setItems] = useState<Item[] | null>(null), [down, setDown] = useState(false), seen = useRef(new Set<string>());
  useEffect(() => { let live = true; const load = () => etchy.activity().then((a) => { if (!live) return; setDown(false);
      const launches = a.filter((x) => x.kind !== 'TRADE'), trades = a.filter((x) => x.kind === 'TRADE'); setItems([...trades.slice(0, Math.ceil(max / 2)), ...launches].slice(0, max).sort((x, y) => +new Date(y.at) - +new Date(x.at))); }).catch(() => live && setDown(true));
    load(); const t = setInterval(() => { if (!document.hidden) load(); }, 15000); return () => { live = false; clearInterval(t); }; }, [max]);
  const key = (it: Item) => `${it.kind}${it.at}${it.solanaSignature || it.btcTxid || it.coin?.mint}`;
  useEffect(() => { items?.forEach((it) => seen.current.add(key(it))); }, [items]);
  return (
    <div className="ef"><div className="ef-top"><u className="live" /><span>Live on Etchy</span><a href={SITE} target="_blank" rel="noreferrer">etchy.fun ↗</a></div>
      {!items && !down && <p className="ef-wait">Reading Etchy…</p>}{down && !items && <p className="ef-wait">Etchy's feed did not answer just now.</p>}
      {items?.map((it) => <div key={key(it)} className={seen.current.has(key(it)) ? '' : 'fresh'}><Row it={it} /></div>)}
    </div>
  );
}

const money = (n?: number | null) => (n == null ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);
