import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data/index';
import { generateRaceSetup } from '../src/sim/generate';
import { RaceSim, runRace } from '../src/sim/race';
import { Rng } from '../src/sim/rng';
import { buildTrack, PI, progressFactor, startPosition } from '../src/sim/track';
import type { RaceInput } from '../src/sim/types';

const setupFor = (seed: number, playerTrap: number | null = null) =>
  generateRaceSetup(seed, gameData, { playerTrap });

describe('rng', () => {
  it('produces identical sequences from the same seed', () => {
    const a = new Rng(1234), b = new Rng(1234);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('stays in [0, 1)', () => {
    const r = new Rng(9);
    for (let i = 0; i < 10000; i++) {
      const x = r.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('track geometry', () => {
  const g = buildTrack(gameData.tracks.palmValley);
  it('computes lap length from straights and bends', () => {
    expect(g.lap).toBeCloseTo(2 * 85 + 2 * PI * 40, 6);
  });
  it('places the start so the race ends on the finish line', () => {
    const start = startPosition(g, 480);
    expect((start + 480) % g.lap).toBeCloseTo(g.finishS, 6);
  });
  it('penalises running wide on bends only', () => {
    expect(progressFactor(g, 10, 3)).toBe(1); // home straight
    expect(progressFactor(g, 100, 0)).toBe(1); // bend, on the rail
    expect(progressFactor(g, 100, 4)).toBeCloseTo(40 / 44, 9);
  });
});

describe('determinism', () => {
  it('same seed gives an identical race', () => {
    const a = runRace(setupFor(77), gameData);
    const b = runRace(setupFor(77), gameData);
    expect(a.hash).toBe(b.hash);
    expect(a.order.map((r) => r.time)).toEqual(b.order.map((r) => r.time));
  });

  it('different seeds give different races', () => {
    const hashes = new Set([1, 2, 3, 4, 5].map((s) => runRace(setupFor(s), gameData).hash));
    expect(hashes.size).toBe(5);
  });

  it('replaying a recorded input log reproduces the race exactly', () => {
    const setup = setupFor(4242, 3);
    const sim = new RaceSim(setup, gameData);
    const presses: Record<number, 'encourage' | 'settle' | 'burst'> = { 30: 'encourage', 400: 'settle', 900: 'settle', 1500: 'burst', 1520: 'encourage' };
    while (!sim.isComplete()) {
      const a = presses[sim.tick];
      if (a) sim.queueInput(3, a);
      sim.step();
    }
    const live = sim.result();
    const replay = runRace(setup, gameData, live.inputLog);
    expect(replay.hash).toBe(live.hash);
    expect(replay.inputLog).toEqual(live.inputLog);
  });

  it('player inputs actually change the race', () => {
    const setup = setupFor(4242, 3);
    const base = runRace(setup, gameData);
    const inputs: RaceInput[] = [{ tick: 40, trap: 3, action: 'encourage' }, { tick: 600, trap: 3, action: 'settle' }];
    expect(runRace(setup, gameData, inputs).hash).not.toBe(base.hash);
  });

  it('does not depend on frame rate (the sim has no notion of frames)', () => {
    // Stepping in uneven bursts must give the same result as stepping steadily.
    const setup = setupFor(99);
    const steady = runRace(setup, gameData);
    const sim = new RaceSim(setup, gameData);
    let burst = 1;
    while (!sim.isComplete()) {
      for (let i = 0; i < burst && !sim.isComplete(); i++) sim.step();
      burst = (burst % 7) + 1;
    }
    expect(sim.result().hash).toBe(steady.hash);
  });
});

describe('race timing and finish order', () => {
  const results = Array.from({ length: 40 }, (_, i) => runRace(setupFor(500 + i), gameData));

  it('every dog finishes, positions are 1..8 and times ascend', () => {
    for (const res of results) {
      expect(res.order).toHaveLength(8);
      expect(res.order.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      for (let i = 1; i < 8; i++) expect(res.order[i].time).toBeGreaterThanOrEqual(res.order[i - 1].time);
      expect(res.order[0].behind).toBe(0);
      expect(new Set(res.order.map((r) => r.trap)).size).toBe(8);
    }
  });

  it('480m winning times are in a realistic band', () => {
    for (const res of results) {
      expect(res.winningTime).toBeGreaterThan(26.5);
      expect(res.winningTime).toBeLessThan(31);
    }
  });

  it('finish times are interpolated inside the tick, not rounded to it', () => {
    const dt = 1 / gameData.physics.tickRate;
    const offGrid = results.flatMap((r) => r.order).filter((r) => Math.abs(r.time / dt - Math.round(r.time / dt)) > 1e-6);
    expect(offGrid.length).toBeGreaterThan(200);
  });

  it('lengths margins are consistent with time gaps', () => {
    const r = results[0];
    expect(r.order[1].lengths).toBeCloseTo((r.order[1].time - r.order[0].time) / gameData.physics.secondsPerLength, 9);
  });
});

describe('stamina', () => {
  it('energy never increases and never goes negative', () => {
    const sim = new RaceSim(setupFor(321), gameData);
    const last = sim.runners.map((r) => r.energy);
    while (!sim.allFinished()) {
      sim.step();
      sim.runners.forEach((r, i) => {
        expect(r.energy).toBeGreaterThanOrEqual(0);
        expect(r.energy).toBeLessThanOrEqual(last[i] + 1e-12);
        last[i] = r.energy;
      });
    }
  });

  const energyAfter = (action: 'encourage' | 'settle' | null) => {
    const setup = setupFor(808, 2);
    const sim = new RaceSim(setup, gameData);
    while (sim.tick < 900) {
      if (action && sim.tick > 300 && sim.tick % 240 === 0) sim.queueInput(2, action);
      sim.step();
    }
    return sim.runnerByTrap(2)!.energy;
  };

  it('ENCOURAGE spends more energy and SETTLE saves energy', () => {
    const none = energyAfter(null);
    expect(energyAfter('encourage')).toBeLessThan(none);
    expect(energyAfter('settle')).toBeGreaterThan(none);
  });

  it('higher stamina means a bigger tank', () => {
    const setup = setupFor(1);
    setup.entries[0].dog.attributes.stamina = 90;
    setup.entries[1].dog.attributes.stamina = 20;
    const sim = new RaceSim(setup, gameData);
    expect(sim.runners[0].energy).toBeGreaterThan(sim.runners[1].energy);
  });
});

describe('owner controls', () => {
  const countEvents = (inputs: RaceInput[], kind: string) =>
    runRace(setupFor(2024, 5), gameData, inputs).events.filter((e) => e.kind === kind && e.trap === 5).length;

  it('respects the encourage cooldown', () => {
    const spam: RaceInput[] = Array.from({ length: 20 }, (_, i) => ({ tick: 100 + i * 5, trap: 5, action: 'encourage' }));
    // 100 ticks of spamming fit inside one 4 s cooldown: at most one success (or one ignore).
    expect(countEvents(spam, 'encourage') + countEvents(spam, 'ignored')).toBe(1);
  });

  it('FINAL BURST works once and only inside the window', () => {
    const early: RaceInput[] = [{ tick: 200, trap: 5, action: 'burst' }];
    expect(countEvents(early, 'burst')).toBe(0);
    const late: RaceInput[] = [1450, 1500, 1550, 1600].map((tick) => ({ tick, trap: 5, action: 'burst' as const }));
    expect(countEvents(late, 'burst')).toBe(1);
  });

  it('inputs before the traps open are rejected', () => {
    expect(countEvents([{ tick: 0, trap: 5, action: 'encourage' }], 'encourage')).toBe(0);
  });

  it('button mashing gives diminishing returns', () => {
    const setup = setupFor(31, 4);
    const sim = new RaceSim(setup, gameData);
    while (sim.tick < 60) sim.step();
    sim.queueInput(4, 'encourage');
    sim.step();
    const fresh = sim.runnerByTrap(4)!.encourageGain;
    const sim2 = new RaceSim(setup, gameData);
    while (sim2.tick < 60) sim2.step();
    for (let i = 0; i < 12; i++) { sim2.queueInput(4, 'burst'); sim2.step(); } // mashing a locked button builds heat
    sim2.queueInput(4, 'encourage');
    sim2.step();
    const r = sim2.runnerByTrap(4)!;
    // Either the dog ignored it, or the gain is smaller than when fresh.
    if (r.encourageGain > 0) expect(r.encourageGain).toBeLessThan(fresh);
  });
});

describe('racing behaviour', () => {
  it('runners never pass through each other', () => {
    const P = gameData.physics;
    let worst = 0;
    for (let seed = 0; seed < 25; seed++) {
      const sim = new RaceSim(setupFor(9000 + seed), gameData);
      while (!sim.allFinished()) {
        sim.step();
        const rs = sim.runners.filter((r) => !r.finished && r.released);
        for (let a = 0; a < rs.length; a++) {
          for (let b = a + 1; b < rs.length; b++) {
            const ds = Math.abs(rs[a].s - rs[b].s);
            const dd = Math.abs(rs[a].d - rs[b].d);
            if (dd < 0.36 && ds < P.bodyLength) worst = Math.max(worst, P.bodyLength - ds);
          }
        }
      }
    }
    // Allow a few centimetres of overlap from the one-tick prediction.
    expect(worst).toBeLessThan(0.25);
  });

  it('dogs do not run in fixed lanes', () => {
    const sim = new RaceSim(setupFor(55), gameData);
    const moved = new Set<number>();
    while (!sim.allFinished()) {
      sim.step();
      for (const r of sim.runners) if (Math.abs(r.d - r.k.trapD) > 1) moved.add(r.trap);
    }
    expect(moved.size).toBeGreaterThanOrEqual(5);
  });

  it('running styles change where dogs race', () => {
    let explosiveFirst = 0, closerFirst = 0, races = 0;
    for (let seed = 0; seed < 60; seed++) {
      const setup = setupFor(3000 + seed);
      const sim = new RaceSim(setup, gameData);
      while (sim.tick < 300) sim.step(); // 5 s, around the first bend
      const exp = sim.runners.find((r) => r.dog.runningStyle === 'explosiveStarter')!;
      const cls = sim.runners.find((r) => r.dog.runningStyle === 'lateCloser')!;
      explosiveFirst += exp.position;
      closerFirst += cls.position;
      races++;
    }
    expect(explosiveFirst / races).toBeLessThan(closerFirst / races - 2);
  });

  it('lower-rated dogs can and do win', () => {
    let upsets = 0;
    for (let seed = 0; seed < 150; seed++) {
      const res = runRace(setupFor(7000 + seed), gameData);
      if (res.events.some((e) => e.kind === 'upset')) upsets++;
    }
    expect(upsets).toBeGreaterThan(5);
  });

  it('races produce lead changes and close finishes without forcing them', () => {
    let leadChanges = 0, close = 0;
    for (let seed = 0; seed < 60; seed++) {
      const res = runRace(setupFor(11000 + seed), gameData);
      leadChanges += res.leadChanges;
      if (res.order[1].behind < 0.16) close++;
    }
    expect(leadChanges / 60).toBeGreaterThan(0.7);
    expect(close).toBeGreaterThan(10);
  });
});

describe('field generation', () => {
  it('is deterministic per seed and gives eight distinct dogs', () => {
    const a = setupFor(12), b = setupFor(12);
    expect(a).toEqual(b);
    expect(new Set(a.entries.map((e) => e.dog.name)).size).toBe(8);
    expect(new Set(a.entries.map((e) => e.dog.runningStyle)).size).toBe(8);
  });
  it('marks only the chosen trap as player-controlled', () => {
    const s = setupFor(12, 6);
    expect(s.entries.filter((e) => e.controller === 'player').map((e) => e.trap)).toEqual([6]);
  });
});
