// A stand-in for mempool.space, for local runs only. Remembers broadcast transactions; "mines" them on request.
import http from 'node:http';
import * as btc from '@scure/btc-signer';
import { hex } from '@scure/base';
const txs = new Map(), utxos = new Map(); let height = 978000;
const body = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => ok(b)); });
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname, json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }, text = (t, code = 200) => { res.writeHead(code); res.end(String(t)); };
  let m;
  if (p === '/blocks/tip/height') return text(height);
  if (p === '/v1/fees/recommended') return json({ fastestFee: 5, halfHourFee: 3, hourFee: 2, economyFee: 1, minimumFee: 1 });
  if (p === '/mine') { height++; for (const t of txs.values()) if (!t.status.confirmed) t.status = { confirmed: true, block_height: height, block_time: Math.floor(Date.now() / 1000) }; for (const l of utxos.values()) for (const x of l) if (!x.status.confirmed) x.status = { confirmed: true, block_height: height }; return json({ height }); }
  if ((m = /^\/fund\/(\w+)\/(\d+)$/.exec(p))) { const l = utxos.get(m[1]) || []; l.push({ txid: hex.encode(crypto.getRandomValues(new Uint8Array(32))), vout: 0, value: Number(m[2]), status: { confirmed: u.searchParams.has('confirmed'), block_height: height } }); utxos.set(m[1], l); return json(l); }
  if ((m = /^\/address\/(\w+)\/utxo$/.exec(p))) return json(utxos.get(m[1]) || []);
  if (p === '/tx' && req.method === 'POST') { const raw = await body(req); let tx; try { tx = btc.Transaction.fromRaw(hex.decode(raw), { allowUnknownOutputs: true, disableScriptCheck: true }); } catch { return text('bad tx', 400); }
    const vin = []; for (let i = 0; i < tx.inputsLength; i++) { const x = tx.getInput(i); vin.push({ txid: hex.encode(x.txid), vout: x.index }); for (const l of utxos.values()) { const k = l.findIndex((y) => y.txid === hex.encode(x.txid) && y.vout === x.index); if (k >= 0) l.splice(k, 1); } }
    const vout = []; for (let i = 0; i < tx.outputsLength; i++) { const o = tx.getOutput(i); vout.push({ scriptpubkey: hex.encode(o.script), value: Number(o.amount) });
      if (o.script[0] !== 0x6a) { let a; try { a = btc.Address(btc.NETWORK).encode(btc.OutScript.decode(o.script)); } catch { a = null; } if (a) { const l = utxos.get(a) || []; l.push({ txid: tx.id, vout: i, value: Number(o.amount), status: { confirmed: false } }); utxos.set(a, l); } } }
    txs.set(tx.id, { txid: tx.id, vin, vout, status: { confirmed: false } }); return text(tx.id); }
  if ((m = /^\/tx\/([0-9a-f]{64})\/status$/.exec(p))) { const t = txs.get(m[1]); return t ? json(t.status) : text('not found', 404); }
  if ((m = /^\/tx\/([0-9a-f]{64})$/.exec(p))) { const t = txs.get(m[1]); return t ? json(t) : text('not found', 404); }
  text('not found', 404);
}).listen(10901, () => console.log('fake mempool on 10901'));
