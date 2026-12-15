// A transcript is the whole conversation as one file: both people's public keys, every encrypted message
// with its signature, the closing seal, and where it was anchored on Bitcoin. Anyone can check it without
// trusting John Doe. If the file includes the two message keys, they can read it too.
import * as S from '../../shared/seal.js';
import type { Envelope, Net, Party, Step } from '../../shared/seal.js';
import { unseal, fingerprint } from './crypto';

export type BatchAnchor = { root: string; txid: string; path: Step[]; height?: number | null; time?: number | null };
export type OwnAnchor = { txid: string; height?: number | null; time?: number | null };
export type Edge = { batch?: BatchAnchor | null; own?: OwnAnchor | null };
export type Anchors = { open?: Edge; close?: Edge };
export type Close = { head: string; count: number; at: number; sigs: [string | null, string | null] };
export type Transcript = { app: 'johndoe'; kind: 'sealed-transcript'; v: 1; net: Net; nonce: string; a: Party; b: Party; joinSig?: string; msgs: Envelope[]; close: Close | null; keys?: [string, string]; anchors?: Anchors; exportedAt?: number };
export type Check = { state: 'ok' | 'bad' | 'note'; text: string };
/** Something the file says is on Bitcoin: transaction `txid` should carry a marker of this kind with this commitment. */
export type Claim = { edge: 'open' | 'close'; mode: 'batch' | 'own'; txid: string; kind: number; commit: string; height?: number | null; time?: number | null };
export type Report = { ok: boolean; sid: string; fingerprint: string; head: string; count: number; checks: Check[]; texts: string[] | null; sealedBy: 'both' | 'a' | 'b' | null; claims: Claim[] };

export function readTranscript(text: string): Transcript {
  let t: Transcript; try { t = JSON.parse(text); } catch { throw new Error('That file is not a transcript.'); }
  if (t?.app !== 'johndoe' || t.kind !== 'sealed-transcript' || t.v !== 1) throw new Error('That file is not a John Doe sealed transcript.');
  if (!S.isParty(t.a) || !S.isParty(t.b) || !/^[0-9a-f]{32}$/.test(t.nonce || '') || !Array.isArray(t.msgs) || !S.isNet(t.net)) throw new Error('That transcript is missing parts.');
  return t;
}

/** Everything that can be checked from the file alone. The chain lookups are done separately, from `claims`. */
export async function checkTranscript(t: Transcript): Promise<Report> {
  const checks: Check[] = [], claims: Claim[] = [], sid = S.sessionId(t.a, t.b, t.nonce), room = { sid, a: t.a, b: t.b };
  const say = (state: Check['state'], text: string) => { checks.push({ state, text }); };
  let heads: string[] = [sid], texts: string[] | null = null, sealedBy: Report['sealedBy'] = null;
  if (t.joinSig) say(S.verify(t.joinSig, sid, t.b.sign) ? 'ok' : 'bad', S.verify(t.joinSig, sid, t.b.sign) ? 'The session is tied to both people\'s keys.' : 'The joiner\'s signature on the session does not match.');
  try { heads = S.replay(room, t.msgs); say('ok', `${t.msgs.length} message${t.msgs.length === 1 ? '' : 's'}, each signed by its sender, none missing, none reordered.`); }
  catch (e) { say('bad', (e as Error).message); }
  const head = heads.at(-1)!, count = heads.length - 1;

  if (!t.close) say('note', 'This conversation was not sealed. More messages could still be added to it.');
  else if (t.close.count !== t.msgs.length || t.close.head !== head) say('bad', `The closing seal covers ${t.close.count} message${t.close.count === 1 ? '' : 's'} ending in a different state than this file. Something was added, removed or changed after sealing.`);
  else {
    const cc = S.closeCommit(sid, head, count), [sa, sb] = t.close.sigs || [null, null];
    const okA = !!sa && S.verify(sa, cc, t.a.sign), okB = !!sb && S.verify(sb, cc, t.b.sign);
    if ((sa && !okA) || (sb && !okB)) say('bad', 'A signature on the closing seal does not match its signer.');
    else if (okA && okB) { sealedBy = 'both'; say('ok', 'Both people signed the closing seal.'); }
    else if (okA || okB) { sealedBy = okA ? 'a' : 'b'; say('note', `Only the ${okA ? 'opener' : 'joiner'} signed the closing seal. The other person never countersigned, though every message of theirs is still individually signed.`); }
    else say('bad', 'The closing seal is not signed by either person.');
  }

  if (t.keys) {
    try { texts = []; for (const m of t.msgs) texts.push(await unseal(t.keys[m.from], sid, m.from, m.n, m.ct)); say('ok', 'The included keys decrypt every message.'); }
    catch { texts = null; say('bad', 'The included keys do not decrypt these messages.'); }
  } else say('note', 'No message keys in this file, so the text stays unreadable. Everything else can still be checked.');

  const edges: ['open' | 'close', number, string | null][] = [['open', S.KIND.open, S.openCommit(sid)], ['close', S.KIND.close, t.close ? S.closeCommit(sid, t.close.head, t.close.count) : null]];
  for (const [edge, kind, commit] of edges) {
    const e = t.anchors?.[edge]; if (!e || !commit) continue;
    if (e.own?.txid) claims.push({ edge, mode: 'own', txid: e.own.txid, kind, commit, height: e.own.height, time: e.own.time });
    if (e.batch?.txid) {
      let root = ''; try { root = S.merkleWalk(S.leafHash(kind, commit), e.batch.path || []); } catch { /* bad path */ }
      if (root && root === e.batch.root) claims.push({ edge, mode: 'batch', txid: e.batch.txid, kind: S.KIND.batch, commit: root, height: e.batch.height, time: e.batch.time });
      else say('bad', `The batch proof for the ${edge === 'open' ? 'opening' : 'closing'} seal does not lead to the root it names.`);
    }
  }
  if (!claims.length) say('note', 'This file names no Bitcoin transaction yet. The seals may still be waiting for the next batch.');
  return { ok: !checks.some((c) => c.state === 'bad'), sid, fingerprint: fingerprint(sid), head, count, checks, texts, sealedBy, claims };
}
