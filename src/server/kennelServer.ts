// The club's side of an online kennel (docs/ONLINE.md), shared by the `goc` edge function and
// the in-browser mock (?net=mock). The server keeps the real kennel: phones send the actions their
// owners took, the server applies them with the same rules, and answers with its fingerprint (or
// its whole kennel, when the phone's copy has gone astray).

import { applyActions, kennelHash, type ActionCtx, type KennelAction } from '../game/actions';
import { createStarterKennel, findDog, migrateKennel, raceBlock, toGreyhound, type KennelState } from '../game/kennel';
import type { Greyhound } from '../sim/types';

export interface StoredKennel {
  state: KennelState;
  version: number;
  /** The last few batches applied (a batch re-sent after a lost answer isn't applied twice). */
  batches: string[];
}

export interface SyncRequest {
  /** The version the phone's kennel was at when it took these actions. */
  base: number;
  batch: string;
  actions: KennelAction[];
  /** The phone's fingerprint after the actions (null when it has more queued). */
  hash: string | null;
}

export interface SyncResponse {
  version: number;
  hash: string;
  applied?: number;
  /** Why the server stopped (an action the rules refused). */
  error?: string | null;
  duplicate?: boolean;
  /** Someone else (another phone) changed the kennel first: nothing applied, here is the kennel. */
  conflict?: boolean;
  /** The server's kennel, when the phone's copy doesn't match it. */
  state?: KennelState;
}

export const MAX_BATCH = 100;
const KEEP_BATCHES = 20;

/** A brand-new online kennel: the server picks the seed, so its starters and luck are its own. */
export function newOnlineKennel(seed: number): StoredKennel {
  return { state: createStarterKennel(seed >>> 0), version: 1, batches: [] };
}

/** The online race rules only read the kennel actions named here; anything else is refused. */
export function parseSync(body: Record<string, unknown>): SyncRequest | string {
  const base = Number(body.base);
  const batch = typeof body.batch === 'string' ? body.batch : '';
  if (!Number.isInteger(base) || base < 0) return 'Missing kennel version.';
  if (!/^[A-Za-z0-9-]{8,64}$/.test(batch)) return 'Missing batch id.';
  if (!Array.isArray(body.actions) || body.actions.length > MAX_BATCH) return `Send 1 to ${MAX_BATCH} actions at a time.`;
  if (!body.actions.every((a) => a && typeof a === 'object' && typeof (a as { t?: unknown }).t === 'string')) return 'Malformed action.';
  const hash = typeof body.hash === 'string' && /^[0-9a-f]{16}$/.test(body.hash) ? body.hash : null;
  return { base, batch, actions: body.actions as KennelAction[], hash };
}

/** Applies a phone's batch to the stored kennel. Returns the kennel to store (null: unchanged) and the answer. */
export function syncKennel(stored: StoredKennel, req: SyncRequest, ctx: ActionCtx): { store: StoredKennel | null; res: SyncResponse } {
  const state = migrateKennel(stored.state);
  const hashNow = () => kennelHash(state);
  if (stored.batches.includes(req.batch)) {
    const h = hashNow();
    return { store: null, res: { version: stored.version, hash: h, duplicate: true, ...(req.hash && req.hash !== h ? { state } : {}) } };
  }
  if (req.base !== stored.version) {
    return { store: null, res: { version: stored.version, hash: hashNow(), conflict: true, state } };
  }
  const { applied, error } = applyActions(state, req.actions, { ...ctx, server: true });
  const h = hashNow();
  const version = stored.version + 1;
  const store: StoredKennel = { state, version, batches: [...stored.batches, req.batch].slice(-KEEP_BATCHES) };
  const mismatch = !!error || (req.hash !== null && req.hash !== h);
  return { store, res: { version, hash: h, applied, error, ...(mismatch ? { state } : {}) } };
}

/** The dog an owner enters in an online race, exactly as it stands in their online kennel. */
export function entryFromKennel(state: KennelState, dogId: unknown): Greyhound | string {
  if (typeof dogId !== 'string') return 'Choose a dog to enter.';
  const s = migrateKennel(state);
  const d = findDog(s, dogId);
  if (!d || !s.dogs.includes(d)) return 'That dog is not in your online kennel.';
  const block = raceBlock(d);
  if (block) return block;
  const g = toGreyhound(d);
  delete g.genome;
  return g;
}

/** Room ids of online races a batch wants paid out (the server reads their official results first). */
export const onlineRoomsIn = (actions: KennelAction[]) => [...new Set(actions.flatMap((a) => (a.t === 'onlineRace' && typeof a.roomId === 'string' ? [a.roomId] : [])))];
/** Race Channel slots a batch wants settled (the server works out their seeds first). */
export const channelSlotsIn = (actions: KennelAction[]) => [...new Set(actions.flatMap((a) => (a.t === 'settleBets' && Array.isArray(a.slots) ? a.slots.filter((x) => Number.isInteger(x)) : [])))].slice(0, 60);

/** A Race Channel race seed: HMAC of the slot with the club's secret, so nobody can work it out in advance. */
export async function channelSeedFor(secret: string, slot: number): Promise<number> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`goc-channel-${slot}`)));
  return ((sig[0] << 24) | (sig[1] << 16) | (sig[2] << 8) | sig[3]) >>> 0;
}
