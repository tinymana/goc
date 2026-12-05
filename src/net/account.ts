// Owner accounts (initials + nationality + 4-digit PIN, like an arcade high-score
// entry) and the cloud copy of the kennel. Everything goes through the `goc`
// edge function; the session token lives on this device.

import { useSyncExternalStore } from 'react';
import { FUNCTION_URL, SUPABASE_KEY } from './config';
import { kennel, type KennelState } from '../game/kennel';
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

export async function signUp(initials: string, nationality: string, pin: string): Promise<{ owner: Owner }> {
  const r = await api<{ token: string; owner: Owner }>('signup', { initials, nationality, pin });
  setSession({ token: r.token, owner: r.owner });
  await pushKennel(); // this device's kennel becomes the owner's cloud kennel
  return r;
}

export async function signIn(initials: string, pin: string): Promise<{ owner: Owner; kennel: CloudKennel | null }> {
  const r = await api<{ token: string; owner: Owner; kennel: CloudKennel | null }>('login', { initials, pin });
  setSession({ token: r.token, owner: r.owner });
  return r;
}

export function signOut(): void {
  setSession(null);
}

// ------------------------------------------------------------- cloud kennel

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let syncing = false;
export async function pushKennel(): Promise<void> {
  if (!session || kennel.activeSlot() !== 1) return;
  syncing = true;
  try {
    await api('saveKennel', { state: kennel.getState() });
  } finally {
    syncing = false;
  }
}

/** A kennel nobody has played with yet (safe to replace with the cloud copy without asking). */
export function isFreshKennel(s: KennelState): boolean {
  return s.day <= 1 && s.dogs.every((d) => d.origin === 'foundation' && d.record.starts === 0 && d.trainingLog.length === 0);
}

export function adoptCloudKennel(k: CloudKennel): void {
  kennel.replace(k.state);
}

// Save changes to the cloud a moment after they happen, while signed in.
kennel.subscribe(() => {
  // Only career slot 1 is kept online (the other two careers live on this device).
  if (!session || syncing || kennel.activeSlot() !== 1) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void pushKennel().catch(() => {}), 2500);
});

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
