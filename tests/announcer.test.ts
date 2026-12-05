import { describe, expect, it, vi } from 'vitest';
import A from '../src/data/announcer.json';
import { Announcer } from '../src/game/announcer';
import { allClips, recordingText } from '../src/game/announcerClips';
import { gameData } from '../src/data/index';
import { generateRaceSetup } from '../src/sim/generate';
import { RaceSim } from '../src/sim/race';

describe('the announcer', () => {
  it('never talks about betting, and every line is family-friendly', () => {
    const all = Object.values(A.lines).flat().join(' ').toLowerCase();
    for (const w of ['bet', 'bets', 'betting', 'odds', 'punters?', 'bookies?', 'wagers?', 'gambl\\w*', 'beer', 'pints?', 'damn', 'hell']) expect(all).not.toMatch(new RegExp(`\\b${w}\\b`));
  });

  it('calls a whole race by trap number and colour, never by dog name', () => {
    const setup = generateRaceSetup(31, gameData, { playerTrap: 3 });
    const names = setup.entries.map((e) => e.dog.name.toLowerCase());
    const sim = new RaceSim(setup, gameData);
    const ann = new Announcer(setup, 3);
    const calls: string[] = [];
    let t = 0, cursor = 0;
    // countdown patter
    for (let i = 0; i < 40; i++) {
      t += 0.1;
      ann.update(t, 'countdown', 3.6 - i * 0.09, [], { backStraight: false, homeStraight: false }, 0);
      const c = ann.next(t); if (c) calls.push(c.say);
    }
    let winnerCalled = false;
    while (!sim.isComplete() && sim.tick < 7200) {
      sim.step();
      t += 1 / 60;
      while (cursor < sim.events.length) {
        const e = sim.events[cursor++];
        ann.event(e, t);
        if (e.kind === 'finish' && e.value === 2) {
          const fin = sim.currentOrder();
          ann.winnerDecided(fin[0].trap, sim.runnerByTrap(e.trap)!.finishTime - fin[0].finishTime, 0.1, 0.08, t);
          winnerCalled = true;
        }
      }
      if (sim.tick % 6 === 0) {
        const order = sim.currentOrder();
        ann.update(t, 'racing', 0, order, { backStraight: order[0].s > 200, homeStraight: order[0].s > 380 }, 1);
        // a call every ~2 s while racing
        if (sim.tick % 120 === 0) { const c = ann.next(t); if (c) calls.push(c.say); }
      }
    }
    for (let i = 0; i < 5; i++) { const c = ann.next(t + i * 0.01); if (c) calls.push(c.say); }
    expect(winnerCalled).toBe(true);
    expect(calls.length).toBeGreaterThan(5);
    const text = calls.join(' ').toLowerCase();
    for (const n of names) expect(text).not.toContain(n);
    expect(text).toMatch(/one|two|three|four|five|six|seven|eight|red|blue|white|black|orange|yellow|green|pink/);
    expect(calls.join(' ')).not.toMatch(/\{|\}/);
  });

  it('drops stale chatter but keeps the big calls', () => {
    const setup = generateRaceSetup(5, gameData, {});
    const ann = new Announcer(setup, null);
    ann.event({ tick: 0, kind: 'overtake', trap: 4 }, 0);
    ann.event({ tick: 0, kind: 'homeStraight', trap: 2 }, 0);
    const first = ann.next(10)!;
    expect(first.segments).toContainEqual({ trap: 2 });
    expect(ann.next(10)).toBeNull(); // the overtake went stale
  });

  it('the recording plan fits the ElevenLabs budget, one clip per number for lines that name a dog', () => {
    const clips = allClips();
    const credits = clips.reduce((t, c) => t + recordingText(c).length, 0);
    expect(credits).toBeLessThan(30000); // CD has 40k credits; leave room for retakes
    expect(new Set(clips.map((c) => c.id)).size).toBe(clips.length);
    expect(clips.filter((c) => c.id.startsWith('winner-0-')).length).toBe(8);
    for (const c of clips) expect(c.text).not.toMatch(/\{|\}/);
  });

  it('with recordings, Hank only says lines he has recorded', () => {
    const setup = generateRaceSetup(8, gameData, {});
    const rec = new Set(allClips().filter((c) => !c.id.startsWith('fastBreak-0')).map((c) => c.id));
    const ann = new Announcer(setup, null, rec);
    for (let i = 0; i < 30; i++) {
      ann.event({ tick: 0, kind: 'fastBreak', trap: 1 + (i % 8) }, i * 10);
      const c = ann.next(i * 10)!;
      expect(c.clips?.length).toBe(1);
      expect(rec.has(c.clips![0])).toBe(true);
      expect(c.clips![0]).not.toMatch(/^fastBreak-0/);
    }
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.99); // no tangent this time
    ann.update(500, 'racing', 0, [{ trap: 3 }, { trap: 5 }, { trap: 1 }, { trap: 8 }], { backStraight: false, homeStraight: false }, 1);
    const order = ann.next(500)!;
    rnd.mockRestore();
    expect(order.clips).toEqual(['order-lead-3', 'order-from-5', 'order-third-1']);
  });
});
