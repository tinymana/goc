import { describe, expect, it } from 'vitest';
import {
  ageGainFactor, applyTraining, breed, breedingCheck, ceilingFactor, createKennel, endDay, feed, findDog, raceBlock,
  recordRace, toGreyhound, type KennelState,
} from '../src/game/kennel';
import { tasteProfile, FLAVORS } from '../src/sim/genetics';
import { runRace } from '../src/sim/race';
import { generateRaceSetup } from '../src/sim/generate';
import { gameData } from '../src/data/index';

const fresh = (): KennelState => createKennel(12345);

describe('kennel setup', () => {
  it('creates foundation dogs and a stud book, all registered', () => {
    const k = fresh();
    expect(k.dogs.filter((d) => d.sex === 'dog').length).toBe(2);
    expect(k.dogs.filter((d) => d.sex === 'bitch').length).toBe(2);
    expect(k.studs.length).toBe(6);
    for (const d of [...k.dogs, ...k.studs]) expect(k.registry[d.id]).toBeTruthy();
  });
  it('kennel dogs race in the real sim', () => {
    const k = fresh();
    const s = generateRaceSetup(9, gameData, {});
    s.entries[0].dog = toGreyhound(k.dogs[0]);
    expect(runRace(s, gameData).order).toHaveLength(8);
  });
});

describe('feeding', () => {
  it('one meal a day, and tastes are genetic and discovered by feeding', () => {
    const k = fresh();
    const d = k.dogs[0];
    expect(Object.keys(d.knownTastes)).toHaveLength(0);
    expect(feed(k, d.id, 'kennelMix').ok).toBe(true);
    expect(feed(k, d.id, 'staminaFeast').ok).toBe(false);
    expect(d.knownTastes.chicken).toBe(tasteProfile(d.genome).chicken);
  });
  it('loved food beats hated food for mood and diet boost', () => {
    const k = fresh();
    const a = k.dogs[0], b = k.dogs[1];
    a.genome.taste.fish = [1, 1];
    b.genome.taste.fish = [-1, -1];
    a.mood = b.mood = 60;
    feed(k, a.id, 'staminaFeast');
    feed(k, b.id, 'staminaFeast');
    expect(a.mood).toBeGreaterThan(b.mood);
    expect(a.diet.mult).toBeGreaterThan(b.diet.mult);
    expect(FLAVORS).toContain('fish');
  });
  it('food never raises stats on its own', () => {
    const k = fresh();
    const d = k.dogs[0];
    const before = { ...d.stats };
    feed(k, d.id, 'sprintMix');
    expect(d.stats).toEqual(before);
  });
});

describe('aging', () => {
  it('young dogs learn fastest, veterans slow down, and gains eventually stop', () => {
    expect(ageGainFactor(14)).toBeGreaterThan(ageGainFactor(58));
    expect(ageGainFactor(30)).toBeGreaterThan(ageGainFactor(60));
    expect(ageGainFactor(80)).toBe(0);
    expect(ceilingFactor(30)).toBe(1);
    expect(ceilingFactor(70)).toBeLessThan(1);
  });
  it('end of day ages dogs and recovers fatigue', () => {
    const k = fresh();
    const d = k.dogs[0];
    d.fatigue = 80;
    const age = d.ageMonths;
    endDay(k);
    expect(d.ageMonths).toBeGreaterThan(age);
    expect(d.fatigue).toBeLessThan(80);
    expect(k.day).toBe(2);
  });
});

describe('training', () => {
  it('better grades give bigger gains, and stats never pass the ceiling', () => {
    const k1 = fresh(), k2 = fresh();
    const s = applyTraining(k1, k1.dogs[0].id, 'trap', 0.95);
    const d = applyTraining(k2, k2.dogs[0].id, 'trap', 0.1);
    expect(s.grade).toBe('S');
    expect(d.grade).toBe('D');
    expect(s.gains.trapReaction ?? 0).toBeGreaterThan(d.gains.trapReaction ?? 0);
    const k = fresh();
    const dog = k.dogs[0];
    for (let i = 0; i < 60; i++) {
      dog.fatigue = 0;
      applyTraining(k, dog.id, 'trap', 1);
    }
    expect(dog.stats.trapReaction).toBeLessThanOrEqual(dog.potentials.trapReaction * ceilingFactor(dog.ageMonths) + 1e-9);
  });
  it('a veteran gains less from the same session than a young dog', () => {
    const k1 = fresh(), k2 = fresh();
    k1.dogs[0].ageMonths = 22;
    k2.dogs[0].ageMonths = 60;
    k2.dogs[0].stats = { ...k1.dogs[0].stats };
    const young = applyTraining(k1, k1.dogs[0].id, 'sprint', 0.8).gains.topSpeed ?? 0;
    const old = applyTraining(k2, k2.dogs[0].id, 'sprint', 0.8).gains.topSpeed ?? 0;
    expect(young).toBeGreaterThan(old);
  });
});

describe('welfare and breeding', () => {
  it('tired dogs cannot race', () => {
    const k = fresh();
    const d = k.dogs[0];
    expect(raceBlock(d)).toBeNull();
    recordRace(k, d.id, 1, 28.5);
    recordRace(k, d.id, 2, 28.9);
    expect(raceBlock(d)).not.toBeNull();
    expect(d.record.wins).toBe(1);
  });
  it('breeds a registered litter, and refuses brother x sister later', () => {
    const k = fresh();
    const sire = k.dogs.find((d) => d.sex === 'dog')!;
    const dam = k.dogs.find((d) => d.sex === 'bitch')!;
    expect(breedingCheck(k, sire.id, dam.id).ok).toBe(true);
    const pups = breed(k, sire.id, dam.id);
    expect(pups.length).toBeGreaterThan(0);
    for (const p of pups) {
      expect(p.sireId).toBe(sire.id);
      expect(p.generation).toBe(1);
      expect(k.registry[p.id]).toBeTruthy();
    }
    const bro = pups.find((p) => p.sex === 'dog'), sis = pups.find((p) => p.sex === 'bitch');
    if (bro && sis) {
      bro.ageMonths = sis.ageMonths = 30;
      const c = breedingCheck(k, bro.id, sis.id);
      expect(c.ok).toBe(false);
      expect(c.reasons.join(' ')).toMatch(/siblings/);
    }
    expect(breedingCheck(k, sire.id, dam.id).ok).toBe(false); // dam needs rest
    expect(findDog(k, dam.id)!.litters).toBe(1);
  });
});
