// Sealed conversations. Two halves:
//  1. The conversation itself: keys, encryption, signatures, the hash chain, Merkle batches.
//  2. The transactions that mark it on Bitcoin. Each is handed to the same checker the etching tests use
//     (the reference `ordinals` crate and Bitcoin's consensus library): it must be a valid spend and a real
//     runestone, never a cenotaph, with the mint or burn the design calls for.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import * as S from '../shared/seal.js';
import { keysOf, random, encodeInvite, decodeInvite, joinTag, dirKeys, seal, unseal, envelope, fingerprint } from '../src/seal/crypto';
import { checkTranscript, type Transcript } from '../src/seal/transcript';

const CHECK = process.env.RUNECHECK || '/home/claude/runecheck/target/release/runecheck';
const check = (txHex: string, prev: [string, bigint][], height = 978000) => JSON.parse(execFileSync(CHECK, [txHex, prev[0][0], String(prev[0][1]), String(height), ...prev.slice(1).flatMap(([s, v]) => [s, String(v)])]).toString());
let n = 0; const ok = (name: string) => { n++; console.log('  ok', name); };
const throws = async (f: () => unknown, re: RegExp) => { try { await f(); } catch (e) { assert.match((e as Error).message, re); return; } assert.fail('expected it to be refused'); };

// ── the conversation ──
const A = keysOf('01'.repeat(32)), B = keysOf('02'.repeat(32)), nonce = '0a'.repeat(16), secret = '5e'.repeat(32);
const inv = decodeInvite(encodeInvite({ a: A.pub, nonce, secret }));
assert.deepEqual(inv, { a: A.pub, nonce, secret }); assert.throws(() => decodeInvite('abc')); assert.throws(() => decodeInvite(encodeInvite({ a: A.pub, nonce, secret }).slice(0, -4)));
const sid = S.sessionId(A.pub, B.pub, nonce), room = { sid, a: A.pub, b: B.pub };
assert.notEqual(sid, S.sessionId(B.pub, A.pub, nonce)); assert.notEqual(S.openCommit(sid), sid);
const kA = dirKeys(A.dh, B.pub.dh, secret, sid), kB = dirKeys(B.dh, A.pub.dh, secret, sid);
assert.deepEqual(kA, kB); assert.notEqual(kA[0], kA[1]);
assert.notDeepEqual(dirKeys(A.dh, B.pub.dh, '5f'.repeat(32), sid), kA, 'the invite secret is part of the key');
assert.notEqual(joinTag(secret, sid), joinTag('00'.repeat(32), sid));
assert.match(fingerprint(sid), /^([0-9a-f]{4} ){3}[0-9a-f]{4}$/);
ok('both people derive the same keys; the server, lacking the invite secret, cannot');

const ct = await seal(kA[0], sid, 0, 0, 'hello ₿ 👤');
assert.equal(await unseal(kB[0], sid, 0, 0, ct), 'hello ₿ 👤');
assert.equal(S.base64.decode(ct).length, 256 + 16); assert.equal(S.base64.decode(await seal(kA[0], sid, 0, 1, 'x'.repeat(300))).length, 512 + 16);
await throws(() => unseal(kB[1], sid, 0, 0, ct), /decrypt/); await throws(() => unseal(kB[0], sid, 0, 1, ct), /decrypt/); await throws(() => unseal(kB[0], sid, 1, 0, ct), /decrypt/);
{ const bad = S.base64.decode(ct); bad[40] ^= 1; await throws(() => unseal(kB[0], sid, 0, 0, S.base64.encode(bad)), /decrypt/); }
await throws(() => seal(kA[0], sid, 0, 0, 'x'.repeat(9000)), /too long/);
ok('messages encrypt, pad to 256-byte steps, and fail closed on the wrong key, number, sender or a flipped bit');

// a conversation: A, B, B, A
const script: [0 | 1, string][] = [[0, 'you there?'], [1, 'yes'], [1, 'send it'], [0, 'done']];
const msgs: S.Envelope[] = []; let heads = [sid]; const count = [0, 0];
for (const [from, text] of script) {
  msgs.push(await envelope({ keys: from ? B : A, key: kA[from], sid, from, n: count[from]++, seen: heads.at(-1)!, text, ts: 1_800_000_000_000 + msgs.length }));
  heads = S.replay(room, msgs);
}
assert.equal(heads.length, 5);
const clone = () => msgs.map((m) => ({ ...m }));
{ const t = clone(); const b = S.base64.decode(t[1].ct); b[3] ^= 1; t[1].ct = S.base64.encode(b); assert.throws(() => S.replay(room, t), /not signed/); }
{ const t = clone(); t[2].ts += 1; assert.throws(() => S.replay(room, t), /not signed/); }
{ const t = clone(); t.splice(1, 1); assert.throws(() => S.replay(room, t), /out of order/); }
{ const t = clone(); [t[2], t[3]] = [t[3], t[2]]; assert.throws(() => S.replay(room, t), /had not seen|out of order/); }
{ const t = clone(); t[3].from = 1; assert.throws(() => S.replay(room, t), /out of order|not signed/); }
{ const t = clone(); t.push({ ...t[3] }); assert.throws(() => S.replay(room, t), /out of order/); }
assert.throws(() => S.replay({ ...room, a: B.pub }, msgs), /not signed/);
ok('the chain replays; an edit, a drop, a swap, a replay or a forged sender each break it');

// the transcript file, checked the way the Verify page does
const head = heads.at(-1)!, cc = S.closeCommit(sid, head, msgs.length);
const leaves = [S.leafHash(1, 'aa'.repeat(32)), S.leafHash(S.KIND.open, S.openCommit(sid)), S.leafHash(2, 'bb'.repeat(32)), S.leafHash(S.KIND.close, cc), S.leafHash(1, 'cc'.repeat(32))], root = S.merkleRoot(leaves);
for (let i = 0; i < leaves.length; i++) assert.equal(S.merkleWalk(leaves[i], S.merkleProof(leaves, i)), root);
assert.notEqual(S.merkleWalk(leaves[0], S.merkleProof(leaves, 1)), root); assert.equal(S.merkleRoot([leaves[0]]), leaves[0]);
const T: Transcript = { app: 'johndoe', kind: 'sealed-transcript', v: 1, net: 'mainnet', nonce, a: A.pub, b: B.pub, joinSig: S.sign(sid, B.sign), msgs,
  close: { head, count: msgs.length, at: 1, sigs: [S.sign(cc, A.sign), S.sign(cc, B.sign)] }, keys: kA,
  anchors: { open: { batch: { root, txid: 'ee'.repeat(32), path: S.merkleProof(leaves, 1) } }, close: { batch: { root, txid: 'ee'.repeat(32), path: S.merkleProof(leaves, 3) } } } };
{ const r = await checkTranscript(T); assert.equal(r.ok, true, JSON.stringify(r.checks.filter((c) => c.state === 'bad'))); assert.equal(r.sealedBy, 'both'); assert.deepEqual(r.texts, script.map((s) => s[1]));
  assert.deepEqual(r.claims.map((c) => [c.edge, c.mode, c.commit]), [['open', 'batch', root], ['close', 'batch', root]]); }
{ const r = await checkTranscript({ ...T, close: { ...T.close!, sigs: [T.close!.sigs[0], null] } }); assert.equal(r.ok, true); assert.equal(r.sealedBy, 'a'); }
{ const r = await checkTranscript({ ...T, close: { ...T.close!, count: 3 } }); assert.equal(r.ok, false); }
{ const r = await checkTranscript({ ...T, msgs: msgs.slice(0, 3) }); assert.equal(r.ok, false); }
{ const r = await checkTranscript({ ...T, close: { ...T.close!, sigs: [T.close!.sigs[1], T.close!.sigs[0]] } }); assert.equal(r.ok, false); }
{ const r = await checkTranscript({ ...T, keys: [kA[1], kA[0]] }); assert.equal(r.ok, false); }
{ const r = await checkTranscript({ ...T, anchors: { ...T.anchors, close: { batch: { root, txid: 'ee'.repeat(32), path: S.merkleProof(leaves, 2) } } } }); assert.equal(r.ok, false); }
{ const r = await checkTranscript({ ...T, keys: undefined }); assert.equal(r.ok, true); assert.equal(r.texts, null); }
ok('a transcript file verifies on its own; a short count, missing message, swapped signature, wrong key or wrong proof does not');

// ── the transactions ──
const RUNE = { block: 978_123, tx: 1432 }, chainKey = A.chain;
for (const net of ['mainnet', 'signet'] as const) {
  const spk = S.keyScript(chainKey, net); assert.ok(S.keyAddress(chainKey, net).startsWith(net === 'mainnet' ? 'bc1p' : 'tb1p'));
  for (const mint of [RUNE, null]) {
    for (const rate of [1, 4, 37.5]) {
      const cost = S.sealCost(rate, mint), paid = cost.total;
      const open = S.openTx({ secret: chainKey, net, inputs: [{ txid: 'ab'.repeat(32), vout: 3, value: paid }], sid, mint, budget: cost.budget });
      const o = check(open.hex, [[spk, paid]]);
      assert.equal(o.consensus, 'ok', `open: ${o.consensus}`); assert.equal(o.artifact, 'runestone', JSON.stringify(o));
      assert.deepEqual(o.runestone.mint, mint ? `${RUNE.block}:${RUNE.tx}` : null); assert.equal(o.runestone.pointer, null); assert.equal(o.runestone.etching, null); assert.equal(o.runestone.edicts.length, 0);
      assert.equal(o.outputs.length, 2); assert.ok(o.outputs[0].op_return && o.outputs[0].value === 0 && o.outputs[0].spk.length / 2 <= 83);
      assert.equal(o.outputs[1].spk, spk); assert.equal(BigInt(o.outputs[1].value), cost.budget); // the minted unit lands here: the first output that is not the runestone
      assert.ok(o.vsize <= cost.openVsize && o.vsize >= cost.openVsize - 4, 'the estimate is the worst case'); assert.equal(BigInt(o.fee), cost.openFee); assert.ok(o.fee >= Math.ceil(o.vsize * rate));
      assert.deepEqual(S.readMarker(o.outputs[0].spk), { kind: 1, commit: S.openCommit(sid), mint: mint ? `${RUNE.block}:${RUNE.tx}` : null, pointer: null });

      const close = S.closeTx({ secret: chainKey, net, open: { txid: open.txid, value: cost.budget }, sid, head, count: msgs.length });
      const c = check(close.hex, [[spk, cost.budget]]);
      assert.equal(c.consensus, 'ok', `close: ${c.consensus}`); assert.equal(c.artifact, 'runestone', JSON.stringify(c));
      assert.equal(c.runestone.pointer, 0); assert.equal(c.runestone.mint, null);
      assert.equal(c.outputs.length, 1); assert.ok(c.outputs[0].op_return); // nowhere for the unit to go but the OP_RETURN: it is burned
      assert.ok(c.vsize <= cost.closeVsize && c.vsize >= cost.closeVsize - 4); assert.equal(BigInt(c.fee), cost.budget); assert.ok(c.fee >= Math.ceil(c.vsize * rate * 1.5) || cost.budget === S.DUST);
      assert.ok(close.hex.includes([...S.hex.decode(open.txid)].reverse().map((b) => b.toString(16).padStart(2, '0')).join('') + '01000000'), 'the close spends output 1 of the open');
      assert.deepEqual(S.readMarker(c.outputs[0].spk), { kind: 2, commit: cc, mint: null, pointer: 0 });
      assert.notEqual(check(close.hex, [[spk, cost.budget + 1n]]).consensus, 'ok');
    }
  }
  ok(`${net}: opening seal mints into output 1, closing seal spends it and burns, with and without a seal rune`);
  // funded in two payments
  { const cost = S.sealCost(2, RUNE), open = S.openTx({ secret: chainKey, net, inputs: [{ txid: 'ab'.repeat(32), vout: 0, value: 700n }, { txid: 'cd'.repeat(32), vout: 1, value: 900n }], sid, mint: RUNE, budget: cost.budget });
    const o = check(open.hex, [[spk, 700n], [spk, 900n]]); assert.equal(o.consensus, 'ok', o.consensus); assert.equal(o.artifact, 'runestone'); assert.equal(BigInt(o.fee), 1600n - cost.budget); }
  // batches
  for (const [coins, rate] of [[[50_000n], 3], [[1200n, 800n, 40_000n], 12], [[700n], 1]] as [bigint[], number][]) {
    const inputs = coins.map((value, i) => ({ txid: String(i + 1).repeat(64), vout: i, value }));
    const b = S.batchTx({ secret: chainKey, net, inputs, root, rate }), r = check(b.hex, coins.map((v) => [spk, v] as [string, bigint]));
    assert.equal(r.consensus, 'ok', `batch: ${r.consensus}`); assert.equal(r.artifact, 'runestone'); assert.equal(r.runestone.mint, null); assert.equal(r.runestone.pointer, null);
    assert.deepEqual(S.readMarker(r.outputs[0].spk), { kind: 3, commit: root, mint: null, pointer: null });
    const total = coins.reduce((x, y) => x + y, 0n);
    if (r.outputs.length === 2) { assert.equal(r.outputs[1].spk, spk); assert.ok(BigInt(r.outputs[1].value) >= S.DUST); assert.equal(r.fee, Math.ceil(r.vsize * rate)); } else assert.equal(BigInt(r.fee), total);
    assert.ok(r.fee >= Math.ceil(r.vsize * rate));
  }
  assert.throws(() => S.batchTx({ secret: chainKey, net, inputs: [{ txid: '11'.repeat(32), vout: 0, value: 400n }], root, rate: 20 }), /too little/);
  ok(`${net}: batch root is a valid no-op runestone with change returned; an underfunded batch is refused`);
}
// a signature from another key must not pass
{ const cost = S.sealCost(2, RUNE), open = S.openTx({ secret: B.chain, net: 'mainnet', inputs: [{ txid: 'ab'.repeat(32), vout: 0, value: cost.total }], sid, mint: RUNE, budget: cost.budget });
  assert.notEqual(check(open.hex, [[S.keyScript(chainKey, 'mainnet'), cost.total]]).consensus, 'ok'); ok('a seal signed by the wrong key is rejected'); }
assert.equal(S.readMarker('6a5d0314011402'), null); assert.equal(S.readMarker('6a'), null); assert.equal(S.readMarker('0014' + '00'.repeat(20)), null);
assert.deepEqual(S.parseRuneId('840000:1'), { block: 840000, tx: 1 }); assert.equal(S.parseRuneId('840000'), null);
console.log(`\n${n} sealed-conversation checks passed.`);
