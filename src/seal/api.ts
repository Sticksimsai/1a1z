import type { Envelope, Net, Party, Step, Marker } from '../../shared/seal.js';

export type BatchState = { status: 'queued' | 'sent' | 'confirmed'; at?: number; root?: string; txid?: string; path?: Step[]; height?: number | null; time?: number | null };
export type OwnState = { txid: string; status: 'sent' | 'confirmed'; at: number; height: number | null; time: number | null; mint: string | null; value?: number };
export type EdgeState = { batch?: BatchState; own?: OwnState };
export type CloseState = { head: string; count: number; at: number; sigs: [string | null, string | null] };
export type Stored = Envelope & { i: number; at: number };
export type RoomView = { sid: string; a: Party; b: Party; nonce: string; joinSig: string; at: number; ver: number; count: number; head: string; close: CloseState | null; anchors: { open: EdgeState; close: EdgeState }; dropped: boolean; msgs: Stored[] };
export type LobbyView = { state: 'waiting' } | { state: 'joined'; sid: string; b: Party; tag: string; joinSig: string };
export type Config = { net: Net; rune: { id: string; name: string | null } | null; batch: { on: boolean; address: string | null; everyMinutes: number; maxFeeRate: number; note: string | null }; keepDays: number; limits: { messages: number; bytes: number }; stats: { conversations: number; sealed: number; anchored: number; batches: number } };
export type TxView = { net: Net; seen: boolean; confirmed?: boolean; height?: number | null; time?: number | null; marker?: Marker | null; outputs?: number; spends?: string[] };
export type Coin = { txid: string; vout: number; value: number; confirmations: number };

/** Thrown for anything the server answered with an error. `status` is the HTTP code. */
export class ApiError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } }
export const sealApi = {
  base: '',
  async call<T>(path: string, init?: RequestInit): Promise<T> {
    let r: Response; try { r = await fetch(this.base + path, init); } catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new ApiError('Could not reach John Doe. Check your connection.', 0); }
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError((body as { error?: string }).error || `Request failed (${r.status})`, r.status);
    return body as T;
  },
  post<T>(path: string, body: unknown) { return this.call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); },
  config() { return this.call<Config>('/api/seal/config'); },
  lobby(a: Party, nonce: string, sig: string) { return this.post<{ id: string }>('/api/seal/lobby', { a, nonce, sig }); },
  lobbyGet(id: string, wait = false, signal?: AbortSignal) { return this.call<LobbyView>(`/api/seal/lobby/${id}${wait ? '?wait=1' : ''}`, { signal }); },
  join(id: string, b: Party, tag: string, sig: string) { return this.post<{ sid: string }>(`/api/seal/lobby/${id}/join`, { b, tag, sig }); },
  room(sid: string, after: number, ver = 0, wait = false, signal?: AbortSignal) { return this.call<RoomView>(`/api/seal/room/${sid}?after=${after}&ver=${ver}${wait ? '&wait=1' : ''}`, { signal }); },
  send(sid: string, m: Envelope) { return this.post<{ i: number; head: string }>(`/api/seal/room/${sid}/msg`, m); },
  close(sid: string, body: { from: 0 | 1; head: string; count: number; sig: string }) { return this.post<RoomView>(`/api/seal/room/${sid}/close`, body); },
  own(sid: string, edge: 'open' | 'close', hex: string) { return this.post<RoomView>(`/api/seal/room/${sid}/own`, { edge, hex }); },
  tx(txid: string) { return this.call<TxView>(`/api/seal/lookup/${txid}`); },
  coins(net: Net, address: string) { return this.call<{ utxos: Coin[] }>(`/api/${net}/utxo/${address}`).then((r) => r.utxos); },
  feeRate(net: Net) { return this.call<{ halfHourFee: number }>(`/api/${net}/fees`).then((f) => Math.max(1, Number(f.halfHourFee) || 2)); },
};
