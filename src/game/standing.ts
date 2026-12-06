// Club Standing (docs/STANDING.md): your reputation at the club, from Notorious to Pillar of the Club.
// Your choices move it (visitors, kindness to retiring dogs, titles, neglect); both ends have perks.
// Values in src/data/standing.json.

import S from '../data/standing.json';
import { Rng, hashSeed } from '../sim/rng';
import type { KennelState } from './kennel';

export type TierId = 'notorious' | 'shady' | 'respectable' | 'honourable' | 'pillar';
export interface Tier { id: TierId; min: number; label: string; icon: string; blurb: string }
export const TIERS = S.tiers as Tier[];

export const standingOf = (s: KennelState) => s.standing ?? 0;
export function tierOf(s: KennelState): Tier {
  const v = standingOf(s);
  let t = TIERS[0];
  for (const x of TIERS) if (v >= x.min) t = x;
  return t;
}

/** Move the standing for something the owner did. Returns the change (0 if none). */
export function adjustStanding(s: KennelState, key: string, times = 1): number {
  const d = ((S.changes as Record<string, number>)[key] ?? 0) * times;
  if (!d) return 0;
  s.standing = Math.max(-100, Math.min(100, standingOf(s) + d));
  return d;
}

/** Each night the club's memory fades a little. */
export function driftStanding(s: KennelState): void {
  if (s.standing) s.standing = Math.round(s.standing * (1 - S.dailyDrift) * 100) / 100;
}

/** How likely each kind of visitor is, for this standing. */
export const encounterMult = (s: KennelState, kind: string): number => ((S.encounters as Record<string, Record<string, number>>)[tierOf(s).id]?.[kind]) ?? 1;
export const auctionMult = (s: KennelState): number => (S.auctionMult as Record<string, number>)[tierOf(s).id] ?? 1;
export const ziziRealChance = (s: KennelState, base: number): number => (S.ziziRealChance as Record<string, number>)[tierOf(s).id] ?? base;

/** Monday: patrons pay the honourable, the underworld slips the notorious a little, the stewards fine them. */
export function standingWeek(s: KennelState): string[] {
  const w = (S.weekly as Record<string, { patrons?: number; underworld?: number; inquiryChance?: number; fine?: number }>)[tierOf(s).id];
  if (!w) return [];
  const notes: string[] = [];
  if (w.patrons) { s.credits += w.patrons; notes.push(`Club patrons send ${w.patrons} credits: they like to be seen with an honourable kennel.`); }
  if (w.underworld) { s.credits += w.underworld; notes.push(`An envelope under the door: ${w.underworld} guineas from your "friends". No questions asked.`); }
  if (w.inquiryChance && new Rng(hashSeed(s.seed, `inquiry-${s.day}`)).chance(w.inquiryChance)) {
    const fine = Math.min(s.credits, w.fine ?? 0);
    s.credits -= fine;
    notes.push(`The stewards hold an inquiry into your kennel. Fined ${fine} guineas.`);
  }
  return notes;
}
