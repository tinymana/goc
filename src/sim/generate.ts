// Seeded greyhound and race-field generation. Phase 3 replaces random
// generation of pedigreed dogs with the genetics engine; CPU fields keep using this.

import { Rng } from './rng';
import { expressCoat, randomGenome } from './genetics';
import {
  ATTRIBUTE_KEYS, type Attributes, type CoatColor, type GameData, type Greyhound,
  type HiddenAttributes, type PersonalityId, type RaceEntry, type RaceSetup, type RunningStyleId, type SurfaceId,
} from './types';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export interface GenerateOptions {
  quality?: number; // mean attribute level, ~35 (maiden) .. 80 (champion)
  spread?: number;
  style?: RunningStyleId;
  personality?: PersonalityId;
}

const COAT_WEIGHTS: [CoatColor, number][] = [
  ['brindle', 30], ['black', 28], ['fawn', 16], ['blue', 10], ['red', 8], ['white', 8],
];

function weighted<T>(rng: Rng, items: [T, number][]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let r = rng.next() * total;
  for (const [item, w] of items) {
    r -= w;
    if (r < 0) return item;
  }
  return items[items.length - 1][0];
}

export function generateName(rng: Rng, data: GameData, used: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const name = rng.chance(0.18)
      ? rng.pick(data.names.solo)
      : `${rng.pick(data.names.prefixes)} ${rng.pick(data.names.words)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const fallback = `Runner ${used.size + 1}`;
  used.add(fallback);
  return fallback;
}

export function generateGreyhound(rng: Rng, data: GameData, opts: GenerateOptions = {}, used = new Set<string>()): Greyhound {
  const quality = opts.quality ?? 55;
  const spread = opts.spread ?? 11;
  const styleIds = Object.keys(data.styles) as RunningStyleId[];
  const personalityIds = Object.keys(data.personalities) as PersonalityId[];
  const runningStyle = opts.style ?? rng.pick(styleIds);
  const personality = opts.personality ?? rng.pick(personalityIds);
  const bias = data.styles[runningStyle].attributeBias;

  const attributes = {} as Attributes;
  for (const k of ATTRIBUTE_KEYS) {
    const v = quality + rng.gauss() * spread * 0.6 + (bias[k] ?? 0);
    attributes[k] = Math.round(clamp(v, 1, 100));
  }
  // Bond starts modest for a new owner; later phases grow it through care.
  attributes.ownerBond = Math.round(clamp(45 + rng.gauss() * 12, 10, 90));

  const hidden: HiddenAttributes = {
    geneticPotential: Math.round(clamp(quality + 10 + rng.gauss() * 14, 1, 100)),
    developmentCeiling: Math.round(clamp(quality + 15 + rng.gauss() * 12, 1, 100)),
    competitiveTemperament: Math.round(clamp(50 + rng.gauss() * 18, 1, 100)),
    trafficTolerance: Math.round(clamp(50 + rng.gauss() * 18, 1, 100)),
    latePotential: Math.round(clamp(50 + rng.gauss() * 18 + (runningStyle === 'lateCloser' ? 15 : 0), 1, 100)),
    trackAdaptability: Math.round(clamp(50 + rng.gauss() * 18, 1, 100)),
    maturityRate: Math.round(clamp(50 + rng.gauss() * 18, 1, 100)),
  };

  // Legacy coat draws, kept only so the attribute stream (and race balance) is unchanged.
  const legacyColor = weighted(rng, COAT_WEIGHTS);
  if (legacyColor !== 'brindle') void (rng.chance(0.18) || rng.chance(0.1));
  const sex = rng.chance(0.5) ? 'dog' : 'bitch';
  const weightKg = Math.round((sex === 'dog' ? 32 : 28) + rng.gauss() * 2);
  const build = attributes.acceleration > attributes.stamina + 8 ? 'powerful' : attributes.stamina > attributes.acceleration + 8 ? 'lean' : 'standard';
  const distances = [280, 350, 480, 550, 660, 720, 900];
  const prefIdx = clamp(Math.round(2 + (attributes.stamina - attributes.acceleration) / 12 + rng.gauss() * 0.7), 0, 6);
  const surfaces: SurfaceId[] = ['fast', 'normal', 'slow', 'heavy'];
  // Coat comes from a real genome. A forked stream keeps the attribute draws above unchanged.
  const grng = rng.fork('genome');
  const genome = randomGenome(grng, quality);
  const look = expressCoat(genome, grng.int(0, 0x7fffffff));

  return {
    id: `gh_${rng.int(0, 0xffffff).toString(16).padStart(6, '0')}${rng.int(0, 0xffffff).toString(16).padStart(6, '0')}`,
    name: generateName(rng, data, used),
    sex,
    ageMonths: rng.int(20, 40),
    coat: { color: look.color, pattern: look.pattern },
    look,
    genome,
    physique: { weightKg, build },
    personality,
    runningStyle,
    preferredDistance: distances[prefIdx],
    preferredSurface: rng.pick(surfaces),
    attributes,
    hidden,
  };
}

/** Weighted overall rating used for display and balance analysis. Not used by the sim. */
export function overallRating(a: Attributes): number {
  const w: Partial<Record<keyof Attributes, number>> = {
    topSpeed: 3, acceleration: 2, trapReaction: 1.5, stamina: 2, cornering: 1.5, agility: 1,
    raceIntelligence: 1, consistency: 1, confidence: 0.5, focus: 0.5,
  };
  let sum = 0, tw = 0;
  for (const [k, wt] of Object.entries(w)) {
    sum += a[k as keyof Attributes] * (wt as number);
    tw += wt as number;
  }
  return Math.round(sum / tw);
}

export interface FieldOptions {
  quality?: number;
  qualitySpread?: number;
  trackId?: string;
  distance?: number;
  surface?: SurfaceId;
  playerTrap?: number | null;
  simulationOnly?: boolean;
  /** The day's weather: an id from weather.json, or 'auto' to draw it from the seed. Missing = no weather. */
  weather?: string;
}

const GOING: SurfaceId[] = ['fast', 'normal', 'slow', 'heavy'];
/** Draws the weather for a seed (by weight) and the going it gives a raceway. */
export function weatherFor(seed: number, data: GameData, trackId: string): { weather: string; surface: SurfaceId } | null {
  const table = data.weather;
  if (!table) return null;
  const ids = Object.keys(table);
  const total = ids.reduce((t, id) => t + table[id].weight, 0);
  let r = new Rng(seed).fork('weather').next() * total;
  let id = ids[ids.length - 1];
  for (const k of ids) {
    r -= table[k].weight;
    if (r < 0) { id = k; break; }
  }
  return { weather: id, surface: goingFor(data, trackId, id) };
}
/** A raceway's going in some weather: its own surface, moved faster or slower. */
export function goingFor(data: GameData, trackId: string, weather: string): SurfaceId {
  const base = GOING.indexOf(data.tracks[trackId]?.surface ?? 'normal');
  const shift = data.weather?.[weather]?.going ?? 0;
  return GOING[Math.max(0, Math.min(GOING.length - 1, (base < 0 ? 1 : base) + shift))];
}

/** Builds a complete race setup: eight dogs, CPU owners, optional player trap. */
export function generateRaceSetup(seed: number, data: GameData, opts: FieldOptions = {}): RaceSetup {
  const rng = new Rng(seed).fork('field');
  const used = new Set<string>();
  const styleIds = Object.keys(data.styles) as RunningStyleId[];
  // Shuffle styles so a field usually contains a mix of archetypes.
  const pool = [...styleIds];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const quality = opts.quality ?? 55;
  const qSpread = opts.qualitySpread ?? 4;
  const dogs = pool.map((style) => generateGreyhound(rng, data, { quality: quality + rng.gauss() * qSpread, style }, used));
  const seeded = seedTraps(dogs, data, rng);
  const entries: RaceEntry[] = seeded.map((dog, i) => {
    const trap = i + 1;
    const isPlayer = opts.playerTrap === trap;
    return { trap, dog, controller: isPlayer && !opts.simulationOnly ? 'player' : 'cpu' };
  });
  const trackId = opts.trackId ?? 'palmValley';
  const wx = opts.weather === 'auto' ? weatherFor(seed, data, trackId) : opts.weather && data.weather?.[opts.weather] ? { weather: opts.weather, surface: goingFor(data, trackId, opts.weather) } : null;
  return {
    seed,
    trackId,
    distance: opts.distance ?? 480,
    surface: opts.surface ?? wx?.surface ?? data.tracks[trackId]?.surface ?? 'normal',
    entries,
    ...(wx ? { weather: wx.weather } : {}),
  };
}

/**
 * Racing-office seeding, as at real tracks: railers are drawn inside, wide
 * runners outside, everyone else in the middle, with some noise so the draw
 * still matters.
 */
export function seedTraps(dogs: Greyhound[], data: GameData, rng: Rng): Greyhound[] {
  const keyed = dogs.map((dog) => ({ dog, key: data.styles[dog.runningStyle].preferredLane + rng.gauss() * 0.9 }));
  keyed.sort((a, b) => a.key - b.key);
  return keyed.map((k) => k.dog);
}
