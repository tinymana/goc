// Owner accounts (initials + nationality + 4-digit PIN, like an arcade high-score
// entry) and the cloud copy of the kennel. Everything goes through the `goc`
// edge function; the session token lives on this device.

import { useSyncExternalStore } from 'react';
import { FUNCTION_URL, SUPABASE_KEY } from './config';
import { kennel, type KennelState, type Slot } from '../game/kennel';
import { applyAction, kennelHash, type KennelAction } from '../game/actions';
import { localCtx, onAction } from '../game/act';
import { raceSeedOf, revealSeed, serverSeedsOn, slotTimes, setServerSeeds } from '../game/channel';
import { MOCK, mockApi } from './mock';

export interface Owner {
  id: string;
  name: string;
  nationality: string;
}
interface Session {
  token: string;
  owner: Owner;
}
export interface CloudKennel {
  state: KennelState;
  version: number;
  updated_at: string;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const KEY = MOCK ? 'goc.owner.mock' : 'goc.owner.v1';
let session: Session | null = (() => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
})();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function setSession(s: Session | null) {
  session = s;
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  emit();
}

export function useOwner(): Owner | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => session?.owner ?? null,
  );
}
export const currentOwner = () => session?.owner ?? null;

export async function api<T>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  if (MOCK) {
    try {
      return (await mockApi(op, { ...body, token: session?.token })) as T;
    } catch (e) {
      const status = (e as { status?: number }).status ?? 500;
      if (status === 401) setSession(null);
      throw new ApiError((e as Error).message, status);
    }
  }
  let res: Response;
  try {
    res = await fetch(FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ op, ...body, token: session?.token }),
    });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401) setSession(null);
    throw new ApiError(json.error ?? `Server error (${res.status})`, res.status);
  }
  return json;
}

/** A new owner: the server makes their online kennel (it starts fresh, so every online kennel is earned). */
export async function signUp(initials: string, nationality: string, pin: string): Promise<{ owner: Owner; kennel: CloudKennel }> {
  const r = await api<{ token: string; owner: Owner; kennel: CloudKennel }>('signup', { initials, nationality, pin });
  setSession({ token: r.token, owner: r.owner });
  return r;
}

export async function signIn(initials: string, pin: string): Promise<{ owner: Owner; kennel: CloudKennel }> {
  const r = await api<{ token: string; owner: Owner; kennel: CloudKennel }>('login', { initials, pin });
  setSession({ token: r.token, owner: r.owner });
  return r;
}

export function signOut(): void {
  meta = null;
  saveMeta();
  setSession(null);
}

// ------------------------------------------------------------- the online kennel
// Career 1 is the owner's online kennel, and the club's server keeps the real copy (docs/ONLINE.md).
// Every change is an action (game/actions.ts): applied here at once, queued, and sent to the server,
// which applies it with the same rules and answers with its fingerprint. If the two copies ever
// differ (or the server refuses an action), this phone takes the server's kennel and carries on.

interface SyncMeta {
  ownerId: string;
  version: number;
  outbox: KennelAction[];
  /** The batch on its way to the server (re-sent with the same id after a dropped connection). */
  inflight: { batch: string; count: number } | null;
}
const SYNC_KEY = MOCK ? 'goc.sync.mock' : 'goc.sync.v1';
let meta: SyncMeta | null = (() => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SYNC_KEY) : null;
    const m = raw ? (JSON.parse(raw) as SyncMeta) : null;
    return m && session && m.ownerId === session.owner.id ? m : null;
  } catch {
    return null;
  }
})();
function saveMeta() {
  try {
    if (meta) localStorage.setItem(SYNC_KEY, JSON.stringify(meta));
    else localStorage.removeItem(SYNC_KEY);
  } catch {
    /* private mode: the queue lives in memory */
  }
}

/** True while the owner's online kennel is the one in play (signed in, career 1). */
export const cloudActive = () => !!session && !!meta && kennel.activeSlot() === 1;
export function useCloudKennel(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      const off = kennel.subscribe(l);
      return () => { listeners.delete(l); off(); };
    },
    cloudActive,
  );
}
// Race Channel races wait for the server's seed while the online kennel is in play.
const refreshSeeds = () => setServerSeeds(cloudActive());
listeners.add(refreshSeeds);
kennel.subscribe(refreshSeeds);
refreshSeeds();

/** Puts the server's kennel in career 1 and re-applies anything still queued on top of it. */
function adopt(state: KennelState, version: number) {
  if (!meta) return;
  meta.version = version;
  kennel.writeSlot(1, state);
  if (kennel.activeSlot() !== 1) {
    meta.outbox = [];
  } else {
    meta.outbox = meta.outbox.filter((a) => {
      try {
        kennel.update((s) => applyAction(s, a, localCtx(a)));
        return true;
      } catch {
        return false;
      }
    });
  }
  saveMeta();
}

// Queue every action taken in the online kennel.
onAction((a, slot) => {
  if (!session || !meta || slot !== 1) return;
  meta.outbox.push(a);
  saveMeta();
  const urgent = a.t === 'bet' || a.t === 'race' || a.t === 'onlineRace' || a.t === 'settleBets';
  scheduleFlush(urgent ? 200 : 4000);
});

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;
let retryMs = 2000;
function scheduleFlush(ms: number) {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushOnce().catch(() => {});
  }, ms);
}
const batchId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

interface SyncAnswer { version: number; hash: string; applied?: number; error?: string | null; duplicate?: boolean; conflict?: boolean; state?: KennelState }

async function flushOnce(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    if (!session || !meta || !meta.outbox.length) return;
    const count = meta.inflight?.count ?? Math.min(meta.outbox.length, 100);
    const batch = meta.inflight?.batch ?? batchId();
    meta.inflight = { batch, count };
    saveMeta();
    const actions = meta.outbox.slice(0, count);
    const hash = count === meta.outbox.length && kennel.activeSlot() === 1 ? kennelHash(kennel.getState()) : null;
    let r: SyncAnswer;
    try {
      r = await api<SyncAnswer>('kennelSync', { base: meta.version, batch, actions, hash });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) {
        retryMs = Math.min(retryMs * 2, 60_000);
        scheduleFlush(retryMs);
      } else if (meta) {
        // The server won't take this batch at all: start again from its kennel.
        meta.inflight = null;
        meta.outbox = meta.outbox.slice(count);
        saveMeta();
        void syncFromServer().catch(() => {});
      }
      return;
    }
    retryMs = 2000;
    if (!meta) return;
    meta.inflight = null;
    if (r.state) console.info(`[goc] took the club's kennel (${r.conflict ? 'changed on another device' : r.error ? `refused: ${r.error}` : 'copies differed'})`);
    if (r.conflict) {
      // Another phone got there first: take its kennel, then send ours again on top of it.
      if (r.state) adopt(r.state, r.version);
    } else {
      meta.outbox = meta.outbox.slice(count);
      meta.version = r.version;
      saveMeta();
      if (r.state) adopt(r.state, r.version);
    }
    if (meta.outbox.length) scheduleFlush(300);
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Sends everything queued and waits for the server (before entering an online race). */
export async function flushKennel(): Promise<void> {
  for (let i = 0; i < 6 && session && meta?.outbox.length; i++) await flushOnce();
}

/** Loads the server's kennel into career 1 (on start-up and on switching back to career 1). */
export async function syncFromServer(): Promise<void> {
  if (!session || !meta) return;
  if (meta.outbox.length) {
    await flushOnce();
    return;
  }
  const r = await api<{ kennel: CloudKennel | null }>('getKennel');
  if (r.kennel && meta && !meta.outbox.length) adopt(r.kennel.state, r.kennel.version);
}

/** What signing in does to the careers on this device. */
export type SignInPlan = { kind: 'adopt' } | { kind: 'move'; to: Slot } | { kind: 'replace'; day: number; dogs: number };
/** Career 1 becomes the online kennel: a career already played there moves to a free slot (or, with none free, is replaced). */
export function planFor(cloud: KennelState | null): SignInPlan {
  const here = kennel.slotState(1);
  if (!here || isFreshKennel(here) || (cloud && here.seed === cloud.seed)) return { kind: 'adopt' };
  const free = ([2, 3] as Slot[]).find((n) => !kennel.slotState(n));
  if (free) return { kind: 'move', to: free };
  return { kind: 'replace', day: here.day, dogs: here.dogs.filter((d) => d.status === 'active').length };
}

/** Loads the owner's online kennel into career 1 (moving this device's career 1 first, if the plan says so). */
export function bringOnline(k: CloudKennel, plan: SignInPlan): void {
  if (!session) return;
  if (plan.kind === 'move') {
    const here = kennel.slotState(1);
    if (here) kennel.writeSlot(plan.to, here);
  }
  meta = { ownerId: session.owner.id, version: k.version, outbox: [], inflight: null };
  saveMeta();
  kennel.switchSlot(1);
  adopt(k.state, k.version);
  emit();
}

/** Switches to the online kennel (career 1), loading it from the server if this phone doesn't have it yet. */
export async function openOnlineKennel(): Promise<void> {
  if (!session) return;
  if (meta) {
    kennel.switchSlot(1);
    return;
  }
  const r = await api<{ kennel: CloudKennel }>('getKennel');
  const plan = planFor(r.kennel.state);
  if (plan.kind === 'replace') throw new ApiError('All three careers on this device are in use. Delete one on the Careers screen, then try again.', 409);
  bringOnline(r.kennel, plan);
}

/** Starts the online kennel again from scratch (deleting career 1 while signed in). */
export async function resetOnlineKennel(): Promise<void> {
  if (!session || !meta) return;
  const r = await api<{ kennel: CloudKennel }>('resetKennel');
  meta.outbox = [];
  meta.inflight = null;
  adopt(r.kennel.state, r.kennel.version);
}

/** Asks the server for Race Channel seeds (each is only given out once betting on its race has closed). */
export async function ensureChannelSeeds(slots: number[]): Promise<void> {
  if (!serverSeedsOn() || !session) return;
  const want = [...new Set(slots)].filter((n) => raceSeedOf(n) === null && Date.now() >= slotTimes(n).closes - 1500);
  if (!want.length) return;
  try {
    const r = await api<{ seeds: Record<string, number> }>('channelSeeds', { slots: want });
    for (const [n, seed] of Object.entries(r.seeds ?? {})) revealSeed(Number(n), seed);
  } catch {
    /* try again on the next tick */
  }
}

/** A kennel nobody has played with yet (safe to replace with the online one without asking). */
export function isFreshKennel(s: KennelState): boolean {
  return s.day <= 1 && s.dogs.every((d) => d.origin === 'foundation' && d.record.starts === 0 && d.trainingLog.length === 0);
}

// Back on this device while signed in: catch up with the server, and again on returning to career 1.
if (session && !meta) {
  // Signed in before kennels moved to the server: pick the online kennel up as it is.
  void api<{ kennel: CloudKennel | null }>('getKennel').then((r) => {
    if (r.kennel && session) bringOnline(r.kennel, planFor(r.kennel.state));
  }).catch(() => {});
} else if (session) {
  void syncFromServer().catch(() => {});
}
let lastSlot = kennel.activeSlot();
kennel.subscribe(() => {
  const n = kennel.activeSlot();
  if (n !== lastSlot) {
    lastSlot = n;
    if (n === 1) void syncFromServer().catch(() => {});
  }
});
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && meta?.outbox.length) void flushOnce().catch(() => {});
  });
}

export const NATIONS: [string, string][] = [
  ['US', 'United States'], ['CA', 'Canada'], ['GB', 'United Kingdom'], ['IE', 'Ireland'], ['AU', 'Australia'], ['NZ', 'New Zealand'],
  ['MX', 'Mexico'], ['BR', 'Brazil'], ['AR', 'Argentina'], ['CL', 'Chile'], ['CO', 'Colombia'], ['PE', 'Peru'], ['JM', 'Jamaica'],
  ['ES', 'Spain'], ['PT', 'Portugal'], ['FR', 'France'], ['DE', 'Germany'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['BE', 'Belgium'],
  ['CH', 'Switzerland'], ['AT', 'Austria'], ['SE', 'Sweden'], ['NO', 'Norway'], ['DK', 'Denmark'], ['FI', 'Finland'], ['PL', 'Poland'],
  ['CZ', 'Czechia'], ['GR', 'Greece'], ['TR', 'Türkiye'], ['UA', 'Ukraine'], ['ZA', 'South Africa'], ['NG', 'Nigeria'], ['KE', 'Kenya'],
  ['EG', 'Egypt'], ['AE', 'UAE'], ['SA', 'Saudi Arabia'], ['IN', 'India'], ['PH', 'Philippines'], ['VN', 'Vietnam'], ['TH', 'Thailand'],
  ['CN', 'China'], ['JP', 'Japan'], ['KR', 'South Korea'], ['SG', 'Singapore'], ['MY', 'Malaysia'], ['ID', 'Indonesia'],
];
/** Regional-indicator flag emoji for a two-letter country code. */
export const flag = (code: string) => code.toUpperCase().replace(/./g, (c) => String.fromCodePoint(0x1f1a5 + c.charCodeAt(0)));
