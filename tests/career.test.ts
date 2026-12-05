import { describe, expect, it } from 'vitest';
import K from '../src/data/kennel.json';
import { chooseStarter, createKennel, createStarterKennel, needsSetup } from '../src/game/kennel';
import { absWeek, advanceDay, buyDog, ensureMarket, marketPrice } from '../src/game/career';
import { entryFee, kennelField, settleKennelRace, trackDistances } from '../src/game/racing';
import gameData from '../src/data';

const owner = { name: 'Sam', nation: 'GB', colours: ['#e53935', '#151515'] as [string, string], crest: 'star' };

describe('a new owner', () => {
  it('starts with no dogs, a random litter to pick from, the stud book and starting credits', () => {
    const s = createStarterKennel(7);
    expect(needsSetup(s)).toBe(true);
    expect(s.dogs).toHaveLength(0);
    expect(s.studs).toHaveLength(K.studBook.count);
    expect(s.credits).toBe(K.starters.credits);
    const pups = s.starterOffer!;
    expect(pups.length).toBeGreaterThanOrEqual(3);
    expect(pups.length).toBeLessThanOrEqual(7);
    // Litter-mates: same parents (a stud-book sire, a breeder's bitch in the registry), same age, different names.
    expect(new Set(pups.map((d) => d.sireId)).size).toBe(1);
    expect(new Set(pups.map((d) => d.damId)).size).toBe(1);
    expect(s.studs.map((d) => d.id)).toContain(pups[0].sireId);
    expect(s.registry[pups[0].damId!].sex).toBe('bitch');
    expect(new Set(pups.map((d) => d.ageMonths))).toEqual(new Set([K.starters.litterAgeMonths]));
    expect(new Set(pups.map((d) => d.name)).size).toBe(pups.length);
    expect(createStarterKennel(7).starterOffer!.map((d) => d.name)).toEqual(pups.map((d) => d.name));
    expect(createStarterKennel(8).starterOffer!.map((d) => d.name)).not.toEqual(pups.map((d) => d.name));
  });

  it('keeps the chosen starter and sets up the owner', () => {
    const s = createStarterKennel(8);
    const pick = s.starterOffer![1];
    const d = chooseStarter(s, pick.id, owner, '  Moonrise Kennels ')!;
    expect(d.id).toBe(pick.id);
    expect(s.dogs.map((x) => x.id)).toEqual([pick.id]);
    expect(s.name).toBe('Moonrise Kennels');
    expect(s.owner).toEqual(owner);
    expect(needsSetup(s)).toBe(false);
    expect(s.starterOffer).toBeNull();
    expect(s.registry[pick.id]).toBeTruthy();
  });
});

describe('the Sales Ring', () => {
  it('has a new catalogue each Monday, priced by potential, the same for the same kennel', () => {
    const s = createKennel(5);
    const lots = ensureMarket(s);
    expect(lots).toHaveLength(K.market.lots.reduce((t, l) => t + l.count, 0));
    expect(lots.filter((l) => l.kind === 'brood').every((l) => l.dog.sex === 'bitch')).toBe(true);
    expect(lots.every((l) => l.price % 10 === 0 && l.price >= K.auction.minPrice)).toBe(true);
    expect(ensureMarket(s)).toBe(lots); // same week: same catalogue
    const twin = createKennel(5);
    expect(ensureMarket(twin).map((l) => l.dog.name)).toEqual(lots.map((l) => l.dog.name));
    s.day = 8;
    expect(absWeek(s.day)).toBe(1);
    expect(ensureMarket(s).map((l) => l.id)).not.toEqual(lots.map((l) => l.id));
    // Buying costs more than an auction pays for the same dog.
    expect(marketPrice(60, 1)).toBeGreaterThan(K.auction.basePrice + 15 * K.auction.perPotentialPoint);
  });

  it('buys a dog into the kennel if there is room and money', () => {
    const s = createKennel(6);
    const lot = ensureMarket(s)[0];
    s.credits = lot.price - 1;
    expect(buyDog(s, lot.id).ok).toBe(false);
    s.credits = lot.price + 5;
    const n = s.dogs.length;
    expect(buyDog(s, lot.id).ok).toBe(true);
    expect(s.credits).toBe(5);
    expect(s.dogs).toHaveLength(n + 1);
    expect(s.dogs[n].origin).toBe('bought');
    expect(buyDog(s, lot.id).ok).toBe(false); // sold
    while (s.dogs.filter((d) => d.status === 'active').length < K.capacity) s.dogs.push({ ...s.dogs[0], id: `x${s.dogs.length}` });
    s.credits = 1e6;
    expect(buyDog(s, ensureMarket(s)[1].id).message).toMatch(/full/);
  });
});

describe('the calendar and money', () => {
  it('rolls the season over with a review of the season just finished', () => {
    const s = createKennel(9);
    const d = s.dogs[0];
    d.raceGrade = 'g4';
    s.day = 34;
    settleKennelRace(s, d.id, 1, 28);
    expect(s.seasonStats).toMatchObject({ season: 1, starts: 1, wins: 1 });
    advanceDay(s); // 35
    const r = advanceDay(s); // 36: season 2
    expect(r.newSeason).toBe(true);
    expect(r.notes[0]).toMatch(/Season 2/);
    expect(s.lastSeason).toMatchObject({ season: 1, wins: 1, seen: false });
    expect(s.seasonStats).toMatchObject({ season: 2, starts: 0 });
  });

  it('charges graded entry fees (maidens run free)', () => {
    const s = createKennel(10);
    const d = s.dogs[0];
    const c0 = s.credits;
    const o = settleKennelRace(s, d.id, 5, 29)!; // maiden
    expect(s.credits).toBe(c0 + o.purse);
    d.raceGrade = 'g3';
    const c1 = s.credits;
    const o2 = settleKennelRace(s, d.id, 5, 29)!;
    expect(o2.race.fee).toBe(entryFee('g3'));
    expect(s.credits).toBe(c1 + o2.purse - entryFee('g3'));
  });

  it('runs graded races at the raceway and distance you choose', () => {
    const s = createKennel(11);
    const f = kennelField(1, s, s.dogs[0].id, false, { trackId: 'neonSands', distance: 600 })!;
    expect(f.setup.trackId).toBe('neonSands');
    expect(f.setup.distance).toBe(600);
    expect(f.setup.surface).toBe(gameData.tracks.neonSands.surface);
    // A distance the track doesn't run falls back to its standard trip.
    const g = kennelField(1, s, s.dogs[0].id, false, { trackId: 'crownPark', distance: 480 })!;
    expect(g.setup.distance).toBe(trackDistances('crownPark')[1]);
  });
});

describe('raceways', () => {
  it('every distance starts on a straight, a fair run from the first bend, and has a track record', async () => {
    const { buildTrack, startPosition, segmentAt } = await import('../src/sim/track');
    for (const [id, t] of Object.entries(gameData.tracks)) {
      const g = buildTrack(t);
      expect(t.distances, id).toHaveLength(4);
      expect([...t.distances].sort((a, b) => a - b), id).toEqual(t.distances);
      for (const d of t.distances) {
        const seg = segmentAt(g, startPosition(g, d));
        expect(seg.kind, `${id} ${d}`).toBe('straight');
        expect(seg.remaining, `${id} ${d}`).toBeGreaterThan(60);
        expect(seg.remaining, `${id} ${d}`).toBeLessThan(80);
        expect(t.record[String(d)], `${id} ${d} record`).toBeGreaterThan(10);
      }
    }
  });
});
