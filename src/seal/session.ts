// The working parts of a sealed conversation, with no user interface in them.
// The browser trusts the server with delivery and nothing else: every message that comes back is re-checked
// here (signature, order, chain) before it is shown, and the closing seal is only signed over a state this
// browser has verified itself.
import * as S from '../../shared/seal.js';
import type { Net, Party, RuneId } from '../../shared/seal.js';
import { keysOf, random, encodeInvite, decodeInvite, joinTag, dirKeys, envelope, unseal, fingerprint, type Keys } from './crypto';
import { sealApi, ApiError, type RoomView, type CloseState, type EdgeState, type Coin } from './api';
import { seals, type Seal } from './store';
import type { Transcript, Edge } from './transcript';

export type Line = { i: number; from: 0 | 1; mine: boolean; text: string; ts: number; at: number };

/** Starts a conversation: makes this side's keys and a one-use invite. Returns the saved record and the text that goes after the # in the link. */
export async function openInvite(label = ''): Promise<{ seal: Seal; invite: string }> {
  const seed = random(32), nonce = random(16), secret = random(32), keys = keysOf(seed), id = S.lobbyId(keys.pub, nonce);
  await sealApi.lobby(keys.pub, nonce, S.sign(id, keys.sign));
  const seal: Seal = { id, role: 0, seed, nonce, secret, a: keys.pub, createdAt: Date.now(), label: label.trim().slice(0, 60) || undefined };
  seals.add(seal);
  return { seal, invite: encodeInvite({ a: keys.pub, nonce, secret }) };
}
export const inviteOf = (s: Seal) => encodeInvite({ a: s.a, nonce: s.nonce, secret: s.secret });

/** Joins from an invite. Makes this side's keys, proves to the opener that we held the link, and tells the server. */
export async function joinInvite(text: string): Promise<Seal> {
  const inv = decodeInvite(text), id = S.lobbyId(inv.a, inv.nonce);
  const had = seals.get(id); if (had) { if (had.role === 0) throw new Error('This is your own invite. Send the link to the other person.'); return had; }
  const seed = random(32), keys = keysOf(seed), sid = S.sessionId(inv.a, keys.pub, inv.nonce);
  await sealApi.join(id, keys.pub, joinTag(inv.secret, sid), S.sign(sid, keys.sign));
  const seal: Seal = { id, role: 1, seed, nonce: inv.nonce, secret: inv.secret, a: inv.a, b: keys.pub, sid, createdAt: Date.now() };
  seals.add(seal); return seal;
}

/**
 * The opener's side of a join. The server says who joined; this checks it. The joiner's proof is made with
 * the secret from the invite link, which the server never had, so the server cannot put itself in the middle.
 */
export function acceptJoin(seal: Seal, joined: { sid: string; b: Party; tag: string; joinSig: string }): Seal {
  if (!S.isParty(joined.b)) throw new Error('The server sent a malformed key for the other person.');
  const sid = S.sessionId(seal.a, joined.b, seal.nonce);
  if (sid !== joined.sid || joined.tag !== joinTag(seal.secret, sid) || !S.verify(joined.joinSig, sid, joined.b.sign))
    throw new Error('Whoever joined did not have your invite link. The key the server passed on does not match. Do not use this conversation: open a new one.');
  seals.patch(seal.id, { b: joined.b, sid });
  return { ...seal, b: joined.b, sid };
}
export async function awaitJoin(seal: Seal, signal?: AbortSignal): Promise<Seal | null> {
  const l = await sealApi.lobbyGet(seal.id, true, signal);
  return l.state === 'joined' ? acceptJoin(seal, l) : null;
}

export class Conversation {
  readonly sid: string; readonly me: 0 | 1; readonly keys: Keys; readonly room: { sid: string; a: Party; b: Party };
  readonly fingerprint: string;
  lines: Line[] = []; close: CloseState | null = null; anchors: { open: EdgeState; close: EdgeState } = { open: {}, close: {} };
  dropped = false; broken = ''; ver = 0; startedAt = 0; joinSig = '';
  private dir: [string, string]; private chain: ReturnType<typeof S.chain>; private raw: S.Envelope[] = []; private busy: Promise<unknown> = Promise.resolve();
  onChange: () => void = () => {};

  constructor(readonly seal: Seal) {
    if (!seal.sid || !seal.b) throw new Error('Nobody has joined this conversation yet.');
    this.sid = seal.sid; this.me = seal.role; this.keys = keysOf(seal.seed); this.room = { sid: seal.sid, a: seal.a, b: seal.b };
    const mine = seal.role === 0 ? seal.a : seal.b, peer = seal.role === 0 ? seal.b : seal.a;
    if (mine.sign !== this.keys.pub.sign || S.sessionId(seal.a, seal.b, seal.nonce) !== seal.sid) throw new Error('This conversation\'s saved keys do not match it.');
    this.dir = dirKeys(this.keys.dh, peer.dh, seal.secret, seal.sid); this.chain = S.chain(this.room); this.fingerprint = fingerprint(seal.sid);
  }
  get head() { return this.chain.head; }
  get count() { return this.chain.count; }
  get sealed() { return !!this.close; }
  get mySig() { return this.close?.sigs[this.me] ?? null; }
  get theirSig() { return this.close?.sigs[this.me ? 0 : 1] ?? null; }

  /** Takes what the server sent and checks every part of it before believing it. */
  private async apply(v: RoomView) {
    if (this.broken) return;
    try {
      if (v.sid !== this.sid) throw new Error('The server answered for a different conversation.');
      for (const m of v.msgs) {
        if (m.i < this.chain.count) continue;
        if (m.i !== this.chain.count) throw new Error('The server skipped a message.');
        const env = { from: m.from, n: m.n, ts: m.ts, seen: m.seen, ct: m.ct, sig: m.sig };
        this.chain.push(env); this.raw.push(env);
        this.lines.push({ i: m.i, from: m.from, mine: m.from === this.me, text: await unseal(this.dir[m.from], this.sid, m.from, m.n, m.ct), ts: m.ts, at: m.at });
      }
      // A slow answer can arrive after a newer one. Its messages were handled above; its view of the seals is out of date.
      if (v.ver < this.ver) return this.onChange();
      if (v.close) {
        const cc = S.closeCommit(this.sid, v.close.head, v.close.count), [sa, sb] = v.close.sigs;
        if (!v.dropped && (v.close.count !== this.chain.count || v.close.head !== this.chain.head)) throw new Error('The closing seal does not match the messages this browser has.');
        if ((sa && !S.verify(sa, cc, this.room.a.sign)) || (sb && !S.verify(sb, cc, this.room.b.sign)) || (!sa && !sb)) throw new Error('The closing seal carries a signature that does not belong to it.');
      } else if (this.close) throw new Error('The server forgot a seal it had already shown.');
      this.close = v.close; this.anchors = v.anchors; this.dropped = v.dropped; this.ver = v.ver; this.startedAt = v.at; this.joinSig = v.joinSig;
      if (this.close && !seals.get(this.seal.id)?.sealedAt) seals.patch(this.seal.id, { sealedAt: this.close.at, count: this.close.count });
    } catch (e) { this.broken = (e as Error).message; }
    this.onChange();
  }
  private queue<T>(f: () => Promise<T>): Promise<T> { const p = this.busy.then(f, f); this.busy = p.catch(() => {}); return p; }
  /** Fetches anything new. With `wait`, the request stays open until something changes. */
  pull(wait = false, signal?: AbortSignal) { return wait ? sealApi.room(this.sid, this.chain.count, this.ver, true, signal).then((v) => this.queue(() => this.apply(v))) : this.queue(async () => this.apply(await sealApi.room(this.sid, this.chain.count, this.ver, false, signal))); }

  send(text: string) {
    return this.queue(async () => {
      if (this.broken) throw new Error(this.broken); if (this.close) throw new Error('This conversation is sealed.');
      const env = await envelope({ keys: this.keys, key: this.dir[this.me], sid: this.sid, from: this.me, n: this.chain.next[this.me], seen: this.chain.head, text });
      await sealApi.send(this.sid, env);
      await this.apply(await sealApi.room(this.sid, this.chain.count, this.ver));
    });
  }
  /** Signs the conversation as it stands and closes it. If the other person already sealed it, this countersigns. */
  sealNow() {
    return this.queue(async () => {
      for (let tries = 0; tries < 4; tries++) {
        await this.apply(await sealApi.room(this.sid, this.chain.count, this.ver));
        if (this.broken) throw new Error(this.broken); if (this.mySig) return;
        const head = this.chain.head, count = this.chain.count;
        try { await this.apply(await sealApi.close(this.sid, { from: this.me, head, count, sig: S.sign(S.closeCommit(this.sid, head, count), this.keys.sign) })); return; }
        catch (e) { if (!(e instanceof ApiError) || e.status !== 409) throw e; }
      }
      throw new Error('Messages kept arriving while sealing. Try again.');
    });
  }

  // ── an individual seal, paid for by this browser's one-time chain key ──
  fundAddress(net: Net) { return S.keyAddress(this.keys.chain, net); }
  /** Sends the opening seal once the address holds enough. Returns what is still missing, in sats, if it does not. */
  async openOwn(net: Net, mint: RuneId | null, coins: Coin[]): Promise<{ short: bigint } | { txid: string }> {
    const f = seals.get(this.seal.id)?.fund; if (!f) throw new Error('Set the seal up first.');
    const total = coins.reduce((n, c) => n + BigInt(c.value), 0n), budget = BigInt(f.budget);
    if (total < BigInt(f.total)) return { short: BigInt(f.total) - total };
    const tx = S.openTx({ secret: this.keys.chain, net, inputs: coins, sid: this.sid, mint, budget });
    await this.queue(async () => this.apply(await sealApi.own(this.sid, 'open', tx.hex)));
    seals.patch(this.seal.id, { fund: { ...f, openTxid: tx.txid } }); return { txid: tx.txid };
  }
  /** Sends the closing seal: spends the opening seal's output and burns the unit it holds. */
  async burnOwn(net: Net): Promise<string> {
    const f = seals.get(this.seal.id)?.fund, o = this.anchors.open.own;
    if (!f?.openTxid || !o || o.txid !== f.openTxid) throw new Error('The opening seal was not made from this browser, so its key is not here.');
    if (!this.close) throw new Error('Seal the conversation first.');
    const tx = S.closeTx({ secret: this.keys.chain, net, open: { txid: o.txid, value: BigInt(f.budget) }, sid: this.sid, head: this.close.head, count: this.close.count });
    await this.queue(async () => this.apply(await sealApi.own(this.sid, 'close', tx.hex)));
    seals.patch(this.seal.id, { fund: { ...f, closeTxid: tx.txid } }); return tx.txid;
  }

  /** The whole conversation as a file anyone can check. With `withKeys`, whoever holds the file can also read it. */
  transcript(net: Net, withKeys: boolean): Transcript {
    const edge = (e: EdgeState): Edge => ({ batch: e.batch?.txid && e.batch.root ? { root: e.batch.root, txid: e.batch.txid, path: e.batch.path || [], height: e.batch.height, time: e.batch.time } : undefined, own: e.own ? { txid: e.own.txid, height: e.own.height, time: e.own.time } : undefined });
    return { app: 'johndoe', kind: 'sealed-transcript', v: 1, net, nonce: this.seal.nonce, a: this.room.a, b: this.room.b, joinSig: this.joinSig || undefined, msgs: this.raw.map((m) => ({ ...m })), close: this.close,
      keys: withKeys ? this.dir : undefined, anchors: { open: edge(this.anchors.open), close: edge(this.anchors.close) }, exportedAt: Date.now() };
  }
}
/** Works out what an individual seal will cost at this fee rate and remembers it, so the amount asked for does not move. */
export function planOwn(seal: Seal, rate: number, mint: RuneId | null) {
  const c = S.sealCost(rate, mint), fund = { rate, budget: c.budget.toString(), total: c.total.toString(), mint: mint ? `${mint.block}:${mint.tx}` : null };
  seals.patch(seal.id, { fund }); return fund;
}
