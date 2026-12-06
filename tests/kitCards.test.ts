import { describe, expect, it } from 'vitest';
import { applyAction, type ActionCtx } from '../src/game/actions';
import { createStarterKennel, endDay, recordRace, type KennelState } from '../src/game/kennel';
import { BEDS, KIT_ITEMS, bedOf, nightly } from '../src/game/kit';
import { album, cardsOf, retiredTier } from '../src/game/cards';

const owner = { name: 'Kit Tester', nation: 'GB', colours: ['#112233', '#ddeeff'] as [string, string], crest: 'paw' };
const ctx: ActionCtx = { now: Date.UTC(2026, 11, 5, 18), channelSeed: () => null };
function kennel(): KennelState {
  const s = createStarterKennel(77);
  applyAction(s, { t: 'starter', dogId: s.starterOffer![0].id, owner, kennelName: 'Kit Kennels' }, ctx);
  s.dogs[0].ageMonths = 24;
  s.credits = 10_000;
  return s;
}

describe('beds and kit', () => {
  it('every dog starts on straw; a bed costs guineas and replaces the old one', () => {
    const s = kennel();
    const d = s.dogs[0];
    expect(bedOf(d).id).toBe('straw');
    const memory = BEDS.find((b) => b.id === 'memory')!;
    const r = applyAction(s, { t: 'buyKit', dogId: d.id, item: 'memory' }, ctx) as { ok: boolean };
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(10_000 - memory.price);
    expect(bedOf(s.dogs[0]).id).toBe('memory');
    expect((applyAction(s, { t: 'buyKit', dogId: d.id, item: 'memory' }, ctx) as { ok: boolean }).ok).toBe(false); // already has it
    expect((applyAction(s, { t: 'buyKit', dogId: d.id, item: 'goldThrone' }, ctx) as { ok: boolean }).ok).toBe(false);
    s.credits = 5;
    expect((applyAction(s, { t: 'buyKit', dogId: d.id, item: 'daybed' }, ctx) as { ok: boolean }).ok).toBe(false);
  });

  it('a good bed means a quicker recovery overnight; a warm-up coat means races take less out of a dog', () => {
    const a = kennel(), b = kennel();
    applyAction(b, { t: 'buyKit', dogId: b.dogs[0].id, item: 'daybed' }, ctx);
    applyAction(b, { t: 'buyKit', dogId: b.dogs[0].id, item: 'warmCoat' }, ctx);
    for (const s of [a, b]) { s.dogs[0].fatigue = 80; s.dogs[0].mood = 50; }
    endDay(a); endDay(b);
    expect(b.dogs[0].fatigue).toBeLessThan(a.dogs[0].fatigue);
    expect(b.dogs[0].mood).toBeGreaterThan(a.dogs[0].mood);
    for (const s of [a, b]) s.dogs[0].fatigue = 10;
    recordRace(a, a.dogs[0].id, 4, 30); recordRace(b, b.dogs[0].id, 4, 30);
    expect(b.dogs[0].fatigue).toBeLessThan(a.dogs[0].fatigue);
  });

  it('comfort never buys speed: kit has no effect on racing stats', () => {
    for (const it of KIT_ITEMS) expect(Object.keys(it.effect).every((k) => ['mood', 'bond', 'raceFatigue', 'trainFatigue'].includes(k))).toBe(true);
    const s = kennel();
    const before = JSON.stringify(s.dogs[0].stats);
    for (const it of KIT_ITEMS) applyAction(s, { t: 'buyKit', dogId: s.dogs[0].id, item: it.id }, ctx);
    expect(JSON.stringify(s.dogs[0].stats)).toBe(before);
    expect(nightly(s.dogs[0]).bond).toBeGreaterThan(0);
  });
});

describe('career cards', () => {
  it('a first win strikes a card, once; online firsts and retirement strike their own', () => {
    const s = kennel();
    const d = s.dogs[0];
    for (const k of Object.keys(d.stats) as (keyof typeof d.stats)[]) d.stats[k] = 99; // a ringer, to win quickly
    for (let i = 0; i < 40 && !d.record.wins; i++) {
      d.fatigue = 0; d.condition = 100;
      applyAction(s, { t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: true, inputs: [] }, ctx);
    }
    expect(d.record.wins).toBeGreaterThan(0);
    expect(cardsOf(s, d.id).filter((c) => c.kind === 'firstWin').length).toBe(1);
    const room = '00000000-0000-4000-8000-0000000000aa';
    applyAction(s, { t: 'onlineRace', dogId: d.id, roomId: room }, { ...ctx, online: () => ({ dogId: d.id, position: 1, time: 29 }) });
    expect(cardsOf(s, d.id).some((c) => c.kind === 'onlineWin')).toBe(true);
    applyAction(s, { t: 'retire', dogId: d.id, route: 'retired' }, ctx);
    const ret = cardsOf(s, d.id).find((c) => c.kind === 'retired')!;
    expect(ret.tier).toBe(retiredTier(d));
    // A retired companion can still be rehomed (and that strikes no second retirement card).
    applyAction(s, { t: 'retire', dogId: d.id, route: 'rehomed' }, ctx);
    expect(cardsOf(s, d.id).filter((c) => c.kind === 'retired').length).toBe(1);
    expect(album(s)[0].dogId).toBe(d.id);
  });
});

describe('one race a day', () => {
  it('a dog that has raced today waits for tomorrow (online races do not count)', () => {
    const s = kennel();
    const d = s.dogs[0];
    applyAction(s, { t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: true, inputs: [] }, ctx);
    d.fatigue = 0; d.condition = 100;
    expect(() => applyAction(s, { t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: true, inputs: [] }, ctx)).toThrow(/back tomorrow|can't race/);
    applyAction(s, { t: 'endDay' }, ctx);
    d.fatigue = 0; d.condition = 100;
    expect(() => applyAction(s, { t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: true, inputs: [] }, ctx)).not.toThrow();
  });
});
