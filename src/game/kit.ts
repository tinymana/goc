// Beds and kit (docs/KIT.md): bought for one dog and kept. One bed each (straw to start) and one item
// per kit slot (toy, collar, coat). Comfort helps recovery, mood and the bond; it never buys speed.
// Values in src/data/kit.json.

import KIT from '../data/kit.json';
import type { KennelDog, KennelState } from './kennel';

export type BedId = (typeof KIT.beds)[number]['id'];
export type KitId = (typeof KIT.kit)[number]['id'];
export type KitSlot = 'toy' | 'collar' | 'coat';
export interface Bed { id: string; name: string; icon: string; price: number; recovery: number; mood: number; condition: number; blurb: string }
export interface KitItem { id: string; slot: KitSlot; name: string; icon: string; price: number; effect: { mood?: number; bond?: number; raceFatigue?: number; trainFatigue?: number }; blurb: string }
export const BEDS = KIT.beds as Bed[];
export const KIT_ITEMS = KIT.kit as KitItem[];
export const KIT_SLOTS: KitSlot[] = ['coat', 'collar', 'toy'];

export const bedOf = (d: KennelDog): Bed => BEDS.find((b) => b.id === d.kit?.bed) ?? BEDS[0];
export const kitIn = (d: KennelDog, slot: KitSlot): KitItem | null => KIT_ITEMS.find((k) => k.id === d.kit?.[slot]) ?? null;
const items = (d: KennelDog) => KIT_SLOTS.map((s) => kitIn(d, s)).filter((x): x is KitItem => !!x);

/** What a dog's bed and kit add each night. */
export function nightly(d: KennelDog): { recovery: number; mood: number; condition: number; bond: number } {
  const b = bedOf(d);
  const k = items(d);
  return {
    recovery: b.recovery,
    mood: b.mood + k.reduce((t, i) => t + (i.effect.mood ?? 0), 0),
    condition: b.condition,
    bond: k.reduce((t, i) => t + (i.effect.bond ?? 0), 0),
  };
}
/** Multiplier on the fatigue a race (or a training session) adds. */
export const raceFatigueMult = (d: KennelDog) => items(d).reduce((t, i) => t * (i.effect.raceFatigue ?? 1), 1);
export const trainFatigueMult = (d: KennelDog) => items(d).reduce((t, i) => t * (i.effect.trainFatigue ?? 1), 1);

/** Buys a bed or a piece of kit for a dog (it replaces what was there). */
export function buyKit(s: KennelState, d: KennelDog, id: string): { ok: boolean; message: string } {
  const bed = BEDS.find((b) => b.id === id);
  const item = KIT_ITEMS.find((k) => k.id === id);
  if (!bed && !item) return { ok: false, message: 'Not in the shop.' };
  const price = (bed ?? item)!.price;
  const name = (bed ?? item)!.name;
  if (bed && bedOf(d).id === bed.id) return { ok: false, message: `${d.name} already sleeps on the ${name}.` };
  if (item && d.kit?.[item.slot] === item.id) return { ok: false, message: `${d.name} already has the ${name}.` };
  if (s.credits < price) return { ok: false, message: `The ${name} costs ${price.toLocaleString()} guineas. You have ${s.credits.toLocaleString()}.` };
  s.credits -= price;
  d.kit = { ...d.kit, ...(bed ? { bed: bed.id } : { [item!.slot]: item!.id }) };
  return { ok: true, message: bed ? `${d.name} tries the ${name}, turns round three times and settles in.` : `${d.name} has a new ${name}.` };
}
