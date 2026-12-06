// A kennel dog's race, worked out the same way on the phone and on the club's server
// (docs/ONLINE.md): the field and the race seed come from the kennel itself, never from the
// phone, so a race can't be re-rolled until it goes your way. The server replays the race from
// the owner's button presses and pays out from its own result.

import gameData from '../data';
import { hashSeed } from '../sim/rng';
import { runRace } from '../sim/race';
import { sanitizeInputs } from '../sim/multiplayer';
import type { RaceInput, RaceResult, RaceSetup } from '../sim/types';
import { findDog, raceBlock, type KennelState } from './kennel';
import { kennelField, trackDistances } from './racing';
import { currentRecord } from './records';

export interface Venue { trackId: string; distIndex: number }
export const MAX_RACE_TICKS = 60 * 120;

/** The seeds for a dog's next race: they change with each start and each "new rivals". */
export function kennelRaceSeeds(s: KennelState, dogId: string): { field: number; race: number } {
  const d = findDog(s, dogId);
  const key = `${dogId}-${s.day}-${d?.record.starts ?? 0}-${s.fieldRolls ?? 0}`;
  const round = d?.champ ? d.champ.round + 1 : 0;
  const field = hashSeed(s.seed, `field-${key}`);
  return { field: round ? (field ^ Math.imul(round, 0x9e3779b1)) >>> 0 : field, race: hashSeed(s.seed, `race-${key}`) };
}

export function validVenue(v: unknown): Venue {
  const o = (v ?? {}) as Partial<Venue>;
  const trackId = typeof o.trackId === 'string' && gameData.tracks[o.trackId] ? o.trackId : 'palmValley';
  const n = trackDistances(trackId).length;
  const distIndex = Number.isInteger(o.distIndex) && o.distIndex! >= 0 && o.distIndex! < n ? o.distIndex! : Math.min(1, n - 1);
  return { trackId, distIndex };
}

/** The race card for a kennel dog's next race (its grade's field at the venue, or its championship round). */
export function kennelRaceSetup(s: KennelState, dogId: string, simOnly: boolean, venue: Venue) {
  const v = validVenue(venue);
  const seeds = kennelRaceSeeds(s, dogId);
  const kf = kennelField(seeds.field, s, dogId, simOnly, { trackId: v.trackId, distance: trackDistances(v.trackId)[v.distIndex] });
  if (!kf) return null;
  const rec = currentRecord(s, kf.setup.trackId, kf.setup.distance);
  return { ...kf, setup: { ...kf.setup, seed: seeds.race, record: rec?.time } as RaceSetup };
}

/** Runs the race from the owner's button presses (or with the CPU riding the dog home). */
export function runKennelRace(s: KennelState, dogId: string, o: { simOnly: boolean; venue: Venue; inputs: RaceInput[]; quit?: boolean }) {
  const d = findDog(s, dogId);
  if (!d || !s.dogs.includes(d)) return null;
  if (raceBlock(d, s.day)) return null;
  const kf = kennelRaceSetup(s, dogId, o.simOnly, o.venue);
  if (!kf) return null;
  const cpu = o.simOnly || o.quit;
  const setup: RaceSetup = cpu ? { ...kf.setup, entries: kf.setup.entries.map((e) => ({ ...e, controller: 'cpu' as const })) } : kf.setup;
  const result: RaceResult = runRace(setup, gameData, cpu ? [] : sanitizeInputs(Array.isArray(o.inputs) ? o.inputs : [], setup, MAX_RACE_TICKS));
  return { setup: kf.setup, trap: kf.trap, race: kf.race, result };
}
