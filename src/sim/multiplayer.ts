// Multiplayer race building, shared by the server (edge function) and every
// client so they agree on the exact field. Pure and seeded like the rest of src/sim.

import { generateRaceSetup, overallRating, seedTraps } from './generate';
import { Rng } from './rng';
import type { GameData, Greyhound, RaceEntry, RaceInput, RaceSetup } from './types';
import { ATTRIBUTE_KEYS } from './types';

export const MAX_OWNERS = 8;

export interface RoomRunner {
  ownerId: string;
  ownerName: string;
  dog: Greyhound;
}

export interface RoomSetup {
  setup: RaceSetup;
  /** Which trap each owner's dog was drawn into. */
  seats: { ownerId: string; ownerName: string; trap: number }[];
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * A dog arriving from a phone is only trusted as far as the rules allow:
 * attributes are whole numbers 1..100 and the style/personality must exist.
 */
export function sanitizeDog(dog: Greyhound, data: GameData): Greyhound {
  const d = structuredClone(dog);
  for (const k of ATTRIBUTE_KEYS) d.attributes[k] = clamp(Math.round(Number(d.attributes[k]) || 1), 1, 100);
  for (const k of Object.keys(d.hidden) as (keyof Greyhound['hidden'])[]) d.hidden[k] = clamp(Math.round(Number(d.hidden[k]) || 50), 1, 100);
  if (!data.styles[d.runningStyle]) d.runningStyle = 'balanced';
  if (!data.personalities[d.personality]) d.personality = 'focused';
  d.name = String(d.name ?? 'Runner').slice(0, 24);
  delete d.genome; // the race doesn't need genes; keep messages small
  return d;
}

/**
 * Up to eight owners' dogs plus CPU dogs at their level, seeded into traps the
 * way a racing office would (railers inside, wide runners outside).
 */
export function buildRoomSetup(seed: number, runners: RoomRunner[], data: GameData, trackId = 'palmValley', distance = 480): RoomSetup {
  const humans = runners.slice(0, MAX_OWNERS).map((r) => ({ ...r, dog: sanitizeDog(r.dog, data) }));
  const avg = humans.length ? humans.reduce((s, h) => s + overallRating(h.dog.attributes), 0) / humans.length : 55;
  const cpu = generateRaceSetup(seed, data, { quality: clamp(avg, 30, 85), qualitySpread: 4, trackId, distance, weather: 'auto' });
  const rng = new Rng(seed).fork('room-seeding');
  const dogs: Greyhound[] = [...humans.map((h) => h.dog), ...cpu.entries.slice(0, MAX_OWNERS - humans.length).map((e) => e.dog)];
  const ordered = seedTraps(dogs, data, rng);
  const owner = new Map(humans.map((h) => [h.dog.id, h]));
  const entries: RaceEntry[] = ordered.map((dog, i) => {
    const d = owner.has(dog.id) ? dog : { ...dog };
    delete d.genome; // genes don't race; keep the field small for every phone
    return { trap: i + 1, dog: d, controller: owner.has(dog.id) ? 'player' : 'cpu' };
  });
  const seats = entries.filter((e) => owner.has(e.dog.id)).map((e) => ({ ownerId: owner.get(e.dog.id)!.ownerId, ownerName: owner.get(e.dog.id)!.ownerName, trap: e.trap }));
  return { setup: { seed, trackId, distance, surface: cpu.surface, entries, ...(cpu.weather ? { weather: cpu.weather } : {}) }, seats };
}

/** Inputs are only accepted for player-controlled traps, in tick order, within the race. */
export function sanitizeInputs(inputs: RaceInput[], setup: RaceSetup, maxTicks: number): RaceInput[] {
  const players = new Set(setup.entries.filter((e) => e.controller === 'player').map((e) => e.trap));
  return inputs
    .filter((i) => players.has(i.trap) && ['encourage', 'settle', 'burst'].includes(i.action) && Number.isInteger(i.tick) && i.tick >= 0 && i.tick < maxTicks)
    .slice(0, 5000)
    .sort((a, b) => a.tick - b.tick || a.trap - b.trap);
}
