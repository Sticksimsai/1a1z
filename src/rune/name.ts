// Rune names, as the Runes protocol defines them. A name is letters A to Z read as a number, with optional
// bullets (spacers) between letters that are for display only.

export const SPACER = '•';
const FIRST_RUNE_HEIGHT: Record<string, number> = { mainnet: 840_000, signet: 0, testnet4: 0 };
const UNLOCK_INTERVAL = 17_500; // blocks between each shorter name length unlocking
const U128_MAX = (1n << 128n) - 1n;
/** Names at or above this are reserved for runes etched without a name. */
export const RESERVED = 6402364363415443603228541259936211926n;

// STEPS[n] is the smallest value that needs n + 1 letters
const STEPS: bigint[] = (() => { const s = [0n]; for (let i = 1; i <= 27; i++) s.push(s[i - 1] * 26n + 26n); return s; })();

export type ParsedName = { letters: string; value: bigint; spacers: number; display: string };

/** Reads what someone typed ("ghost in the block", "GHOST•IN•THE•BLOCK", "GHOST.IN") into a rune name. Throws with a plain reason. */
export function parseName(input: string): ParsedName {
  const raw = input.trim().toUpperCase();
  if (!raw) throw new Error('Give it a name.');
  let letters = '', spacers = 0;
  for (const ch of raw) {
    if (ch >= 'A' && ch <= 'Z') letters += ch;
    else if (ch === SPACER || ch === '.' || ch === ' ' || ch === '-' || ch === '_') {
      if (!letters) throw new Error('A name cannot start with a spacer.');
      const bit = 1 << (letters.length - 1);
      if (spacers & bit) throw new Error('Only one spacer between two letters.');
      spacers |= bit;
    } else throw new Error(`"${ch}" is not allowed. Letters A to Z only, with • between words.`);
  }
  if (!letters) throw new Error('Give it a name.');
  if (spacers & (1 << (letters.length - 1))) spacers &= ~(1 << (letters.length - 1)); // a trailing spacer is dropped
  if (letters.length > 26) throw new Error('26 letters at most.');
  const value = nameToValue(letters);
  if (value > U128_MAX) throw new Error('That name is too long to exist.');
  if (value >= RESERVED) throw new Error('That name is reserved by the protocol.');
  return { letters, value, spacers, display: withSpacers(letters, spacers) };
}

export function nameToValue(letters: string): bigint {
  let x = 0n;
  for (let i = 0; i < letters.length; i++) { if (i > 0) x += 1n; x = x * 26n + BigInt(letters.charCodeAt(i) - 65); }
  return x;
}

export function valueToName(value: bigint): string {
  let n = value + 1n, out = '';
  while (n > 0n) { n -= 1n; out = String.fromCharCode(65 + Number(n % 26n)) + out; n /= 26n; }
  return out;
}

export function withSpacers(letters: string, spacers: number): string {
  let out = '';
  for (let i = 0; i < letters.length; i++) { out += letters[i]; if (i < letters.length - 1 && spacers & (1 << i)) out += SPACER; }
  return out;
}

/** The smallest name value that may be etched in a block at this height. Shorter names unlock over time. */
export function minimumAtHeight(network: string, height: number): bigint {
  const offset = height + 1, start = FIRST_RUNE_HEIGHT[network] ?? 0, end = start + 210_000;
  if (offset < start) return STEPS[12];
  if (offset >= end) return 0n;
  const progress = offset - start, length = 12 - Math.floor(progress / UNLOCK_INTERVAL);
  const hi = STEPS[length], lo = STEPS[length - 1], rem = BigInt(progress % UNLOCK_INTERVAL);
  return hi - ((hi - lo) * rem) / BigInt(UNLOCK_INTERVAL);
}

/** How many letters a name needs right now to be safely etchable. */
export function minimumLength(network: string, height: number): number {
  return valueToName(minimumAtHeight(network, height)).length;
}

/** The bytes a reveal has to have committed to: the name's value, little-endian, with trailing zero bytes dropped. */
export function commitment(value: bigint): Uint8Array {
  const out: number[] = []; let v = value;
  while (v > 0n) { out.push(Number(v & 0xffn)); v >>= 8n; }
  return Uint8Array.from(out);
}
