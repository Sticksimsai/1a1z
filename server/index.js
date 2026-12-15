// 1A1z's server. It holds no keys and builds no transactions: etchings are made and signed in the browser.
// It serves the site and passes public chain data through (block height, fees, an address's coins, broadcast).
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mountSeal } from './seal.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '200kb' }));
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

const MEMPOOL = { mainnet: process.env.MEMPOOL_MAINNET || 'https://mempool.space/api', signet: process.env.MEMPOOL_SIGNET || 'https://mempool.space/signet/api' };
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
  try { const d = await uni(`/${encodeURIComponent(name)}/info`); if (d?.rune === name) return { exists: true, id: d.runeid || null, name: d.spacedRune || name, block: d.height ?? null }; } catch { /* fall back to the search */ }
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

// ── The wall: runes etched through John Doe. Only a transaction id is accepted; everything shown is read back from the chain. ──
const DATA = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const WALL_FILE = path.join(DATA, 'wall.json');
let wall = new Map(), pool = null;
const wallKey = (n, txid) => `${n}:${txid}`;
async function wallLoad() {
  try { for (const r of JSON.parse(fs.readFileSync(WALL_FILE, 'utf8'))) wall.set(wallKey(r.net, r.txid), r); } catch { /* no file yet */ }
  if (process.env.DATABASE_URL) { try { const { default: pg } = await import('pg'); pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: /render\.com/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined, max: 3 });
      await pool.query('create table if not exists wall (k text primary key, data jsonb not null, at timestamptz default now())'); for (const r of (await pool.query('select data from wall')).rows) wall.set(wallKey(r.data.net, r.data.txid), r.data);
    } catch (e) { console.error('wall db', e.message); pool = null; } }
  console.log(`wall: ${wall.size} runes, store: ${pool ? 'postgres' : 'file'}`);
}
async function wallSave(r) { wall.set(wallKey(r.net, r.txid), r);
  if (pool) { try { await pool.query('insert into wall (k, data) values ($1, $2) on conflict (k) do update set data = excluded.data', [wallKey(r.net, r.txid), r]); } catch (e) { console.error('wall save', e.message); } }
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(WALL_FILE, JSON.stringify([...wall.values()])); } catch { /* read-only disk */ } }
function decodeRunestone(spkHex) {
  const b = Buffer.from(spkHex, 'hex'); if (b[0] !== 0x6a || b[1] !== 0x5d) return null; let i = 2; const parts = [];
  while (i < b.length) { const op = b[i++]; let len; if (op >= 1 && op <= 75) len = op; else if (op === 0x4c) len = b[i++]; else if (op === 0x4d) { len = b.readUInt16LE(i); i += 2; } else return null; parts.push(b.subarray(i, i + len)); i += len; }
  const ints = []; let n = 0n, sh = 0n; for (const byte of Buffer.concat(parts)) { n |= BigInt(byte & 0x7f) << sh; if (byte & 0x80) sh += 7n; else { ints.push(n); n = 0n; sh = 0n; } }
  const f = {}; for (let k = 0; k + 1 < ints.length; k += 2) { if (ints[k] === 0n) break; (f[ints[k]] ??= []).push(ints[k + 1]); }
  const flags = f[2n]?.[0] ?? 0n; if (!(flags & 1n) || f[4n] === undefined) return null;
  let v = f[4n][0] + 1n, letters = ''; while (v > 0n) { v -= 1n; letters = String.fromCharCode(65 + Number(v % 26n)) + letters; v /= 26n; }
  const sp = Number(f[3n]?.[0] ?? 0n); let name = ''; [...letters].forEach((c, k) => { name += c; if (k < letters.length - 1 && (sp >> k) & 1) name += '•'; });
  const div = Number(f[1n]?.[0] ?? 0n), pre = f[6n]?.[0] ?? 0n, unit = 10n ** BigInt(div); let symbol = ''; try { symbol = f[5n] ? String.fromCodePoint(Number(f[5n][0])) : ''; } catch { /* odd symbol */ }
  return { letters, name, symbol, divisibility: div, premine: (pre / unit).toString(), mintable: !!(flags & 2n) };
}
async function wallRead(n, txid) {
  const t = await get(`${MEMPOOL[n]}/tx/${txid}`); let rs = null; for (const o of t.vout || []) { rs = decodeRunestone(o.scriptpubkey || ''); if (rs) break; }
  if (!rs) { const e = new Error('That transaction does not etch a rune.'); e.status = 400; throw e; }
  return { net: n, txid, ...rs, etcher: t.vin?.[0]?.prevout?.scriptpubkey_address || null, confirmed: !!t.status?.confirmed, height: t.status?.block_height ?? null, time: t.status?.block_time ?? null };
}
const wallHits = new Map();
app.post('/api/:net/wall', wrap(async (req, res) => { const n = net(req), txid = String(req.body?.txid || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(txid)) return res.status(400).json({ error: 'Not a transaction id.' });
  const had = wall.get(wallKey(n, txid)); if (had?.confirmed) return res.json({ ok: true, rune: had });
  const now = Date.now(), h = (wallHits.get(req.ip) || []).filter((x) => now - x < 3600_000); if (h.length >= 20) return res.status(429).json({ error: 'Too many. Try later.' }); h.push(now); wallHits.set(req.ip, h);
  const r = { ...(await wallRead(n, txid)), listedAt: had?.listedAt || now }; await wallSave(r); res.json({ ok: true, rune: r }); }));
let wallSwept = 0;
app.get('/api/wall', wrap(async (_q, res) => {
  if (Date.now() - wallSwept > 60_000) { wallSwept = Date.now(); for (const r of [...wall.values()].filter((x) => !x.confirmed).slice(0, 5)) { try { await wallSave({ ...(await wallRead(r.net, r.txid)), listedAt: r.listedAt }); } catch { /* try again next time */ } } }
  res.json({ store: pool ? 'postgres' : 'file', runes: [...wall.values()].sort((a, b) => (b.listedAt || 0) - (a.listedAt || 0)).slice(0, 200) }); }));
// Sealed conversations: an encrypted relay, with the seals anchored on Bitcoin. See server/seal.js.
const seal = mountSeal(app, { get, MEMPOOL, dataDir: DATA });
wallLoad().then(() => seal.load(pool));

app.get('/api/etchy/coin/:mint', wrap(async (req, res) => { const m = req.params.mint; if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)) return res.status(400).json({ error: 'Not a mint.' });
  res.json(await cached('etchy' + m, 20_000, async () => (await get(`https://api.etchy.fun/api/coins/${m}`)).coin || null)); }));
app.get('/api/health', (_q, res) => res.json({ ok: true }));

app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('index.html')) res.setHeader('cache-control', 'no-cache'); } }));
app.get(/^(?!\/api\/).*/, (_q, res) => res.sendFile(path.join(dist, 'index.html')));
const port = Number(process.env.PORT) || 10900;
app.listen(port, () => console.log(`1a1z on :${port}`));
