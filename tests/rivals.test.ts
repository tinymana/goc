import { describe, expect, it } from 'vitest';
import RV from '../src/data/rivals.json';
import { createKennel } from '../src/game/kennel';
import { advanceDay } from '../src/game/career';
import { CHAMPIONSHIPS, kennelField } from '../src/game/racing';
import { rivalOfEntry, rivalsOf, settleRivals, standings } from '../src/game/rivals';
import { runRace } from '../src/sim/race';
import gameData from '../src/data';
import FACES from '../src/data/faces.json';
import FAC from '../src/data/facilities.json';

describe('rival owners', () => {
  it('each career gets its own rivals, each with a dog in every grade', () => {
    const a = rivalsOf(createKennel(1)), b = rivalsOf(createKennel(2));
    expect(a).toHaveLength(RV.count);
    expect(a.map((r) => r.kennel)).not.toEqual(b.map((r) => r.kennel));
    for (const r of a) expect(r.dogs.map((d) => d.grade)).toEqual(['maiden', 'g4', 'g3', 'g2', 'g1']);
  });

  it('rival dogs turn up in kennel races, keep records against you, and the same dog runs the same way every time', () => {
    const s = createKennel(21);
    const d = s.dogs[0];
    let seen = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const f = kennelField(seed, s, d.id, true)!;
      const rivals = f.setup.entries.filter((e) => rivalOfEntry(s, e.dog.id));
      expect(rivals.every((e) => e.trap !== f.trap)).toBe(true);
      if (!rivals.length) continue;
      seen++;
      const result = runRace(f.setup, gameData, []);
      const before = rivals.map((e) => rivalOfEntry(s, e.dog.id)!.dog.starts);
      const out = settleRivals(s, f.setup, result, f.trap, f.race, d.name);
      rivals.forEach((e, i) => expect(rivalOfEntry(s, e.dog.id)!.dog.starts).toBe(before[i] + 1));
      expect(out.beat.length + out.lostTo.length).toBe(rivals.length);
    }
    expect(seen).toBeGreaterThan(15);
    // Same seed, same rival dog, same attributes.
    const one = kennelField(5, s, d.id, true)!.setup.entries.find((e) => rivalOfEntry(s, e.dog.id));
    const two = kennelField(5, s, d.id, true)!.setup.entries.find((e) => rivalOfEntry(s, e.dog.id));
    if (one && two) expect(one.dog.attributes).toEqual(two.dog.attributes);
  });

  it('rivals win the titles you do not, and their dogs move up a grade each season', () => {
    const s = createKennel(8);
    const r0 = rivalsOf(s)[0];
    const maiden = r0.dogs.find((d) => d.grade === 'maiden')!.name;
    const star = r0.dogs.find((d) => d.grade === 'g1')!.name;
    while (s.day <= 35) advanceDay(s);
    expect(s.honours!.filter((h) => h.season === 1)).toHaveLength(CHAMPIONSHIPS.length);
    expect(r0.dogs.find((d) => d.name === maiden)!.grade).toBe('g4');
    expect(r0.dogs.some((d) => d.name === star)).toBe(false);
    expect(r0.retired[0].name).toBe(star);
    expect(r0.dogs.filter((d) => d.grade === 'maiden')).toHaveLength(1);
    expect(standings(s).some((x) => x.mine)).toBe(true);
  });

  it('every rival owner and member of staff has a portrait from the atlas', () => {
    for (const p of RV.pool) expect(p.face).toBeGreaterThanOrEqual(0), expect(p.face).toBeLessThan(FACES.count);
    for (const st of Object.values(FAC.staff)) expect(st.face).toBeLessThan(FACES.count);
    expect(new Set(RV.pool.map((p) => p.face)).size).toBe(RV.pool.length);
  });
});
