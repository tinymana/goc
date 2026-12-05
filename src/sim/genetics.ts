// Genetics engine: coat colour loci, polygenic performance traits, taste
// genes, Mendelian inheritance with mutation, inbreeding (COI), breeding
// eligibility and litter forecasts. Pure and seeded like the rest of src/sim.
//
// Coat model (real canine loci as seen in greyhounds):
//   E  Em > E > e      e/e = no black pigment in the coat: red, fawn or cream.
//                      Em = black mask on the muzzle (shows on fawn and brindle).
//   K  KB > kbr > ky   KB = solid eumelanin (black/blue/liver), kbr = brindle,
//                      ky/ky = lets the fawn (sable) pattern through.
//   B  B > b           b/b turns black pigment to liver (nose too).
//   D  D > d           d/d dilutes: black -> blue, liver -> isabella, red -> blue fawn.
//   S  S > si > sp > sw  white spotting: solid -> flashes -> Irish -> parti -> extreme white.
//   T  T > t           ticking: coloured flecks inside white areas.
// Plus polygenes for red intensity, brindle stripe density and white amount.

import gen from '../data/genetics.json';
import { Rng } from './rng';
import type {
  Attributes, CoatColor, CoatPattern, GameData, Greyhound, HiddenAttributes, PersonalityId, RunningStyleId,
} from './types';

export type CoatLocus = 'E' | 'K' | 'B' | 'D' | 'S' | 'T';
export const COAT_LOCI: CoatLocus[] = ['E', 'K', 'B', 'D', 'S', 'T'];
export type Polygene = 'intensity' | 'brindleDensity' | 'whiteModifier';
export type Flavor = 'chicken' | 'beef' | 'fish' | 'lamb' | 'turkey' | 'liver';
export const FLAVORS = gen.taste.flavors as Flavor[];
export const PERF_TRAITS = gen.performance.traits as PerfTrait[];
export type PerfTrait =
  | 'topSpeed' | 'acceleration' | 'trapReaction' | 'stamina' | 'cornering' | 'agility' | 'raceIntelligence'
  | 'consistency' | 'confidence' | 'focus' | 'recovery'
  | 'competitiveTemperament' | 'trafficTolerance' | 'latePotential' | 'trackAdaptability' | 'maturityRate';

export interface Genome {
  coat: Record<CoatLocus, [string, string]>;
  coatPoly: Record<Polygene, number[]>; // 2 alleles per locus, each -1..1
  perf: Record<PerfTrait, number[]>; // 2 alleles per locus, each -alleleMax..alleleMax
  taste: Record<Flavor, [number, number]>;
  /** Longevity polygene, 2 alleles per locus. Missing on genomes saved before it existed (see ensureLife). */
  life?: number[];
  /** The hidden rare-coat gene: 1 = carries it. Missing = doesn't carry. */
  rare?: [number, number];
}

export type RareTier = 'rare' | 'veryRare' | 'legendary' | 'ultra' | 'mythic';
export interface RareCoatDef { id: string; name: string; tier: RareTier; shader: number; base: string; stripe: string | null; pigment: string; swatch: string }
export const RARE_COATS = gen.rare.coats as RareCoatDef[];
export const RARE_TIERS = gen.rare.tiers as Record<RareTier, { label: string; weight: number; auctionMult: number }>;
export const rareCoat = (id: string | undefined | null) => RARE_COATS.find((c) => c.id === id) ?? null;

export interface CoatLook {
  name: string;
  color: CoatColor; // nearest legacy colour bucket
  pattern: CoatPattern;
  base: string; // main coat colour
  stripe: string | null; // brindle stripe colour
  brindle: number; // 0..1 stripe coverage
  white: number; // 0..1 white spotting
  mask: boolean;
  ticking: boolean;
  pigment: string; // nose, eye rims, mask
  seed: number; // where the patches and stripes fall
  /** A rare coat (DOC's rare horses): replaces the ordinary look. */
  rare?: { id: string; tier: RareTier };
}

/** Everything breeding needs to know about an ancestor. */
export interface LineageRecord {
  id: string;
  name: string;
  sex: 'dog' | 'bitch';
  sireId: string | null;
  damId: string | null;
  generation: number;
  look?: CoatLook;
  titles?: string[];
}
export type Registry = Record<string, LineageRecord>;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const B = gen.breeding;
const PERF = gen.performance;
const LIFE = gen.longevity;

// ------------------------------------------------------------------ genomes

function drawAllele(rng: Rng, freq: Record<string, number>): string {
  let r = rng.next();
  const keys = Object.keys(freq);
  for (const k of keys) {
    r -= freq[k];
    if (r < 0) return k;
  }
  return keys[keys.length - 1];
}

/** Random genome from the breed's allele frequencies. `quality` biases performance genes (50 = average). */
export function randomGenome(rng: Rng, quality = 55): Genome {
  const coat = {} as Genome['coat'];
  for (const l of COAT_LOCI) {
    const f = gen.coat.loci[l].freq as Record<string, number>;
    coat[l] = [drawAllele(rng, f), drawAllele(rng, f)];
  }
  const coatPoly = {} as Genome['coatPoly'];
  for (const [k, v] of Object.entries(gen.coat.polygenes)) {
    coatPoly[k as Polygene] = Array.from({ length: v.loci * 2 }, () => rng.int(-1, 1));
  }
  const perf = {} as Genome['perf'];
  const bias = (quality - 50) / (2 * PERF.loci * PERF.pointsPerAllele);
  for (const t of PERF_TRAITS) {
    perf[t] = Array.from({ length: PERF.loci * 2 }, () => clamp(Math.round(rng.gauss() * 1.05 + bias), -PERF.alleleMax, PERF.alleleMax));
  }
  const taste = {} as Genome['taste'];
  const tf = gen.taste.freq as Record<string, number>;
  for (const f of FLAVORS) taste[f] = [Number(drawAllele(rng, tf)), Number(drawAllele(rng, tf))];
  const rr = rng.fork('rare');
  const rare: [number, number] = [rr.chance(gen.rare.carrierFreq) ? 1 : 0, rr.chance(gen.rare.carrierFreq) ? 1 : 0];
  return { coat, coatPoly, perf, taste, life: randomLife(rng.fork('life')), rare };
}

/** Longevity alleles from their own stream, so adding them changed no other gene. */
export function randomLife(rng: Rng): number[] {
  return Array.from({ length: LIFE.loci * 2 }, () => clamp(Math.round(rng.gauss() * 1.05), -LIFE.alleleMax, LIFE.alleleMax));
}
/** Gives an older genome its longevity genes (deterministically from `seed`). */
export function ensureLife(g: Genome, seed: number): Genome {
  if (!g.life || g.life.length !== LIFE.loci * 2) g.life = randomLife(new Rng(seed));
  return g;
}

/** One gamete: a random allele from each pair (independent assortment), with rare mutation. */
function gamete(g: Genome, rng: Rng): { coat: Record<CoatLocus, string>; coatPoly: Record<Polygene, number[]>; perf: Record<PerfTrait, number[]>; taste: Record<Flavor, number> } {
  const coat = {} as Record<CoatLocus, string>;
  for (const l of COAT_LOCI) {
    coat[l] = g.coat[l][rng.int(0, 1)];
    if (rng.chance(PERF.mutationRate * 0.4)) coat[l] = rng.pick(gen.coat.loci[l].alleles);
  }
  const half = (arr: number[], lo: number, hi: number) => {
    const out: number[] = [];
    for (let i = 0; i < arr.length; i += 2) {
      let a = arr[i + rng.int(0, 1)];
      if (rng.chance(PERF.mutationRate)) a = rng.int(lo, hi);
      out.push(a);
    }
    return out;
  };
  const coatPoly = {} as Record<Polygene, number[]>;
  for (const k of Object.keys(g.coatPoly) as Polygene[]) coatPoly[k] = half(g.coatPoly[k], -1, 1);
  const perf = {} as Record<PerfTrait, number[]>;
  for (const t of PERF_TRAITS) perf[t] = half(g.perf[t], -PERF.alleleMax, PERF.alleleMax);
  const taste = {} as Record<Flavor, number>;
  for (const f of FLAVORS) taste[f] = g.taste[f][rng.int(0, 1)];
  return { coat, coatPoly, perf, taste };
}

export function combine(sire: Genome, dam: Genome, rng: Rng): Genome {
  const a = gamete(sire, rng), b = gamete(dam, rng);
  const zip = (x: number[], y: number[]) => x.flatMap((v, i) => [v, y[i]]);
  const coat = {} as Genome['coat'];
  for (const l of COAT_LOCI) coat[l] = [a.coat[l], b.coat[l]];
  const coatPoly = {} as Genome['coatPoly'];
  for (const k of Object.keys(a.coatPoly) as Polygene[]) coatPoly[k] = zip(a.coatPoly[k], b.coatPoly[k]);
  const perf = {} as Genome['perf'];
  for (const t of PERF_TRAITS) perf[t] = zip(a.perf[t], b.perf[t]);
  const taste = {} as Genome['taste'];
  for (const f of FLAVORS) taste[f] = [a.taste[f], b.taste[f]];
  // Longevity genes assort on their own stream (forking doesn't advance `rng`).
  const lr = rng.fork('life');
  const lifeHalf = (g: Genome) => {
    const arr = g.life ?? new Array(LIFE.loci * 2).fill(0);
    const out: number[] = [];
    for (let i = 0; i < arr.length; i += 2) out.push(lr.chance(LIFE.mutationRate) ? lr.int(-LIFE.alleleMax, LIFE.alleleMax) : arr[i + lr.int(0, 1)]);
    return out;
  };
  const life = zip(lifeHalf(sire), lifeHalf(dam));
  const rr = rng.fork('rare');
  const rare: [number, number] = [(sire.rare ?? [0, 0])[rr.int(0, 1)], (dam.rare ?? [0, 0])[rr.int(0, 1)]];
  return { coat, coatPoly, perf, taste, life, rare };
}

/** Dresses an ordinary coat as a rare one (keeps the seed, so patches still fall uniquely). */
export function applyRare(look: CoatLook, def: RareCoatDef): CoatLook {
  return { ...look, name: def.name, base: def.base, stripe: def.stripe, pigment: def.pigment, brindle: def.stripe ? 0.5 : 0, white: 0, mask: false, ticking: false, rare: { id: def.id, tier: def.tier } };
}

const carries = (g: Genome) => (g.rare ?? [0, 0]).some((a) => a === 1);

/** Chance a pup of this pair is born with a rare coat. */
export function rareChance(sire: ParentInfo, dam: ParentInfo, boost: number): number {
  const R = gen.rare;
  let c = R.baseChance + R.formChance * clamp(boost, 0, 1);
  for (const p of [sire, dam]) {
    if (carries(p.genome)) c *= R.carrierMult;
    if (p.rareCoat) c *= R.rareParentMult;
  }
  return Math.min(R.maxChance, c);
}

/** Which tiers this pair can throw (legendary needs two champions, ultra a peak-form champion pair). */
export function rareTiersOpen(sire: ParentInfo, dam: ParentInfo, boost: number): RareTier[] {
  const R = gen.rare;
  const minP = Math.min(sire.prestige ?? 0, dam.prestige ?? 0);
  const tiers: RareTier[] = ['rare', 'veryRare'];
  if (minP >= R.legendaryPrestige) tiers.push('legendary');
  if (boost >= R.ultraBoost && minP >= R.ultraPrestige) tiers.push('ultra', 'mythic');
  return tiers;
}

function rollRare(sire: ParentInfo, dam: ParentInfo, boost: number, rng: Rng): RareCoatDef | null {
  if (!rng.chance(rareChance(sire, dam, boost))) return null;
  const R = gen.rare;
  // A rare parent's own coat can come back down the line.
  // (Mythic coats never come back that way: each is a one-off.)
  const parentCoats = [sire.rareCoat, dam.rareCoat].filter((c) => c && rareCoat(c)?.tier !== 'mythic') as string[];
  if (parentCoats.length && rng.chance(R.sameCoatChance)) return rareCoat(rng.pick(parentCoats));
  const open = rareTiersOpen(sire, dam, boost);
  const total = open.reduce((t, k) => t + RARE_TIERS[k].weight, 0);
  let x = rng.next() * total;
  let tier: RareTier = 'rare';
  for (const k of open) {
    x -= RARE_TIERS[k].weight;
    if (x < 0) {
      tier = k;
      break;
    }
  }
  return rng.pick(RARE_COATS.filter((c) => c.tier === tier));
}

// --------------------------------------------------------------- expression

function dominant(locus: CoatLocus, pair: [string, string]): string {
  const order = gen.coat.loci[locus].dominance;
  return order.indexOf(pair[0]) <= order.indexOf(pair[1]) ? pair[0] : pair[1];
}
const has = (pair: [string, string], allele: string) => pair[0] === allele || pair[1] === allele;
const homo = (pair: [string, string], allele: string) => pair[0] === allele && pair[1] === allele;
const polySum = (arr: number[]) => arr.reduce((s, v) => s + v, 0);

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

export function genotypeString(g: Genome): string {
  return COAT_LOCI.map((l) => `${g.coat[l][0]}/${g.coat[l][1]}`).join(' ');
}

/** Turns coat genes into what you actually see. */
export function expressCoat(g: Genome, seed: number): CoatLook {
  const C = gen.coat.colors;
  const c = g.coat;
  const liver = homo(c.B, 'b');
  const dilute = homo(c.D, 'd');
  // Eumelanin (black-family pigment) colour.
  const eu = liver ? (dilute ? C.isabella : C.liver) : dilute ? C.blue : C.black;
  const euName = liver ? (dilute ? 'Isabella' : 'Liver') : dilute ? 'Blue' : 'Black';
  // Pheomelanin (red-family) colour from the intensity polygene.
  const intensity = clamp(0.5 + polySum(g.coatPoly.intensity) / (g.coatPoly.intensity.length * 1.2), 0, 1);
  let pheo = intensity > 0.5 ? mix(C.fawn, C.red, (intensity - 0.5) * 2) : mix(C.cream, C.fawn, intensity * 2);
  if (dilute) pheo = mix(pheo, C.blueFawn, 0.55);
  const pheoName = dilute ? 'Blue Fawn' : intensity > 0.7 ? 'Red' : intensity < 0.25 ? 'Cream' : 'Fawn';

  const eTop = dominant('E', c.E);
  const kTop = dominant('K', c.K);
  const mask = eTop === 'Em' && kTop !== 'KB';
  let base: string, stripe: string | null = null, brindle = 0, name: string, color: CoatColor;
  if (homo(c.E, 'e')) {
    base = pheo;
    name = pheoName;
    color = dilute ? 'blue' : intensity > 0.7 ? 'red' : intensity < 0.25 ? 'white' : 'fawn';
  } else if (kTop === 'KB') {
    base = eu;
    name = euName;
    color = dilute ? 'blue' : liver ? 'red' : 'black';
  } else if (kTop === 'kbr') {
    base = pheo;
    stripe = eu;
    brindle = clamp(0.5 + polySum(g.coatPoly.brindleDensity) / (g.coatPoly.brindleDensity.length * 1.4), 0.15, 0.9);
    const shade = brindle > 0.7 ? 'Dark ' : brindle < 0.3 ? 'Light ' : '';
    name = `${shade}${dilute ? 'Blue ' : liver ? 'Liver ' : ''}Brindle`;
    color = 'brindle';
  } else {
    base = pheo;
    name = pheoName;
    color = dilute ? 'blue' : 'fawn';
  }

  const sKey = [c.S[0], c.S[1]].sort((x, y) => gen.coat.loci.S.dominance.indexOf(x) - gen.coat.loci.S.dominance.indexOf(y)).join('/');
  const whiteBase = (gen.coat.whiteBySpotting as Record<string, number>)[sKey] ?? 0;
  const white = whiteBase > 0 ? clamp(whiteBase + polySum(g.coatPoly.whiteModifier) * 0.025, 0, 0.95) : 0;
  const ticking = has(c.T, 'T') && white >= 0.2;

  let pattern: CoatPattern = color === 'brindle' ? 'brindle' : 'solid';
  if (white >= 0.75) {
    name = `White & ${name}`;
    pattern = 'parti';
  } else if (white >= 0.45) {
    name = `${name} & White`;
    pattern = 'parti';
  } else if (white >= 0.18) {
    name = `${name}, white markings`;
  }
  if (ticking) {
    name += ', ticked';
    pattern = 'ticked';
  }
  if (mask) name += ', black mask';
  if (white >= 0.75) color = 'white';
  return { name, color, pattern, base, stripe, brindle, white, mask, ticking, pigment: eu, seed: seed >>> 0 };
}

export function geneticValue(g: Genome, trait: PerfTrait): number {
  return clamp(50 + polySum(g.perf[trait]) * PERF.pointsPerAllele, 1, 100);
}

export type Potentials = Record<PerfTrait, number>;

/** Inherited longevity, 1..100 (50 = average). */
export function geneticLongevity(g: Genome): number {
  return clamp(50 + polySum(g.life ?? []) * LIFE.pointsPerAllele, 1, 100);
}
/** Longevity as it turned out for this dog: genes plus a little luck at birth. */
export function expressLongevity(g: Genome, rng: Rng): number {
  return Math.round(clamp(geneticLongevity(g) + rng.gauss() * LIFE.birthNoise, 1, 100));
}

/** The breeding value of a genome: overall performance it carries, without birth noise. */
export function geneticOverall(g: Genome): number {
  let s = 0, w = 0;
  for (const [k, v] of Object.entries(OVERALL_W)) {
    s += geneticValue(g, k as PerfTrait) * (v as number);
    w += v as number;
  }
  return s / w;
}

/** One pup's genes. With breeding form, the best of a few combinations of the parents' genes. */
function conceive(sire: Genome, dam: Genome, rng: Rng, boost: number): Genome {
  let g = combine(sire, dam, rng);
  if (boost <= 0) return g;
  const fr = rng.fork('form');
  const extra = Math.min(B.form.maxExtraDraws, Math.floor(boost * B.form.maxExtraDraws + fr.next()));
  let best = geneticOverall(g);
  for (let j = 0; j < extra; j++) {
    const alt = combine(sire, dam, rng.fork(`alt${j}`));
    const v = geneticOverall(alt);
    if (v > best) {
      best = v;
      g = alt;
    }
  }
  return g;
}

/** Genetic ceilings, with birth noise, rare "sports" and inbreeding depression. */
export function expressPotentials(g: Genome, rng: Rng, coi = 0): Potentials {
  const out = {} as Potentials;
  const depression = coi * B.inbreedingPenaltyPerCoi;
  for (const t of PERF_TRAITS) {
    out[t] = Math.round(clamp(geneticValue(g, t) + rng.gauss() * PERF.birthNoise - depression, 1, 100));
  }
  if (rng.chance(PERF.sportChance)) {
    const t = rng.pick(PERF_TRAITS);
    out[t] = Math.round(clamp(out[t] + (rng.chance(0.5) ? 1 : -1) * PERF.sportSize, 1, 100));
  }
  return out;
}

/** -2 hates .. +2 loves. */
export function tasteProfile(g: Genome): Record<Flavor, number> {
  const out = {} as Record<Flavor, number>;
  for (const f of FLAVORS) out[f] = g.taste[f][0] + g.taste[f][1];
  return out;
}

const STYLE_SCORES: Record<RunningStyleId, (p: Potentials) => number> = {
  explosiveStarter: (p) => p.trapReaction + p.acceleration - p.stamina * 0.8,
  frontRunner: (p) => p.topSpeed + p.acceleration * 0.6 + p.confidence * 0.4 - p.stamina * 0.6,
  earlyPace: (p) => p.acceleration + p.trapReaction * 0.5 + p.consistency * 0.3 - p.stamina * 0.4,
  balanced: (p) => p.consistency + p.raceIntelligence * 0.6 - Math.abs(p.acceleration - p.stamina) * 0.5,
  railSpecialist: (p) => p.cornering * 1.4 + p.agility * 0.3 - p.topSpeed * 0.3,
  wideRunner: (p) => p.topSpeed + p.agility * 0.6 - p.cornering * 0.6,
  lateCloser: (p) => p.stamina + p.latePotential * 0.6 + p.raceIntelligence * 0.4 - p.trapReaction * 0.6,
  enduranceSpecialist: (p) => p.stamina * 1.4 + p.recovery * 0.4 - p.acceleration * 0.6,
};

export function deriveStyle(p: Potentials, rng: Rng, parentStyles: RunningStyleId[] = []): RunningStyleId {
  if (parentStyles.length && rng.chance(B.styleInherit)) return rng.pick(parentStyles);
  let best: RunningStyleId = 'balanced', bestScore = -1e9;
  for (const [s, f] of Object.entries(STYLE_SCORES) as [RunningStyleId, (p: Potentials) => number][]) {
    const score = f(p) + rng.gauss() * 6;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

// --------------------------------------------------------- pedigree and COI

/** Wright's coefficient of inbreeding of a prospective litter (coancestry of the parents). */
export function coefficientOfInbreeding(sireId: string, damId: string, reg: Registry, maxDepth = 14): number {
  const memo = new Map<string, number>();
  const gen = (id: string | null) => (id && reg[id] ? reg[id].generation : -1);
  const f = (x: string | null, y: string | null, depth: number): number => {
    if (!x || !y || !reg[x] || !reg[y] || depth > maxDepth) return 0;
    const key = x < y ? `${x}|${y}` : `${y}|${x}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let v: number;
    if (x === y) {
      v = 0.5 * (1 + f(reg[x].sireId, reg[x].damId, depth + 1));
    } else {
      // Recurse through the younger animal's parents.
      const [younger, other] = gen(x) >= gen(y) ? [x, y] : [y, x];
      const r = reg[younger];
      v = 0.5 * (f(r.sireId, other, depth + 1) + f(r.damId, other, depth + 1));
    }
    memo.set(key, v);
    return v;
  };
  return f(sireId, damId, 0);
}

export function ancestors(id: string, reg: Registry, depth: number): Set<string> {
  const out = new Set<string>();
  const walk = (x: string | null, d: number) => {
    if (!x || !reg[x] || d > depth) return;
    if (d > 0) out.add(x);
    walk(reg[x].sireId, d + 1);
    walk(reg[x].damId, d + 1);
  };
  walk(id, 0);
  return out;
}

/** Close-relative rule: parent/offspring, grandparent/grandchild, full or half siblings. */
export function closeRelation(a: string, b: string, reg: Registry): string | null {
  const ra = reg[a], rb = reg[b];
  if (!ra || !rb) return null;
  if (ra.sireId === b || ra.damId === b || rb.sireId === a || rb.damId === a) return 'parent and offspring';
  if (ancestors(a, reg, 2).has(b) || ancestors(b, reg, 2).has(a)) return 'grandparent and grandchild';
  const shareSire = ra.sireId && ra.sireId === rb.sireId;
  const shareDam = ra.damId && ra.damId === rb.damId;
  if (shareSire && shareDam) return 'full siblings';
  if (shareSire || shareDam) return 'half siblings';
  return null;
}

// --------------------------------------------------------------- breeding

export interface BreedingCandidate {
  id: string;
  sex: 'dog' | 'bitch';
  ageMonths: number;
  condition: number;
  litters: number;
  lastLitterDay: number | null;
  coversToday: number;
  name: string;
}

export interface Eligibility {
  ok: boolean;
  reasons: string[];
  warnings: string[];
  coi: number;
}

export function checkEligibility(sire: BreedingCandidate, dam: BreedingCandidate, reg: Registry, today: number): Eligibility {
  const reasons: string[] = [];
  const warnings: string[] = [];
  if (sire.sex !== 'dog') reasons.push(`${sire.name} is not a dog (sire).`);
  if (dam.sex !== 'bitch') reasons.push(`${dam.name} is not a bitch (dam).`);
  for (const d of [sire, dam]) {
    if (d.ageMonths < B.minAgeMonths) reasons.push(`${d.name} is too young to breed (minimum ${B.minAgeMonths} months).`);
    if (d.condition < B.minCondition) reasons.push(`${d.name} isn't in good enough condition. Rest and feed first.`);
  }
  if (dam.ageMonths > B.maxDamAgeMonths) reasons.push(`${dam.name} is past breeding age.`);
  if (dam.litters >= B.maxLittersPerDam) reasons.push(`${dam.name} has had her ${B.maxLittersPerDam} litters and is retired from breeding.`);
  if (dam.lastLitterDay !== null && today - dam.lastLitterDay < B.damCooldownDays) {
    reasons.push(`${dam.name} needs ${B.damCooldownDays - (today - dam.lastLitterDay)} more days of rest after her last litter.`);
  }
  if (sire.coversToday >= B.maxCoversPerSirePerDay) reasons.push(`${sire.name} has already covered ${B.maxCoversPerSirePerDay} bitches today.`);
  const rel = closeRelation(sire.id, dam.id, reg);
  if (rel) reasons.push(`Too closely related (${rel}).`);
  const coi = coefficientOfInbreeding(sire.id, dam.id, reg);
  if (!rel && coi >= B.coiBlock) reasons.push(`Inbreeding too high (COI ${(coi * 100).toFixed(1)}%, limit ${(B.coiBlock * 100).toFixed(1)}%).`);
  else if (coi >= B.coiWarn) warnings.push(`Inbreeding ${(coi * 100).toFixed(1)}%: pups lose some potential.`);
  return { ok: reasons.length === 0, reasons, warnings, coi };
}

export interface PupDraft {
  genome: Genome;
  look: CoatLook;
  potentials: Potentials;
  sex: 'dog' | 'bitch';
  personality: PersonalityId;
  runningStyle: RunningStyleId;
  taste: Record<Flavor, number>;
  /** Fraction of potential already developed at birth (dam nutrition helps). */
  startFraction: number;
  longevity: number;
}

export interface ParentInfo {
  genome: Genome;
  personality: PersonalityId;
  runningStyle: RunningStyleId;
  /** Race prestige 0..1 (opens the legendary and ultra-rare tiers). */
  prestige?: number;
  /** The parent's own rare coat, if it has one. */
  rareCoat?: string | null;
}

function litterSize(rng: Rng): number {
  const table = Object.entries(B.litterSize).map(([k, w]) => [Number(k), w] as [number, number]);
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [n, w] of table) {
    r -= w;
    if (r < 0) return n;
  }
  return 4;
}

/** Breeds a litter. damNutrition (0..1) is how well the dam was fed before breeding; boost (0..1) is
 *  the pair's breeding form (race prestige and exotic-food bloom, worked out by the kennel). */
export function breedLitter(sire: ParentInfo, dam: ParentInfo, data: GameData, rng: Rng, coi: number, damNutrition = 0.5, boost = 0): PupDraft[] {
  let n = litterSize(rng);
  if (boost > 0 && rng.fork('form-size').chance(boost * B.form.extraPupChance)) n = Math.min(B.form.maxLitter, n + 1);
  const pupSeed = rng.fork('litter');
  const personalities = Object.keys(data.personalities) as PersonalityId[];
  const pups: PupDraft[] = [];
  for (let i = 0; i < n; i++) {
    const r = pupSeed.fork(i);
    const genome = conceive(sire.genome, dam.genome, r, boost);
    const rare = rollRare(sire, dam, boost, r.fork('rare-coat'));
    if (rare) genome.rare = [1, (genome.rare ?? [0, 0])[1]];
    const potentials = expressPotentials(genome, r, coi);
    const roll = r.next();
    const pi = B.personalityInherit;
    const personality = roll < pi.sire ? sire.personality : roll < pi.sire + pi.dam ? dam.personality : r.pick(personalities);
    pups.push({
      genome,
      look: ((l) => (rare ? applyRare(l, rare) : l))(expressCoat(genome, r.int(0, 0x7fffffff))),
      potentials,
      sex: r.chance(0.5) ? 'dog' : 'bitch',
      personality,
      runningStyle: deriveStyle(potentials, r, [sire.runningStyle, dam.runningStyle]),
      taste: tasteProfile(genome),
      startFraction: B.pupStartFraction + clamp(damNutrition, 0, 1) * B.damNutritionBonus,
      longevity: expressLongevity(genome, r.fork('longevity')),
    });
  }
  return pups;
}

export interface LitterForecast {
  coats: { name: string; pct: number; look: CoatLook }[];
  traits: Record<PerfTrait, { mean: number; p10: number; p90: number }>;
  longevity: { mean: number; p10: number; p90: number };
  exceptionalPct: number;
  overall: { mean: number; p10: number; p90: number };
}

const OVERALL_W: Partial<Record<PerfTrait, number>> = { topSpeed: 3, acceleration: 2, trapReaction: 1.5, stamina: 2, cornering: 1.5, agility: 1, raceIntelligence: 1, consistency: 1 };
export function overallPotential(p: Potentials): number {
  let s = 0, w = 0;
  for (const [k, v] of Object.entries(OVERALL_W)) {
    s += p[k as PerfTrait] * (v as number);
    w += v as number;
  }
  return s / w;
}

/** Genetic scouting report: simulate many virtual litters to estimate coat odds and trait ranges. */
export function forecastLitter(sire: Genome, dam: Genome, seed: number, coi = 0, samples = 400, exceptionalAt = 72, boost = 0): LitterForecast {
  const rng = new Rng(seed);
  const life: number[] = [];
  const coatCount = new Map<string, { n: number; look: CoatLook }>();
  const values: Record<string, number[]> = {};
  const overall: number[] = [];
  for (let i = 0; i < samples; i++) {
    const g = conceive(sire, dam, rng.fork(i), boost);
    life.push(expressLongevity(g, rng.fork(`l${i}`)));
    rng.next();
    const look = expressCoat(g, i);
    const e = coatCount.get(look.name) ?? { n: 0, look };
    e.n++;
    coatCount.set(look.name, e);
    const p = expressPotentials(g, rng, coi);
    for (const t of PERF_TRAITS) (values[t] ??= []).push(p[t]);
    overall.push(overallPotential(p));
  }
  const stat = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b);
    return { mean: s.reduce((a, b) => a + b, 0) / s.length, p10: s[Math.floor(s.length * 0.1)], p90: s[Math.floor(s.length * 0.9)] };
  };
  const traits = {} as LitterForecast['traits'];
  for (const t of PERF_TRAITS) traits[t] = stat(values[t]);
  const coats = [...coatCount.entries()].map(([name, v]) => ({ name, pct: (100 * v.n) / samples, look: v.look })).sort((a, b) => b.pct - a.pct);
  return { coats, traits, longevity: stat(life), exceptionalPct: (100 * overall.filter((o) => o >= exceptionalAt).length) / samples, overall: stat(overall) };
}

/** Converts potentials to the race-facing attribute/hidden split, scaled to how developed the dog is. */
export function developedAttributes(p: Potentials, fraction: number, ownerBond: number): { attributes: Attributes; hidden: HiddenAttributes } {
  const dev = (v: number) => Math.round(clamp(v * fraction, 1, 100));
  return {
    attributes: {
      topSpeed: dev(p.topSpeed), acceleration: dev(p.acceleration), trapReaction: dev(p.trapReaction), stamina: dev(p.stamina),
      cornering: dev(p.cornering), agility: dev(p.agility), raceIntelligence: dev(p.raceIntelligence), consistency: dev(p.consistency),
      confidence: dev(p.confidence), focus: dev(p.focus), recovery: dev(p.recovery), ownerBond: Math.round(clamp(ownerBond, 1, 100)),
    },
    // Temperament traits are innate, not trained.
    hidden: {
      geneticPotential: Math.round(overallPotential(p)),
      developmentCeiling: Math.round(Math.max(p.topSpeed, p.stamina, p.acceleration)),
      competitiveTemperament: p.competitiveTemperament,
      trafficTolerance: p.trafficTolerance,
      latePotential: p.latePotential,
      trackAdaptability: p.trackAdaptability,
      maturityRate: p.maturityRate,
    },
  };
}

export type { Greyhound };
