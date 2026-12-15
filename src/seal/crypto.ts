// Keys and encryption for a sealed conversation. All of it runs in the browser; nothing here is ever sent.
//
// Each person makes one random seed per conversation. Three keys come out of it:
//   sign  — signs every message they send, so it cannot later be altered or denied
//   dh    — agrees the encryption keys with the other person
//   chain — holds the few sats that pay for an individual on-chain seal
// Messages are encrypted with AES-256-GCM. Each direction has its own key, so a message number is never
// used twice under the same key.
import { sha256 } from '@noble/hashes/sha2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { schnorr, secp256k1 } from '@noble/curves/secp256k1.js';
import { base64urlnopad } from '@scure/base';
import { th, cat, u64, hex, base64, sign, msgHash, isParty, MAX_CT, type Party, type Envelope } from '../../shared/seal.js';

const te = new TextEncoder(), td = new TextDecoder('utf-8', { fatal: true });
export const random = (n: number) => hex.encode(crypto.getRandomValues(new Uint8Array(n)));
const scalar = (label: string, seed: Uint8Array) => { let k = th('key/' + label, seed); while (!secp256k1.utils.isValidSecretKey(k)) k = sha256(k); return k; };

export type Keys = { sign: Uint8Array; dh: Uint8Array; chain: Uint8Array; pub: Party };
export function keysOf(seedHex: string): Keys {
  const seed = hex.decode(seedHex); if (seed.length !== 32) throw new Error('Bad key.');
  const s = scalar('sign', seed), d = scalar('dh', seed);
  return { sign: s, dh: d, chain: scalar('chain', seed), pub: { sign: hex.encode(schnorr.getPublicKey(s)), dh: hex.encode(secp256k1.getPublicKey(d, true)) } };
}

/** What the invite link carries after the #: the opener's public keys, the room's nonce, and a secret the server never sees. */
export type Invite = { a: Party; nonce: string; secret: string };
export const encodeInvite = (i: Invite) => base64urlnopad.encode(cat(hex.decode(i.a.sign), hex.decode(i.a.dh), hex.decode(i.nonce), hex.decode(i.secret)));
export function decodeInvite(text: string): Invite {
  let b: Uint8Array; try { b = base64urlnopad.decode(text.trim().replace(/^#/, '')); } catch { throw new Error('That invite link is damaged.'); }
  if (b.length !== 113) throw new Error('That invite link is incomplete. Copy the whole link.');
  const i = { a: { sign: hex.encode(b.slice(0, 32)), dh: hex.encode(b.slice(32, 65)) }, nonce: hex.encode(b.slice(65, 81)), secret: hex.encode(b.slice(81)) };
  if (!isParty(i.a) || !secp256k1.utils.isValidPublicKey(hex.decode(i.a.dh), true)) throw new Error('That invite link is damaged.');
  return i;
}
/** Proof that the joiner held the invite link. The server relays it but cannot make one, so it cannot slip its own key in. */
export const joinTag = (secret: string, sid: string) => hex.encode(hmac(sha256, hex.decode(secret), cat(te.encode('johndoe/seal/join'), hex.decode(sid))));

/** The two encryption keys: [0] for the opener's messages, [1] for the joiner's. Both people derive the same pair. */
export function dirKeys(myDh: Uint8Array, peerDh: string, secret: string, sid: string): [string, string] {
  const shared = secp256k1.getSharedSecret(myDh, hex.decode(peerDh), true).slice(1), ikm = cat(shared, hex.decode(secret));
  const k = (from: number) => hex.encode(hkdf(sha256, ikm, hex.decode(sid), te.encode('johndoe/seal/dir/' + from), 32));
  return [k(0), k(1)];
}
const aes = (keyHex: string, use: KeyUsage) => crypto.subtle.importKey('raw', hex.decode(keyHex) as BufferSource, 'AES-GCM', false, [use]);
const iv = (n: number) => cat(new Uint8Array(4), u64(n));
const aad = (sid: string, from: number, n: number) => cat(hex.decode(sid), Uint8Array.of(from), u64(n));
const BLOCK = 256;
/** Encrypts one message. The text is padded to a multiple of 256 bytes first so its exact length does not show. */
export async function seal(keyHex: string, sid: string, from: number, n: number, text: string): Promise<string> {
  const t = te.encode(text); if (!t.length) throw new Error('Say something first.');
  const frame = new Uint8Array(Math.ceil((t.length + 2) / BLOCK) * BLOCK); if (frame.length + 16 > MAX_CT) throw new Error('That message is too long.');
  frame[0] = t.length >> 8; frame[1] = t.length & 0xff; frame.set(t, 2);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv(n) as BufferSource, additionalData: aad(sid, from, n) as BufferSource }, await aes(keyHex, 'encrypt'), frame as BufferSource);
  return base64.encode(new Uint8Array(ct));
}
export async function unseal(keyHex: string, sid: string, from: number, n: number, ct: string): Promise<string> {
  let frame: Uint8Array;
  try { frame = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv(n) as BufferSource, additionalData: aad(sid, from, n) as BufferSource }, await aes(keyHex, 'decrypt'), base64.decode(ct) as BufferSource)); }
  catch { throw new Error('Could not decrypt.'); }
  const len = (frame[0] << 8) | frame[1]; if (len + 2 > frame.length) throw new Error('Could not decrypt.');
  return td.decode(frame.slice(2, 2 + len));
}
/** Encrypts, numbers and signs a message. `seen` is the chain head the sender had in front of them. */
export async function envelope(a: { keys: Keys; key: string; sid: string; from: 0 | 1; n: number; seen: string; text: string; ts?: number }): Promise<Envelope> {
  const m = { from: a.from, n: a.n, ts: a.ts ?? Date.now(), seen: a.seen, ct: await seal(a.key, a.sid, a.from, a.n, a.text) };
  return { ...m, sig: sign(msgHash(a.sid, m), a.keys.sign) };
}
/** A short code both people can read to each other to be sure they are in the same conversation. */
export const fingerprint = (sid: string) => (hex.encode(th('fingerprint', sid).slice(0, 8)).match(/.{4}/g) as string[]).join(' ');
