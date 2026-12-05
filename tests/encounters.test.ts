import { describe, expect, it } from 'vitest';
import E from '../src/data/encounters.json';
import { createKennel, raceBlock } from '../src/game/kennel';
import { advanceDay } from '../src/game/career';
import { buildFacility, hireStaff } from '../src/game/facilities';
import { encountersOf, resolveEncounter, settleWager } from '../src/game/encounters';

const until = (s: ReturnType<typeof createKennel>, kind: string, maxDays = 400) => {
  for (let i = 0; i < maxDays; i++) {
    advanceDay(s);
    const p = encountersOf(s).pending;
    if (p?.kind === kind) return p;
    if (p) encountersOf(s).pending = null;
  }
  return null;
};

describe('paddock encounters', () => {
  it('visitors turn up now and then, a few days apart, and the same career sees the same ones', () => {
    const a = createKennel(5), b = createKennel(5);
    const seen = (s: typeof a) => { const out: string[] = []; for (let i = 0; i < 60; i++) { advanceDay(s); const p = encountersOf(s).pending; if (p) { out.push(`${s.day}:${p.kind}`); encountersOf(s).pending = null; } } return out; };
    const x = seen(a);
    expect(x.length).toBeGreaterThan(5);
    expect(x).toEqual(seen(b));
  });

  it('the Prince only comes for a star dog, and selling him the dog pays his price', () => {
    const s = createKennel(9);
    expect(until(createKennel(9), 'prince', 120)).toBeNull(); // nobody has won anything yet
    const d = s.dogs[0];
    d.record.wins = E.encounters.prince.starWins + 2;
    const p = until(s, 'prince')!;
    expect(p.dogId).toBe(d.id);
    const before = s.credits;
    resolveEncounter(s, 'sell');
    expect(s.credits).toBe(before + p.amount!);
    expect(d.status).toBe('rehomed');
    expect(d.soldTo).toMatch(/Prince/);
  });

  it('a thief takes a dog away for a few days, unless the kennel is guarded', () => {
    const s = createKennel(13);
    const p = until(s, 'thief')!;
    resolveEncounter(s, 'police');
    const d = s.dogs.find((x) => x.id === p.dogId)!;
    expect(raceBlock(d)).toMatch(/away/);
    for (let i = 0; i < E.encounters.thief.awayDays; i++) advanceDay(s);
    expect(d.away).toBeFalsy();
    const g = createKennel(13);
    g.credits = 10000; hireStaff(g, 'hand'); buildFacility(g, 'kennelBlock');
    const q = until(g, 'thief')!;
    expect(q.choices.map((c) => c.id)).toEqual(['ok']);
  });

  it('side wagers settle on the dog\'s next race', () => {
    const s = createKennel(17);
    s.credits = 1000;
    const p = until(s, 'wager')!;
    const stake = p.stake!;
    const before = s.credits;
    resolveEncounter(s, 'accept');
    settleWager(s, p.dogId!, 1);
    expect(s.credits).toBe(p.side === 'against' ? before - stake + stake * 2 : before + stake);
    expect(encountersOf(s).wager).toBeNull();
  });
});
