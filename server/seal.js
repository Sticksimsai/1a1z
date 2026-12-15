// Sealed conversations, server side.
//
// The server is a relay and a notary. It stores encrypted messages it cannot read, checks that each one is
// signed and in order, and keeps the record of who sealed what. It never sees a message key: those are
// agreed between the two browsers, using a secret that only travels in the invite link.
//
// It does one thing with money, and only if the operator sets it up: SEAL_ANCHOR_KEY is a small wallet the
// operator funds, used to write one Bitcoin transaction per batch of seals. No user funds ever touch it.
import fs from 'node:fs';
import path from 'node:path';
import * as btc from '@scure/btc-signer';
import * as S from '../shared/seal.js';

const { hex } = S;
const HOUR = 3600_000, DAY = 24 * HOUR;
const fail = (status, message) => { const e = new Error(message); e.status = status; e.plain = true; return e; };

export function mountSeal(app, { get, MEMPOOL, dataDir }) {
  const NET = S.isNet(process.env.SEAL_NET) ? process.env.SEAL_NET : 'mainnet';
  const RUNE = S.parseRuneId(process.env.SEAL_RUNE), RUNE_NAME = String(process.env.SEAL_RUNE_NAME || '').slice(0, 60) || null;
  const EVERY = Math.max(10, Number(process.env.SEAL_ANCHOR_MINUTES) || 360) * 60_000;
  const MAX_RATE = Math.max(1, Number(process.env.SEAL_MAX_FEERATE) || 25);
  const KEEP_DAYS = Math.max(1, Number(process.env.SEAL_KEEP_DAYS) || 30);
  let anchorKey = null;
  if (process.env.SEAL_ANCHOR_KEY) { if (/^[0-9a-f]{64}$/.test(process.env.SEAL_ANCHOR_KEY)) anchorKey = hex.decode(process.env.SEAL_ANCHOR_KEY); else console.error('seal: SEAL_ANCHOR_KEY must be 64 hex characters. Batching is off.'); }
  const anchorAddress = anchorKey ? S.keyAddress(anchorKey, NET) : null;

  const lobbies = new Map(), rooms = new Map(), batches = new Map(), waiters = new Map();
  let pool = null, dirty = false, lastNote = '';
  const FILE = path.join(dataDir, 'seal.json');

  // ── storage: Postgres when there is one, a file otherwise ──
  const meta = (r) => ({ sid: r.sid, lobby: r.lobby, a: r.a, b: r.b, nonce: r.nonce, tag: r.tag, joinSig: r.joinSig, at: r.at, touched: r.touched, close: r.close, anchors: r.anchors, dropped: r.dropped || undefined, kept: r.dropped ? { count: r.count, head: r.head } : undefined });
  const q = (sql, args) => { if (!pool) return; pool.query(sql, args).catch((e) => console.error('seal db', e.message)); };
  const up = (table, key, data) => q(`insert into ${table} (k, data) values ($1, $2) on conflict (k) do update set data = excluded.data`, [key, data]);
  const flush = () => { if (!dirty || pool) return; dirty = false;
    try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ lobbies: [...lobbies.values()], rooms: [...rooms.values()].map((r) => ({ ...meta(r), msgs: r.msgs })), batches: [...batches.values()] })); } catch { /* read-only disk */ } };
  setInterval(flush, 1500).unref();
  const saveLobby = (l) => { dirty = true; up('seal_lobbies', l.id, l); };
  const saveRoom = (r) => { dirty = true; up('seal_rooms', r.sid, meta(r)); };
  const saveMsg = (r, i) => { dirty = true; q('insert into seal_msgs (sid, i, data) values ($1, $2, $3) on conflict do nothing', [r.sid, i, r.msgs[i]]); };
  const saveBatch = (b) => { dirty = true; up('seal_batches', b.root, b); };

  function revive(m, msgs) {
    const r = { ...m, msgs: [], dropped: !!m.dropped, anchors: m.anchors || { open: {}, close: {} }, ver: Date.now() };
    const c = S.chain(r);
    if (!r.dropped) { for (const x of msgs) { try { c.push(x); r.msgs.push(x); } catch (e) { console.error(`seal: room ${r.sid.slice(0, 8)} stops at message ${r.msgs.length + 1}: ${e.message}`); break; } } }
    Object.defineProperties(r, { chain: { value: c, enumerable: false }, count: { get: () => (r.dropped ? m.kept?.count ?? 0 : c.count), enumerable: false }, head: { get: () => (r.dropped ? m.kept?.head ?? r.sid : c.head), enumerable: false } });
    delete r.kept; rooms.set(r.sid, r); return r;
  }
  async function load(pg) {
    try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); for (const l of j.lobbies || []) lobbies.set(l.id, l); for (const r of j.rooms || []) revive(r, r.msgs || []); for (const b of j.batches || []) batches.set(b.root, b); } catch { /* no file yet */ }
    if (pg) { try {
      await pg.query('create table if not exists seal_lobbies (k text primary key, data jsonb not null)');
      await pg.query('create table if not exists seal_rooms (k text primary key, data jsonb not null)');
      await pg.query('create table if not exists seal_batches (k text primary key, data jsonb not null)');
      await pg.query('create table if not exists seal_msgs (sid text not null, i int not null, data jsonb not null, primary key (sid, i))');
      for (const x of (await pg.query('select data from seal_lobbies')).rows) lobbies.set(x.data.id, x.data);
      for (const x of (await pg.query('select data from seal_batches')).rows) batches.set(x.data.root, x.data);
      const by = new Map(); for (const x of (await pg.query('select sid, data from seal_msgs order by sid, i')).rows) { if (!by.has(x.sid)) by.set(x.sid, []); by.get(x.sid).push(x.data); }
      for (const x of (await pg.query('select data from seal_rooms')).rows) revive(x.data, by.get(x.data.sid) || []);
      pool = pg;
    } catch (e) { console.error('seal db', e.message); } }
    console.log(`seal: ${rooms.size} conversations, ${batches.size} batches, net ${NET}, store ${pool ? 'postgres' : 'file'}, rune ${RUNE ? `${RUNE.block}:${RUNE.tx}` : 'none'}, batching ${anchorAddress ? `on (${anchorAddress})` : 'off'}`);
    setInterval(() => tick().catch((e) => console.error('seal tick', e.message)), Math.max(1, Number(process.env.SEAL_TICK_SECONDS) || 120) * 1000).unref();
  }

  // ── helpers ──
  const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res)).catch((e) => { if (!e.plain) console.error('seal', e.message); if (!res.headersSent) res.status(e.status || 502).json({ error: e.plain ? e.message : 'Something went wrong on our side. Try again.' }); });
  const hits = new Map();
  const limit = (key, max, ms) => { const now = Date.now(), h = (hits.get(key) || []).filter((t) => now - t < ms); if (h.length >= max) throw fail(429, 'Too many requests. Wait a moment.'); h.push(now); hits.set(key, h); };
  const bump = (r) => { r.ver++; r.touched = Date.now(); const w = waiters.get(r.sid); if (w) { waiters.delete(r.sid); for (const f of w) f(); } };
  const view = (r, after = 0) => ({ sid: r.sid, a: r.a, b: r.b, nonce: r.nonce, joinSig: r.joinSig, at: r.at, ver: r.ver, count: r.count, head: r.head, close: r.close, anchors: r.anchors, dropped: r.dropped,
    msgs: r.dropped ? [] : r.msgs.slice(after).map((m, k) => ({ ...m, i: after + k })) });
  const room = (req) => { const r = S.isHash(req.params.sid) ? rooms.get(req.params.sid) : null; if (!r) throw fail(404, 'No such conversation. It may have expired.'); return r; };
  const queue = (r, edge) => { r.anchors[edge].batch = { status: 'queued', at: Date.now() }; };
  const commitOf = (r, edge) => (edge === 'open' ? S.openCommit(r.sid) : S.closeCommit(r.sid, r.close.head, r.close.count));
  const kindOf = (edge) => (edge === 'open' ? S.KIND.open : S.KIND.close);

  // ── what the site needs to know ──
  app.get('/api/seal/config', wrap(async (_q, res) => {
    let sealed = 0, anchored = 0; for (const r of rooms.values()) { if (r.close) sealed++; if (r.anchors.close?.batch?.txid || r.anchors.close?.own?.txid) anchored++; }
    res.json({ net: NET, rune: RUNE ? { id: `${RUNE.block}:${RUNE.tx}`, name: RUNE_NAME } : null, batch: { on: !!anchorAddress, address: anchorAddress, everyMinutes: EVERY / 60_000, maxFeeRate: MAX_RATE, note: lastNote || null },
      keepDays: KEEP_DAYS, limits: { messages: S.MAX_MSGS, bytes: S.MAX_CT }, stats: { conversations: rooms.size, sealed, anchored, batches: batches.size } });
  }));

  // ── opening: one person waits in a lobby, the other joins with the invite ──
  app.post('/api/seal/lobby', wrap(async (req, res) => {
    const { a, nonce, sig } = req.body || {};
    if (!S.isParty(a) || !/^[0-9a-f]{32}$/.test(nonce || '') || !S.isSig(sig)) throw fail(400, 'Bad request.');
    const id = S.lobbyId(a, nonce); if (!S.verify(sig, id, a.sign)) throw fail(400, 'Bad signature.');
    if (!lobbies.has(id)) { limit('lobby' + req.ip, 30, HOUR); const l = { id, a, nonce, at: Date.now(), sid: null }; lobbies.set(id, l); saveLobby(l); }
    res.json({ id });
  }));
  const lobbyView = (l) => { const r = l.sid ? rooms.get(l.sid) : null; return r ? { state: 'joined', sid: r.sid, b: r.b, tag: r.tag, joinSig: r.joinSig } : { state: 'waiting' }; };
  app.get('/api/seal/lobby/:id', wrap(async (req, res) => {
    const l = S.isHash(req.params.id) ? lobbies.get(req.params.id) : null; if (!l) throw fail(404, 'This invite has expired or never existed.');
    if (!l.sid && req.query.wait) await new Promise((ok) => { const key = 'lobby' + l.id, set = waiters.get(key) || new Set(); waiters.set(key, set); const done = () => { clearTimeout(t); set.delete(done); ok(); }; const t = setTimeout(done, 25_000); set.add(done); res.on('close', done); });
    res.json(lobbyView(l));
  }));
  app.post('/api/seal/lobby/:id/join', wrap(async (req, res) => {
    const l = S.isHash(req.params.id) ? lobbies.get(req.params.id) : null; if (!l) throw fail(404, 'This invite has expired or never existed.');
    const { b, tag, sig } = req.body || {};
    if (!S.isParty(b) || !S.isHash(tag) || !S.isSig(sig)) throw fail(400, 'Bad request.');
    if (b.sign === l.a.sign) throw fail(400, 'You cannot join your own invite. Send the link to the other person.');
    const sid = S.sessionId(l.a, b, l.nonce);
    if (l.sid) { if (l.sid === sid) return res.json({ sid }); throw fail(409, 'Someone has already joined with this invite. An invite works once.'); }
    if (!S.verify(sig, sid, b.sign)) throw fail(400, 'Bad signature.');
    const now = Date.now(), r = revive({ sid, lobby: l.id, a: l.a, b, nonce: l.nonce, tag, joinSig: sig, at: now, touched: now, close: null, anchors: { open: {}, close: {} } }, []);
    queue(r, 'open'); l.sid = sid; saveLobby(l); saveRoom(r);
    const w = waiters.get('lobby' + l.id); if (w) { waiters.delete('lobby' + l.id); for (const f of w) f(); }
    res.json({ sid });
  }));

  // ── the conversation ──
  app.get('/api/seal/room/:sid', wrap(async (req, res) => {
    const r = room(req), after = Math.max(0, Math.floor(Number(req.query.after) || 0)), ver = Number(req.query.ver) || 0;
    if (req.query.wait && ver === r.ver) await new Promise((ok) => { const set = waiters.get(r.sid) || new Set(); waiters.set(r.sid, set); const done = () => { clearTimeout(t); set.delete(done); ok(); }; const t = setTimeout(done, 25_000); set.add(done); res.on('close', done); });
    res.json(view(r, after));
  }));
  app.post('/api/seal/room/:sid/msg', wrap(async (req, res) => {
    const r = room(req), b = req.body || {};
    if (r.close) throw fail(423, 'This conversation is sealed. Nothing more can be added.');
    if (r.dropped) throw fail(410, 'This conversation has expired.');
    if (r.count >= S.MAX_MSGS) throw fail(413, `A conversation holds ${S.MAX_MSGS} messages at most. Seal this one and open another.`);
    limit('msg' + r.sid, 40, 20_000);
    const m = { from: b.from, n: b.n, ts: b.ts, seen: b.seen, ct: b.ct, sig: b.sig };
    if (typeof m.ct !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(m.ct) || m.ct.length > Math.ceil(S.MAX_CT / 3) * 4 + 4) throw fail(400, 'That message is too long or malformed.');
    try { r.chain.push(m); } catch (e) { throw fail(409, e.message); }
    r.msgs.push({ ...m, at: Date.now() }); saveMsg(r, r.msgs.length - 1); bump(r); saveRoom(r);
    res.json({ i: r.count - 1, head: r.head, ver: r.ver });
  }));
  // Sealing: either person signs the final state. The other can add their signature to the same state afterwards.
  app.post('/api/seal/room/:sid/close', wrap(async (req, res) => {
    const r = room(req), { from, head, count, sig } = req.body || {};
    if (r.dropped) throw fail(410, 'This conversation has expired.');
    const who = from === 0 ? r.a : from === 1 ? r.b : null; if (!who || !S.isHash(head) || !Number.isSafeInteger(count) || !S.isSig(sig)) throw fail(400, 'Bad request.');
    const at = r.close || { head: r.head, count: r.count };
    if (head !== at.head || count !== at.count) throw fail(409, r.close ? 'This conversation was already sealed at a different point.' : 'A new message arrived. Read it, then seal again.');
    if (!S.verify(sig, S.closeCommit(r.sid, head, count), who.sign)) throw fail(400, 'Bad signature.');
    if (!r.close) { r.close = { head, count, at: Date.now(), sigs: [null, null] }; queue(r, 'close'); }
    r.close.sigs[from] = sig; bump(r); saveRoom(r);
    res.json(view(r, r.count));
  }));

  // ── an individual seal: a transaction built and signed in the browser. Checked here before it is sent on. ──
  app.post('/api/seal/room/:sid/own', wrap(async (req, res) => {
    const r = room(req), edge = req.body?.edge, raw = String(req.body?.hex || '');
    if (edge !== 'open' && edge !== 'close') throw fail(400, 'Bad request.');
    if (!/^([0-9a-f]{2}){100,2000}$/.test(raw)) throw fail(400, 'That is not a transaction.');
    if (edge === 'close' && !r.close) throw fail(409, 'Seal the conversation first.');
    if (edge === 'open' && r.close) throw fail(409, 'This conversation is already sealed. An opening seal has to be made while it is open.');
    if (r.anchors[edge].own) throw fail(409, 'This seal is already on its way to Bitcoin.');
    let tx; try { tx = btc.Transaction.fromRaw(hex.decode(raw), { allowUnknownOutputs: true, allowUnknownInputs: true, disableScriptCheck: true }); } catch { throw fail(400, 'That is not a transaction.'); }
    const mark = tx.outputsLength ? S.readMarker(tx.getOutput(0).script) : null;
    if (!mark || mark.kind !== kindOf(edge) || mark.commit !== commitOf(r, edge)) throw fail(400, 'That transaction does not carry this conversation\'s seal.');
    const own = { txid: tx.id, status: 'sent', at: Date.now(), height: null, time: null, mint: mark.mint };
    if (edge === 'open') { if (tx.outputsLength < 2) throw fail(400, 'An opening seal needs a second output to hold the unit.'); own.value = Number(tx.getOutput(1).amount); }
    else { const o = r.anchors.open.own, i = tx.getInput(0); if (!o || hex.encode(i.txid) !== o.txid || i.index !== 1) throw fail(400, 'A closing seal has to spend the opening seal\'s output.'); }
    limit('own' + r.sid, 6, HOUR);
    const sent = await fetch(`${MEMPOOL[NET]}/tx`, { method: 'POST', body: raw, headers: { 'content-type': 'text/plain' }, signal: AbortSignal.timeout(15_000) }), body = await sent.text();
    if (!sent.ok && !/already|known/i.test(body)) throw fail(400, `The network refused it: ${body.slice(0, 200) || sent.status}`);
    r.anchors[edge].own = own; bump(r); saveRoom(r);
    res.json(view(r, r.count));
  }));

  // What a transaction says, for anyone checking a transcript. Read straight from the chain.
  const txCache = new Map();
  app.get('/api/seal/lookup/:txid', wrap(async (req, res) => {
    const id = req.params.txid; if (!S.isHash(id)) throw fail(400, 'Not a transaction id.');
    const c = txCache.get(id); if (c && Date.now() - c.at < (c.v.confirmed ? 60_000 : 3_000)) return res.json({ net: NET, ...c.v });
    let v; try { const t = await get(`${MEMPOOL[NET]}/tx/${id}`);
      v = { seen: true, confirmed: !!t.status?.confirmed, height: t.status?.block_height ?? null, time: t.status?.block_time ?? null, marker: t.vout?.[0] ? S.readMarker(t.vout[0].scriptpubkey || '') : null, outputs: t.vout?.length || 0, spends: (t.vin || []).map((i) => `${i.txid}:${i.vout}`) };
    } catch (e) { if (e.status !== 404) throw e; v = { seen: false }; }
    if (txCache.size > 500) txCache.clear(); txCache.set(id, { at: Date.now(), v }); res.json({ net: NET, ...v });
  }));

  // ── batches: every so often, one transaction for every seal that is waiting ──
  async function confirmations() {
    const status = async (txid) => { try { const s = await get(`${MEMPOOL[NET]}/tx/${txid}/status`); return s.confirmed ? { height: s.block_height, time: s.block_time } : null; } catch { return null; } };
    for (const b of batches.values()) { if (b.status !== 'sent') continue; const s = await status(b.txid); if (!s) continue;
      b.status = 'confirmed'; b.height = s.height; b.time = s.time; saveBatch(b);
      for (const x of b.leaves) { const r = rooms.get(x.sid), a = r?.anchors[x.edge].batch; if (a && a.txid === b.txid) { a.status = 'confirmed'; a.height = s.height; a.time = s.time; bump(r); saveRoom(r); } } }
    let n = 0;
    for (const r of rooms.values()) for (const edge of ['open', 'close']) { const o = r.anchors[edge]?.own; if (!o || o.status !== 'sent' || n >= 12) continue; n++; const s = await status(o.txid); if (s) { o.status = 'confirmed'; o.height = s.height; o.time = s.time; bump(r); saveRoom(r); } }
  }
  async function batch() {
    if (!anchorKey) return;
    if ([...batches.values()].some((b) => b.status === 'sent')) { lastNote = 'Waiting for the last batch to confirm.'; return; }
    const last = Math.max(0, ...[...batches.values()].map((b) => b.at)); if (Date.now() - last < EVERY) return;
    const want = [];
    for (const r of rooms.values()) for (const edge of ['open', 'close']) { if (r.anchors[edge]?.batch?.status === 'queued' && (edge === 'open' || r.close)) want.push({ sid: r.sid, edge, leaf: S.leafHash(kindOf(edge), commitOf(r, edge)) }); }
    if (!want.length) { lastNote = ''; return; }
    want.sort((x, y) => (x.leaf < y.leaf ? -1 : 1));
    const coins = (await get(`${MEMPOOL[NET]}/address/${anchorAddress}/utxo`)).filter((u) => u.status?.confirmed).map((u) => ({ txid: u.txid, vout: u.vout, value: BigInt(u.value) }));
    if (!coins.length) { lastNote = 'The batch wallet is empty.'; return; }
    const rate = Number((await get(`${MEMPOOL[NET]}/v1/fees/recommended`)).halfHourFee) || 2;
    if (rate > MAX_RATE) { lastNote = `Fees are at ${rate} sat/vB, above the ${MAX_RATE} limit. Waiting.`; return; }
    const leaves = want.map((x) => x.leaf), root = S.merkleRoot(leaves);
    let tx; try { tx = S.batchTx({ secret: anchorKey, net: NET, inputs: coins.slice(0, 20), root, rate }); } catch (e) { lastNote = e.message; return; }
    const sent = await fetch(`${MEMPOOL[NET]}/tx`, { method: 'POST', body: tx.hex, headers: { 'content-type': 'text/plain' }, signal: AbortSignal.timeout(15_000) }), body = await sent.text();
    if (!sent.ok) { lastNote = `The network refused the batch: ${body.slice(0, 160)}`; console.error('seal batch', lastNote); return; }
    const b = { root, txid: tx.txid, at: Date.now(), status: 'sent', height: null, time: null, rate, fee: Number(tx.fee), leaves: want }; batches.set(root, b); saveBatch(b); lastNote = '';
    want.forEach((x, i) => { const r = rooms.get(x.sid); r.anchors[x.edge].batch = { status: 'sent', root, txid: tx.txid, path: S.merkleProof(leaves, i), height: null, time: null }; bump(r); saveRoom(r); });
    console.log(`seal: batch ${tx.txid} carries ${want.length} seals, ${tx.fee} sats`);
  }
  // Old ciphertext is dropped. The seals and their proofs are kept; the people in the conversation keep the transcript.
  function prune() {
    const now = Date.now();
    for (const l of lobbies.values()) if (!l.sid && now - l.at > 2 * DAY) { lobbies.delete(l.id); q('delete from seal_lobbies where k = $1', [l.id]); dirty = true; }
    for (const r of rooms.values()) { if (r.dropped) continue; const idle = now - (r.close?.at || r.touched || r.at);
      if (idle > (r.close ? KEEP_DAYS : KEEP_DAYS * 3) * DAY) { const kept = { count: r.count, head: r.head }; r.msgs.length = 0; rooms.delete(r.sid); revive({ ...meta(r), dropped: true, kept }, []); saveRoom(rooms.get(r.sid)); q('delete from seal_msgs where sid = $1', [r.sid]); } }
  }
  let ticking = false;
  async function tick() { if (ticking) return; ticking = true; try { prune(); await confirmations(); await batch(); } finally { ticking = false; } }

  return { load, tick, rooms, batches };
}
