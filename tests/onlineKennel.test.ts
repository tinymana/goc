import { describe, expect, it } from 'vitest';
import { applyAction, applyActions, kennelHash, type ActionCtx, type KennelAction } from '../src/game/actions';
import { findDog, migrateKennel, type KennelState } from '../src/game/kennel';
import { kennelRaceSetup, kennelRaceSeeds } from '../src/game/kennelRace';
import { slotSetup, slotTimes } from '../src/game/channel';
import { channelSeedFor, entryFromKennel, newOnlineKennel, syncKennel, type StoredKennel } from '../src/server/kennelServer';

const owner = { name: 'Test Owner', nation: 'GB', colours: ['#112233', '#ddeeff'] as [string, string], crest: 'paw' };
const ctx = (over: Partial<ActionCtx> = {}): ActionCtx => ({ now: Date.UTC(2026, 11, 5, 18), channelSeed: () => null, ...over });

/** Like a database that reorders keys (jsonb): same values, different key order. */
function shuffled<T>(v: T): T {
  if (Array.isArray(v)) return v.map(shuffled) as T;
  if (v && typeof v === 'object') {
    const keys = Object.keys(v as object).reverse();
    return Object.fromEntries(keys.map((k) => [k, shuffled((v as Record<string, unknown>)[k])])) as T;
  }
  return v;
}

/** A few weeks of an ordinary career, as actions. */
function career(s: KennelState): KennelAction[] {
  const out: KennelAction[] = [];
  const run = (a: KennelAction) => {
    try {
      applyAction(s, a, ctx());
      out.push(a);
    } catch {
      /* a choice the rules refuse (a tired dog, say): an owner wouldn't send it */
    }
  };
  run({ t: 'starter', dogId: s.starterOffer![0].id, owner, kennelName: 'Test Kennels' });
  for (let day = 0; day < 20; day++) {
    for (const d of s.dogs.filter((x) => x.status === 'active')) {
      run({ t: 'feed', dogId: d.id, food: 'sprintMix' });
      run({ t: 'water', dogId: d.id });
      run({ t: 'pet', dogId: d.id });
      if (day % 2 === 0) run({ t: 'train', dogId: d.id, ex: 'sprint', score: 0.8 });
      else run({ t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: false, inputs: [{ tick: 300, trap: kennelRaceSetup(s, d.id, false, { trackId: 'palmValley', distIndex: 1 })?.trap ?? 1, action: 'burst' }] });
    }
    if (day === 3) run({ t: 'market' });
    run({ t: 'endDay' });
  }
  return out;
}

describe('online kennels: the server keeps the real copy', () => {
  it('the phone and the server end with the same kennel from the same actions, whatever the key order', () => {
    const stored = newOnlineKennel(4242);
    const phone = migrateKennel(structuredClone(stored.state));
    const actions = career(phone);
    expect(actions.length).toBeGreaterThan(60);
    expect(phone.dogs[0].record.starts).toBeGreaterThan(3);
    // The server reads its copy back from a database that reorders keys.
    const { store, res } = syncKennel({ ...stored, state: shuffled(stored.state) }, { base: 1, batch: 'batch-0001', actions, hash: kennelHash(phone) }, ctx());
    expect(res.error ?? null).toBeNull();
    expect(res.applied).toBe(actions.length);
    expect(res.hash).toBe(kennelHash(phone));
    expect(res.state).toBeUndefined(); // they agree: no need to send the kennel back
    expect(store!.version).toBe(2);
  });

  it('a forged kennel gets nowhere: the server never takes a kennel from a phone', () => {
    const stored = newOnlineKennel(7);
    const phone = structuredClone(stored.state);
    applyAction(phone, { t: 'starter', dogId: phone.starterOffer![0].id, owner, kennelName: 'Cheats' }, ctx());
    // The phone edits its own copy (all stats 100, a million credits)...
    const dog = phone.dogs[0];
    for (const k of Object.keys(dog.stats) as (keyof typeof dog.stats)[]) dog.stats[k] = 100;
    phone.credits = 1_000_000;
    // ...but only actions travel, and the fingerprint gives it away: the server sends its kennel back.
    const { store, res } = syncKennel(stored, { base: 1, batch: 'batch-0002', actions: [{ t: 'starter', dogId: dog.id, owner, kennelName: 'Cheats' }], hash: kennelHash(phone) }, ctx());
    expect(res.state).toBeDefined();
    expect(res.state!.credits).not.toBe(1_000_000);
    // And the dog it enters in an online race is the server's.
    findDog(store!.state, dog.id)!.ageMonths = 24;
    const entry = entryFromKennel(store!.state, dog.id);
    expect(typeof entry).toBe('object');
    expect((entry as { attributes: Record<string, number> }).attributes.topSpeed).toBeLessThan(100);
    expect(entryFromKennel(store!.state, 'not-my-dog')).toBe('That dog is not in your online kennel.');
  });

  it('refuses what the rules refuse, and stops there (the kennel stays as it was)', () => {
    const stored = newOnlineKennel(8);
    const dogId = stored.state.starterOffer![1].id;
    const actions: KennelAction[] = [
      { t: 'starter', dogId, owner, kennelName: 'Rules' },
      { t: 'raise', dogId }, // the old prototype shortcut: offline careers only
      { t: 'feed', dogId, food: 'sprintMix' },
    ];
    const { store, res } = syncKennel(stored, { base: 1, batch: 'batch-0003', actions, hash: null }, ctx());
    expect(res.applied).toBe(1);
    expect(res.error).toMatch(/day by day/);
    expect(res.state).toBeDefined();
    expect(findDog(store!.state, dogId)!.fedDay).not.toBe(store!.state.day);
    // Forged names, odds and foods are refused too.
    const s = structuredClone(store!.state);
    expect(() => applyAction(s, { t: 'name', dogId, draw: 0, pick: 99 }, ctx())).toThrow();
    expect(() => applyAction(s, { t: 'feed', dogId, food: 'goldBars' as never }, ctx())).toThrow();
    expect(() => applyAction(s, { t: 'train', dogId: 'nobody', ex: 'sprint', score: 1 }, ctx())).toThrow();
  });

  it('a batch sent twice is applied once; a stale phone gets the kennel instead', () => {
    const stored = newOnlineKennel(9);
    const req = { base: 1, batch: 'batch-0004', actions: [{ t: 'starter', dogId: stored.state.starterOffer![0].id, owner, kennelName: 'Twice' }] as KennelAction[], hash: null };
    const first = syncKennel(stored, req, ctx());
    const again = syncKennel(first.store!, req, ctx());
    expect(again.res.duplicate).toBe(true);
    expect(again.store).toBeNull();
    const stale = syncKennel(first.store!, { ...req, batch: 'batch-0005' }, ctx());
    expect(stale.res.conflict).toBe(true);
    expect(stale.res.state!.dogs.length).toBe(1);
  });

  it('a race can only be run on the kennel’s own seeds (no re-rolling until it goes your way)', () => {
    const s = newOnlineKennel(10).state;
    applyAction(s, { t: 'starter', dogId: s.starterOffer![0].id, owner, kennelName: 'Seeds' }, ctx());
    const d = s.dogs[0];
    d.ageMonths = 24;
    const a = kennelRaceSeeds(s, d.id);
    expect(kennelRaceSeeds(s, d.id)).toEqual(a);
    applyAction(s, { t: 'newRivals' }, ctx());
    expect(kennelRaceSeeds(s, d.id)).not.toEqual(a); // "new rivals" is a real choice: it moves the seeds on
    const before = structuredClone(s);
    const twin = structuredClone(s);
    const r1 = applyAction(s, { t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: true, inputs: [] }, ctx()) as { result: { hash: string } };
    const r2 = applyAction(twin, { t: 'race', dogId: d.id, venue: { trackId: 'palmValley', distIndex: 1 }, simOnly: true, inputs: [] }, ctx()) as { result: { hash: string } };
    expect(r1.result.hash).toBe(r2.result.hash);
    expect(kennelRaceSeeds(s, d.id)).not.toEqual(kennelRaceSeeds(before, d.id)); // each start moves them on
  });

  it('online races pay out from the official result only, once', () => {
    const stored: StoredKennel = newOnlineKennel(11);
    const s = stored.state;
    applyAction(s, { t: 'starter', dogId: s.starterOffer![0].id, owner, kennelName: 'Online' }, ctx());
    const dogId = s.dogs[0].id;
    const roomId = '00000000-0000-4000-8000-000000000001';
    const credits = s.credits;
    expect(() => applyAction(structuredClone(s), { t: 'onlineRace', dogId, roomId }, ctx())).toThrow(); // no result: no purse
    const official = ctx({ online: (id) => (id === roomId ? { dogId, position: 1, time: 29.5 } : null) });
    expect(() => applyAction(structuredClone(s), { t: 'onlineRace', dogId: 'other', roomId }, official)).toThrow();
    const won = applyAction(s, { t: 'onlineRace', dogId, roomId }, official) as number;
    expect(won).toBeGreaterThan(0);
    expect(s.credits).toBe(credits + won);
    expect(applyAction(s, { t: 'onlineRace', dogId, roomId }, official)).toBe(0); // never twice
  });

  it('channel bets settle only on the server’s seed, which nobody knows until betting closes', async () => {
    const slot = 6000;
    const seedA = await channelSeedFor('secret-a', slot);
    expect(await channelSeedFor('secret-a', slot)).toBe(seedA);
    expect(await channelSeedFor('secret-b', slot)).not.toBe(seedA);
    expect(seedA).not.toBe(slotSetup(slot).seed);
    const s = newOnlineKennel(12).state;
    const { start, end } = slotTimes(slot);
    applyActions(s, [{ t: 'bet', slot, kind: 'win', picks: [1], stake: 10 }], ctx({ now: start }));
    expect(s.bets!.length).toBe(1);
    applyAction(s, { t: 'settleBets', slots: [slot] }, ctx({ now: end }));
    expect(s.bets![0].settled).toBeUndefined(); // no seed, no settlement
    applyAction(s, { t: 'settleBets', slots: [slot] }, ctx({ now: end, channelSeed: (n) => (n === slot ? seedA : null) }));
    expect(s.bets![0].settled).toBeDefined();
  });
});
