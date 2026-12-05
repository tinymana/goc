// Kennel state and rules: your dogs, the stud book, feeding (with inherited
// tastes), daily care, aging, training gains, breeding and race records.
// Pure functions over a plain JSON state, plus a small localStorage store.
// Food supports training goals and condition; it never adds stats directly.

import { useSyncExternalStore } from 'react';
import K from '../data/kennel.json';
import gameData from '../data';
import { generateName } from '../sim/generate';
import {
  breedLitter, checkEligibility, coefficientOfInbreeding, deriveStyle, developedAttributes, expressCoat, expressPotentials,
  overallPotential, randomGenome, tasteProfile, type CoatLook, type Eligibility, type Flavor, type Genome, type PerfTrait,
  type Potentials, type Registry,
} from '../sim/genetics';
import { Rng, hashSeed, randomSeed } from '../sim/rng';
import type { Attributes, Greyhound, PersonalityId, RunningStyleId, SurfaceId } from '../sim/types';

export const TRAINABLE = ['topSpeed', 'acceleration', 'trapReaction', 'stamina', 'cornering', 'agility', 'raceIntelligence', 'consistency', 'confidence', 'focus', 'recovery'] as const;
export type Trainable = (typeof TRAINABLE)[number];
export type ExerciseId = keyof typeof K.exercises;
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';
export type FoodId = (typeof K.foods)[number]['id'];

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
  record: { starts: number; wins: number; seconds: number; thirds: number; bestTime: number | null };
  trainingLog: { day: number; exercise: ExerciseId; grade: Grade; gains: Partial<Record<Trainable, number>> }[];
  status: 'active' | 'retired' | 'rehomed';
  origin: 'foundation' | 'bred' | 'stud';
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
}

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
export function stageName(ageMonths: number): string {
  let name = K.aging.stages[0][1] as string;
  for (const [m, n] of K.aging.stages) if (ageMonths >= (m as number)) name = n as string;
  return name;
}

// ------------------------------------------------------------------ creation

function nextRng(s: KennelState, salt: string): Rng {
  s.counter++;
  return new Rng(hashSeed(s.seed, `${salt}-${s.counter}`));
}

function usedNames(s: KennelState): Set<string> {
  return new Set([...s.dogs, ...s.studs].map((d) => d.name).concat(Object.values(s.registry).map((r) => r.name)));
}

function newDog(rng: Rng, s: KennelState, o: { genome: Genome; sex: 'dog' | 'bitch'; age: number; developed: number; origin: KennelDog['origin']; sireId?: string | null; damId?: string | null; generation?: number; personality?: PersonalityId; style?: RunningStyleId; potentials?: Potentials; look?: CoatLook; name?: string }): KennelDog {
  const potentials = o.potentials ?? expressPotentials(o.genome, rng);
  const stats = {} as Record<Trainable, number>;
  for (const t of TRAINABLE) stats[t] = clamp(potentials[t] * o.developed + rng.gauss() * 2, 1, potentials[t]);
  const personalities = Object.keys(gameData.personalities) as PersonalityId[];
  const distances = [280, 350, 480, 550, 660, 720, 900];
  const prefIdx = clamp(Math.round(2 + (potentials.stamina - potentials.acceleration) / 12), 0, 6);
  const name = o.name ?? (rng.chance(0.4) ? `${s.name.split(' ')[0]} ${rng.pick(gameData.names.words)}` : generateName(rng, gameData, usedNames(s)));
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
    record: { starts: 0, wins: 0, seconds: 0, thirds: 0, bestTime: null },
    trainingLog: [],
    status: 'active',
    origin: o.origin,
  };
}

function register(s: KennelState, d: KennelDog): void {
  s.registry[d.id] = { id: d.id, name: d.name, sex: d.sex, sireId: d.sireId, damId: d.damId, generation: d.generation, look: d.look };
}

export function createKennel(seed = randomSeed()): KennelState {
  const s: KennelState = { version: 1, name: K.kennelName, day: 1, seed, counter: 0, dogs: [], studs: [], registry: {} };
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

export interface CareResult { ok: boolean; message: string; tasteLabel?: string }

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
  for (const d of [...s.dogs, ...s.studs]) {
    if (d.status === 'rehomed') continue;
    const fed = d.fedDay === s.day || d.origin === 'stud';
    const watered = d.waterDay === s.day || d.origin === 'stud';
    const rec = K.welfare.restFatigueRecover * (0.7 + d.stats.recovery / 170);
    d.fatigue = clamp(d.fatigue - rec, 0, 100);
    d.condition = clamp(d.condition + (fed ? K.welfare.fedConditionGain * 0.5 : -K.welfare.unfedConditionLoss) + (watered ? 0 : -K.welfare.noWaterConditionLoss), 0, 100);
    if (fed && d.condition < 95) d.condition = clamp(d.condition + 3, 0, 100);
    d.nutrition = clamp(d.nutrition * (fed ? 1 : 0.85), 0, 1);
    d.mood += (K.mood.base - d.mood) * K.mood.dailyDrift;
    const before = stageName(d.ageMonths);
    d.ageMonths += K.monthsPerDay;
    const after = stageName(d.ageMonths);
    if (d.origin !== 'stud' && before !== after) notes.push(`${d.name} is now a ${after}.`);
    if (d.origin !== 'stud' && !fed && d.status === 'active') notes.push(`${d.name} wasn't fed yesterday.`);
    // Past the age ceiling, abilities ease back toward it.
    for (const t of TRAINABLE) {
      const cap = d.potentials[t] * ceilingFactor(d.ageMonths);
      if (d.stats[t] > cap) d.stats[t] = Math.max(cap, d.stats[t] - 0.4);
    }
    if (d.ageMonths >= K.aging.retireAdviceMonths && d.status === 'active' && d.origin !== 'stud' && Math.abs(d.ageMonths - K.aging.retireAdviceMonths) < K.monthsPerDay) {
      notes.push(`${d.name} is slowing down. Time to think about a well-earned retirement.`);
    }
  }
  s.day++;
  return { day: s.day, notes };
}

// ------------------------------------------------------------------ training

export function trainBlock(d: KennelDog, ex: ExerciseId): string | null {
  if (d.status !== 'active') return `${d.name} is retired.`;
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
  const age = ageGainFactor(d.ageMonths, d.potentials.maturityRate);
  const mood = K.mood.trainingFactor[0] + (K.mood.trainingFactor[1] - K.mood.trainingFactor[0]) * (d.mood / 100);
  const tired = 1 - Math.max(0, d.fatigue - 30) / 150;
  const cond = 0.75 + 0.25 * (d.condition / 100);
  const diet = d.diet.sessionsLeft > 0 && d.diet.focus && (e.focus as string[]).includes(d.diet.focus) ? d.diet.mult : 1;
  const gains: Partial<Record<Trainable, number>> = {};
  const capped: Trainable[] = [];
  for (const [attr, base] of Object.entries(e.gains) as [Trainable, number][]) {
    const ceiling = d.potentials[attr] * ceilingFactor(d.ageMonths);
    const headroom = clamp((ceiling - d.stats[attr]) / Math.max(8, ceiling * 0.3), 0, 1);
    const g = base * gradeMult * pers.trainingMult * age * mood * tired * cond * diet * headroom;
    if (headroom <= 0.02) capped.push(attr);
    if (g > 0) {
      d.stats[attr] = Math.min(ceiling, d.stats[attr] + g);
      gains[attr] = Math.round(g * 10) / 10;
    }
  }
  d.fatigue = clamp(d.fatigue + e.fatigue, 0, 100);
  d.condition = clamp(d.condition + e.condition, 0, 100);
  d.bond = clamp(d.bond + e.bond * pers.bondMult + (grade === 'S' ? 1 : 0), 1, 100);
  d.mood = clamp(d.mood + (grade === 'S' || grade === 'A' ? 4 : grade === 'D' ? -3 : 0), 0, 100);
  if (d.diet.sessionsLeft > 0) d.diet.sessionsLeft--;
  d.trainingLog = [{ day: s.day, exercise: ex, grade, gains }, ...d.trainingLog].slice(0, 20);
  return { grade, gains, capped };
}

// ------------------------------------------------------------------ racing

export function raceBlock(d: KennelDog): string | null {
  if (d.status !== 'active') return `${d.name} is retired.`;
  if (d.ageMonths < K.aging.raceMinMonths) return `${d.name} is too young to race (${K.aging.raceMinMonths} months).`;
  if (d.fatigue > K.welfare.maxFatigueToRace) return `${d.name} is too tired to race. Welfare first: rest a day.`;
  if (d.condition < K.welfare.minConditionToRace) return `${d.name} isn't fit to race. Feed and rest.`;
  return null;
}

export function recordRace(s: KennelState, id: string, position: number, time: number, roomId?: string): void {
  if (roomId) {
    s.creditedRooms ??= [];
    if (s.creditedRooms.includes(roomId)) return;
    s.creditedRooms = [...s.creditedRooms.slice(-199), roomId];
  }
  const d = findDog(s, id);
  if (!d) return;
  d.record.starts++;
  if (position === 1) d.record.wins++;
  if (position === 2) d.record.seconds++;
  if (position === 3) d.record.thirds++;
  if (d.record.bestTime === null || time < d.record.bestTime) d.record.bestTime = time;
  d.fatigue = clamp(d.fatigue + K.welfare.raceFatigue, 0, 100);
  d.condition = clamp(d.condition - K.welfare.raceConditionLoss, 0, 100);
  d.bond = clamp(d.bond + (position <= 3 ? 2 : 1), 1, 100);
  // Racing experience sharpens race craft a little.
  const ceiling = d.potentials.raceIntelligence * ceilingFactor(d.ageMonths);
  d.stats.raceIntelligence = Math.min(ceiling, d.stats.raceIntelligence + 0.6 * ageGainFactor(d.ageMonths));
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
  const room = K.capacity - activeDogs(s).length;
  if (room <= 0) e.reasons.push(`The kennel is full (${K.capacity}). Retire or rehome a dog first.`);
  e.ok = e.reasons.length === 0;
  return e;
}

export function breed(s: KennelState, sireId: string, damId: string): KennelDog[] {
  const check = breedingCheck(s, sireId, damId);
  if (!check.ok) throw new Error(check.reasons.join(' '));
  const sire = findDog(s, sireId)!, dam = findDog(s, damId)!;
  const rng = nextRng(s, 'litter');
  const coi = coefficientOfInbreeding(sireId, damId, s.registry);
  const pups = breedLitter(
    { genome: sire.genome, personality: sire.personality, runningStyle: sire.runningStyle },
    { genome: dam.genome, personality: dam.personality, runningStyle: dam.runningStyle },
    gameData, rng, coi, dam.nutrition,
  );
  const room = K.capacity - activeDogs(s).length;
  const born: KennelDog[] = [];
  for (const p of pups.slice(0, Math.max(1, room))) {
    const d = newDog(rng, s, {
      genome: p.genome, sex: p.sex, age: 2, developed: p.startFraction, origin: 'bred', sireId, damId,
      generation: Math.max(sire.generation, dam.generation) + 1, personality: p.personality, style: p.runningStyle,
      potentials: p.potentials, look: p.look,
    });
    d.bond = 55; // raised at home
    s.dogs.push(d);
    register(s, d);
    born.push(d);
  }
  dam.litters++;
  dam.lastLitterDay = s.day;
  dam.condition = clamp(dam.condition - 15, 0, 100);
  if (sire.covers.day !== s.day) sire.covers = { day: s.day, n: 0 };
  sire.covers.n++;
  return born;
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

export function retire(s: KennelState, id: string, route: 'retired' | 'rehomed'): void {
  const d = findDog(s, id)!;
  d.status = route;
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
type Listener = () => void;

class KennelStore {
  private state: KennelState;
  private listeners = new Set<Listener>();
  constructor() {
    this.state = this.load();
  }
  private load(): KennelState {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
      if (raw) {
        const s = JSON.parse(raw) as KennelState;
        if (s.version === 1 && Array.isArray(s.dogs)) return s;
      }
    } catch {
      /* fall through to a new kennel */
    }
    return createKennel();
  }
  getState = () => this.state;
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
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage full or unavailable: keep playing in memory */
    }
    this.listeners.forEach((l) => l());
    return out;
  }
  reset(): void {
    this.replace(createKennel());
  }
  /** Swap in a whole kennel (e.g. the owner's cloud copy). */
  replace(next: KennelState): void {
    this.update((s) => {
      for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k];
      Object.assign(s, structuredClone(next));
    });
  }
}

export const kennel = new KennelStore();
export function useKennel(): KennelState {
  return useSyncExternalStore(kennel.subscribe, kennel.getState);
}
export { K as KENNEL_RULES };
