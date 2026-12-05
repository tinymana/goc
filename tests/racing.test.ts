import { describe, expect, it } from 'vitest';
import R from '../src/data/racing.json';
import K from '../src/data/kennel.json';
import { createKennel, prestige, rating } from '../src/game/kennel';
import { calendarOf, champDays, championships, enterChampionship, gradeOf, kennelField, nextEdition, nextRace, settleKennelRace, titleName, GRADES } from '../src/game/racing';
import { advanceDay } from '../src/game/career';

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
  it('checks eligibility: grade, age and the entry fee', () => {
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

  it('runs on the calendar: heat Tuesday, semi Thursday, final Saturday of its week', () => {
    expect(calendarOf(1)).toMatchObject({ season: 1, week: 1, dayName: 'Mon' });
    expect(calendarOf(29)).toMatchObject({ season: 1, week: 5, dayName: 'Mon' }); // Pharaoh's Cup week
    expect(calendarOf(36)).toMatchObject({ season: 2, week: 1, dayName: 'Mon' });
    expect(champDays('puppyCup', 1)).toEqual([2, 4, 6]);
    expect(champDays('silverCollar', 1)).toEqual([9, 11, 13]);
    expect(champDays('pharaohsCup', 1)).toEqual([30, 32, 34]);
    expect(champDays('derby', 2)).toEqual([58, 60, 62]);
    expect(nextEdition('silverCollar', 10)).toEqual({ season: 2, days: [44, 46, 48] });
    // The new raceways' cups share a week on Monday, Wednesday and Friday.
    expect(champDays('suezSprint', 1)).toEqual([1, 3, 5]);
    expect(champDays('sharmDiamond', 1)).toEqual([8, 10, 12]);
    expect(champDays('aswanMarathon', 1)).toEqual([15, 17, 19]);
  });

  it('heat and semi top places go through; winning the final earns a title and breeding prestige', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g3';
    const credits = s.credits;
    expect(enterChampionship(s, d.id, 'silverCollar').ok).toBe(true);
    expect(s.credits).toBe(credits - 100);
    const [heat, semi, final] = champDays('silverCollar', 1);
    // Before the heat day, the dog runs graded races as usual.
    expect(nextRace(d, s.day).kind).toBe('graded');
    s.day = heat;
    expect(nextRace(d, s.day).label).toMatch(/Silver Collar · Heat/);
    expect(nextRace(d, s.day).quality).toBe(R.championships.list.find((c) => c.id === 'silverCollar')!.quality[0]);
    expect(championships(s, d).find((x) => x.c.id === 'silverCollar')!.ok).toBe(false);
    expect(settleKennelRace(s, d.id, 3, 28)!.advanced).toBe('Semi-final');
    s.day = semi;
    expect(settleKennelRace(s, d.id, 2, 28)!.advanced).toBe('Final');
    s.day = final;
    expect(nextRace(d, s.day).round).toBe(2);
    const before = prestige(d);
    const fin = settleKennelRace(s, d.id, 1, 27.9)!;
    expect(fin.title).toBe('The Silver Collar');
    expect(fin.purse).toBe(1100);
    expect(titleName(d.titles![0])).toBe('The Silver Collar (Season 1)');
    expect(prestige(d)).toBeGreaterThan(before);
    expect(d.champ).toBeNull();
    expect(s.seasonStats?.titles).toHaveLength(1);
    // Championship races don't count toward grading points.
    expect(gradeOf(d)).toBe('g3');
    expect(d.gradePoints ?? 0).toBe(0);
    // Once a season: the next entry is next season's edition.
    expect(championships(s, d).find((x) => x.c.id === 'silverCollar')!.season).toBe(2);
    s.day = 36;
    const st = championships(s, d).find((x) => x.c.id === 'silverCollar')!;
    expect(st.ok).toBe(true);
    expect(st.season).toBe(2);
  });

  it('outside the top four in the heat goes out; a missed round is scratched at the end of its day', () => {
    const { s, d } = fresh();
    d.raceGrade = 'g4';
    enterChampionship(s, d.id, 'silverCollar');
    s.day = champDays('silverCollar', 1)[0];
    const o = settleKennelRace(s, d.id, R.championships.advance + 1, 28.5)!;
    expect(o.out).toBe(true);
    expect(d.champ).toBeNull();
    const e = fresh(12);
    e.d.raceGrade = 'g4';
    enterChampionship(e.s, e.d.id, 'silverCollar');
    e.s.day = champDays('silverCollar', 1)[0];
    const notes = advanceDay(e.s).notes;
    expect(notes.some((n) => /missed the heat/.test(n))).toBe(true);
    expect(e.d.champ).toBeNull();
  });

  it('a maiden that wins a championship heat is a maiden no more', () => {
    const { s, d } = fresh();
    d.ageMonths = 22;
    expect(enterChampionship(s, d.id, 'puppyCup').ok).toBe(true);
    s.day = champDays('puppyCup', 1)[0];
    settleKennelRace(s, d.id, 1, 28.2);
    expect(gradeOf(d)).toBe('g4');
    expect(d.champ?.round).toBe(1);
  });
});

describe("the Pharaoh's Cup", () => {
  it('is for Grade 1 dogs and title holders, at the Pharaoh\'s Oval in the last week of the season', () => {
    const s = createKennel(31);
    s.credits = 10000;
    const d = s.dogs[0];
    d.raceGrade = 'g3';
    const st = () => championships(s, d).find((x) => x.c.id === 'pharaohsCup')!;
    expect(st().ok).toBe(false);
    expect(st().reason).toMatch(/Grade 1 dogs and title holders/);
    d.titles = ['silverCollar@S1'];
    expect(st().ok).toBe(true);
    d.titles = [];
    d.raceGrade = 'g1';
    expect(enterChampionship(s, d.id, 'pharaohsCup').ok).toBe(true);
    s.day = champDays('pharaohsCup', 1)[0];
    const f = kennelField(1, s, d.id, false)!;
    expect(f.setup.trackId).toBe('pharaohsOval');
    expect(f.race.label).toMatch(/Pharaoh's Cup · Heat/);
  });
});
