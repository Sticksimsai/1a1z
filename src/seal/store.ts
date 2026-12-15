// A sealed conversation as this browser knows it. The seed is the only secret: every key comes from it.
// It lives in this browser's storage and nowhere else.
import { useSyncExternalStore } from 'react';
import type { Party } from '../../shared/seal.js';

export type Seal = {
  id: string;                 // the lobby id: where the two people first met
  role: 0 | 1;                // 0 opened it, 1 joined
  seed: string;               // hex. Never leaves this browser.
  nonce: string; secret: string; a: Party; b?: Party; sid?: string;
  createdAt: number; label?: string; sealedAt?: number; count?: number;
  fund?: { rate: number; budget: string; total: string; mint: string | null; openTxid?: string; closeTxid?: string };
};
const KEY = '1a1z.seals.v1';
let cache: Seal[] | null = null; const subs = new Set<() => void>();
const read = (): Seal[] => { if (cache) return cache; try { cache = JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]'); } catch { cache = []; } return cache!; };
const write = (list: Seal[]) => { cache = list; try { globalThis.localStorage?.setItem(KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ } subs.forEach((f) => f()); };
export const seals = {
  all: read,
  get: (id: string) => read().find((s) => s.id === id) || null,
  add: (s: Seal) => write([s, ...read().filter((x) => x.id !== s.id)]),
  patch: (id: string, d: Partial<Seal>) => write(read().map((s) => (s.id === id ? { ...s, ...d } : s))),
  remove: (id: string) => write(read().filter((s) => s.id !== id)),
  import: (s: Seal) => { if (!s?.id || !/^[0-9a-f]{64}$/.test(s.seed || '') || !s.secret || !s.a) throw new Error('That is not a John Doe conversation key.'); write([s, ...read().filter((x) => x.id !== s.id)]); },
};
export const useSeals = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read, read);
