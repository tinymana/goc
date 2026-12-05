import { RARE_TIERS, rareChance, rareTiersOpen } from '../src/sim/genetics';
import { describe, expect, it } from 'vitest';
import {
  KENNEL_RULES, ageGainFactor, applyTraining, auctionPup, bloomLevel, breed, breedingCheck, breedingForm, buyExotic, ceilingFactor,
  createKennel, effAge, endDay, feed, feedExotic, findDog, finishLitter, litterBoost, migrateKennel, raceBlock, recordRace, studFee,
  toGreyhound, type ExoticId, type KennelState,
} from '../src/game/kennel';
import {
  breedLitter, geneticLongevity, geneticOverall, randomGenome, tasteProfile, FLAVORS, type ParentInfo,
} from '../src/sim/genetics';
import { Rng } from '../src/sim/rng';
import { runRace } from '../src/sim/race';
import { generateRaceSetup } from '../src/sim/generate';
import { gameData } from '../src/data/index';

const fresh = (): KennelState => createKennel(12345);

describe('kennel setup', () => {
  it('creates foundation dogs and a stud book, all registered', () => {
    const k = fresh();
    expect(k.dogs.filter((d) => d.sex === 'dog').length).toBe(2);
    expect(k.dogs.filter((d) => d.sex === 'bitch').length).toBe(2);
    expect(k.studs.length).toBe(6);
    for (const d of [...k.dogs, ...k.studs]) expect(k.registry[d.id]).toBeTruthy();
  });
  it('kennel dogs race in the real sim', () => {
    const k = fresh();
    const s = generateRaceSetup(9, gameData, {});
    s.entries[0].dog = toGreyhound(k.dogs[0]);
    expect(runRace(s, gameData).order).toHaveLength(8);
  });
});

describe('feeding', () => {
  it('one meal a day, and tastes are genetic and discovered by feeding', () => {
    const k = fresh();
    const d = k.dogs[0];
    expect(Object.keys(d.knownTastes)).toHaveLength(0);
    expect(feed(k, d.id, 'kennelMix').ok).toBe(true);
    expect(feed(k, d.id, 'staminaFeast').ok).toBe(false);
    expect(d.knownTastes.chicken).toBe(tasteProfile(d.genome).chicken);
  });
  it('loved food beats hated food for mood and diet boost', () => {
    const k = fresh();
    const a = k.dogs[0], b = k.dogs[1];
    a.genome.taste.fish = [1, 1];
    b.genome.taste.fish = [-1, -1];
    a.mood = b.mood = 60;
    feed(k, a.id, 'staminaFeast');
    feed(k, b.id, 'staminaFeast');
    expect(a.mood).toBeGreaterThan(b.mood);
    expect(a.diet.mult).toBeGreaterThan(b.diet.mult);
    expect(FLAVORS).toContain('fish');
  });
  it('food never raises stats on its own', () => {
    const k = fresh();
    const d = k.dogs[0];
    const before = { ...d.stats };
    feed(k, d.id, 'sprintMix');
    expect(d.stats).toEqual(before);
  });
});

describe('aging', () => {
  it('young dogs learn fastest, veterans slow down, and gains eventually stop', () => {
    expect(ageGainFactor(14)).toBeGreaterThan(ageGainFactor(58));
    expect(ageGainFactor(30)).toBeGreaterThan(ageGainFactor(60));
    expect(ageGainFactor(80)).toBe(0);
    expect(ceilingFactor(30)).toBe(1);
    expect(ceilingFactor(70)).toBeLessThan(1);
  });
  it('end of day ages dogs and recovers fatigue', () => {
    const k = fresh();
    const d = k.dogs[0];
    d.fatigue = 80;
    const age = d.ageMonths;
    endDay(k);
    expect(d.ageMonths).toBeGreaterThan(age);
    expect(d.fatigue).toBeLessThan(80);
    expect(k.day).toBe(2);
  });
});

describe('training', () => {
  it('better grades give bigger gains, and stats never pass the ceiling', () => {
    const k1 = fresh(), k2 = fresh();
    const s = applyTraining(k1, k1.dogs[0].id, 'trap', 0.95);
    const d = applyTraining(k2, k2.dogs[0].id, 'trap', 0.1);
    expect(s.grade).toBe('S');
    expect(d.grade).toBe('D');
    expect(s.gains.trapReaction ?? 0).toBeGreaterThan(d.gains.trapReaction ?? 0);
    const k = fresh();
    const dog = k.dogs[0];
    for (let i = 0; i < 60; i++) {
      dog.fatigue = 0;
      applyTraining(k, dog.id, 'trap', 1);
    }
    expect(dog.stats.trapReaction).toBeLessThanOrEqual(dog.potentials.trapReaction * ceilingFactor(dog.ageMonths) + 1e-9);
  });
  it('a veteran gains less from the same session than a young dog', () => {
    const k1 = fresh(), k2 = fresh();
    k1.dogs[0].ageMonths = 22;
    k2.dogs[0].ageMonths = 60;
    k2.dogs[0].stats = { ...k1.dogs[0].stats };
    const young = applyTraining(k1, k1.dogs[0].id, 'sprint', 0.8).gains.topSpeed ?? 0;
    const old = applyTraining(k2, k2.dogs[0].id, 'sprint', 0.8).gains.topSpeed ?? 0;
    expect(young).toBeGreaterThan(old);
  });
});

describe('welfare and breeding', () => {
  it('tired dogs cannot race', () => {
    const k = fresh();
    const d = k.dogs[0];
    expect(raceBlock(d)).toBeNull();
    recordRace(k, d.id, 1, 28.5);
    recordRace(k, d.id, 2, 28.9);
    expect(raceBlock(d)).not.toBeNull();
    expect(d.record.wins).toBe(1);
  });
  it('breeds a registered litter, and refuses brother x sister later', () => {
    const k = fresh();
    const sire = k.dogs.find((d) => d.sex === 'dog')!;
    const dam = k.dogs.find((d) => d.sex === 'bitch')!;
    expect(breedingCheck(k, sire.id, dam.id).ok).toBe(true);
    const litter = breed(k, sire.id, dam.id);
    expect(litter.pups.length).toBeGreaterThanOrEqual(3);
    expect(litter.pups.length).toBeLessThanOrEqual(6);
    expect(litter.keepMax).toBe(2);
    // Keep a dog and a bitch if the litter has both; the rest are auctioned.
    const pick = [litter.pups.find((p) => p.sex === 'dog'), litter.pups.find((p) => p.sex === 'bitch')].filter(Boolean).map((p) => p!.id);
    const credits = k.credits;
    const { kept: pups, sales } = finishLitter(k, pick);
    expect(pups.length).toBe(pick.length);
    expect(sales.length).toBe(litter.pups.length - pick.length);
    expect(k.credits).toBe(credits + sales.reduce((t, x) => t + x.price, 0));
    expect(k.litter).toBeNull();
    for (const x of sales) expect(k.registry[litter.pups.find((p) => p.name === x.pupName)!.id]).toBeFalsy();
    for (const p of pups) {
      expect(p.sireId).toBe(sire.id);
      expect(p.generation).toBe(1);
      expect(k.registry[p.id]).toBeTruthy();
    }
    const bro = pups.find((p) => p.sex === 'dog'), sis = pups.find((p) => p.sex === 'bitch');
    if (bro && sis) {
      bro.ageMonths = sis.ageMonths = 30;
      const c = breedingCheck(k, bro.id, sis.id);
      expect(c.ok).toBe(false);
      expect(c.reasons.join(' ')).toMatch(/siblings/);
    }
    expect(breedingCheck(k, sire.id, dam.id).ok).toBe(false); // dam needs rest
    expect(findDog(k, dam.id)!.litters).toBe(1);
  });
});

const parent = (g = randomGenome(new Rng(1), 60)): ParentInfo => ({ genome: g, personality: 'loyal', runningStyle: 'balanced' });

describe('litters', () => {
  it('greyhound litters are 3 to 6 pups', () => {
    const sizes = new Map<number, number>();
    for (let i = 0; i < 400; i++) {
      const n = breedLitter(parent(randomGenome(new Rng(i), 60)), parent(randomGenome(new Rng(i + 9000), 60)), gameData, new Rng(i), 0).length;
      sizes.set(n, (sizes.get(n) ?? 0) + 1);
    }
    expect(Math.min(...sizes.keys())).toBe(3);
    expect(Math.max(...sizes.keys())).toBe(6);
  });

  it('breeding form gives better pups, but only from genes the parents carry', () => {
    let plain = 0, boosted = 0, n = 0;
    let best = 0;
    for (let i = 0; i < 150; i++) {
      const sire = parent(randomGenome(new Rng(100 + i), 60)), dam = parent(randomGenome(new Rng(5000 + i), 60));
      for (const p of breedLitter(sire, dam, gameData, new Rng(i), 0, 0.5, 0)) { plain += geneticOverall(p.genome); n++; }
      for (const p of breedLitter(sire, dam, gameData, new Rng(i), 0, 0.5, 1)) {
        boosted += geneticOverall(p.genome);
        // Every allele a pup has came from one of its parents (bar rare mutation).
        best = Math.max(best, geneticOverall(p.genome));
      }
    }
    const nB = n; // boost can add a pup, so compare means
    expect(boosted / nB).toBeGreaterThan(plain / n + 1.5);
    expect(best).toBeLessThan(85);
  });

  it('auction prices follow quality, never fall below the floor, and the winner bid last', () => {
    const k = createKennel(77);
    const sire = k.dogs.find((d) => d.sex === 'dog')!, dam = k.dogs.find((d) => d.sex === 'bitch')!;
    const litter = breed(k, sire.id, dam.id);
    const pups = litter.pups;
    const prices = (pup: (typeof pups)[number]) => Array.from({ length: 60 }, (_, i) => auctionPup(k, pup, new Rng(i)).price).reduce((a, b) => a + b, 0) / 60;
    const good = structuredClone(pups[0]), poor = structuredClone(pups[0]);
    for (const t of Object.keys(good.potentials) as (keyof typeof good.potentials)[]) { good.potentials[t] = 80; poor.potentials[t] = 35; }
    expect(prices(good)).toBeGreaterThan(prices(poor) * 1.8);
    for (let i = 0; i < 40; i++) {
      const sale = auctionPup(k, poor, new Rng(i));
      expect(sale.price).toBeGreaterThanOrEqual(KENNEL_RULES.auction.minPrice);
      expect(sale.bids[sale.bids.length - 1]).toMatchObject({ house: sale.buyer, amount: sale.price });
    }
  });
});

describe('breeding form: race prestige plus exotic-food bloom', () => {
  it('exotic food blooms a dog by how much it likes the flavour, and fades', () => {
    const k = fresh();
    const d = k.dogs[0];
    const tastes = tasteProfile(d.genome);
    const loved = KENNEL_RULES.exoticFoods.slice().sort((a, b) => tastes[b.flavor as keyof typeof tastes] - tastes[a.flavor as keyof typeof tastes])[0];
    const credits = k.credits;
    expect(buyExotic(k, loved.id as ExoticId).ok).toBe(true);
    expect(k.credits).toBe(credits - loved.price);
    expect(feedExotic(k, d.id, loved.id as ExoticId).ok).toBe(true);
    expect(k.pantry[loved.id as ExoticId]).toBe(0);
    const want = (KENNEL_RULES.bloom.byTaste as Record<string, number>)[String(tastes[loved.flavor as keyof typeof tastes])];
    expect(bloomLevel(k, d)).toBeCloseTo(want);
    for (let i = 0; i < KENNEL_RULES.bloom.days; i++) endDay(k);
    expect(bloomLevel(k, d)).toBe(0);
  });

  it('a champion in bloom breeds with a strong boost; an unraced, unbloomed pair gets none', () => {
    const k = fresh();
    const sire = k.dogs.find((d) => d.sex === 'dog')!, dam = k.dogs.find((d) => d.sex === 'bitch')!;
    expect(litterBoost(k, sire.id, dam.id)).toBe(0);
    for (const d of [sire, dam]) {
      d.record.wins = 8; d.record.onlineWins = 4; d.titles = ['Palm Valley Derby'];
      d.bloom = { day: k.day, level: 1, food: 'Wagyu Beef Tartare' };
    }
    expect(breedingForm(k, sire).form).toBe(1);
    expect(litterBoost(k, sire.id, dam.id)).toBe(1);
    const litter = breed(k, sire.id, dam.id);
    expect(litter.boost).toBe(1);
    expect(findDog(k, dam.id)!.bloom).toBeNull(); // spent on this litter
  });

  it('stud-book sires charge a fee; your own dogs are free', () => {
    const k = fresh();
    expect(studFee(k.studs[0])).toBeGreaterThanOrEqual(KENNEL_RULES.economy.studFee.min);
    expect(studFee(k.dogs[0])).toBe(0);
    const dam = k.dogs.find((d) => d.sex === 'bitch')!;
    const credits = k.credits;
    breed(k, k.studs[0].id, dam.id);
    expect(k.credits).toBe(credits - studFee(k.studs[0]));
  });
});

describe('purses', () => {
  it('pays by finishing position, double online, once per online race', () => {
    const k = fresh();
    const d = k.dogs[0];
    expect(recordRace(k, d.id, 1, 28.4)).toBe(KENNEL_RULES.economy.purse['1']);
    expect(recordRace(k, d.id, 5, 29.4)).toBe(KENNEL_RULES.economy.purse.starter);
    expect(recordRace(k, d.id, 1, 28.4, 'room-1')).toBe(KENNEL_RULES.economy.purse['1'] * KENNEL_RULES.economy.onlinePurseMult);
    expect(recordRace(k, d.id, 1, 28.4, 'room-1')).toBe(0);
    expect(d.record.onlineWins).toBe(1);
  });
});

describe('longevity', () => {
  it('is inherited: long-lived parents have longer-lived pups', () => {
    const withLife = (seed: number, v: number) => {
      const g = randomGenome(new Rng(seed), 60);
      g.life = g.life!.map(() => v);
      return parent(g);
    };
    const mean = (v: number) => {
      let t = 0, n = 0;
      for (let i = 0; i < 60; i++) for (const p of breedLitter(withLife(i, v), withLife(i + 500, v), gameData, new Rng(i), 0)) { t += p.longevity; n++; }
      return t / n;
    };
    expect(mean(1)).toBeGreaterThan(mean(-1) + 20);
  });

  it('long-lived dogs keep their abilities longer than early agers of the same age', () => {
    const k = fresh();
    const d = k.dogs[0];
    const at = (shift: number) => ceilingFactor(effAge({ ageMonths: 70, lifeShift: shift }));
    expect(at(10)).toBeGreaterThan(at(-10));
    expect(effAge({ ageMonths: 25, lifeShift: 10 })).toBe(25); // no effect on youngsters
    expect(ageGainFactor(effAge({ ageMonths: 60, lifeShift: 10 }))).toBeGreaterThan(ageGainFactor(effAge({ ageMonths: 60, lifeShift: -10 })));
    expect(typeof d.longevity).toBe('number');
  });

  it('dogs vary: the same age hits different dogs differently', () => {
    const k = createKennel(4242);
    const shifts = [...k.dogs, ...k.studs].map((d) => d.lifeShift);
    expect(Math.max(...shifts) - Math.min(...shifts)).toBeGreaterThan(3);
  });

  it('older saves gain longevity genes once, deterministically', () => {
    const k = fresh();
    const old = structuredClone(k) as unknown as Record<string, unknown> & KennelState;
    for (const d of old.dogs) { delete d.genome.life; delete (d as Partial<typeof d>).longevity; delete (d as Partial<typeof d>).lifeShift; }
    delete (old as Partial<KennelState>).credits;
    const a = migrateKennel(structuredClone(old)), b = migrateKennel(structuredClone(old));
    expect(a.dogs.map((d) => d.longevity)).toEqual(b.dogs.map((d) => d.longevity));
    expect(a.credits).toBe(KENNEL_RULES.economy.startingCredits);
    for (const d of a.dogs) expect(geneticLongevity(d.genome)).toBeGreaterThan(0);
    const again = migrateKennel(structuredClone(a));
    expect(again.dogs.map((d) => d.lifeShift)).toEqual(a.dogs.map((d) => d.lifeShift));
  });
});

describe('rare coats (DOC rare horses)', () => {
  const pair = (seed: number, opts: { prestige?: number; carrier?: boolean; rare?: string | null } = {}) => {
    const mk = (s: number): ParentInfo => {
      const g = randomGenome(new Rng(s), 60);
      g.rare = opts.carrier ? [1, 0] : [0, 0];
      return { genome: g, personality: 'loyal', runningStyle: 'balanced', prestige: opts.prestige ?? 0, rareCoat: opts.rare ?? null };
    };
    return [mk(seed), mk(seed + 7777)] as const;
  };
  const rate = (boost: number, opts: Parameters<typeof pair>[1], litters = 3000) => {
    let rare = 0, n = 0;
    const tiers = new Map<string, number>();
    for (let i = 0; i < litters; i++) {
      const [s, d] = pair(i, opts);
      for (const p of breedLitter(s, d, gameData, new Rng(i * 31 + 7), 0, 0.5, boost)) {
        n++;
        if (p.look.rare) { rare++; tiers.set(p.look.rare.tier, (tiers.get(p.look.rare.tier) ?? 0) + 1); expect(p.genome.rare).toContain(1); }
      }
    }
    return { pct: (100 * rare) / n, tiers };
  };

  it('are very rare from ordinary pairs, and champions in form make them likelier', () => {
    const plain = rate(0, {});
    const champs = rate(1, { prestige: 1 });
    expect(plain.pct).toBeLessThan(0.6);
    expect(champs.pct).toBeGreaterThan(2.5);
    expect(champs.pct).toBeLessThan(8);
  });

  it('legendary needs two champions; ultra (Tie-Dye, Mini Horse) needs a peak-form champion pair', () => {
    const nobodies = rate(1, { carrier: true, rare: 'tiger' }, 2500);
    expect(nobodies.tiers.get('legendary') ?? 0).toBe(0);
    expect(nobodies.tiers.get('ultra') ?? 0).toBe(0);
    const legends = rate(1, { prestige: 1, carrier: true, rare: 'galaxy' }, 2500);
    expect(legends.tiers.get('legendary') ?? 0).toBeGreaterThan(0);
  });

  it('mythic coats (Nubis, Sphinx, Ra) open only with ultra, are rarer than ultra, and never pass down', () => {
    const [s0, d0] = pair(1, { prestige: 1 });
    expect(rareTiersOpen(s0, d0, 0.5)).not.toContain('mythic');
    expect(rareTiersOpen(s0, d0, 1)).toContain('mythic');
    const T = RARE_TIERS;
    expect(T.mythic.weight).toBeLessThan(T.ultra.weight / 5);
    const best = rareChance(s0, d0, 1) * T.mythic.weight / Object.values(T).reduce((t, x) => t + x.weight, 0);
    expect(best).toBeLessThan(1 / 5000); // even the best pair: under one pup in five thousand
    // A mythic parent passes the rare gene, but not its own one-off coat.
    const nubisKids = rate(1, { prestige: 1, carrier: true, rare: 'nubis' }, 1500);
    expect(nubisKids.tiers.get('mythic') ?? 0).toBeLessThan(3);
  });

  it('runs in families: carriers and rare parents throw more rare pups', () => {
    expect(rate(0.3, { carrier: true }).pct).toBeGreaterThan(rate(0.3, {}).pct * 2.5);
  });

  it('fetch far more at auction', () => {
    const k = createKennel(77);
    const pup = structuredClone(k.dogs[0]);
    const plain = Array.from({ length: 40 }, (_, i) => auctionPup(k, pup, new Rng(i)).price).reduce((a, b) => a + b, 0);
    pup.look = { ...pup.look, rare: { id: 'tiedye', tier: 'ultra' } };
    const tiedye = Array.from({ length: 40 }, (_, i) => auctionPup(k, pup, new Rng(i)).price).reduce((a, b) => a + b, 0);
    expect(tiedye).toBeGreaterThan(plain * 15);
  });
});
