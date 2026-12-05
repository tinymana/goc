import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data/index';
import {
  breedLitter, checkEligibility, closeRelation, coefficientOfInbreeding, combine, expressCoat, forecastLitter,
  overallPotential, expressPotentials, randomGenome, tasteProfile, type Genome, type Registry, type BreedingCandidate,
} from '../src/sim/genetics';
import { Rng } from '../src/sim/rng';
import { generateRaceSetup } from '../src/sim/generate';
import { runRace } from '../src/sim/race';

/** A genome with chosen coat genes; everything else random but fixed. */
function withCoat(coat: Partial<Genome['coat']>, seed = 1): Genome {
  const g = randomGenome(new Rng(seed));
  return { ...g, coat: { ...g.coat, ...coat } };
}
function offspringCoats(a: Genome, b: Genome, n = 2000, seed = 7) {
  const rng = new Rng(seed);
  return Array.from({ length: n }, (_, i) => expressCoat(combine(a, b, rng), i));
}
const solid = { S: ['S', 'S'] as [string, string], T: ['t', 't'] as [string, string] };

describe('coat genetics', () => {
  it('red is recessive: e/e x e/e gives only red-family pups', () => {
    const red = withCoat({ E: ['e', 'e'], K: ['KB', 'KB'], ...solid });
    const pups = offspringCoats(red, red);
    // Allow for the rare spontaneous mutation.
    expect(pups.filter((p) => p.stripe === null && !/Black|Brindle/.test(p.name)).length / pups.length).toBeGreaterThan(0.99);
  });

  it('KB is dominant over brindle and fawn', () => {
    const black = withCoat({ E: ['E', 'E'], K: ['KB', 'KB'], B: ['B', 'B'], D: ['D', 'D'], ...solid });
    const fawn = withCoat({ E: ['E', 'E'], K: ['ky', 'ky'], B: ['B', 'B'], D: ['D', 'D'], ...solid }, 2);
    const pups = offspringCoats(black, fawn, 1000);
    expect(pups.filter((p) => p.name === 'Black').length / pups.length).toBeGreaterThan(0.99);
  });

  it('two brindle carriers give about 3 brindle : 1 fawn', () => {
    const a = withCoat({ E: ['E', 'E'], K: ['kbr', 'ky'], B: ['B', 'B'], D: ['D', 'D'], ...solid });
    const pups = offspringCoats(a, a, 4000);
    const brindle = pups.filter((p) => p.stripe !== null).length / pups.length;
    expect(brindle).toBeGreaterThan(0.71);
    expect(brindle).toBeLessThan(0.79);
  });

  it('hidden recessives surface: two black carriers can throw red and blue pups', () => {
    const carrier = withCoat({ E: ['E', 'e'], K: ['KB', 'KB'], B: ['B', 'B'], D: ['D', 'd'], ...solid });
    expect(expressCoat(carrier, 1).name).toBe('Black');
    const pups = offspringCoats(carrier, carrier, 4000);
    const red = pups.filter((p) => !/Black|Blue$/.test(p.name)).length / pups.length;
    const blue = pups.filter((p) => p.name === 'Blue').length / pups.length;
    expect(red).toBeGreaterThan(0.21);
    expect(red).toBeLessThan(0.29);
    expect(blue).toBeGreaterThan(0.15); // 3/4 non-red x 1/4 dilute ≈ 0.19
    expect(blue).toBeLessThan(0.23);
  });

  it('white spotting series: sp/sp is parti, S/S is solid', () => {
    const parti = withCoat({ S: ['sp', 'sp'] });
    const solidDog = withCoat({ S: ['S', 'S'] });
    expect(expressCoat(parti, 1).white).toBeGreaterThan(0.4);
    expect(expressCoat(solidDog, 1).white).toBe(0);
  });

  it('the black mask only shows on fawn and brindle', () => {
    expect(expressCoat(withCoat({ E: ['Em', 'E'], K: ['ky', 'ky'], ...solid }), 1).mask).toBe(true);
    expect(expressCoat(withCoat({ E: ['Em', 'E'], K: ['KB', 'ky'], ...solid }), 1).mask).toBe(false);
  });

  it('the breed population shows a wide range of coats', () => {
    const rng = new Rng(99);
    const names = new Set(Array.from({ length: 800 }, (_, i) => expressCoat(randomGenome(rng), i).name.split(',')[0]));
    expect(names.size).toBeGreaterThan(12);
  });
});

describe('taste genes', () => {
  it('are inherited like any other locus', () => {
    const a = randomGenome(new Rng(3));
    a.taste.fish = [1, 1];
    const pups = Array.from({ length: 50 }, (_, i) => tasteProfile(combine(a, a, new Rng(i))));
    expect(pups.every((t) => t.fish === 2)).toBe(true);
  });
});

describe('performance inheritance', () => {
  it('champion x average gives pups in between, not copies of the champion', () => {
    const champ = randomGenome(new Rng(5), 90);
    const avg = randomGenome(new Rng(6), 50);
    const rng = new Rng(1);
    const champO = overallPotential(expressPotentials(champ, new Rng(1)));
    const pups = Array.from({ length: 300 }, () => overallPotential(expressPotentials(combine(champ, avg, rng), rng)));
    const mean = pups.reduce((a, b) => a + b, 0) / pups.length;
    expect(mean).toBeLessThan(champO - 8);
    expect(Math.min(...pups)).toBeLessThan(mean - 4); // some average pups
  });

  it('two average dogs occasionally produce an exceptional prospect', () => {
    const a = randomGenome(new Rng(11), 55), b = randomGenome(new Rng(12), 55);
    const f = forecastLitter(a, b, 42, 0, 3000);
    expect(f.overall.p90).toBeGreaterThan(f.overall.mean + 3);
    const best = Math.max(...Array.from({ length: 3000 }, (_, i) => overallPotential(expressPotentials(combine(a, b, new Rng(i)), new Rng(i + 1)))));
    expect(best).toBeGreaterThan(f.overall.mean + 10);
  });

  it('selecting the best pup for 15 generations stays bounded (no runaway power creep)', () => {
    let sire = randomGenome(new Rng(1), 60), dam = randomGenome(new Rng(2), 60);
    for (let g = 0; g < 15; g++) {
      const rng = new Rng(100 + g);
      const kids = Array.from({ length: 8 }, () => combine(sire, dam, rng)).sort((x, y) => overallPotential(expressPotentials(y, new Rng(0))) - overallPotential(expressPotentials(x, new Rng(0))));
      [sire, dam] = [kids[0], kids[1]];
    }
    const final = overallPotential(expressPotentials(sire, new Rng(0)));
    expect(final).toBeLessThanOrEqual(100);
  });
});

describe('pedigree, COI and eligibility', () => {
  const reg: Registry = {
    gs: { id: 'gs', name: 'GS', sex: 'dog', sireId: null, damId: null, generation: 0 },
    gd: { id: 'gd', name: 'GD', sex: 'bitch', sireId: null, damId: null, generation: 0 },
    x: { id: 'x', name: 'X', sex: 'bitch', sireId: null, damId: null, generation: 0 },
    s1: { id: 's1', name: 'S1', sex: 'dog', sireId: 'gs', damId: 'gd', generation: 1 },
    s2: { id: 's2', name: 'S2', sex: 'bitch', sireId: 'gs', damId: 'gd', generation: 1 },
    h1: { id: 'h1', name: 'H1', sex: 'bitch', sireId: 'gs', damId: 'x', generation: 1 },
    u: { id: 'u', name: 'U', sex: 'bitch', sireId: null, damId: null, generation: 0 },
  };
  it('computes Wright COI for classic cases', () => {
    expect(coefficientOfInbreeding('s1', 's2', reg)).toBeCloseTo(0.25, 6);
    expect(coefficientOfInbreeding('s1', 'h1', reg)).toBeCloseTo(0.125, 6);
    expect(coefficientOfInbreeding('gs', 's2', reg)).toBeCloseTo(0.25, 6);
    expect(coefficientOfInbreeding('s1', 'u', reg)).toBe(0);
  });
  it('detects close relatives', () => {
    expect(closeRelation('s1', 's2', reg)).toBe('full siblings');
    expect(closeRelation('s1', 'h1', reg)).toBe('half siblings');
    expect(closeRelation('gs', 's2', reg)).toBe('parent and offspring');
    expect(closeRelation('s1', 'u', reg)).toBeNull();
  });
  const cand = (id: string, sex: 'dog' | 'bitch', extra: Partial<BreedingCandidate> = {}): BreedingCandidate => ({
    id, sex, ageMonths: 30, condition: 90, litters: 0, lastLitterDay: null, coversToday: 0, name: id, ...extra,
  });
  it('enforces responsible breeding rules', () => {
    expect(checkEligibility(cand('s1', 'dog'), cand('u', 'bitch'), reg, 10).ok).toBe(true);
    expect(checkEligibility(cand('s1', 'dog'), cand('s2', 'bitch'), reg, 10).ok).toBe(false);
    expect(checkEligibility(cand('s1', 'dog', { ageMonths: 10 }), cand('u', 'bitch'), reg, 10).ok).toBe(false);
    expect(checkEligibility(cand('s1', 'dog'), cand('u', 'bitch', { lastLitterDay: 5 }), reg, 10).ok).toBe(false);
    expect(checkEligibility(cand('s1', 'dog'), cand('u', 'bitch', { litters: 3 }), reg, 10).ok).toBe(false);
    expect(checkEligibility(cand('s1', 'dog'), cand('u', 'bitch', { condition: 40 }), reg, 10).ok).toBe(false);
  });
});

describe('litters', () => {
  const sire = { genome: randomGenome(new Rng(21), 65), personality: 'loyal' as const, runningStyle: 'frontRunner' as const };
  const dam = { genome: randomGenome(new Rng(22), 65), personality: 'focused' as const, runningStyle: 'lateCloser' as const };
  it('are deterministic for a seed', () => {
    const a = breedLitter(sire, dam, gameData, new Rng(5), 0);
    const b = breedLitter(sire, dam, gameData, new Rng(5), 0);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(2);
  });
  it('well-fed dams give pups a better start', () => {
    const lean = breedLitter(sire, dam, gameData, new Rng(5), 0, 0);
    const fed = breedLitter(sire, dam, gameData, new Rng(5), 0, 1);
    expect(fed[0].startFraction).toBeGreaterThan(lean[0].startFraction);
  });
  it('inbreeding costs potential', () => {
    const g = randomGenome(new Rng(8), 60);
    const out = expressPotentials(g, new Rng(1), 0);
    const inb = expressPotentials(g, new Rng(1), 0.25);
    expect(inb.topSpeed).toBeLessThan(out.topSpeed);
  });
});

describe('race fields', () => {
  it('generated dogs carry genomes and expressed coats, and races stay deterministic', () => {
    const s = generateRaceSetup(77, gameData, {});
    expect(s.entries.every((e) => e.dog.look && e.dog.genome)).toBe(true);
    expect(runRace(s, gameData).hash).toBe(runRace(generateRaceSetup(77, gameData, {}), gameData).hash);
  });
});
