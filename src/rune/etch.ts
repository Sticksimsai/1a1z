// Etching a rune takes two Bitcoin transactions.
//   1. Commit: send sats to a one-time taproot address whose hidden script contains the rune's name.
//   2. Reveal: once that has 6 confirmations, spend it. The spend shows the script (proving the name was
//      committed to in advance) and carries the runestone that creates the rune.
// The one-time key is made in the browser. Whoever pays the commit address is not part of the etching:
// the reveal is signed by the one-time key alone.
import * as btc from '@scure/btc-signer';
import { schnorr } from '@noble/curves/secp256k1.js';
import { hex } from '@scure/base';
import { commitment } from './name';
import { etchingScript, type Etching } from './runestone';

export type Net = 'mainnet' | 'signet' | 'testnet4';
const SIGNET: typeof btc.NETWORK = { bech32: 'tb', pubKeyHash: 0x6f, scriptHash: 0xc4, wif: 0xef };
export const network = (n: Net) => (n === 'mainnet' ? btc.NETWORK : SIGNET);

export const COMMIT_CONFIRMATIONS = 6;
/** Sats left on the output that receives the premine. The smallest a taproot output may carry. */
export const DUST = 546n;

export const newSecret = (): Uint8Array => crypto.getRandomValues(new Uint8Array(32));
export const pubkeyOf = (secret: Uint8Array): Uint8Array => schnorr.getPublicKey(secret);

const push = (b: Uint8Array) => { if (b.length >= 0x4c) throw new Error('push too long'); return [b.length, ...b]; };
/** `<key> OP_CHECKSIG OP_FALSE OP_IF <name commitment> OP_ENDIF`: only the key can spend it, and the name rides along unseen until then. */
export function commitScript(pubkey: Uint8Array, rune: bigint): Uint8Array {
  return Uint8Array.from([...push(pubkey), 0xac, 0x00, 0x63, ...push(commitment(rune)), 0x68]);
}

/** The one-time address the commit is paid to. */
export function commitPayment(secret: Uint8Array, rune: bigint, net: Net) {
  const pub = pubkeyOf(secret), script = commitScript(pub, rune);
  const p = btc.p2tr(pub, { script }, network(net), true);
  return { address: p.address!, script: p.script, leaf: script, payment: p };
}

export type RevealInput = { secret: Uint8Array; etching: Etching; net: Net; commit: { txid: string; vout: number; value: bigint }; destination: string };

/** Builds and signs the reveal. `fee` is whatever the commit output holds beyond the dust left for the destination. */
export function buildReveal({ secret, etching, net, commit, destination }: RevealInput) {
  const { payment, leaf } = commitPayment(secret, etching.rune, net), pub = pubkeyOf(secret);
  if (commit.value <= DUST) throw new Error('The commit holds too little to pay for the reveal.');
  const tx = new btc.Transaction({ version: 2, allowUnknownOutputs: true, allowUnknownInputs: true });
  tx.addInput({
    txid: commit.txid, index: commit.vout, witnessUtxo: { script: payment.script, amount: commit.value },
    tapInternalKey: pub, tapLeafScript: payment.tapLeafScript,
    sequence: COMMIT_CONFIRMATIONS - 1, // cannot be mined until the commit is 6 blocks deep, which is what the protocol requires
  });
  tx.addOutput({ script: etchingScript(etching), amount: 0n });
  tx.addOutputAddress(destination, DUST, network(net)); // the premine lands here: the first output that is not the runestone
  tx.signIdx(secret, 0);
  const inp = tx.getInput(0), sig = inp.tapScriptSig?.[0]?.[1];
  if (!sig) throw new Error('Could not sign the reveal.');
  const control = btc.TaprootControlBlock.encode(payment.tapLeafScript![0][0]);
  tx.updateInput(0, { finalScriptWitness: [sig, leaf, control] }, true);
  const raw = tx.extract();
  return { hex: hex.encode(raw), txid: tx.id, vsize: tx.vsize, fee: commit.value - DUST };
}

/** How big the reveal will be, in virtual bytes, so the commit can be sized to pay for it. */
export function revealVsize(etching: Etching, net: Net, destination: string): number {
  const secret = new Uint8Array(32).fill(7);
  return buildReveal({ secret, etching, net, commit: { txid: '00'.repeat(32), vout: 0, value: 100_000n }, destination }).vsize;
}

/** What to send to the commit address: the reveal's fee at this rate, plus the dust the destination keeps. */
export function commitAmount(etching: Etching, net: Net, destination: string, feeRate: number): { sats: bigint; vsize: number; fee: bigint } {
  const vsize = revealVsize(etching, net, destination), fee = BigInt(Math.ceil(vsize * feeRate));
  return { sats: fee + DUST, vsize, fee };
}

export function isAddress(a: string, net: Net): boolean {
  try { btc.Address(network(net)).decode(a.trim()); return true; } catch { return false; }
}
/** A fresh Taproot address and its key, made in the browser. The key is returned in WIF so a wallet like UniSat can import it. */
export function newAddress(net: Net): { address: string; wif: string } {
  const secret = newSecret();
  return { address: btc.p2tr(pubkeyOf(secret), undefined, network(net)).address!, wif: btc.WIF(network(net)).encode(secret) };
}
export { hex };
