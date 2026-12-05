// Track records (docs/TRACKS.md): every raceway keeps a record for each of its distances. Each starts
// with a historic holder (a fictional legend, the same in every career) at the time in tracks.json;
// any dog that beats it in your races (yours, a rival's or a CPU runner) takes it over, in this career.

import gameData from '../data';
import { generateName } from '../sim/generate';
import { Rng, hashSeed } from '../sim/rng';
import type { RaceResult, RaceSetup } from '../sim/types';
import type { KennelState } from './kennel';

export interface TrackRecord { time: number; dog: string; kennel: string; when: string; mine: boolean }
export const recordKey = (trackId: string, distance: number) => `${trackId}:${distance}`;

const KENNELS = ['Old Cairo Kennels', 'Delta Racing', 'The Nile Club', 'Saqqara Lodge', 'Heliopolis Hounds', 'Mena House Kennels', 'Corniche Racing', 'Karnak Greyhounds'];

/** The legend who set the original record (fictional; the same in every career). */
export function historicRecord(trackId: string, distance: number): TrackRecord | null {
  const time = gameData.tracks[trackId]?.record[String(distance)];
  if (!time) return null;
  const rng = new Rng(hashSeed(0x5ec0, recordKey(trackId, distance)));
  return { time, dog: generateName(rng, gameData, new Set()), kennel: rng.pick(KENNELS), when: String(1984 + rng.int(0, 38)), mine: false };
}

/** The record as it stands in this career. */
export function currentRecord(s: KennelState | null, trackId: string, distance: number): TrackRecord | null {
  return s?.trackRecords?.[recordKey(trackId, distance)] ?? historicRecord(trackId, distance);
}

/** After a race: if the winner beat the record, it's theirs. Returns the new record, or null. */
export function updateRecord(s: KennelState, setup: RaceSetup, result: RaceResult, playerTrap: number | null, myKennelDogs: boolean, season: number): TrackRecord | null {
  const cur = currentRecord(s, setup.trackId, setup.distance);
  const w = result.order[0];
  if (!w || (cur && w.time >= cur.time)) return null;
  const mine = myKennelDogs && w.trap === playerTrap;
  const rec: TrackRecord = { time: Math.round(w.time * 100) / 100, dog: w.name, kennel: mine ? s.name : 'Visiting kennel', when: `Season ${season}`, mine };
  s.trackRecords = { ...(s.trackRecords ?? {}), [recordKey(setup.trackId, setup.distance)]: rec };
  return rec;
}
