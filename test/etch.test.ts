// Proves the etching code against the reference: every reveal is handed to a checker built on the ordinals
// crate and Bitcoin's own consensus library, which must agree it is a valid spend, a real runestone (not a
// cenotaph), and that the name was committed to.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { hex } from '@scure/base';
import { parseName, valueToName, minimumAtHeight, commitment, minimumLength } from '../src/rune/name';
import { type Etching } from '../src/rune/runestone';
import { buildReveal, commitPayment, commitAmount, isAddress } from '../src/rune/etch';

const CHECK = process.env.RUNECHECK || '/home/claude/runecheck/target/release/runecheck';
const check = (txHex: string, spk: Uint8Array, value: bigint, height = 978000) => JSON.parse(execFileSync(CHECK, [txHex, hex.encode(spk), String(value), String(height)]).toString());
let n = 0; const ok = (name: string) => { n++; console.log('  ok', name); };

// names
assert.equal(parseName('a').value, 0n); assert.equal(parseName('Z').value, 25n); assert.equal(parseName('AA').value, 26n);
assert.equal(valueToName(26n), 'AA'); assert.equal(valueToName(parseName('UNCOMMONGOODS').value), 'UNCOMMONGOODS');
const g = parseName('ghost in the block'); assert.equal(g.display, 'GHOST•IN•THE•BLOCK'); assert.equal(g.letters, 'GHOSTINTHEBLOCK');
assert.throws(() => parseName('•A')); assert.throws(() => parseName('A••B')); assert.throws(() => parseName('A1'));
assert.equal(minimumAtHeight('mainnet', 839_999).toString(), parseName('AAAAAAAAAAAAA').value.toString());
assert.equal(minimumAtHeight('mainnet', 840_000 + 210_000).toString(), '0');
ok('names parse, round-trip and unlock on schedule');

const secret = hex.decode('11'.repeat(32));
const DEST = 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297';
assert.ok(isAddress(DEST, 'mainnet')); assert.ok(!isAddress('bc1pnope', 'mainnet'));

const cases: [string, Etching][] = [
  ['premine only', { rune: g.value, spacers: g.spacers, symbol: '¤', divisibility: 2, premine: 1_000_000_000n * 100n }],
  ['open mint with terms', { rune: parseName('BITUMEN•FIRST•PLATE').value, spacers: parseName('BITUMEN•FIRST•PLATE').spacers, symbol: 'B', divisibility: 0, premine: 0n, terms: { amount: 1000n, cap: 21_000n }, turbo: true }],
  ['premine plus mint window', { rune: parseName('ZZZZZZZZZZZZZZZZZZZZZ').value, spacers: 0, divisibility: 8, premine: 5n, terms: { amount: 7n, cap: 9n, heightStart: 980_000, heightEnd: 990_000, offsetEnd: 500 } }],
  ['emoji symbol', { rune: parseName('COPPER•AND•ACID').value, spacers: parseName('COPPER•AND•ACID').spacers, symbol: '🜂', divisibility: 18, premine: (1n << 100n) }],
];
for (const [label, etching] of cases) {
  for (const net of ['mainnet', 'signet'] as const) {
    const dest = net === 'mainnet' ? DEST : commitPayment(hex.decode('33'.repeat(32)), 5n, 'signet').address;
    assert.ok(isAddress(dest, net) && dest.startsWith(net === 'mainnet' ? 'bc1p' : 'tb1p'));
    const pay = commitPayment(secret, etching.rune, net), amt = commitAmount(etching, net, dest, 12);
    const r = buildReveal({ secret, etching, net, commit: { txid: 'ab'.repeat(32), vout: 1, value: amt.sats }, destination: dest });
    const c = check(r.hex, pay.script, amt.sats);
    assert.equal(c.consensus, 'ok', `${label}: consensus says ${c.consensus}`);
    assert.equal(c.artifact, 'runestone', `${label}: ${JSON.stringify(c)}`);
    assert.equal(c.commitment, true, `${label}: commitment not found`);
    assert.equal(c.rune, valueToName(etching.rune));
    for (const h of [840_000, 857_499, 900_123, 978_000, 1_049_998]) assert.equal(check(r.hex, pay.script, amt.sats, h).minimum_now, valueToName(minimumAtHeight('mainnet', h)), `unlock schedule at ${h}`);
    const e = c.runestone.etching;
    assert.equal(BigInt(e.premine ?? 0), etching.premine); assert.equal(e.divisibility ?? 0, etching.divisibility); assert.equal(e.spacers ?? 0, etching.spacers);
    if (etching.symbol) assert.equal(e.symbol, etching.symbol);
    if (etching.terms) { assert.equal(BigInt(e.terms.amount), etching.terms.amount); assert.equal(BigInt(e.terms.cap), etching.terms.cap); assert.equal(e.terms.height[0] ?? undefined, etching.terms.heightStart); assert.equal(e.terms.offset[1] ?? undefined, etching.terms.offsetEnd); }
    assert.equal(!!e.turbo, !!etching.turbo);
    assert.ok(r.vsize === amt.vsize && r.fee === amt.fee, 'fee estimate matches the real reveal');
    ok(`${label} (${net}): valid spend, real runestone, name committed, ${r.vsize} vB`);
  }
}
// tampering must fail
{ const e = cases[0][1], pay = commitPayment(secret, e.rune, 'mainnet');
  const r = buildReveal({ secret, etching: e, net: 'mainnet', commit: { txid: 'ab'.repeat(32), vout: 1, value: 5000n }, destination: DEST });
  assert.notEqual(check(r.hex, pay.script, 4999n).consensus, 'ok'); ok('a reveal checked against the wrong amount is rejected');
  const other = commitPayment(hex.decode('22'.repeat(32)), e.rune, 'mainnet'); assert.notEqual(check(r.hex, other.script, 5000n).consensus, 'ok'); ok('a reveal checked against another key is rejected'); }
assert.equal(hex.encode(commitment(0n)), ''); assert.equal(hex.encode(commitment(256n)), '0001');
console.log(`\n${n} checks passed. Minimum name length at height 978000 on mainnet: ${minimumLength('mainnet', 978000)} letters.`);
