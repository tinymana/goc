// The screens change the kennel only through act(): the action is applied here at once, then
// (for the owner's online kennel) queued for the club's server, which applies it to the real copy
// (net/account.ts, docs/ONLINE.md).

import { applyAction, type ActionCtx, type KennelAction } from './actions';
import { raceSeedOf } from './channel';
import { kennel, type Slot } from './kennel';

type Hook = (a: KennelAction, slot: Slot) => void;
const hooks = new Set<Hook>();
/** Called after every action that changed the kennel (net/account.ts queues them for the server). */
export function onAction(h: Hook): () => void {
  hooks.add(h);
  return () => hooks.delete(h);
}

const onlineResults = new Map<string, { dogId: string; position: number; time: number }>();
/** The official result of an online race, as the room reported it (for the onlineRace action). */
export function noteOnlineResult(roomId: string, r: { dogId: string; position: number; time: number }): void {
  onlineResults.set(roomId, r);
}

/** How much earlier than the server's clock a phone closes betting, so a bet placed on the bell still counts. */
const BET_MARGIN_MS = 2000;

export function localCtx(a?: KennelAction): ActionCtx {
  const now = Date.now();
  return {
    now: a?.t === 'bet' ? now + BET_MARGIN_MS : now,
    online: (roomId) => onlineResults.get(roomId) ?? null,
    channelSeed: raceSeedOf,
  };
}

/** Applies an action to the kennel in play. Throws (and changes nothing) if the rules refuse it. */
export function act<T = unknown>(a: KennelAction): T {
  const out = kennel.update((s) => applyAction(s, a, localCtx(a))) as T;
  const slot = kennel.activeSlot();
  hooks.forEach((h) => h(a, slot));
  return out;
}
