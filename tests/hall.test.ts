import { describe, expect, it } from 'vitest';
import H from '../src/data/hall.json';
import { createKennel, migrateKennel, retire } from '../src/game/kennel';
import { fame, hallWorthy, inductees, kennelRecords, legendsInWaiting, trophyCabinet } from '../src/game/hall';

function kennelWithStar() {
  const s = createKennel(11);
  const [star, plain] = s.dogs;
  star.record = { ...star.record, starts: 30, wins: 12, seconds: 4, thirds: 2 };
  star.titles = ['derby@S2', 'silverCollar@S1'];
  plain.record = { ...plain.record, starts: 8, wins: 1, seconds: 1, thirds: 0 };
  plain.titles = [];
  return { s, star, plain };
}

describe('the Hall of Fame', () => {
  it('scores fame from wins, places and titles, with extra for the Pharaoh\'s Cup', () => {
    const { star, plain } = kennelWithStar();
    expect(fame(star)).toBe(12 * H.fame.win + 6 * H.fame.place + 2 * H.fame.title + (star.record.onlineWins ?? 0) * H.fame.online);
    expect(hallWorthy(star)).toBe(true);
    expect(hallWorthy(plain)).toBe(false);
    plain.titles = ['pharaohsCup@S3'];
    expect(hallWorthy(plain)).toBe(true); // a Pharaoh's Cup winner always goes in
  });

  it('inducts a great dog when it retires or is rehomed, and nobody else', () => {
    const { s, star, plain } = kennelWithStar();
    expect(legendsInWaiting(s).map((d) => d.id)).toContain(star.id);
    expect(retire(s, plain.id, 'retired')).toBe(false);
    expect(plain.hallOfFame).toBeFalsy();
    expect(retire(s, star.id, 'rehomed')).toBe(true);
    expect(star.hallOfFame).toEqual({ day: s.day, season: 1 });
    expect(inductees(s).map((d) => d.id)).toEqual([star.id]);
    expect(legendsInWaiting(s).map((d) => d.id)).not.toContain(star.id);
  });

  it('inducts legends who retired before the Hall existed when the save loads', () => {
    const { s, star } = kennelWithStar();
    star.status = 'retired';
    delete star.hallOfFame;
    migrateKennel(s);
    expect(star.hallOfFame).toBeTruthy();
  });

  it('fills the trophy room and the record book', () => {
    const { s, star } = kennelWithStar();
    const cab = trophyCabinet(s);
    expect(cab.find((c) => c.champ.id === 'derby')!.wins).toEqual([{ dogId: star.id, dogName: star.name, season: 2 }]);
    expect(cab.find((c) => c.champ.id === 'pharaohsCup')!.wins).toHaveLength(0);
    const { records, totals } = kennelRecords(s);
    expect(records.find((r) => r.label === 'Most wins')).toMatchObject({ dog: star.name, value: '12' });
    expect(totals.find((t) => t.label === 'Titles')!.value).toBe('2');
  });
});
