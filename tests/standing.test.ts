import { describe, expect, it } from 'vitest';
import S from '../src/data/standing.json';
import { createKennel, retire } from '../src/game/kennel';
import { advanceDay } from '../src/game/career';
import { adjustStanding, encounterMult, standingOf, standingWeek, tierOf } from '../src/game/standing';

describe('club standing', () => {
  it('moves with your choices, and both ends have perks', () => {
    const s = createKennel(2);
    expect(tierOf(s).id).toBe('respectable');
    retire(s, s.dogs[0].id, 'rehomed');
    expect(standingOf(s)).toBe(S.changes.rehomed);
    for (let i = 0; i < 15; i++) adjustStanding(s, 'scammer:stewards');
    expect(tierOf(s).id).toBe('pillar');
    expect(encounterMult(s, 'friend')).toBeGreaterThan(1);
    const c = s.credits;
    standingWeek(s);
    expect(s.credits).toBe(c + S.weekly.pillar.patrons);
    for (let i = 0; i < 40; i++) adjustStanding(s, 'wager:accept:against');
    expect(tierOf(s).id).toBe('notorious');
    expect(encounterMult(s, 'scammer')).toBeGreaterThan(1);
  });

  it('fades slowly back towards the middle, and neglect costs you', () => {
    const s = createKennel(4);
    s.standing = 50;
    advanceDay(s); // nobody fed the dogs today
    expect(standingOf(s)).toBeLessThan(50);
    expect(standingOf(s)).toBeGreaterThan(45);
  });
});
