// A plate is one etching in progress. Everything about it, including its one-time key, lives in this browser.
import { useSyncExternalStore } from 'react';
import type { Net } from './rune/etch';

export type Plate = {
  id: string; net: Net; createdAt: number;
  secret: string;                       // hex. The one-time key that signs the reveal. Never leaves this browser.
  name: string; rune: string; spacers: number; symbol: string; divisibility: number;
  premine: string;                      // in whole units, as typed
  mint: null | { amount: string; cap: string; heightStart?: number; heightEnd?: number };
  turbo: boolean; destination: string; feeRate: number;
  commitAddress: string; commitSats: string; vsize: number;
  status: 'awaiting' | 'committed' | 'revealed' | 'etched' | 'failed';
  commit?: { txid: string; vout: number; value: number; height: number | null };
  revealTxid?: string; revealHex?: string; error?: string; backedUp?: boolean;
  listed?: boolean;                     // false = keep it off the public John Doe wall
};
const KEY = '1a1z.plates.v1';
let cache: Plate[] | null = null; const subs = new Set<() => void>();
const read = (): Plate[] => { if (cache) return cache; try { cache = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { cache = []; } return cache!; };
const write = (list: Plate[]) => { cache = list; try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ } subs.forEach((f) => f()); };
export const plates = {
  all: read,
  get: (id: string) => read().find((p) => p.id === id) || null,
  add: (p: Plate) => write([p, ...read()]),
  patch: (id: string, d: Partial<Plate>) => write(read().map((p) => (p.id === id ? { ...p, ...d } : p))),
  remove: (id: string) => write(read().filter((p) => p.id !== id)),
  import: (p: Plate) => { if (!p?.id || !p.secret || !p.commitAddress) throw new Error('That is not a John Doe backup.'); write([p, ...read().filter((x) => x.id !== p.id)]); },
};
export const usePlates = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read, read);
export function download(p: Plate) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'johndoe', warning: 'Whoever holds this file can sign this etching. Keep it private.', plate: p }, null, 2)], { type: 'application/json' }));
  a.download = `johndoe-${p.name.replace(/[^A-Z]/g, '-').toLowerCase()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** Whole units as typed ("1000000", "0.5") into the protocol's smallest units. */
export function units(text: string, divisibility: number): bigint {
  const t = text.replace(/[, _]/g, '').trim(); if (!t) return 0n;
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error('Use a plain number.');
  const [a, b = ''] = t.split('.'); if (b.length > divisibility) throw new Error(`At most ${divisibility} decimal place${divisibility === 1 ? '' : 's'}.`);
  return BigInt(a) * 10n ** BigInt(divisibility) + BigInt((b + '0'.repeat(divisibility)).slice(0, divisibility) || '0');
}
