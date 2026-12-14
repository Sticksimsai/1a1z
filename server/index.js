// 1A1z's server. It holds no keys and builds no transactions: etchings are made and signed in the browser.
// It serves the site and passes public chain data through (block height, fees, an address's coins, broadcast).
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '200kb' }));
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

const MEMPOOL = { mainnet: 'https://mempool.space/api', signet: 'https://mempool.space/signet/api' };
const ORD = { mainnet: 'https://ordinals.com', signet: 'https://signet.ordinals.com' };
const net = (req) => { const n = req.params.net; if (!MEMPOOL[n]) { const e = new Error('Unknown network'); e.status = 400; throw e; } return n; };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(e.status || 502).json({ error: String(e.message || e).slice(0, 300) }));
async function get(url, { text = false, ms = 12_000, headers } = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': '1a1z/0.1', ...headers } });
  if (!r.ok) { const e = new Error(`${r.status} from ${new URL(url).host}`); e.status = r.status === 404 ? 404 : 502; e.body = await r.text().catch(() => ''); throw e; }
  return text ? r.text() : r.json();
}
const cache = new Map();
const cached = async (key, ms, fn) => { const c = cache.get(key); if (c && Date.now() - c.at < ms) return c.v; const v = await fn(); cache.set(key, { at: Date.now(), v }); return v; };

app.get('/api/:net/tip', wrap(async (req, res) => { const n = net(req); res.json({ height: await cached('tip' + n, 8_000, async () => Number(await get(`${MEMPOOL[n]}/blocks/tip/height`, { text: true }))) }); }));
app.get('/api/:net/fees', wrap(async (req, res) => { const n = net(req); res.json(await cached('fee' + n, 15_000, () => get(`${MEMPOOL[n]}/v1/fees/recommended`))); }));
app.get('/api/:net/utxo/:address', wrap(async (req, res) => {
  const n = net(req), a = req.params.address; if (!/^[a-zA-Z0-9]{20,90}$/.test(a)) return res.status(400).json({ error: 'Bad address' });
  const [list, tip] = await Promise.all([get(`${MEMPOOL[n]}/address/${a}/utxo`), cached('tip' + n, 8_000, async () => Number(await get(`${MEMPOOL[n]}/blocks/tip/height`, { text: true })))]);
  res.json({ tip, utxos: list.map((u) => ({ txid: u.txid, vout: u.vout, value: u.value, height: u.status?.block_height || null, confirmations: u.status?.confirmed ? tip - u.status.block_height + 1 : 0 })) });
}));
app.get('/api/:net/tx/:txid', wrap(async (req, res) => {
  const n = net(req), id = req.params.txid; if (!/^[0-9a-f]{64}$/.test(id)) return res.status(400).json({ error: 'Bad transaction id' });
  try { const s = await get(`${MEMPOOL[n]}/tx/${id}/status`), tip = await cached('tip' + n, 8_000, async () => Number(await get(`${MEMPOOL[n]}/blocks/tip/height`, { text: true })));
    res.json({ seen: true, confirmed: !!s.confirmed, height: s.block_height || null, confirmations: s.confirmed ? tip - s.block_height + 1 : 0 });
  } catch (e) { if (e.status === 404) return res.json({ seen: false, confirmed: false, height: null, confirmations: 0 }); throw e; }
}));
app.post('/api/:net/broadcast', wrap(async (req, res) => {
  const n = net(req), hex = String(req.body?.hex || ''); if (!/^[0-9a-f]{120,8000}$/.test(hex)) return res.status(400).json({ error: 'That is not a transaction.' });
  const r = await fetch(`${MEMPOOL[n]}/tx`, { method: 'POST', body: hex, headers: { 'content-type': 'text/plain' }, signal: AbortSignal.timeout(15_000) }), body = await r.text();
  if (!r.ok) return res.status(400).json({ error: body.slice(0, 300) || 'The network refused it.' });
  res.json({ txid: body.trim() });
}));
// UniSat's public indexer answers from a server where ordinals.com and Hiro do not. It allows about one request a second without a key, so calls are queued.
const UNI = 'https://open-api.unisat.io/v1/indexer/runes';
let uniChain = Promise.resolve();
const uni = (q) => { const run = async () => { const r = await fetch(UNI + q, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json', ...(process.env.UNISAT_API_KEY ? { authorization: `Bearer ${process.env.UNISAT_API_KEY}` } : {}) } });
    const j = await r.json().catch(() => null); if (!r.ok || !j || j.code !== 0) { const e = new Error(`${r.status} from unisat: ${j?.msg || ''}`.slice(0, 160)); e.status = 502; throw e; } return j.data; };
  const p = uniChain.then(run, run); uniChain = p.then(() => new Promise((ok) => setTimeout(ok, 1150)), () => new Promise((ok) => setTimeout(ok, 1150))); return p; };
const uniFind = async (name) => (await uni(`/info-list?rune=${encodeURIComponent(name)}&start=0&limit=20`))?.detail || [];
// A "not found" is only trusted if the same kind of search can find a rune that is known to exist.
const uniSearchWorks = () => cached('uniSelf', 6 * 3600_000, async () => (await uniFind('UNCOMMONGOODS')).some((r) => r.rune === 'UNCOMMONGOODS'));
async function uniExists(name) {
  const hit = (await uniFind(name)).find((r) => r.rune === name);
  if (hit) return { exists: true, id: hit.runeid || null, name: hit.spacedRune || name, block: hit.height ?? null };
  return (await uniSearchWorks()) ? { exists: false } : { exists: null };
}
// Is a rune name taken? Asks the reference explorer. `exists: null` means it could not be checked.
app.get('/api/:net/rune/:name', wrap(async (req, res) => {
  const n = net(req), name = String(req.params.name).toUpperCase().replace(/[^A-Z]/g, ''); if (!name || name.length > 26) return res.status(400).json({ error: 'Bad name' });
  const out = await cached(`rune${n}${name}`, 20_000, async () => {
    try { const j = await get(`${ORD[n]}/rune/${name}`, { headers: { accept: 'application/json' } }); return { exists: true, id: j.id || null, name: j.entry?.spaced_rune || name, block: j.entry?.block ?? null }; }
    catch (e) { if (e.status === 404) return { exists: false }; }
    if (n === 'mainnet') { try { const j = await get(`https://api.hiro.so/runes/v1/etchings/${name}`); return { exists: true, id: j.id || null, name: j.spaced_name || name, block: j.location?.block_height ?? null }; } catch (e) { if (e.status === 404) return { exists: false }; } }
    if (n === 'mainnet') { try { return await uniExists(name); } catch { /* fall through */ } }
    return { exists: null };
  });
  if (out.exists === null) cache.delete(`rune${n}${name}`);
  res.json(out);
}));
// The latest runes etched, for the explore page.
app.get('/api/:net/runes', wrap(async (req, res) => {
  const n = net(req);
  res.json(await cached('runes' + n, 60_000, async () => {
    if (n === 'mainnet') { try { const j = await get('https://api.hiro.so/runes/v1/etchings?limit=30');
      return { source: 'hiro', runes: (j.results || []).map((r) => ({ id: r.id, name: r.spaced_name || r.name, symbol: r.symbol || '', number: r.number, block: r.location?.block_height ?? null, divisibility: r.divisibility, premine: r.supply?.premine ?? null, mintable: r.supply?.mintable ?? null, minted: r.supply?.total_mints ?? null, cap: r.mint_terms?.cap ?? null, amount: r.mint_terms?.amount ?? null, turbo: !!r.turbo, at: r.location?.timestamp ?? null })) }; } catch { /* fall through */ } }
    try { const j = await get(`${ORD[n]}/runes`, { headers: { accept: 'application/json' } });
      return { source: 'ord', runes: (j.entries || []).slice(0, 30).map(([id, e]) => ({ id, name: e.spaced_rune, symbol: e.symbol || '', number: e.number, block: e.block, divisibility: e.divisibility, premine: String(e.premine ?? ''), mintable: !!e.terms, minted: String(e.mints ?? ''), cap: e.terms?.cap != null ? String(e.terms.cap) : null, amount: e.terms?.amount != null ? String(e.terms.amount) : null, turbo: !!e.turbo, at: e.timestamp ?? null })) }; }
    catch { /* next */ }
    if (n === 'mainnet') { try { const total = (await uni('/info-list?start=0&limit=1'))?.total || 0, d = (await uni(`/info-list?sort=timestamp&start=${Math.max(0, total - 30)}&limit=30`))?.detail || [];
      return { source: 'unisat', total, runes: d.sort((a, b) => (b.height - a.height) || (b.txidx - a.txidx)).map((r) => ({ id: r.runeid, name: r.spacedRune || r.rune, symbol: r.symbol || '', number: r.number, block: r.height ?? null, divisibility: r.divisibility || 0, premine: String(r.premine ?? ''), mintable: !!r.mintable, minted: String(r.mints ?? ''), cap: r.terms?.cap ?? null, amount: r.terms?.amount ?? null, turbo: false, at: r.timestamp || null })) }; } catch { /* none */ } }
    return { source: null, runes: [] };
  }));
}));
app.get('/api/indexers', wrap(async (_q, res) => { const out = {};
  try { out.searchWorks = await uniSearchWorks(); } catch (e) { out.searchWorks = String(e.message); }
  try { out.taken = await uniExists('UNCOMMONGOODS'); } catch (e) { out.taken = String(e.message); }
  try { out.free = await uniExists('ZZQXJKWVPLMNOPQRSAB'); } catch (e) { out.free = String(e.message); }
  try { const d = await uni('/info-list?start=0&limit=1'); out.total = d?.total; } catch (e) { out.total = String(e.message); }
  res.json(out); }));
app.get('/api/health', (_q, res) => res.json({ ok: true }));

app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('index.html')) res.setHeader('cache-control', 'no-cache'); } }));
app.get(/^(?!\/api\/).*/, (_q, res) => res.sendFile(path.join(dist, 'index.html')));
const port = Number(process.env.PORT) || 10900;
app.listen(port, () => console.log(`1a1z on :${port}`));
