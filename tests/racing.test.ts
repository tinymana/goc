import { describe, expect, it } from 'vitest';
import R from '../src/data/racing.json';
import K from '../src/data/kennel.json';
import { createKennel, prestige, rating } from '../src/game/kennel';
import { championships, enterChampionship, gradeOf, kennelField, nextRace, settleKennelRace, titleName, withdraw, GRADES } from '../src/game/racing';

const fresh = (seed = 11) => {
  const s = createKennel(seed);
  s.credits = 10000;
  return { s, d: s.dogs[0] };
};

describe('graded racing', () => {
  it('starts dogs as maidens, and a first win lifts a maiden to Grade 4', () => {
    const { s, d } = fresh();
    expect(gradeOf(d)).toBe('maiden');
    settleKennelRace(s, d.id, 4, 28.4);
    expect(gradeOf(d)).toBe('maiden');
    const o = settleKennelRace(s, d.id, 1, 28.1)!;
    expect(o.promoted).toBe(true);
    expect(gradeOf(d)).toBe('g4');
    expect(o.note).toMatch(/no longer a maiden/);
  });

  it('promotes on grading points and pays more in higher grades', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g4';
    const a = settleKennelRace(s, d.id, 1, 28)!; // 3 points
    expect(a.purse).toBe(Math.round(K.economy.purse['1'] * GRADES[1].purseMult));
    expect(gradeOf(d)).toBe('g4');
    settleKennelRace(s, d.id, 2, 28); // 5
    expect(gradeOf(d)).toBe('g4');
    const c = settleKennelRace(s, d.id, 3, 28)!; // 6: up
    expect(c.promoted).toBe(true);
    expect(gradeOf(d)).toBe('g3');
    expect(d.gradePoints).toBe(0);
    const g3 = settleKennelRace(s, d.id, 1, 28)!;
    expect(g3.purse).toBe(Math.round(K.economy.purse['1'] * GRADES[2].purseMult));
  });

  it('relegates after a run of poor finishes, but never back to maiden', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g3';
    for (let i = 0; i < R.relegate.runs - 1; i++) settleKennelRace(s, d.id, 8, 29);
    settleKennelRace(s, d.id, 3, 28.6); // a place resets the run
    for (let i = 0; i < R.relegate.runs - 1; i++) settleKennelRace(s, d.id, 7, 29);
    expect(gradeOf(d)).toBe('g3');
    const o = settleKennelRace(s, d.id, 6, 29)!;
    expect(o.relegated).toBe(true);
    expect(gradeOf(d)).toBe('g4');
    for (let i = 0; i < 10; i++) settleKennelRace(s, d.id, 8, 29);
    expect(gradeOf(d)).toBe('g4');
  });

  it('runs the field at the grade\'s quality, with the kennel dog in it', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g2';
    const f = kennelField(123, s, d.id, false)!;
    expect(f.race.quality).toBe(GRADES[3].quality);
    const mine = f.setup.entries.find((e) => e.trap === f.trap)!;
    expect(mine.dog.id).toBe(d.id);
    expect(mine.controller).toBe('player');
    expect(f.setup.entries).toHaveLength(8);
  });

  it('places dogs that already have wins in a grade near their rating', () => {
    const { d } = fresh();
    d.record.wins = 3;
    const g = GRADES.find((x) => x.id === gradeOf(d))!;
    expect(g.id).not.toBe('maiden');
    expect(g.quality).toBeLessThanOrEqual(Math.max(GRADES[1].quality, rating(d) - 1));
    d.stats.topSpeed += 40; // a much stronger winner starts higher
    expect(GRADES.findIndex((x) => x.id === gradeOf(d))).toBeGreaterThan(1);
  });
});

describe('championships', () => {
  it('checks eligibility: grade, age, cooldown and the entry fee', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g3';
    d.ageMonths = 30;
    const st = Object.fromEntries(championships(s, d).map((x) => [x.c.id, x]));
    expect(st.silverCollar.ok).toBe(true);
    expect(st.derby.ok).toBe(false);
    expect(st.derby.reason).toMatch(/Grade 2 and Grade 1/);
    expect(st.puppyCup.reason).toMatch(/Under 24 months/);
    expect(st.veterans.reason).toMatch(/Veterans only/);
    s.credits = 10;
    expect(enterChampionship(s, d.id, 'silverCollar').ok).toBe(false);
  });

  it('heat and semi top three go through; winning the final earns a title and breeding prestige', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g3';
    const credits = s.credits;
    expect(enterChampionship(s, d.id, 'silverCollar').ok).toBe(true);
    expect(s.credits).toBe(credits - 100);
    expect(nextRace(d).label).toMatch(/Silver Collar · Heat/);
    expect(nextRace(d).quality).toBe(R.championships.list[1].quality[0]);
    // Another championship can't be entered at the same time, nor this one twice.
    expect(championships(s, d).find((x) => x.c.id === 'silverCollar')!.ok).toBe(false);
    const heat = settleKennelRace(s, d.id, 3, 28)!;
    expect(heat.advanced).toBe('Semi-final');
    const semi = settleKennelRace(s, d.id, 2, 28)!;
    expect(semi.advanced).toBe('Final');
    expect(nextRace(d).round).toBe(2);
    const before = prestige(d);
    const fin = settleKennelRace(s, d.id, 1, 27.9)!;
    expect(fin.title).toBe('The Silver Collar');
    expect(fin.purse).toBe(1100);
    expect(d.titles).toHaveLength(1);
    expect(titleName(d.titles![0])).toMatch(/^The Silver Collar \(day \d+\)$/);
    expect(prestige(d)).toBeGreaterThan(before);
    expect(d.champ).toBeNull();
    // Championship races don't count toward grading points.
    expect(gradeOf(d)).toBe('g3');
    expect(d.gradePoints ?? 0).toBe(0);
    // Cooldown before the next entry.
    const st = championships(s, d).find((x) => x.c.id === 'silverCollar')!;
    expect(st.ok).toBe(false);
    expect(st.nextDay).toBe(s.day + R.championships.cooldownDays);
    s.day += R.championships.cooldownDays;
    expect(championships(s, d).find((x) => x.c.id === 'silverCollar')!.ok).toBe(true);
  });

  it('a fourth place in the heat goes out, and withdrawing ends the run', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g4';
    enterChampionship(s, d.id, 'silverCollar');
    const o = settleKennelRace(s, d.id, 4, 28.5)!;
    expect(o.out).toBe(true);
    expect(d.champ).toBeNull();
    s.day += R.championships.cooldownDays;
    enterChampionship(s, d.id, 'silverCollar');
    withdraw(s, d.id);
    expect(d.champ).toBeNull();
    expect(nextRace(d).kind).toBe('graded');
  });

  it('a maiden that wins a championship heat is a maiden no more', () => {
    const { s, d } = fresh();
    d.ageMonths = 22;
    expect(enterChampionship(s, d.id, 'puppyCup').ok).toBe(true);
    settleKennelRace(s, d.id, 1, 28.2);
    expect(gradeOf(d)).toBe('g4');
    expect(d.champ?.round).toBe(1);
  });
});
