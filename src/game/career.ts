// The owner's career: the Sales Ring (buy dogs), the day and season calendar, and the
// end-of-season review. Owner profiles and starter dogs live in kennel.ts (createStarterKennel,
// chooseStarter); championships and grades in racing.ts.

import K from '../data/kennel.json';
import { overallPotential, randomGenome } from '../sim/genetics';
import { activeDogs, endDay, newDog, nextRng, register, type DaySummary, type KennelState, type MarketLot } from './kennel';
import { calendarOf, scratchMissed } from './racing';
import { capacityOf, payWages } from './facilities';
import { rivalsSeasonEnd, rivalsWeek } from './rivals';
import { maybeEncounter } from './encounters';
import { standingWeek } from './standing';

const M = K.market;
const A = K.auction;
/** Weeks since day 1 (the market changes every Monday). */
export const absWeek = (day: number) => Math.floor((Math.max(1, day) - 1) / 7);

/** A dog's asking price in the Sales Ring. */
export function marketPrice(potential: number, mult: number): number {
  const v = (A.basePrice + (potential - 45) * A.perPotentialPoint) * mult * M.markup;
  return Math.max(A.minPrice, Math.round(v / 10) * 10);
}

/** This week's catalogue (made on first look each week; the same kennel seed always makes the same dogs). */
export function ensureMarket(s: KennelState): MarketLot[] {
  const week = absWeek(s.day);
  if (s.market?.week === week) return s.market.lots;
  const lots: MarketLot[] = [];
  for (const spec of M.lots) {
    for (let i = 0; i < spec.count; i++) {
      const rng = nextRng(s, `market-${week}-${spec.kind}-${i}`);
      const q = rng.range(spec.quality[0], spec.quality[1]);
      const sex = ('sex' in spec ? spec.sex : rng.chance(0.5) ? 'dog' : 'bitch') as 'dog' | 'bitch';
      const dog = newDog(rng, s, { genome: randomGenome(rng, q), sex, age: rng.int(spec.ageMonths[0], spec.ageMonths[1]), developed: spec.developed, origin: 'bought' });
      lots.push({ id: `lot-${week}-${spec.kind}-${i}`, kind: spec.kind as MarketLot['kind'], label: spec.label, price: marketPrice(overallPotential(dog.potentials), spec.mult), dog });
    }
  }
  s.market = { week, lots };
  return lots;
}

export function buyDog(s: KennelState, lotId: string): { ok: boolean; message: string } {
  const lot = ensureMarket(s).find((l) => l.id === lotId);
  if (!lot || lot.sold) return { ok: false, message: 'That dog has already gone.' };
  if (activeDogs(s).length >= capacityOf(s)) return { ok: false, message: `The kennel is full (${capacityOf(s)} places). Retire or rehome a dog first, or build more runs.` };
  if (s.credits < lot.price) return { ok: false, message: `${lot.price} credits needed. You have ${s.credits}.` };
  s.credits -= lot.price;
  lot.sold = true;
  const d = structuredClone(lot.dog);
  d.fedDay = -1;
  s.dogs.push(d);
  register(s, d);
  return { ok: true, message: `${d.name} is yours! Welcome to ${s.name}.` };
}

export interface DayResult extends DaySummary { newSeason: boolean; newWeek: boolean }
/** The END DAY button: rest and age the dogs, scratch missed championship rounds,
 *  roll the season over (keeping last season's review), and open next week's market. */
export function advanceDay(s: KennelState): DayResult {
  const before = calendarOf(s.day);
  const scratched = scratchMissed(s);
  const sum = endDay(s);
  const after = calendarOf(s.day);
  const newSeason = after.season !== before.season;
  const rivalNotes = newSeason ? rivalsSeasonEnd(s, before.season) : [];
  if (newSeason) {
    const ss = s.seasonStats?.season === before.season ? s.seasonStats : { season: before.season, starts: 0, wins: 0, places: 0, earned: 0, titles: [], promotions: 0 };
    s.lastSeason = { ...ss, seen: false };
    s.seasonStats = { season: after.season, starts: 0, wins: 0, places: 0, earned: 0, titles: [], promotions: 0 };
  }
  const newWeek = absWeek(s.day) !== absWeek(s.day - 1);
  const wages = newWeek ? payWages(s) : [];
  if (newWeek) rivalsWeek(s);
  const standingNotes = newWeek ? standingWeek(s) : [];
  const visitor = maybeEncounter(s);
  const notes = [...scratched, ...sum.notes, ...wages, ...standingNotes, ...rivalNotes, ...(visitor ? [visitor] : [])];
  if (newSeason) notes.unshift(`Season ${after.season} begins!`);
  else if (newWeek) notes.unshift(`Week ${after.week}: new dogs in the Sales Ring.`);
  return { ...sum, notes, newSeason, newWeek };
}
