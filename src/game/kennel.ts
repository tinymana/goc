// Kennel state and rules: your dogs, the stud book, feeding (with inherited
// tastes), daily care, aging (with inherited longevity), training gains,
// breeding (form, litters to choose from, pup auctions), purses and records.
// Pure functions over a plain JSON state, plus a small localStorage store.
// Food supports training goals and condition; it never adds stats directly.

import { useSyncExternalStore } from 'react';
import K from '../data/kennel.json';
import RACING from '../data/racing.json';
import gameData from '../data';
import { generateName } from '../sim/generate';
import {
  breedLitter, checkEligibility, coefficientOfInbreeding, deriveStyle, developedAttributes, ensureLife, expressCoat, expressLongevity,
  expressPotentials, overallPotential, randomGenome, tasteProfile, RARE_TIERS, rareChance, rareTiersOpen, type ParentInfo, type CoatLook, type Eligibility, type Flavor, type Genome, type PerfTrait,
  type Potentials, type Registry,
} from '../sim/genetics';
import { Rng, hashSeed, randomSeed } from '../sim/rng';
import { nightly, raceFatigueMult, trainFatigueMult } from './kit';
import { CHANNEL, betWins, formatOdds, oddsFor, slotAt, slotResult, slotSetup, slotTimes, validPicks, type Bet, type BetKind } from './channel';
import { induct } from './hall';
import { provenBonus } from './bloodlines';
import { adjustStanding, auctionMult, driftStanding } from './standing';
import { rivalsOf, type Honour, type Rival } from './rivals';
import type { EncounterState } from './encounters';
import { capacityOf, conditionBonusOf, hasStaff, keepMaxOf, recoveryMultOf, trainingMultOf, type FacilityId, type StaffId } from './facilities';
import type { Attributes, Greyhound, PersonalityId, RunningStyleId, SurfaceId } from '../sim/types';

export const TRAINABLE = ['topSpeed', 'acceleration', 'trapReaction', 'stamina', 'cornering', 'agility', 'raceIntelligence', 'consistency', 'confidence', 'focus', 'recovery'] as const;
export type Trainable = (typeof TRAINABLE)[number];
export type ExerciseId = keyof typeof K.exercises;
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';
export type FoodId = (typeof K.foods)[number]['id'];
export type ExoticId = (typeof K.exoticFoods)[number]['id'];

export interface KennelDog {
  id: string;
  name: string;
  sex: 'dog' | 'bitch';
  ageMonths: number;
  genome: Genome;
  look: CoatLook;
  potentials: Potentials;
  stats: Record<Trainable, number>;
  bond: number;
  personality: PersonalityId;
  runningStyle: RunningStyleId;
  preferredDistance: number;
  preferredSurface: SurfaceId;
  weightKg: number;
  sireId: string | null;
  damId: string | null;
  generation: number;
  condition: number;
  fatigue: number;
  mood: number;
  fedDay: number;
  waterDay: number;
  petDay: number;
  treats: { day: number; n: number };
  knownTastes: Partial<Record<Flavor, number>>;
  diet: { focus: string | null; mult: number; sessionsLeft: number; name: string | null };
  nutrition: number;
  litters: number;
  lastLitterDay: number | null;
  covers: { day: number; n: number };
  record: { starts: number; wins: number; seconds: number; thirds: number; bestTime: number | null; onlineWins?: number; earnings?: number; form?: number[] };
  /** Inherited longevity, 1..100 (50 = average). Hidden until the dog reaches veteran age. */
  longevity: number;
  /** Months this dog's decline is moved later (+) or earlier (-): genes, birth luck, and how it ages. */
  lifeShift: number;
  /** The once-in-a-life "ages gracefully / showing its years" roll has happened. */
  agedRoll?: 'graceful' | 'wear' | 'none';
  /** In bloom from an exotic meal: level 0..1 on `day`, fading over K.bloom.days. */
  bloom?: { day: number; level: number; food: string } | null;
  /** Championship titles won, stored as `${championshipId}@${day}` (racing.ts titleName). */
  titles?: string[];
  /** Inducted into the kennel's Hall of Fame on retiring (game/hall.ts). */
  hallOfFame?: { day: number; season: number } | null;
  /** Away from the kennel until a day (paddock encounters: with the police after a theft). */
  away?: { until: number; why: string } | null;
  /** Sold to someone (the Prince). */
  soldTo?: string;
  /** Racing grade (racing.ts; missing until the dog's first graded race). */
  raceGrade?: 'maiden' | 'g4' | 'g3' | 'g2' | 'g1';
  /** Grading points in the current grade, and consecutive poor finishes. */
  gradePoints?: number;
  poorRuns?: number;
  /** The championship this dog is running in, and which round is next (0 heat, 1 semi, 2 final). */
  champ?: { id: 'puppyCup' | 'silverCollar' | 'veterans' | 'derby' | 'pharaohsCup' | 'suezSprint' | 'sharmDiamond' | 'aswanMarathon'; round: number; day: number; season?: number } | null;
  /** The season of the dog's last run in each championship (one run per championship per season). */
  champLast?: Partial<Record<'puppyCup' | 'silverCollar' | 'veterans' | 'derby' | 'pharaohsCup' | 'suezSprint' | 'sharmDiamond' | 'aswanMarathon', number>>;
  trainingLog: { day: number; exercise: ExerciseId; grade: Grade; gains: Partial<Record<Trainable, number>> }[];
  status: 'active' | 'retired' | 'rehomed';
  origin: 'foundation' | 'bred' | 'stud' | 'bought';
  /** Bed and kit (game/kit.ts): bed id and one item per slot. Missing = a straw bed and no kit. */
  kit?: { bed?: string; toy?: string; collar?: string; coat?: string };
  /** The day of its last kennel race (one race a day; online races don't count). */
  lastRaceDay?: number;
}

export interface KennelState {
  version: 1;
  name: string;
  day: number;
  seed: number;
  counter: number;
  dogs: KennelDog[];
  studs: KennelDog[];
  registry: Registry;
  /** Online races already credited to dogs' records (no double rewards). */
  creditedRooms?: string[];
  /** Fictional currency (guineas (gns), the CD's pick). */
  credits: number;
  /** Exotic foods in stock. */
  pantry: Partial<Record<ExoticId, number>>;
  /** A litter waiting for you to choose which pups to keep. */
  litter: PendingLitter | null;
  /** Recent pup sales, newest first. */
  sales: SaleRecord[];
  /** Race Channel bets: pending, then settled (newest first). */
  bets?: Bet[];
  /** The owner (career.ts). Missing on kennels made before owner profiles. */
  owner?: OwnerProfile;
  /** A new kennel's three starter dogs, until one is chosen. */
  starterOffer?: KennelDog[] | null;
  /** The Sales Ring's current catalogue. */
  market?: { week: number; lots: MarketLot[] };
  /** This season's kennel record, and last season's for the end-of-season review. */
  seasonStats?: SeasonStats;
  lastSeason?: SeasonStats & { seen?: boolean };
  /** Facility levels (game/facilities.ts); missing = level 0. */
  facilities?: Partial<Record<FacilityId, number>>;
  /** Staff on the payroll. */
  staff?: StaffId[];
  /** Rival owners (game/rivals.ts) and who won each championship each season. */
  rivals?: Rival[];
  honours?: Honour[];
  /** Paddock encounters (game/encounters.ts). */
  encounters?: EncounterState;
  /** Club Standing, -100 (Notorious) .. 100 (Pillar of the Club) (game/standing.ts), and the tier last shown. */
  standing?: number;
  standingSeen?: string;
  /** Track records broken in this career (game/records.ts), by "track:distance". */
  trackRecords?: Record<string, import('./records').TrackRecord>;
  /** "New rivals" presses (each re-draws the next race's field; game/kennelRace.ts). */
  fieldRolls?: number;
  /** Career cards struck at milestones (game/cards.ts), oldest first. */
  cards?: import('./cards').CareerCard[];
}

export interface OwnerProfile { name: string; nation: string; colours: [string, string]; crest: string; /** Portrait from the CD's atlas (ui/Face.tsx). */ face?: number; /** Kennel prefix for homebred pups, from names.json prefixes (so Barry can say it). */ prefix?: string }
export interface MarketLot { id: string; kind: 'pup' | 'racer' | 'brood'; label: string; price: number; dog: KennelDog; sold?: boolean }
export interface SeasonStats { season: number; starts: number; wins: number; places: number; earned: number; titles: string[]; promotions: number }

export interface PendingLitter {
  day: number;
  sireId: string;
  damId: string;
  boost: number;
  keepMax: number;
  pups: KennelDog[];
}
export interface Bid { house: string; nation: string; amount: number }
export interface SaleRecord { day: number; pupName: string; look: CoatLook; sex: 'dog' | 'bitch'; price: number; buyer: string; nation: string; bids: Bid[] }

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function curve(points: number[][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      return y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

/** How quickly a dog of this age turns training into stats (early maturers peak sooner). */
export function ageGainFactor(ageMonths: number, maturityRate = 50): number {
  const shift = ((maturityRate - 50) / 50) * 3; // early maturers are "older" for this curve when young
  const a = ageMonths < 30 ? ageMonths + shift : ageMonths - shift * 0.5;
  return clamp(curve(K.aging.gainCurve, a), 0, 1.1);
}
/** Fraction of genetic potential still reachable at this age. */
export const ceilingFactor = (ageMonths: number) => curve(K.aging.ceilingCurve, ageMonths);
/** The age a dog's body feels: its own clock, after inherited longevity and luck. Same as the
 *  calendar until 30 months, then the shift phases in over a year. */
export function effAge(d: Pick<KennelDog, 'ageMonths' | 'lifeShift'>): number {
  const a = d.ageMonths;
  if (a <= 30) return a;
  const phase = Math.min(1, (a - 30) / K.longevity.phaseInMonths);
  return Math.max(30, a - (d.lifeShift ?? 0) * phase);
}
/** What the announcer knows about a dog before it races. */
export function barryContext(d: KennelDog) {
  const form = d.record.form ?? [];
  return { firstRace: d.record.starts === 0, streak: form.length >= 2 && form[0] === 1 && form[1] === 1, veteran: effAge(d) >= 54, lostLast: form.length > 0 && form[0] !== 1 };
}

/** Plain-words read on how a dog is ageing, once it's old enough to tell. */
export function agingRead(d: KennelDog): string | null {
  if (effAge(d) < (K.aging.stages[K.aging.stages.length - 1][0] as number) && d.ageMonths < 48) return null;
  const sh = d.lifeShift ?? 0;
  if (sh >= 6) return 'Ageing beautifully: a long career in this one.';
  if (sh >= 2) return 'Ageing well.';
  if (sh <= -6) return 'Feeling the years early.';
  if (sh <= -2) return 'Starting to slow a little early.';
  return 'Ageing like most greyhounds.';
}
export function stageName(ageMonths: number): string {
  let name = K.aging.stages[0][1] as string;
  for (const [m, n] of K.aging.stages) if (ageMonths >= (m as number)) name = n as string;
  return name;
}

// ------------------------------------------------------------------ creation

export function nextRng(s: KennelState, salt: string): Rng {
  s.counter++;
  return new Rng(hashSeed(s.seed, `${salt}-${s.counter}`));
}

export function usedNames(s: KennelState): Set<string> {
  return new Set([...s.dogs, ...s.studs].map((d) => d.name).concat(Object.values(s.registry).map((r) => r.name)));
}

function lifeShiftFor(longevity: number, rng: Rng): number {
  return (longevity - 50) * K.longevity.monthsPerPoint + rng.gauss() * K.longevity.birthLuck;
}

export function newDog(rng: Rng, s: KennelState, o: { genome: Genome; sex: 'dog' | 'bitch'; age: number; developed: number; origin: KennelDog['origin']; sireId?: string | null; damId?: string | null; generation?: number; personality?: PersonalityId; style?: RunningStyleId; potentials?: Potentials; look?: CoatLook; name?: string; longevity?: number }): KennelDog {
  const potentials = o.potentials ?? expressPotentials(o.genome, rng);
  // Longevity draws come from forks, so they don't move any other random choice.
  const longevity = o.longevity ?? expressLongevity(o.genome, rng.fork('longevity'));
  const lifeShift = lifeShiftFor(longevity, rng.fork('life-luck'));
  const stats = {} as Record<Trainable, number>;
  for (const t of TRAINABLE) stats[t] = clamp(potentials[t] * o.developed + rng.gauss() * 2, 1, potentials[t]);
  const personalities = Object.keys(gameData.personalities) as PersonalityId[];
  const distances = [280, 350, 480, 550, 660, 720, 900];
  const prefIdx = clamp(Math.round(2 + (potentials.stamina - potentials.acceleration) / 12), 0, 6);
  // Homebred pups often carry the kennel's prefix ("Mistral Comet"); every name comes from the
  // name lists, so Barry and the Prince can say it.
  const pre = o.origin === 'bred' ? kennelPrefix(s) : null;
  const name = o.name ?? (pre && rng.chance(0.5) ? `${pre} ${rng.pick(gameData.names.words)}` : generateName(rng, gameData, usedNames(s)));
  return {
    id: `gh_${rng.int(0, 0xffffff).toString(16).padStart(6, '0')}${rng.int(0, 0xffffff).toString(16).padStart(6, '0')}`,
    name,
    sex: o.sex,
    ageMonths: o.age,
    genome: o.genome,
    look: o.look ?? expressCoat(o.genome, rng.int(0, 0x7fffffff)),
    potentials,
    stats,
    bond: o.origin === 'stud' ? 50 : clamp(40 + rng.gauss() * 8, 15, 70),
    personality: o.personality ?? rng.pick(personalities),
    runningStyle: o.style ?? deriveStyle(potentials, rng),
    preferredDistance: distances[prefIdx],
    preferredSurface: rng.pick(['fast', 'normal', 'slow', 'heavy'] as SurfaceId[]),
    weightKg: Math.round((o.sex === 'dog' ? 32 : 28) + rng.gauss() * 2),
    sireId: o.sireId ?? null,
    damId: o.damId ?? null,
    generation: o.generation ?? 0,
    condition: 85,
    fatigue: 10,
    mood: K.mood.base,
    fedDay: -1,
    waterDay: -1,
    petDay: -1,
    treats: { day: -1, n: 0 },
    knownTastes: {},
    diet: { focus: null, mult: 1, sessionsLeft: 0, name: null },
    nutrition: 0.6,
    litters: 0,
    lastLitterDay: null,
    covers: { day: -1, n: 0 },
    record: { starts: 0, wins: 0, seconds: 0, thirds: 0, bestTime: null, onlineWins: 0, earnings: 0 },
    trainingLog: [],
    status: 'active',
    origin: o.origin,
    longevity,
    lifeShift,
    bloom: null,
    titles: [],
  };
}

export function register(s: KennelState, d: KennelDog): void {
  s.registry[d.id] = { id: d.id, name: d.name, sex: d.sex, sireId: d.sireId, damId: d.damId, generation: d.generation, look: d.look };
}

export function createKennel(seed = randomSeed()): KennelState {
  const s: KennelState = { version: 1, name: K.kennelName, day: 1, seed, counter: 0, dogs: [], studs: [], registry: {}, credits: K.economy.startingCredits, pantry: {}, litter: null, sales: [] };
  const f = K.foundation;
  const sexes: ('dog' | 'bitch')[] = [...Array(f.dogs).fill('dog'), ...Array(f.bitches).fill('bitch')];
  for (const sex of sexes) {
    const rng = nextRng(s, 'foundation');
    const q = rng.range(f.quality[0], f.quality[1]);
    const d = newDog(rng, s, { genome: randomGenome(rng, q), sex, age: rng.int(f.ageMonths[0], f.ageMonths[1]), developed: f.developed, origin: 'foundation' });
    s.dogs.push(d);
    register(s, d);
  }
  for (let i = 0; i < K.studBook.count; i++) {
    const rng = nextRng(s, 'stud');
    const q = rng.range(K.studBook.quality[0], K.studBook.quality[1]);
    const d = newDog(rng, s, { genome: randomGenome(rng, q), sex: 'dog', age: rng.int(K.studBook.ageMonths[0], K.studBook.ageMonths[1]), developed: K.studBook.developed, origin: 'stud', name: generateName(rng, gameData, usedNames(s)) });
    s.studs.push(d);
    register(s, d);
  }
  rivalsOf(s);
  return s;
}

/** A new owner's kennel: no dogs yet, three starters to choose from, the stud book, and starting credits. */
export function createStarterKennel(seed = randomSeed()): KennelState {
  const s: KennelState = { version: 1, name: K.kennelName, day: 1, seed, counter: 0, dogs: [], studs: [], registry: {}, credits: K.starters.credits, pantry: {}, litter: null, sales: [] };
  for (let i = 0; i < K.studBook.count; i++) {
    const rng = nextRng(s, 'stud');
    const q = rng.range(K.studBook.quality[0], K.studBook.quality[1]);
    const d = newDog(rng, s, { genome: randomGenome(rng, q), sex: 'dog', age: rng.int(K.studBook.ageMonths[0], K.studBook.ageMonths[1]), developed: K.studBook.developed, origin: 'stud', name: generateName(rng, gameData, usedNames(s)) });
    s.studs.push(d);
    register(s, d);
  }
  // The starting litter: a stud-book sire and a breeder's bitch (in the registry, not your kennel).
  const f = K.starters;
  const rng = nextRng(s, 'starter-litter');
  const sire = s.studs[rng.int(0, s.studs.length - 1)];
  const damRng = nextRng(s, 'starter-dam');
  const dam = newDog(damRng, s, { genome: randomGenome(damRng, damRng.range(f.damQuality[0], f.damQuality[1])), sex: 'bitch', age: damRng.int(f.damAgeMonths[0], f.damAgeMonths[1]), developed: 0.85, origin: 'foundation', name: generateName(damRng, gameData, usedNames(s)) });
  register(s, dam);
  const drafts = breedLitter(parentInfo(sire), parentInfo(dam), gameData, rng, 0, 0.6, 0);
  const offer: KennelDog[] = [];
  for (const p of drafts) {
    const d = newDog(rng, s, {
      genome: p.genome, sex: p.sex, age: f.litterAgeMonths, developed: f.developed, origin: 'foundation',
      sireId: sire.id, damId: dam.id, generation: Math.max(sire.generation, dam.generation) + 1, personality: p.personality, style: p.runningStyle,
      potentials: p.potentials, look: p.look, longevity: p.longevity, name: generateName(rng, gameData, usedNames(s)),
    });
    while (offer.some((q) => q.name === d.name)) d.name = generateName(rng, gameData, usedNames(s));
    offer.push(d);
  }
  s.starterOffer = offer;
  rivalsOf(s);
  return s;
}

/** True while a new kennel is waiting for its owner to set up and choose a first dog. */
export const needsSetup = (s: KennelState) => !!s.starterOffer?.length && s.dogs.length === 0;

/** Sets up the owner and keeps the chosen starter. */
export function chooseStarter(s: KennelState, dogId: string, owner: OwnerProfile, kennelName: string): KennelDog | null {
  const d = s.starterOffer?.find((x) => x.id === dogId);
  if (!d) return null;
  s.owner = owner;
  s.name = kennelName.trim() || s.name;
  d.bond = Math.max(d.bond, 50); // your first dog
  s.dogs.push(d);
  register(s, d);
  s.starterOffer = null;
  return d;
}

/** Brings a save from an older version up to date (longevity genes, credits, pantry). Idempotent. */
export function migrateKennel(s: KennelState): KennelState {
  s.credits ??= K.economy.startingCredits;
  s.pantry ??= {};
  s.litter ??= null;
  s.sales ??= [];
  s.bets ??= [];
  // Championship entries from before the calendar (no season): refund and clear them.
  for (const d of s.dogs) {
    if (d.champ && d.champ.season === undefined) {
      s.credits += RACING.championships.list.find((c) => c.id === d.champ!.id)?.fee ?? 0;
      d.champ = null;
    }
  }
  for (const d of [...s.dogs, ...s.studs, ...(s.litter?.pups ?? [])]) {
    if (!d.genome.life || typeof d.longevity !== 'number' || typeof d.lifeShift !== 'number') {
      ensureLife(d.genome, hashSeed(s.seed, `life-${d.id}`));
      const r = new Rng(hashSeed(s.seed, `longevity-${d.id}`));
      d.longevity = expressLongevity(d.genome, r);
      d.lifeShift = lifeShiftFor(d.longevity, r.fork('luck'));
    }
    d.record.onlineWins ??= 0;
    d.record.earnings ??= 0;
    d.titles ??= [];
    d.bloom ??= null;
  }
  // Legends who retired before the Hall of Fame existed go straight in.
  for (const d of s.dogs) induct(d, s.day, seasonNo(s.day));
  rivalsOf(s);
  return s;
}

export const findDog = (s: KennelState, id: string) => s.dogs.find((d) => d.id === id) ?? s.studs.find((d) => d.id === id);
export const activeDogs = (s: KennelState) => s.dogs.filter((d) => d.status === 'active');

// ------------------------------------------------------------------ race view

export function toGreyhound(d: KennelDog): Greyhound {
  const current = { ...d.potentials } as Potentials;
  for (const t of TRAINABLE) current[t] = d.stats[t];
  const { attributes, hidden } = developedAttributes(current, 1, d.bond);
  hidden.geneticPotential = Math.round(overallPotential(d.potentials));
  return {
    id: d.id, name: d.name, sex: d.sex, ageMonths: Math.round(d.ageMonths),
    coat: { color: d.look.color, pattern: d.look.pattern }, physique: { weightKg: d.weightKg, build: 'standard' },
    personality: d.personality, runningStyle: d.runningStyle, preferredDistance: d.preferredDistance, preferredSurface: d.preferredSurface,
    attributes: attributes as Attributes, hidden, look: d.look, genome: d.genome,
  };
}

export function rating(d: KennelDog): number {
  const a = d.stats;
  return Math.round((a.topSpeed * 3 + a.acceleration * 2 + a.trapReaction * 1.5 + a.stamina * 2 + a.cornering * 1.5 + a.agility + a.raceIntelligence + a.consistency) / 13);
}

// ------------------------------------------------------------------ care

export interface CareResult { ok: boolean; message: string; tasteLabel?: string; /** exotic food: how much the dog liked it (-1..1) */ taste?: number }

export function feed(s: KennelState, id: string, foodId: FoodId): CareResult {
  const d = findDog(s, id)!;
  if (d.fedDay === s.day) return { ok: false, message: `${d.name} has already eaten today. Overfeeding never helps.` };
  const food = K.foods.find((f) => f.id === foodId)!;
  const pref = tasteProfile(d.genome)[food.flavor as Flavor];
  const eff = (K.tasteEffects as Record<string, { label: string; portion: number; mood: number; bond: number }>)[String(pref)];
  d.knownTastes[food.flavor as Flavor] = pref;
  d.fedDay = s.day;
  const portion = Math.min(1, eff.portion);
  d.condition = clamp(d.condition + food.condition * eff.portion, 0, 100);
  d.fatigue = clamp(d.fatigue + food.fatigue * portion, 0, 100);
  d.mood = clamp(d.mood + eff.mood, 0, 100);
  d.bond = clamp(d.bond + eff.bond, 1, 100);
  d.nutrition = clamp(d.nutrition * 0.7 + food.nutrition * portion * 0.3, 0, 1);
  if (food.focus) d.diet = { focus: food.focus, mult: 1 + (food.focusMult - 1) * eff.portion, sessionsLeft: food.sessions, name: food.name };
  return { ok: true, message: `${eff.label}! ${d.name} ${pref >= 1 ? 'wolfs down' : pref <= -1 ? 'barely touches' : 'eats'} the ${food.name}.`, tasteLabel: eff.label };
}

// ------------------------------------------------------------------ exotic foods and bloom

export function buyExotic(s: KennelState, foodId: ExoticId): CareResult {
  const food = K.exoticFoods.find((f) => f.id === foodId)!;
  if (s.credits < food.price) return { ok: false, message: `You need ${food.price} guineas for ${food.name}.` };
  s.credits -= food.price;
  s.pantry[foodId] = (s.pantry[foodId] ?? 0) + 1;
  return { ok: true, message: `${food.name} is in the pantry.` };
}

/** Today's meal is an exotic one: good condition, and a bloom for breeding if the dog likes it. */
export function feedExotic(s: KennelState, id: string, foodId: ExoticId): CareResult {
  const d = findDog(s, id)!;
  if (d.fedDay === s.day) return { ok: false, message: `${d.name} has already eaten today.` };
  if (!s.pantry[foodId]) return { ok: false, message: 'None left in the pantry.' };
  const food = K.exoticFoods.find((f) => f.id === foodId)!;
  const pref = tasteProfile(d.genome)[food.flavor as Flavor];
  const eff = (K.tasteEffects as Record<string, { label: string; portion: number; mood: number; bond: number }>)[String(pref)];
  s.pantry[foodId] = (s.pantry[foodId] ?? 0) - 1;
  d.knownTastes[food.flavor as Flavor] = pref;
  d.fedDay = s.day;
  const portion = Math.min(1, eff.portion);
  d.condition = clamp(d.condition + food.condition * eff.portion, 0, 100);
  d.mood = clamp(d.mood + eff.mood + 4, 0, 100);
  d.bond = clamp(d.bond + eff.bond + 1, 1, 100);
  d.nutrition = clamp(d.nutrition * 0.6 + food.nutrition * portion * 0.4, 0, 1);
  const level = (K.bloom.byTaste as Record<string, number>)[String(pref)] ?? 0;
  if (level > 0 && level >= bloomLevel(s, d)) d.bloom = { day: s.day, level, food: food.name };
  const glow = level >= 1 ? ' and is positively glowing' : level >= 0.7 ? ' and is in fine bloom' : level > 0 ? ' and looks a little brighter' : ', but it did nothing for its bloom';
  return { ok: true, message: `${eff.label}! ${d.name} ${pref >= 1 ? 'devours' : pref <= -1 ? 'barely touches' : 'eats'} the ${food.name}${glow}.`, tasteLabel: eff.label, taste: pref };
}

/** Current bloom, 0..1, fading to nothing over K.bloom.days. */
export function bloomLevel(s: KennelState, d: KennelDog): number {
  if (!d.bloom) return 0;
  const age = s.day - d.bloom.day;
  if (age < 0 || age >= K.bloom.days) return 0;
  return d.bloom.level * (1 - age / K.bloom.days);
}

// ------------------------------------------------------------------ race channel bets

export function placeBet(s: KennelState, bet: { slot: number; kind: BetKind; picks: number[]; stake: number }, now: number): CareResult {
  s.bets ??= [];
  if (!Number.isInteger(bet.slot) || !['win', 'place', 'forecast'].includes(bet.kind) || !validPicks(bet.kind, bet.picks)) return { ok: false, message: 'That bet isn\'t on the card.' };
  if (now >= slotTimes(bet.slot).closes) return { ok: false, message: 'Betting has closed for this race.' };
  if (bet.slot > slotAt(now) + 1) return { ok: false, message: 'That race isn\'t on the card yet.' };
  if (!Number.isInteger(bet.stake) || bet.stake <= 0 || bet.stake > CHANNEL.maxStake) return { ok: false, message: `Stakes are 1 to ${CHANNEL.maxStake} guineas.` };
  if (bet.stake > s.credits) return { ok: false, message: `You have ${s.credits} guineas.` };
  // The odds are the board's, worked out here (never taken from the bet slip).
  const odds = oddsFor(slotSetup(bet.slot), bet.kind, bet.picks);
  s.credits -= bet.stake;
  // The id and stamp come from the race, not the clock, so the phone and the server write the same bet.
  const n = s.bets.filter((b) => b.slot === bet.slot).length;
  s.bets.unshift({ slot: bet.slot, kind: bet.kind, picks: [...bet.picks], stake: bet.stake, odds, id: `b${bet.slot}-${n}`, placedAt: slotTimes(bet.slot).start });
  return { ok: true, message: `Bet placed: ${bet.stake} guineas at ${formatOdds(odds)}.` };
}

/** Settles bets on the races in `slots` whose race seed is known (`seedOf`), once betting has closed.
 *  `longshot`: a winning bet at 10.0 or longer. */
export function settleBets(s: KennelState, now: number, slots: number[], seedOf: (slot: number) => number | null): { won: number; lost: number; payout: number; longshot: boolean } {
  const out = { won: 0, lost: 0, payout: 0, longshot: false };
  const want = new Set(slots);
  for (const b of s.bets ?? []) {
    if (b.settled || !want.has(b.slot) || now < slotTimes(b.slot).closes) continue;
    const seed = seedOf(b.slot);
    if (seed === null) continue;
    const won = betWins(b, slotResult(b.slot, seed));
    const payout = won ? Math.round(b.stake * b.odds) : 0;
    b.settled = { won, payout };
    s.credits += payout;
    if (won) out.won++;
    else out.lost++;
    if (won && b.odds >= 10) out.longshot = true;
    out.payout += payout;
  }
  const pending = (s.bets ?? []).filter((b) => !b.settled);
  const settled = (s.bets ?? []).filter((b) => b.settled).slice(0, CHANNEL.keepSettled);
  s.bets = [...pending, ...settled];
  return out;
}

/** Bets whose race is over (or whose finish you watched) and can be settled now. */
export function settleableSlots(s: KennelState, now: number, finishedSlot?: number): number[] {
  return [...new Set((s.bets ?? []).filter((b) => !b.settled && (b.slot === finishedSlot || now >= slotTimes(b.slot).end)).map((b) => b.slot))];
}

// ------------------------------------------------------------------ breeding form

/** Race prestige, 0..1: wins (online ones count double), places and titles. */
export function prestige(d: KennelDog): number {
  const F = K.breedingForm;
  const r = d.record;
  const own = (r.wins - (r.onlineWins ?? 0)) * F.winPoints + (r.onlineWins ?? 0) * F.onlineWinPoints
    + (r.seconds + r.thirds) * F.placePoints + (d.titles?.length ?? 0) * F.titlePoints;
  const p = clamp(own / F.prestigeFor, 0, 1);
  return d.origin === 'stud' ? Math.max(F.studPrestige, p) : p;
}
export interface BreedingForm { prestige: number; bloom: number; form: number }
export function breedingForm(s: KennelState, d: KennelDog): BreedingForm {
  const F = K.breedingForm;
  const p = prestige(d), b = bloomLevel(s, d);
  return { prestige: p, bloom: b, form: clamp(F.prestigeShare * p + F.bloomShare * b, 0, 1) };
}
export function litterBoost(s: KennelState, sireId: string, damId: string): number {
  const sire = findDog(s, sireId)!, dam = findDog(s, damId)!;
  // Proven parents (game/bloodlines.ts) lift the litter.
  return clamp((breedingForm(s, sire).form + breedingForm(s, dam).form) / 2 + provenBonus(s, sireId, damId), 0, 1);
}
/** Fee to use a stud-book sire (your own dogs are free). */
export function studFee(d: KennelDog): number {
  if (d.origin !== 'stud') return 0;
  const E = K.economy.studFee;
  return Math.max(E.min, Math.round((E.base + (overallPotential(d.potentials) - 60) * E.perPotentialPoint) / 10) * 10);
}

export function giveWater(s: KennelState, id: string): CareResult {
  const d = findDog(s, id)!;
  if (d.waterDay === s.day) return { ok: false, message: 'The water bowl is already fresh today.' };
  d.waterDay = s.day;
  d.condition = clamp(d.condition + K.welfare.waterConditionGain, 0, 100);
  return { ok: true, message: `Fresh water for ${d.name}.` };
}

export function pet(s: KennelState, id: string): CareResult {
  const d = findDog(s, id)!;
  if (d.petDay === s.day) {
    d.mood = clamp(d.mood + 1, 0, 100);
    return { ok: true, message: `${d.name} leans in for more.` };
  }
  d.petDay = s.day;
  d.mood = clamp(d.mood + K.mood.petGain, 0, 100);
  d.bond = clamp(d.bond + (gameData.personalities[d.personality].bondMult >= 1.1 ? 2 : 1), 1, 100);
  return { ok: true, message: `${d.name} ${d.personality === 'independent' ? 'tolerates' : 'loves'} the attention.` };
}

export function giveTreat(s: KennelState, id: string): CareResult {
  const d = findDog(s, id)!;
  if (d.treats.day !== s.day) d.treats = { day: s.day, n: 0 };
  if (d.treats.n >= K.treat.perDay) return { ok: false, message: 'That\'s enough treats for today.' };
  d.treats.n++;
  const pref = tasteProfile(d.genome)[K.treat.flavor as Flavor];
  d.knownTastes[K.treat.flavor as Flavor] = pref;
  if (pref <= -1) return { ok: true, message: `${d.name} sniffs the ${K.treat.name} and walks off.` };
  d.bond = clamp(d.bond + K.treat.bond + (pref === 2 ? 1 : 0), 1, 100);
  d.mood = clamp(d.mood + K.treat.mood, 0, 100);
  return { ok: true, message: `${d.name} snaps up the ${K.treat.name}.` };
}

export interface DaySummary { day: number; notes: string[] }

/** Rest everyone overnight: fatigue recovers, condition follows care, dogs age. */
export function endDay(s: KennelState): DaySummary {
  const notes: string[] = [];
  // The kennel hand feeds and waters anyone you forgot (Kennel Mix).
  if (hasStaff(s, 'hand')) {
    let n = 0;
    for (const d of s.dogs) {
      if (d.status === 'rehomed') continue;
      if (d.fedDay !== s.day) { feed(s, d.id, 'kennelMix'); n++; }
      if (d.waterDay !== s.day) giveWater(s, d.id);
    }
    if (n) notes.push(`Your kennel hand fed ${n} dog${n === 1 ? '' : 's'}.`);
  }
  if (s.dogs.some((d) => d.status === 'active' && d.fedDay !== s.day)) adjustStanding(s, 'unfed');
  driftStanding(s);
  const recMult = recoveryMultOf(s);
  const condBonus = conditionBonusOf(s);
  for (const d of [...s.dogs, ...s.studs]) {
    if (d.status === 'rehomed') continue;
    const fed = d.fedDay === s.day || d.origin === 'stud';
    const watered = d.waterDay === s.day || d.origin === 'stud';
    const comfort = nightly(d);
    const rec = K.welfare.restFatigueRecover * (0.7 + d.stats.recovery / 170) * (d.origin === 'stud' ? 1 : recMult * comfort.recovery);
    d.fatigue = clamp(d.fatigue - rec, 0, 100);
    d.condition = clamp(d.condition + (fed ? K.welfare.fedConditionGain * 0.5 : -K.welfare.unfedConditionLoss) + (watered ? 0 : -K.welfare.noWaterConditionLoss), 0, 100);
    if (fed && d.condition < 95) d.condition = clamp(d.condition + 3, 0, 100);
    if (condBonus && d.origin !== 'stud') d.condition = clamp(d.condition + condBonus, 0, 100);
    d.nutrition = clamp(d.nutrition * (fed ? 1 : 0.85), 0, 1);
    d.mood += (K.mood.base - d.mood) * K.mood.dailyDrift;
    if (d.origin !== 'stud') {
      d.mood = clamp(d.mood + comfort.mood, 0, 100);
      d.condition = clamp(d.condition + comfort.condition, 0, 100);
      d.bond = clamp(d.bond + comfort.bond, 1, 100);
    }
    if (s.encounters?.sweetheart && d.origin !== 'stud') d.mood = clamp(d.mood + 2, 0, 100);
    if (d.away && s.day + 1 >= d.away.until) { notes.push(`${d.name} is home safe and sound.`); d.away = null; }
    const before = stageName(effAge(d));
    d.ageMonths += K.monthsPerDay;
    const after = stageName(effAge(d));
    if (d.origin !== 'stud' && before !== after) notes.push(`${d.name} is now a ${after}.`);
    // Reaching veteran age by its own clock, a dog shows how it will age: gracefully, or early.
    if (!d.agedRoll && effAge(d) >= K.longevity.gracefulAt) {
      const r = nextRng(s, `aged-${d.id}`).next();
      const L = K.longevity;
      d.agedRoll = r < L.gracefulChance ? 'graceful' : r < L.gracefulChance + L.wearChance ? 'wear' : 'none';
      if (d.agedRoll === 'graceful') d.lifeShift += L.eventShift;
      if (d.agedRoll === 'wear') d.lifeShift -= L.eventShift;
      if (d.origin !== 'stud' && d.status === 'active') {
        if (d.agedRoll === 'graceful') notes.push(`${d.name} is ageing gracefully: still as keen as a youngster.`);
        if (d.agedRoll === 'wear') notes.push(`${d.name} is starting to show their years.`);
      }
    }
    if (d.origin !== 'stud' && !fed && d.status === 'active') notes.push(`${d.name} wasn't fed yesterday.`);
    // Past the age ceiling, abilities ease back toward it.
    for (const t of TRAINABLE) {
      const cap = d.potentials[t] * ceilingFactor(effAge(d));
      if (d.stats[t] > cap) d.stats[t] = Math.max(cap, d.stats[t] - 0.4);
    }
    const ea = effAge(d);
    if (ea >= K.aging.retireAdviceMonths && d.status === 'active' && d.origin !== 'stud' && ea - K.aging.retireAdviceMonths < K.monthsPerDay) {
      notes.push(`${d.name} is slowing down. Time to think about a well-earned retirement.`);
    }
  }
  s.day++;
  return { day: s.day, notes };
}

// ------------------------------------------------------------------ training

export function trainBlock(d: KennelDog, ex: ExerciseId): string | null {
  if (d.status !== 'active') return `${d.name} is retired.`;
  if (d.away) return `${d.name} is away (${d.away.why}).`;
  if (d.ageMonths < K.aging.trainMinMonths) return `${d.name} is too young to train yet.`;
  if (d.ageMonths < 12 && !K.aging.puppyExercises.includes(ex)) return 'Puppies can only do recall and hydro sessions.';
  if (ex !== 'swim' && d.fatigue >= K.welfare.maxFatigueToTrain) return `${d.name} is too tired. Rest, or try a hydro session.`;
  if (d.condition < 35) return `${d.name} is out of condition. Feed and rest first.`;
  return null;
}

export function gradeFor(score: number): Grade {
  return score >= 0.9 ? 'S' : score >= 0.75 ? 'A' : score >= 0.58 ? 'B' : score >= 0.4 ? 'C' : 'D';
}

/** Applies a finished training session. score 0..1 from the mini-game. */
export function applyTraining(s: KennelState, id: string, ex: ExerciseId, score: number): { grade: Grade; gains: Partial<Record<Trainable, number>>; capped: Trainable[] } {
  const d = findDog(s, id)!;
  const e = K.exercises[ex];
  const grade = gradeFor(score);
  const gradeMult = K.grades[grade];
  const pers = gameData.personalities[d.personality];
  const age = ageGainFactor(effAge(d), d.potentials.maturityRate);
  const mood = K.mood.trainingFactor[0] + (K.mood.trainingFactor[1] - K.mood.trainingFactor[0]) * (d.mood / 100);
  const tired = 1 - Math.max(0, d.fatigue - 30) / 150;
  const cond = 0.75 + 0.25 * (d.condition / 100);
  // The mentor's lesson (paddock encounters) is used up session by session.
  const c = s.encounters?.coaching;
  const coach = c && c.sessions > 0 ? c.mult : 1;
  if (c && c.sessions > 0) { c.sessions--; if (c.sessions <= 0) s.encounters!.coaching = null; }
  const facility = trainingMultOf(s) * coach;
  const diet = d.diet.sessionsLeft > 0 && d.diet.focus && (e.focus as string[]).includes(d.diet.focus) ? d.diet.mult : 1;
  const gains: Partial<Record<Trainable, number>> = {};
  const capped: Trainable[] = [];
  for (const [attr, base] of Object.entries(e.gains) as [Trainable, number][]) {
    const ceiling = d.potentials[attr] * ceilingFactor(effAge(d));
    const headroom = clamp((ceiling - d.stats[attr]) / Math.max(8, ceiling * 0.3), 0, 1);
    const g = base * gradeMult * pers.trainingMult * age * mood * tired * cond * diet * headroom * facility;
    if (headroom <= 0.02) capped.push(attr);
    if (g > 0) {
      d.stats[attr] = Math.min(ceiling, d.stats[attr] + g);
      gains[attr] = Math.round(g * 10) / 10;
    }
  }
  d.fatigue = clamp(d.fatigue + e.fatigue * (e.fatigue > 0 ? trainFatigueMult(d) : 1), 0, 100);
  d.condition = clamp(d.condition + e.condition, 0, 100);
  d.bond = clamp(d.bond + e.bond * pers.bondMult + (grade === 'S' ? 1 : 0), 1, 100);
  d.mood = clamp(d.mood + (grade === 'S' || grade === 'A' ? 4 : grade === 'D' ? -3 : 0), 0, 100);
  if (d.diet.sessionsLeft > 0) d.diet.sessionsLeft--;
  d.trainingLog = [{ day: s.day, exercise: ex, grade, gains }, ...d.trainingLog].slice(0, 20);
  return { grade, gains, capped };
}

// ------------------------------------------------------------------ racing

/** Why a dog can't race now, or null. With `day`, a kennel race: one a day, as at a real track (online races don't count). */
export function raceBlock(d: KennelDog, day?: number): string | null {
  if (d.status !== 'active') return `${d.name} is retired.`;
  if (day !== undefined && d.lastRaceDay === day) return `${d.name} has had today's race. One race a day: back tomorrow.`;
  if (d.away) return `${d.name} is away (${d.away.why}).`;
  if (d.ageMonths < K.aging.raceMinMonths) return `${d.name} is too young to race (${K.aging.raceMinMonths} months).`;
  if (d.fatigue > K.welfare.maxFatigueToRace) return `${d.name} is too tired to race. Welfare first: rest a day.`;
  if (d.condition < K.welfare.minConditionToRace) return `${d.name} isn't fit to race. Feed and rest.`;
  return null;
}

/** Records a race and pays the purse. Returns the credits won (0 if already credited).
 *  `purseOverride`: the purse for this race (graded and championship races set their own). */
export function recordRace(s: KennelState, id: string, position: number, time: number, roomId?: string, purseOverride?: number): number {
  if (roomId) {
    s.creditedRooms ??= [];
    if (s.creditedRooms.includes(roomId)) return 0;
    s.creditedRooms = [...s.creditedRooms.slice(-199), roomId];
  }
  const d = findDog(s, id);
  if (!d) return 0;
  if (!roomId) d.lastRaceDay = s.day;
  const purse = purseOverride ?? Math.round(((K.economy.purse as Record<string, number>)[String(position)] ?? K.economy.purse.starter) * (roomId ? K.economy.onlinePurseMult : 1));
  s.credits = (s.credits ?? 0) + purse;
  d.record.earnings = (d.record.earnings ?? 0) + purse;
  d.record.starts++;
  d.record.form = [position, ...(d.record.form ?? [])].slice(0, 6);
  if (position === 1) d.record.wins++;
  if (position === 1 && roomId) d.record.onlineWins = (d.record.onlineWins ?? 0) + 1;
  if (position === 2) d.record.seconds++;
  if (position === 3) d.record.thirds++;
  if (d.record.bestTime === null || time < d.record.bestTime) d.record.bestTime = time;
  d.fatigue = clamp(d.fatigue + K.welfare.raceFatigue * raceFatigueMult(d), 0, 100);
  d.condition = clamp(d.condition - K.welfare.raceConditionLoss, 0, 100);
  d.bond = clamp(d.bond + (position <= 3 ? 2 : 1), 1, 100);
  // Racing experience sharpens race craft a little.
  const ceiling = d.potentials.raceIntelligence * ceilingFactor(effAge(d));
  d.stats.raceIntelligence = Math.min(ceiling, d.stats.raceIntelligence + 0.6 * ageGainFactor(effAge(d)));
  return purse;
}

// ------------------------------------------------------------------ breeding

export function breedingCheck(s: KennelState, sireId: string, damId: string): Eligibility {
  const sire = findDog(s, sireId)!, dam = findDog(s, damId)!;
  const cand = (d: KennelDog) => ({
    id: d.id, sex: d.sex, ageMonths: d.ageMonths, condition: d.condition, litters: d.litters, lastLitterDay: d.lastLitterDay,
    coversToday: d.covers.day === s.day ? d.covers.n : 0, name: d.name,
  });
  const e = checkEligibility(cand(sire), cand(dam), s.registry, s.day);
  if (dam.status === 'rehomed' || sire.status === 'rehomed') e.reasons.push('Rehomed dogs are enjoying retirement.');
  const room = capacityOf(s) - activeDogs(s).length;
  if (room <= 0) e.reasons.push(`The kennel is full (${capacityOf(s)}). Retire or rehome a dog first, or build more runs.`);
  if (s.litter) e.reasons.push('Choose from your last litter first.');
  const fee = studFee(sire);
  if (fee > (s.credits ?? 0)) e.reasons.push(`${sire.name}'s stud fee is ${fee} credits; you have ${s.credits ?? 0}.`);
  e.ok = e.reasons.length === 0;
  return e;
}

export function breed(s: KennelState, sireId: string, damId: string): PendingLitter {
  const check = breedingCheck(s, sireId, damId);
  if (!check.ok) throw new Error(check.reasons.join(' '));
  const sire = findDog(s, sireId)!, dam = findDog(s, damId)!;
  const fee = studFee(sire);
  s.credits -= fee;
  const rng = nextRng(s, 'litter');
  const coi = coefficientOfInbreeding(sireId, damId, s.registry);
  const boost = litterBoost(s, sireId, damId);
  const drafts = breedLitter(parentInfo(sire), parentInfo(dam), gameData, rng, coi, dam.nutrition, boost);
  const pups: KennelDog[] = [];
  for (const p of drafts) {
    const d = newDog(rng, s, {
      genome: p.genome, sex: p.sex, age: 2, developed: p.startFraction, origin: 'bred', sireId, damId,
      generation: Math.max(sire.generation, dam.generation) + 1, personality: p.personality, style: p.runningStyle,
      potentials: p.potentials, look: p.look, longevity: p.longevity,
    });
    d.bond = 55; // raised at home
    // Litter-mates need different names.
    while (pups.some((q) => q.name === d.name)) d.name = generateName(rng, gameData, usedNames(s));
    pups.push(d);
  }
  dam.litters++;
  dam.lastLitterDay = s.day;
  dam.condition = clamp(dam.condition - 15, 0, 100);
  // The bloom is spent on this litter.
  dam.bloom = null;
  if (sire.origin !== 'stud') sire.bloom = null;
  if (sire.covers.day !== s.day) sire.covers = { day: s.day, n: 0 };
  sire.covers.n++;
  const room = capacityOf(s) - activeDogs(s).length;
  s.litter = { day: s.day, sireId, damId, boost, keepMax: Math.max(0, Math.min(keepMaxOf(s), room)), pups };
  return s.litter;
}

export function parentInfo(d: KennelDog): ParentInfo {
  return { genome: d.genome, personality: d.personality, runningStyle: d.runningStyle, prestige: prestige(d), rareCoat: d.look.rare?.id ?? null };
}

/** The pair's chance of a rare-coat pup, and which rarity tiers are open to them. */
export function rareOutlook(s: KennelState, sireId: string, damId: string) {
  const sire = findDog(s, sireId)!, dam = findDog(s, damId)!;
  const boost = litterBoost(s, sireId, damId);
  return { chance: rareChance(parentInfo(sire), parentInfo(dam), boost), tiers: rareTiersOpen(parentInfo(sire), parentInfo(dam), boost) };
}

/** Valuation of a pup by an expert bidder (before each bidder's own opinion). */
export function pupValue(s: KennelState, pup: KennelDog): number {
  const A = K.auction;
  const sire = pup.sireId ? findDog(s, pup.sireId) : null, dam = pup.damId ? findDog(s, pup.damId) : null;
  const fame = ((sire ? prestige(sire) : 0) + (dam ? prestige(dam) : 0)) / 2;
  const rare = pup.look.rare
    ? RARE_TIERS[pup.look.rare.tier].auctionMult
    : pup.look.pattern === 'parti' || pup.look.pattern === 'ticked' || ['blue'].includes(pup.look.color) || /Isabella|Liver/.test(pup.look.name) ? A.rareCoatMult : 1;
  return Math.max(A.minPrice, (A.basePrice + (overallPotential(pup.potentials) - 45) * A.perPotentialPoint) * rare * (1 + A.prestigeBonus * fame));
}

/** Auctions a pup to CPU kennels (English auction: the runner-up's limit sets the price). */
export function auctionPup(s: KennelState, pup: KennelDog, rng: Rng): SaleRecord {
  const A = K.auction;
  // Bidders pay a little more to an honourable kennel, a little less to a notorious one (Club Standing).
  const v = pupValue(s, pup) * auctionMult(s);
  const n = rng.int(A.bidders[0], A.bidders[1]);
  const houses = [...A.houses];
  const bidders = Array.from({ length: n }, () => {
    const [house, nation] = houses.splice(rng.int(0, houses.length - 1), 1)[0];
    return { house, nation, limit: v * rng.range(A.valuation[0], A.valuation[1]) };
  }).sort((a, b) => b.limit - a.limit);
  const inc = A.increment;
  const round = (x: number) => Math.max(A.minPrice, Math.round(x / inc) * inc);
  const final = round(Math.min(bidders[0].limit, (bidders[1]?.limit ?? v * 0.6) + inc));
  // The bidding as it happened: ascending bids from interested houses until only the winner is left.
  const bids: Bid[] = [];
  let price = round(v * 0.4);
  let last = '';
  while (price < final && bids.length < 14) {
    const able = bidders.filter((b) => b.limit >= price && b.house !== last);
    if (!able.length) break;
    const b = able[rng.int(0, able.length - 1)];
    bids.push({ house: b.house, nation: b.nation, amount: price });
    last = b.house;
    price = round(price + inc * rng.int(1, 4));
  }
  if (!bids.length || bids[bids.length - 1].house !== bidders[0].house || bids[bids.length - 1].amount !== final) {
    bids.push({ house: bidders[0].house, nation: bidders[0].nation, amount: final });
  }
  return { day: s.day, pupName: pup.name, look: pup.look, sex: pup.sex, price: final, buyer: bidders[0].house, nation: bidders[0].nation, bids };
}

/** Keep the chosen pups (up to keepMax); the rest go to auction. */
export function finishLitter(s: KennelState, keepIds: string[]): { kept: KennelDog[]; sales: SaleRecord[] } {
  const L = s.litter;
  if (!L) return { kept: [], sales: [] };
  const keep = new Set(keepIds.slice(0, L.keepMax));
  const kept: KennelDog[] = [];
  const sales: SaleRecord[] = [];
  const rng = nextRng(s, 'auction');
  for (const p of L.pups) {
    if (keep.has(p.id)) {
      s.dogs.push(p);
      register(s, p);
      kept.push(p);
    } else {
      const sale = auctionPup(s, p, rng.fork(p.id));
      s.credits += sale.price;
      sales.push(sale);
    }
  }
  s.sales = [...sales, ...s.sales].slice(0, 20);
  s.litter = null;
  return { kept, sales };
}

/** Prototype shortcut until the career calendar exists: bring a pup to racing age. */
export function raiseToRacingAge(s: KennelState, id: string): void {
  const d = findDog(s, id)!;
  if (d.ageMonths >= K.aging.raceMinMonths) return;
  const rng = nextRng(s, 'raise');
  const frac = 0.6 + (d.potentials.maturityRate / 100) * 0.14 + d.nutrition * 0.04;
  for (const t of TRAINABLE) d.stats[t] = Math.max(d.stats[t], clamp(d.potentials[t] * frac + rng.gauss() * 1.5, 1, d.potentials[t]));
  d.ageMonths = K.aging.raceMinMonths;
}

/** Retire or rehome a dog. Returns true if it went straight into the Hall of Fame. */
export function retire(s: KennelState, id: string, route: 'retired' | 'rehomed'): boolean {
  const d = findDog(s, id)!;
  d.status = route;
  adjustStanding(s, route);
  const hall = induct(d, s.day, seasonNo(s.day));
  if (hall) adjustStanding(s, 'hallOfFame');
  return hall;
}
const seasonNo = (day: number) => Math.floor((Math.max(1, Math.floor(day)) - 1) / (RACING.calendar.seasonWeeks * 7)) + 1;

/** The kennel's prefix: the owner's choice, or the kennel name's first word if it's on the list. */
export function kennelPrefix(s: KennelState): string | null {
  if (s.owner?.prefix) return s.owner.prefix;
  const first = s.name.split(' ')[0];
  return gameData.names.prefixes.includes(first) ? first : null;
}

/** The royal naming scroll: n names to choose from (half with the kennel prefix, when there is one),
 *  none already in use. `draw` picks a fresh scroll. Every name is one Barry can say. */
export function namingScroll(s: KennelState, dogId: string, draw: number, n = 4): string[] {
  const rng = new Rng(hashSeed(s.seed, `scroll-${dogId}-${draw}`));
  const used = usedNames(s);
  const pre = kennelPrefix(s);
  const out: string[] = [];
  for (let i = 0; out.length < n && i < 60; i++) {
    const name = pre && i % 2 === 0 ? `${pre} ${rng.pick(gameData.names.words)}` : generateName(rng, gameData, new Set(used));
    if (!used.has(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

export function setDogName(s: KennelState, id: string, name: string): void {
  const d = findDog(s, id)!;
  const clean = name.trim().slice(0, 22);
  if (!clean) return;
  d.name = clean;
  if (s.registry[id]) s.registry[id].name = clean;
}

export const ATTR_LABEL: Record<Trainable | PerfTrait, string> = {
  topSpeed: 'Top Speed', acceleration: 'Acceleration', trapReaction: 'Trap Reaction', stamina: 'Stamina', cornering: 'Cornering',
  agility: 'Agility', raceIntelligence: 'Race IQ', consistency: 'Consistency', confidence: 'Confidence', focus: 'Focus', recovery: 'Recovery',
  competitiveTemperament: 'Competitive', trafficTolerance: 'Traffic Tolerance', latePotential: 'Late Speed', trackAdaptability: 'Adaptability', maturityRate: 'Maturity',
};

// ------------------------------------------------------------------ store

const KEY = 'goc.kennel.v1';
/** Three career slots on each device: slot 1 is the original save (and the one that syncs online). */
export const SLOTS = [1, 2, 3] as const;
export type Slot = (typeof SLOTS)[number];
const slotKey = (n: Slot) => (n === 1 ? KEY : `${KEY}.slot${n}`);
const ACTIVE_KEY = 'goc.slot';
export interface SlotSummary { slot: Slot; name: string; owner?: OwnerProfile; day: number; dogs: number; credits: number; titles: number; empty: boolean }
type Listener = () => void;

function readSlot(n: Slot): KennelState | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(slotKey(n)) : null;
    if (raw) {
      const s = JSON.parse(raw) as KennelState;
      if (s.version === 1 && Array.isArray(s.dogs)) return s;
    }
  } catch {
    /* unreadable: treat as empty */
  }
  return null;
}

class KennelStore {
  private state: KennelState;
  private slot: Slot;
  private listeners = new Set<Listener>();
  constructor() {
    let n = 1 as Slot;
    try {
      const v = Number(typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_KEY) : 1);
      if (v === 2 || v === 3) n = v;
    } catch {
      /* slot 1 */
    }
    this.slot = n;
    this.state = this.load(n);
  }
  private load(n: Slot): KennelState {
    const s = readSlot(n);
    return s ? migrateKennel(s) : createStarterKennel();
  }
  getState = () => this.state;
  activeSlot = () => this.slot;
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  /** Run a mutation on a copy, save it, notify. Returns the mutation's result. */
  update<T>(fn: (s: KennelState) => T): T {
    const next = structuredClone(this.state);
    const out = fn(next);
    this.state = next;
    try {
      localStorage.setItem(slotKey(this.slot), JSON.stringify(next));
    } catch {
      /* storage full or unavailable: keep playing in memory */
    }
    this.listeners.forEach((l) => l());
    return out;
  }
  reset(): void {
    this.replace(createStarterKennel());
  }
  /** Swap in a whole kennel (e.g. the owner's cloud copy). */
  replace(next: KennelState): void {
    this.update((s) => {
      for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k];
      Object.assign(s, migrateKennel(structuredClone(next)));
    });
  }
  /** A career slot's kennel (the one in play, for the active slot), or null if it has never been played. */
  slotState(n: Slot): KennelState | null {
    const s = n === this.slot ? this.state : readSlot(n);
    return s && !needsSetup(s) ? s : null;
  }
  /** Saves a kennel into a career slot (moving a career to another slot, or loading the online kennel). */
  writeSlot(n: Slot, next: KennelState): void {
    if (n === this.slot) {
      this.replace(next);
      return;
    }
    try {
      localStorage.setItem(slotKey(n), JSON.stringify(migrateKennel(structuredClone(next))));
    } catch {
      /* storage full */
    }
    this.listeners.forEach((l) => l());
  }
  /** What's in each career slot (for the Careers screen). */
  slots(): SlotSummary[] {
    return SLOTS.map((n) => {
      const s = n === this.slot ? this.state : readSlot(n);
      if (!s || needsSetup(s)) return { slot: n, name: 'Empty', day: 0, dogs: 0, credits: 0, titles: 0, empty: true };
      return {
        slot: n, name: s.name, owner: s.owner, day: s.day, credits: s.credits ?? 0, empty: false,
        dogs: s.dogs.filter((d) => d.status === 'active').length,
        titles: s.dogs.reduce((t, d) => t + (d.titles?.length ?? 0), 0),
      };
    });
  }
  /** Play another career (a new kennel starts in an empty slot). */
  switchSlot(n: Slot): void {
    if (n === this.slot) return;
    this.slot = n;
    try {
      localStorage.setItem(ACTIVE_KEY, String(n));
    } catch {
      /* fine */
    }
    this.state = this.load(n);
    this.listeners.forEach((l) => l());
  }
  /** Delete a career for good (the slot starts over as a new kennel). */
  deleteSlot(n: Slot): void {
    try {
      localStorage.removeItem(slotKey(n));
    } catch {
      /* fine */
    }
    if (n === this.slot) {
      this.state = createStarterKennel();
      this.listeners.forEach((l) => l());
    }
  }
}

export const kennel = new KennelStore();
export function useKennel(): KennelState {
  return useSyncExternalStore(kennel.subscribe, kennel.getState);
}
export { K as KENNEL_RULES };
