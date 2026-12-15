// Sealed conversations: the parts the browser and the server must agree on byte for byte.
//
// A conversation is two people, each with a one-time signing key. Every message is encrypted in the browser,
// signed by its sender, and linked into a hash chain. Two commitments mark its edges on Bitcoin:
//   open  = hash of the session id (which itself is a hash of both people's keys)
//   close = hash of the session id, the chain's final head and the number of messages
// A commitment rides in a runestone under an odd tag. The Runes protocol ignores odd tags it does not know,
// so the runestone stays valid and can mint or burn a rune in the same transaction.
import { sha256 } from '@noble/hashes/sha2.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { hex, base64 } from '@scure/base';
import * as btc from '@scure/btc-signer';

export { hex, base64 };
/** The runestone tag the commitment is stored under. Odd, so indexers skip it. 0x4A45. */
export const SEAL_TAG = 19013n;
export const KIND = { open: 1, close: 2, batch: 3 };
export const KIND_NAME = { 1: 'open', 2: 'close', 3: 'batch' };
/** The smallest amount a taproot output may hold. */
export const DUST = 330n;
export const MAX_CT = 8192;      // bytes of ciphertext per message
export const MAX_MSGS = 2000;    // messages per conversation

const te = new TextEncoder();
export const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
export const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
const bytes = (x) => (typeof x === 'string' ? hex.decode(x) : x);
const tagCache = new Map();
/** A hash with a domain label mixed in, so a hash made for one purpose can never be passed off as another. */
export function th(tag, ...parts) {
  let t = tagCache.get(tag); if (!t) { t = sha256(te.encode('johndoe/seal/' + tag)); tagCache.set(tag, t); }
  return sha256(cat(t, t, ...parts.map(bytes)));
}

const isHex = (s, n) => typeof s === 'string' && s.length === n * 2 && /^[0-9a-f]*$/.test(s);
/** A participant's public half: `sign` (32 bytes, signs messages) and `dh` (33 bytes, agrees the encryption key). */
export const isParty = (p) => !!p && isHex(p.sign, 32) && isHex(p.dh, 33);
export const isHash = (s) => isHex(s, 32);
export const isSig = (s) => isHex(s, 64);

export const lobbyId = (a, nonce) => hex.encode(th('lobby', a.sign, a.dh, nonce));
export const sessionId = (a, b, nonce) => hex.encode(th('session', a.sign, a.dh, b.sign, b.dh, nonce));
/** What a sender signs. Covers who, which message of theirs, when, what they had seen, and the ciphertext. */
export const msgHash = (sid, m) => hex.encode(th('msg', sid, Uint8Array.of(m.from), u64(m.n), u64(m.ts), m.seen, sha256(base64.decode(m.ct))));
export const chainNext = (head, mh) => hex.encode(th('chain', head, mh));
export const openCommit = (sid) => hex.encode(th('open', sid));
export const closeCommit = (sid, head, count) => hex.encode(th('close', sid, head, u64(count)));

export const sign = (hashHex, secret) => hex.encode(schnorr.sign(hex.decode(hashHex), secret));
export const verify = (sigHex, hashHex, pubHex) => { try { return schnorr.verify(hex.decode(sigHex), hex.decode(hashHex), hex.decode(pubHex)); } catch { return false; } };

/**
 * The state of a conversation's chain. `push` adds one message after checking all of it: the signature, the
 * sender's own numbering, that they do not claim to have seen something that came later, and the link.
 * Needs no keys. Throws with a plain reason.
 */
export function chain(room) {
  const heads = [room.sid], next = [0, 0], lastSeen = [0, 0], pos = new Map([[room.sid, 0]]);
  const push = (m) => {
    const i = heads.length - 1, who = m?.from === 0 ? room.a : m?.from === 1 ? room.b : null;
    if (!who) throw new Error(`Message ${i + 1} has no valid sender.`);
    if (!Number.isSafeInteger(m.n) || !Number.isSafeInteger(m.ts) || m.ts < 0 || !isHash(m.seen) || !isSig(m.sig) || typeof m.ct !== 'string' || m.ct.length > MAX_CT * 1.4) throw new Error(`Message ${i + 1} is malformed.`);
    if (m.n !== next[m.from]) throw new Error(`Message ${i + 1} is out of order for its sender (a message is missing or repeated).`);
    const seenAt = pos.get(m.seen);
    if (seenAt === undefined || seenAt < lastSeen[m.from]) throw new Error(`Message ${i + 1} was placed before something its sender had not seen yet.`);
    let mh; try { mh = msgHash(room.sid, m); } catch { throw new Error(`Message ${i + 1} is malformed.`); }
    if (!verify(m.sig, mh, who.sign)) throw new Error(`Message ${i + 1} is not signed by its sender.`);
    next[m.from]++; lastSeen[m.from] = seenAt;
    const head = chainNext(heads[i], mh); heads.push(head); pos.set(head, i + 1);
    return head;
  };
  return { heads, next, push, get head() { return heads.at(-1); }, get count() { return heads.length - 1; } };
}
/** Replays a whole conversation from its public parts. Returns the head after each message. */
export function replay(room, msgs) { const c = chain(room); for (const m of msgs) c.push(m); return c.heads; }

// ── Merkle batches: many commitments, one transaction ──
export const leafHash = (kind, commit) => hex.encode(th('leaf', Uint8Array.of(kind), commit));
const node = (l, r) => hex.encode(th('node', l, r));
const levels = (leaves) => { const out = [leaves]; while (out.at(-1).length > 1) { const cur = out.at(-1), up = []; for (let i = 0; i < cur.length; i += 2) up.push(i + 1 < cur.length ? node(cur[i], cur[i + 1]) : cur[i]); out.push(up); } return out; };
export function merkleRoot(leaves) { if (!leaves.length) throw new Error('Nothing to anchor.'); return levels(leaves).at(-1)[0]; }
/** The path from leaf `i` up to the root: each step is a sibling hash and which side it sits on. */
export function merkleProof(leaves, i) {
  const path = []; let k = i;
  for (const lvl of levels(leaves).slice(0, -1)) { const sib = k ^ 1; if (sib < lvl.length) path.push({ h: lvl[sib], side: sib < k ? 'l' : 'r' }); k >>= 1; }
  return path;
}
export function merkleWalk(leaf, path) { let h = leaf; for (const p of path) { if (!isHash(p?.h)) throw new Error('Bad proof.'); h = p.side === 'l' ? node(p.h, h) : node(h, p.h); } return h; }

// ── The commitment inside a runestone ──
const varint = (n, out) => { let v = BigInt(n); while (v >> 7n > 0n) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; } out.push(Number(v)); };
const TAG_MINT = 20n, TAG_POINTER = 22n;
/**
 * OP_RETURN OP_13 <fields>. Fields: the commitment (kind, then the 32 bytes as two 128-bit numbers), and
 * optionally a mint of rune `block:tx` and a pointer saying which output unallocated runes go to.
 * Pointing at the OP_RETURN itself burns them.
 */
export function markerScript({ kind, commit, mint, pointer }) {
  const c = bytes(commit); if (c.length !== 32) throw new Error('A commitment is 32 bytes.');
  if (!KIND_NAME[kind]) throw new Error('Unknown marker kind.');
  const p = [], put = (tag, v) => { varint(tag, p); varint(v, p); };
  if (mint) { put(TAG_MINT, mint.block); put(TAG_MINT, mint.tx); }
  if (pointer !== undefined) put(TAG_POINTER, pointer);
  put(SEAL_TAG, kind); put(SEAL_TAG, BigInt('0x' + hex.encode(c.slice(0, 16)))); put(SEAL_TAG, BigInt('0x' + hex.encode(c.slice(16))));
  if (p.length > 80) throw new Error('Marker too large to relay.');
  return Uint8Array.from([0x6a, 0x5d, ...(p.length < 0x4c ? [p.length] : [0x4c, p.length]), ...p]);
}
/** Reads a commitment back out of an output script. Null if the script is not one of ours. */
export function readMarker(script) {
  const b = bytes(script); if (b.length < 4 || b[0] !== 0x6a || b[1] !== 0x5d) return null;
  const data = []; let i = 2;
  while (i < b.length) { const op = b[i++]; let len; if (op >= 1 && op <= 75) len = op; else if (op === 0x4c) len = b[i++]; else if (op === 0x4d) { len = b[i] | (b[i + 1] << 8); i += 2; } else return null; if (i + len > b.length) return null; for (let k = 0; k < len; k++) data.push(b[i + k]); i += len; }
  const ints = []; let n = 0n, shift = 0n;
  for (const byte of data) { n |= BigInt(byte & 0x7f) << shift; if (byte & 0x80) { shift += 7n; if (shift > 126n) return null; } else { if (n >> 128n) return null; ints.push(n); n = 0n; shift = 0n; } }
  if (shift !== 0n) return null;
  const f = new Map();
  for (let k = 0; k + 1 < ints.length; k += 2) { if (ints[k] === 0n) break; if (!f.has(ints[k])) f.set(ints[k], []); f.get(ints[k]).push(ints[k + 1]); }
  const s = f.get(SEAL_TAG); if (!s || s.length !== 3 || !KIND_NAME[Number(s[0])]) return null;
  const m = f.get(TAG_MINT), ptr = f.get(TAG_POINTER);
  return { kind: Number(s[0]), commit: s[1].toString(16).padStart(32, '0') + s[2].toString(16).padStart(32, '0'), mint: m && m.length >= 2 ? `${m[0]}:${m[1]}` : null, pointer: ptr ? Number(ptr[0]) : null };
}
export const parseRuneId = (s) => { const m = /^(\d{1,9}):(\d{1,6})$/.exec(String(s || '').trim()); return m ? { block: Number(m[1]), tx: Number(m[2]) } : null; };

// ── The transactions that carry a marker ──
const NETS = { mainnet: btc.NETWORK, signet: { bech32: 'tb', pubKeyHash: 0x6f, scriptHash: 0xc4, wif: 0xef } };
export const isNet = (n) => n === 'mainnet' || n === 'signet';
const payTo = (secret, net) => btc.p2tr(schnorr.getPublicKey(secret), undefined, NETS[net]);
export const keyAddress = (secret, net) => payTo(secret, net).address;
export const keyScript = (secret, net) => hex.encode(payTo(secret, net).script);
/**
 * One transaction: spends coins held by `secret`'s address, writes the marker as output 0, and optionally
 * sends `keep` sats back to the same address as output 1. Everything else is the miner's fee.
 */
export function markerTx({ secret, net, inputs, marker, keep }) {
  if (!inputs.length) throw new Error('Nothing to spend.');
  const pay = payTo(secret, net), pub = schnorr.getPublicKey(secret);
  const tx = new btc.Transaction({ version: 2, allowUnknownOutputs: true });
  let total = 0n;
  for (const u of inputs) { tx.addInput({ txid: u.txid, index: u.vout, witnessUtxo: { script: pay.script, amount: BigInt(u.value) }, tapInternalKey: pub, sequence: 0xfffffffd }); total += BigInt(u.value); }
  tx.addOutput({ script: marker, amount: 0n });
  if (keep !== undefined) { if (keep < DUST) throw new Error('The amount kept back is too small to exist as an output.'); tx.addOutput({ script: pay.script, amount: keep }); }
  const fee = total - (keep ?? 0n); if (fee <= 0n) throw new Error('Not enough to pay the fee.');
  tx.sign(secret); tx.finalize();
  return { hex: tx.hex, txid: tx.id, vsize: tx.vsize, fee };
}
const PROBE = new Uint8Array(32).fill(9), PROBE_IN = [{ txid: '00'.repeat(32), vout: 0, value: 1_000_000n }];
export function markerVsize({ kind, mint, pointer, keep, inputs = 1 }) {
  const marker = markerScript({ kind, commit: 'ff'.repeat(32), mint, pointer });
  return markerTx({ secret: PROBE, net: 'mainnet', inputs: Array.from({ length: inputs }, (_, i) => ({ ...PROBE_IN[0], vout: i })), marker, keep: keep ? 1000n : undefined }).vsize;
}
const feeFor = (vsize, rate) => BigInt(Math.ceil(vsize * rate));
/**
 * What a pair of individual seals costs. The opening transaction sets aside `budget` sats in its second
 * output; the closing transaction spends exactly that, all of it as fee. The budget is padded so the close
 * still gets mined if fees rise while the conversation is open.
 */
export function sealCost(rate, mint) {
  const openVsize = markerVsize({ kind: KIND.open, mint, keep: true }), closeVsize = markerVsize({ kind: KIND.close, pointer: 0 });
  const closeFee = feeFor(closeVsize, rate * 1.5), budget = closeFee > DUST ? closeFee : DUST, openFee = feeFor(openVsize, rate);
  return { openVsize, closeVsize, openFee, budget, total: openFee + budget };
}
/** The opening seal: commits to the session, mints one unit of the seal rune (if there is one) into output 1. */
export function openTx({ secret, net, inputs, sid, mint, budget }) {
  return markerTx({ secret, net, inputs, marker: markerScript({ kind: KIND.open, commit: openCommit(sid), mint }), keep: budget });
}
/** The closing seal: spends the opening seal's output, commits to the transcript, and burns the unit. */
export function closeTx({ secret, net, open, sid, head, count }) {
  return markerTx({ secret, net, inputs: [{ txid: open.txid, vout: 1, value: open.value }], marker: markerScript({ kind: KIND.close, commit: closeCommit(sid, head, count), pointer: 0 }) });
}
/** A batch: one root for many commitments. Change goes back to the anchor address; dust-sized change is left to the fee. */
export function batchTx({ secret, net, inputs, root, rate }) {
  const marker = markerScript({ kind: KIND.batch, commit: root }), total = inputs.reduce((n, u) => n + BigInt(u.value), 0n);
  const withChange = markerTx({ secret, net, inputs, marker, keep: total > DUST * 2n ? total - 1n : undefined });
  const change = total - feeFor(withChange.vsize, rate);
  if (change >= DUST) return markerTx({ secret, net, inputs, marker, keep: change });
  const bare = markerTx({ secret, net, inputs, marker });
  if (total < feeFor(bare.vsize, rate)) throw new Error('The anchor address holds too little to pay for a batch.');
  return bare;
}
