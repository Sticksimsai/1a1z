import type { Net } from './rune/etch';

async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init), body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error || `Request failed (${r.status})`);
  return body as T;
}
export type Utxo = { txid: string; vout: number; value: number; height: number | null; confirmations: number };
export type Fees = { fastestFee: number; halfHourFee: number; hourFee: number; economyFee: number; minimumFee: number };
export type RuneRow = { id: string; name: string; symbol: string; number: number; block: number | null; divisibility: number; premine: string | null; mintable: boolean | string | null; minted: string | null; cap: string | null; amount: string | null; turbo: boolean; at: number | null };
export type WallRune = { net: Net; txid: string; letters: string; name: string; symbol: string; divisibility: number; premine: string; mintable: boolean; etcher: string | null; confirmed: boolean; height: number | null; time: number | null; listedAt: number };
export const wallApi = {
  list: () => fetch('/api/wall').then((r) => r.json()) as Promise<{ store: string; runes: WallRune[] }>,
  add: (n: Net, txid: string) => fetch(`/api/${n}/wall`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ txid }) }).then((r) => r.json()).catch(() => null),
};
export const chain = {
  tip: (n: Net) => j<{ height: number }>(`/api/${n}/tip`).then((r) => r.height),
  fees: (n: Net) => j<Fees>(`/api/${n}/fees`),
  utxos: (n: Net, a: string) => j<{ tip: number; utxos: Utxo[] }>(`/api/${n}/utxo/${a}`),
  tx: (n: Net, id: string) => j<{ seen: boolean; confirmed: boolean; height: number | null; confirmations: number }>(`/api/${n}/tx/${id}`),
  broadcast: (n: Net, hex: string) => j<{ txid: string }>(`/api/${n}/broadcast`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hex }) }),
  rune: (n: Net, name: string) => j<{ exists: boolean | null; id?: string; name?: string; block?: number | null }>(`/api/${n}/rune/${name}`),
  runes: (n: Net) => j<{ source: string | null; total?: number; runes: RuneRow[] }>(`/api/${n}/runes`),
};
export const explorer = {
  tx: (n: Net, id: string) => `https://mempool.space/${n === 'mainnet' ? '' : 'signet/'}tx/${id}`,
  address: (n: Net, a: string) => `https://mempool.space/${n === 'mainnet' ? '' : 'signet/'}address/${a}`,
  rune: (n: Net, name: string) => `https://${n === 'mainnet' ? '' : 'signet.'}ordinals.com/rune/${name}`,
};
export const short = (s: string, n = 6) => (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);
export const sats = (n: number | bigint | string) => Number(n).toLocaleString('en-US');
export const btc = (n: number | bigint | string) => (Number(n) / 1e8).toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
export const big = (s: string | bigint | null | undefined, decimals = 0) => {
  if (s === null || s === undefined || s === '') return '—';
  let v: bigint; try { v = BigInt(String(s).split('.')[0]); } catch { return String(s); }
  if (decimals) v /= 10n ** BigInt(decimals);
  return v.toLocaleString('en-US');
};
