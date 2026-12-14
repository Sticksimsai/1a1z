// Builds the OP_RETURN that etches a rune (a "runestone"), byte for byte as the protocol reads it.

const U128_MAX = (1n << 128n) - 1n;
const TAG = { Body: 0n, Flags: 2n, Rune: 4n, Premine: 6n, Cap: 8n, Amount: 10n, HeightStart: 12n, HeightEnd: 14n, OffsetStart: 16n, OffsetEnd: 18n, Mint: 20n, Pointer: 22n, Divisibility: 1n, Spacers: 3n, Symbol: 5n };
const FLAG = { Etching: 1n, Terms: 2n, Turbo: 4n };

export type Terms = { amount: bigint; cap: bigint; heightStart?: number; heightEnd?: number; offsetStart?: number; offsetEnd?: number };
export type Etching = { rune: bigint; spacers: number; symbol?: string; divisibility: number; premine: bigint; terms?: Terms; turbo?: boolean; pointer?: number };

const varint = (n: bigint, out: number[]) => { let v = n; while (v >> 7n > 0n) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; } out.push(Number(v)); };

/** Checks an etching can exist. Throws with a plain reason. */
export function checkEtching(e: Etching) {
  if (!Number.isInteger(e.divisibility) || e.divisibility < 0 || e.divisibility > 38) throw new Error('Decimals must be between 0 and 38.');
  if (e.premine < 0n) throw new Error('Premine cannot be negative.');
  if (e.symbol !== undefined && [...e.symbol].length !== 1) throw new Error('The symbol is a single character.');
  const t = e.terms;
  if (t) {
    if (t.amount <= 0n) throw new Error('Each mint has to give out more than zero.');
    if (t.cap <= 0n) throw new Error('There has to be at least one mint.');
    if (t.heightStart !== undefined && t.heightEnd !== undefined && t.heightEnd <= t.heightStart) throw new Error('Minting has to end after it starts.');
  }
  const supply = e.premine + (t ? t.amount * t.cap : 0n);
  if (supply <= 0n) throw new Error('The supply is zero. Add a premine or open it to mints.');
  if (supply > U128_MAX) throw new Error('That supply is larger than the protocol can hold.');
}

/** The runestone's script: OP_RETURN OP_13 followed by the fields as data pushes. */
export function etchingScript(e: Etching): Uint8Array {
  checkEtching(e);
  const p: number[] = [], put = (tag: bigint, v: bigint) => { varint(tag, p); varint(v, p); };
  put(TAG.Flags, FLAG.Etching | (e.terms ? FLAG.Terms : 0n) | (e.turbo ? FLAG.Turbo : 0n));
  put(TAG.Rune, e.rune);
  if (e.divisibility) put(TAG.Divisibility, BigInt(e.divisibility));
  if (e.spacers) put(TAG.Spacers, BigInt(e.spacers));
  if (e.symbol) put(TAG.Symbol, BigInt(e.symbol.codePointAt(0)!));
  if (e.premine) put(TAG.Premine, e.premine);
  if (e.terms) {
    put(TAG.Amount, e.terms.amount); put(TAG.Cap, e.terms.cap);
    if (e.terms.heightStart !== undefined) put(TAG.HeightStart, BigInt(e.terms.heightStart));
    if (e.terms.heightEnd !== undefined) put(TAG.HeightEnd, BigInt(e.terms.heightEnd));
    if (e.terms.offsetStart !== undefined) put(TAG.OffsetStart, BigInt(e.terms.offsetStart));
    if (e.terms.offsetEnd !== undefined) put(TAG.OffsetEnd, BigInt(e.terms.offsetEnd));
  }
  if (e.pointer !== undefined) put(TAG.Pointer, BigInt(e.pointer));
  const script = [0x6a, 0x5d]; // OP_RETURN OP_13
  for (let i = 0; i < p.length; i += 520) {
    const chunk = p.slice(i, i + 520);
    if (chunk.length < 0x4c) script.push(chunk.length);
    else if (chunk.length <= 0xff) script.push(0x4c, chunk.length);
    else script.push(0x4d, chunk.length & 0xff, chunk.length >> 8);
    script.push(...chunk);
  }
  return Uint8Array.from(script);
}

/** A runestone that mints one share of an existing rune (block:tx is the rune's id). */
export function mintScript(block: number, tx: number): Uint8Array {
  const p: number[] = []; varint(TAG.Mint, p); varint(BigInt(block), p); varint(TAG.Mint, p); varint(BigInt(tx), p);
  return Uint8Array.from([0x6a, 0x5d, p.length, ...p]);
}
