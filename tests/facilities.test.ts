import { describe, expect, it } from 'vitest';
import F from '../src/data/facilities.json';
import { applyTraining, createKennel, endDay } from '../src/game/kennel';
import { advanceDay } from '../src/game/career';
import { buildFacility, capacityOf, hireStaff, keepMaxOf, recoveryMultOf, trainingMultOf, weeklyWages } from '../src/game/facilities';

describe('kennel upgrades', () => {
  it('builds level by level, costs credits, and stops at the top', () => {
    const s = createKennel(5);
    s.credits = 100000;
    expect(capacityOf(s)).toBe(12);
    const c0 = s.credits;
    expect(buildFacility(s, 'kennelBlock').ok).toBe(true);
    expect(s.credits).toBe(c0 - F.facilities.kennelBlock.levels[1].cost!);
    expect(capacityOf(s)).toBe(14);
    buildFacility(s, 'kennelBlock'); buildFacility(s, 'kennelBlock');
    expect(capacityOf(s)).toBe(20);
    expect(buildFacility(s, 'kennelBlock').ok).toBe(false);
    buildFacility(s, 'whelping');
    expect(keepMaxOf(s)).toBe(3);
    s.credits = 10;
    expect(buildFacility(s, 'gallops').ok).toBe(false);
  });

  it('the gallops and a head trainer make training count for more', () => {
    const run = (setup: (s: ReturnType<typeof createKennel>) => void) => {
      const s = createKennel(9);
      s.credits = 100000;
      setup(s);
      const d = s.dogs[0];
      d.fatigue = 0; d.condition = 100; d.mood = 60;
      return applyTraining(s, d.id, 'sprint', 0.8).gains;
    };
    const base = run(() => {});
    const boosted = run((s) => { buildFacility(s, 'gallops'); hireStaff(s, 'trainer'); });
    const k = Object.keys(base)[0] as keyof typeof base;
    expect(boosted[k]!).toBeGreaterThan(base[k]!);
  });

  it('the rest barn and the vet speed up overnight recovery', () => {
    const tiredAfterNight = (boost: boolean) => {
      const s = createKennel(3);
      s.credits = 100000;
      if (boost) { buildFacility(s, 'recoveryBarn'); hireStaff(s, 'vet'); }
      const d = s.dogs[0];
      d.fatigue = 90;
      endDay(s);
      return d.fatigue;
    };
    expect(tiredAfterNight(true)).toBeLessThan(tiredAfterNight(false));
  });
});

describe('staff', () => {
  it('the kennel hand feeds and waters anyone you forget', () => {
    const s = createKennel(4);
    s.credits = 1000;
    hireStaff(s, 'hand');
    const { notes } = endDay(s);
    expect(notes.some((n) => n.includes('kennel hand fed'))).toBe(true);
    expect(notes.some((n) => n.includes("wasn't fed"))).toBe(false);
  });

  it('wages are paid each Monday, and staff you cannot pay leave', () => {
    const s = createKennel(6);
    s.credits = 1000;
    hireStaff(s, 'trainer'); hireStaff(s, 'vet');
    expect(trainingMultOf(s)).toBeGreaterThan(1);
    expect(recoveryMultOf(s)).toBeGreaterThan(1);
    const before = s.credits;
    while ((s.day % 7) !== 0) advanceDay(s); // up to Sunday
    const monday = advanceDay(s);
    expect(s.credits).toBe(before - weeklyWages(s));
    expect(monday.notes.some((n) => n.startsWith('Staff wages paid'))).toBe(true);
    s.credits = F.staff.trainer.wage; // enough for the trainer only
    for (let i = 0; i < 7; i++) advanceDay(s);
    expect(s.staff).toEqual(['trainer']);
  });
});
