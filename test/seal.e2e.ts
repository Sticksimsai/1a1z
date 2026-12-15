// The whole thing, end to end, against the real server: two people open a conversation, talk, add an
// individual seal, close it, and the server batches the rest. Then the transcript is checked the way a
// stranger would check it. Bitcoin is played by test/fakepool.mjs, so nothing here touches a real network.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as S from '../shared/seal.js';
import { sealApi, ApiError } from '../src/seal/api';
import { seals } from '../src/seal/store';
import { openInvite, joinInvite, awaitJoin, acceptJoin, Conversation, planOwn } from '../src/seal/session';
import { checkTranscript, readTranscript } from '../src/seal/transcript';
import { envelope, keysOf } from '../src/seal/crypto';

const PORT = 10910, POOL = 'http://localhost:10901', RUNE = { block: 978_123, tx: 1432 }, ANCHOR = '77'.repeat(32);
const dir = mkdtempSync(path.join(tmpdir(), 'seal-'));
const kids: ChildProcess[] = [];
const run = (file: string, env: Record<string, string> = {}) => { const k = spawn('node', [file], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); kids.push(k); return new Promise<ChildProcess>((ok) => k.stdout!.on('data', (d) => { if (/ on :?\d+|on \d+/.test(String(d))) ok(k); })); };
const server = () => run('server/index.js', { PORT: String(PORT), DATA_DIR: dir, MEMPOOL_MAINNET: POOL, SEAL_RUNE: `${RUNE.block}:${RUNE.tx}`, SEAL_RUNE_NAME: 'SEALED•BY•JOHN•DOE', SEAL_ANCHOR_KEY: ANCHOR, SEAL_TICK_SECONDS: '1', DATABASE_URL: '' });
const pool = (p: string) => fetch(POOL + p).then((r) => r.json());
const until = async (f: () => Promise<boolean>, what: string) => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 250)); } assert.fail(`timed out waiting for ${what}`); };
const refused = async (f: () => Promise<unknown>, status: number) => { try { await f(); } catch (e) { assert.ok(e instanceof ApiError, String(e)); assert.equal(e.status, status, e.message); return e.message; } assert.fail(`expected ${status}`); };
let n = 0; const ok = (name: string) => { n++; console.log('  ok', name); };

try {
  await run('test/fakepool.mjs'); let srv = await server(); sealApi.base = `http://localhost:${PORT}`;
  const cfg = await sealApi.config();
  assert.equal(cfg.net, 'mainnet'); assert.equal(cfg.rune?.id, '978123:1432'); assert.equal(cfg.batch.on, true); assert.equal(cfg.batch.address, S.keyAddress(S.hex.decode(ANCHOR), 'mainnet'));

  // open and join
  const { seal: sealA0, invite } = await openInvite('test');
  assert.equal(await awaitJoinNow(sealA0), null);
  seals.remove(sealA0.id); // this process plays both people; a browser only ever holds one side
  const sealB = await joinInvite(invite);
  await refused(() => sealApi.join(sealA0.id, keysOf('09'.repeat(32)).pub, 'aa'.repeat(32), 'bb'.repeat(64)), 409);
  const joined = await sealApi.lobbyGet(sealA0.id); assert.equal(joined.state, 'joined'); if (joined.state !== 'joined') throw 0;
  assert.throws(() => acceptJoin(sealA0, { ...joined, tag: '00'.repeat(32) }), /did not have your invite link/);
  { const evil = keysOf('0e'.repeat(32)); assert.throws(() => acceptJoin(sealA0, { ...joined, b: evil.pub }), /did not have your invite link/); }
  seals.add(sealA0); const sealA = (await awaitJoin(sealA0))!;
  assert.equal(sealA.sid, sealB.sid);
  const A = new Conversation(sealA), B = new Conversation(sealB); assert.equal(A.fingerprint, B.fingerprint);
  ok('an invite opens one conversation, works once, and a swapped key or forged join proof is caught by the opener');

  // talk
  await A.send('you there?'); await B.pull(); await B.send('yes'); await B.send('send it — ₿'); await A.pull();
  const waiting = A.pull(true); await new Promise((r) => setTimeout(r, 150)); await B.send('one more'); await waiting; // long-poll wakes on a new message
  await Promise.all([A.send('crossing'), B.send('messages')]); await A.pull(); await B.pull();
  assert.equal(A.count, 6); assert.equal(A.head, B.head); assert.deepEqual(A.lines.map((l) => l.text), B.lines.map((l) => l.text)); assert.deepEqual(A.lines.slice(0, 4).map((l) => l.text), ['you there?', 'yes', 'send it — ₿', 'one more']);
  assert.ok(!A.broken && !B.broken); assert.deepEqual(A.lines.map((l) => l.mine), B.lines.map((l) => !l.mine));
  const stored = await sealApi.room(A.sid, 0); assert.ok(stored.msgs.every((m) => !/there|yes|send|more|crossing|messages/.test(JSON.stringify(m)))); assert.ok(!JSON.stringify(stored).includes(sealA.secret));
  ok('both sides read the same six messages; the server holds only ciphertext');

  // the server refuses what it should
  { const k = keysOf(sealA.seed), dir = '00'.repeat(32);
    const forged = await envelope({ keys: keysOf('0f'.repeat(32)), key: dir, sid: A.sid, from: 0, n: 2, seen: A.head, text: 'forged' }); assert.match(await refused(() => sealApi.send(A.sid, forged), 409), /not signed/);
    const repeat = await envelope({ keys: k, key: dir, sid: A.sid, from: 0, n: 1, seen: A.head, text: 'again' }); assert.match(await refused(() => sealApi.send(A.sid, repeat), 409), /out of order/);
    const future = await envelope({ keys: k, key: dir, sid: A.sid, from: 0, n: 2, seen: 'ab'.repeat(32), text: 'x' }); assert.match(await refused(() => sealApi.send(A.sid, future), 409), /not seen/);
    await refused(() => sealApi.room('cd'.repeat(32), 0), 404);
    await refused(() => sealApi.close(A.sid, { from: 0, head: A.head, count: 3, sig: S.sign(S.closeCommit(A.sid, A.head, 3), k.sign) }), 409);
    await refused(() => sealApi.close(A.sid, { from: 1, head: A.head, count: 6, sig: S.sign(S.closeCommit(A.sid, A.head, 6), k.sign) }), 400); }
  ok('a forged, repeated or misplaced message is refused, and so is a seal over the wrong state or by the wrong key');

  // an individual seal: the opening half, while the conversation is open
  seals.add(sealA); const fund = planOwn(sealA, await sealApi.feeRate('mainnet'), RUNE), addr = A.fundAddress('mainnet');
  assert.deepEqual(await A.openOwn('mainnet', RUNE, await sealApi.coins('mainnet', addr)), { short: BigInt(fund.total) });
  await pool(`/fund/${addr}/${fund.total}`);
  const opened = await A.openOwn('mainnet', RUNE, await sealApi.coins('mainnet', addr)); assert.ok('txid' in opened);
  const openTxid = (opened as { txid: string }).txid, ot = await sealApi.tx(openTxid);
  assert.deepEqual(ot.marker, { kind: 1, commit: S.openCommit(A.sid), mint: '978123:1432', pointer: null }); assert.equal(ot.outputs, 2); assert.equal(A.anchors.open.own?.txid, openTxid);
  await refused(() => sealApi.own(A.sid, 'open', '00'.repeat(120)), 409); // one opening seal per conversation
  await refused(() => sealApi.own(A.sid, 'close', '00'.repeat(120)), 409); // not sealed yet
  ok('the opening seal is built in the browser, checked by the server and broadcast, carrying a mint of the seal rune');

  // seal it: A signs, B countersigns
  await A.sealNow(); assert.ok(A.sealed && A.mySig && !A.theirSig);
  await refused(() => B.send('too late').catch((e) => { throw e; }), 423);
  await B.pull(); assert.ok(B.sealed && !B.mySig && B.theirSig); await B.sealNow(); await A.pull(); assert.ok(A.theirSig && B.mySig); assert.ok(!A.broken && !B.broken, A.broken + B.broken);
  await refused(() => sealApi.own(A.sid, 'close', S.openTx({ secret: A.keys.chain, net: 'mainnet', inputs: [{ txid: 'ab'.repeat(32), vout: 0, value: 5000n }], sid: A.sid, mint: null, budget: 400n }).hex), 400);
  { const wrongParent = S.closeTx({ secret: A.keys.chain, net: 'mainnet', open: { txid: 'ab'.repeat(32), value: 500n }, sid: A.sid, head: A.head, count: A.count }); assert.match(await refused(() => sealApi.own(A.sid, 'close', wrongParent.hex), 400), /spend the opening seal/); }
  const burnTxid = await A.burnOwn('mainnet'), bt = await sealApi.tx(burnTxid);
  assert.deepEqual(bt.marker, { kind: 2, commit: S.closeCommit(A.sid, A.head, 6), mint: null, pointer: 0 }); assert.equal(bt.outputs, 1); assert.deepEqual(bt.spends, [`${openTxid}:1`]);
  ok('sealing freezes the conversation; the closing seal spends the opening seal and burns the unit');

  // a second, batch-only conversation, left open
  const second = await openInvite(); seals.remove(second.seal.id); const s2b = await joinInvite(second.invite); seals.add(second.seal); const s2a = (await awaitJoin(second.seal))!;
  const A2 = new Conversation(s2a); await A2.send('hello'); assert.equal(s2b.sid, s2a.sid);

  // the batch
  assert.equal(A.anchors.open.batch?.status, 'queued'); assert.equal(A.anchors.close.batch?.status, 'queued');
  await pool(`/fund/${cfg.batch.address}/40000?confirmed`);
  await until(async () => { await A.pull(); return A.anchors.close.batch?.status === 'sent'; }, 'the batch to be sent');
  await A2.pull(); const root = A.anchors.open.batch!.root!, btx = A.anchors.open.batch!.txid!;
  assert.equal(A.anchors.close.batch!.root, root); assert.equal(A2.anchors.open.batch!.txid, btx); assert.equal(A2.anchors.close.batch, undefined);
  assert.deepEqual((await sealApi.tx(btx)).marker, { kind: 3, commit: root, mint: null, pointer: null });
  await pool('/mine');
  await until(async () => { await A.pull(); return A.anchors.close.batch?.status === 'confirmed' && A.anchors.close.own?.status === 'confirmed'; }, 'confirmations');
  assert.ok(A.anchors.open.batch!.height && A.anchors.open.own!.height);
  ok('one batch transaction carries three seals from two conversations, each with its own proof');

  // the transcript, as a stranger would check it
  const file = JSON.stringify(A.transcript('mainnet', true)), T = readTranscript(file), rep = await checkTranscript(T);
  assert.equal(rep.ok, true, JSON.stringify(rep.checks)); assert.equal(rep.sealedBy, 'both'); assert.equal(rep.texts?.length, 6); assert.equal(rep.claims.length, 4);
  for (const c of rep.claims) await until(async () => { const t = await sealApi.tx(c.txid); return !!(t.seen && t.confirmed && t.marker?.kind === c.kind && t.marker.commit === c.commit); }, `the ${c.edge} ${c.mode} claim to match the chain`);
  assert.deepEqual(JSON.parse(JSON.stringify(B.transcript('mainnet', false))).msgs, T.msgs); assert.equal((await checkTranscript(B.transcript('mainnet', false))).texts, null);
  { const t = readTranscript(file); t.msgs[2].ct = t.msgs[3].ct; assert.equal((await checkTranscript(t)).ok, false); }
  { const t = readTranscript(file); t.msgs.pop(); assert.equal((await checkTranscript(t)).ok, false); }
  ok('the exported transcript verifies offline, and all four on-chain claims match what the chain says');

  // a restart loses nothing
  srv.kill(); await new Promise((r) => srv.once('exit', r)); srv = await server();
  const A3 = new Conversation(seals.get(sealA.id)!); await A3.pull(); assert.equal(A3.count, 6); assert.equal(A3.head, A.head); assert.ok(A3.sealed && !A3.broken); assert.equal(A3.anchors.close.batch?.status, 'confirmed');
  await A2.send('still here'); assert.equal(A2.count, 2);
  ok('after a restart the conversations, seals and proofs are all still there');
  console.log(`\n${n} end-to-end checks passed.`);
} finally { for (const k of kids) k.kill(); }

async function awaitJoinNow(s: Parameters<typeof awaitJoin>[0]) { const l = await sealApi.lobbyGet(s.id); return l.state === 'joined' ? l : null; }
