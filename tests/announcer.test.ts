import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import A from '../src/data/announcer.json';
import { Announcer } from '../src/game/announcer';
import { nameWords, allClips, recordingText } from '../src/game/announcerClips';
import { gameData } from '../src/data/index';
import { generateRaceSetup } from '../src/sim/generate';
import { RaceSim } from '../src/sim/race';

describe('the announcer', () => {
  it('never talks about betting, and every line is family-friendly', () => {
    const all = Object.values(A.lines).flat().join(' ').toLowerCase();
    for (const w of ['bet', 'bets', 'betting', 'odds', 'punters?', 'bookies?', 'wagers?', 'gambl\\w*', 'flutter', 'bookmakers?', 'beer', 'pints?', 'damn', 'hell']) expect(all).not.toMatch(new RegExp(`\\b${w}\\b`));
  });

  it('without his name recordings, calls a whole race by trap number and colour, never by dog name', () => {
    const setup = generateRaceSetup(31, gameData, { playerTrap: 3 });
    const names = setup.entries.map((e) => e.dog.name.toLowerCase());
    const sim = new RaceSim(setup, gameData);
    const noNames = new Set(allClips().filter((c) => !c.id.startsWith('nm-')).map((c) => c.id));
    const ann = new Announcer(setup, 3, noNames);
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

  it('with his name recordings, Barry calls the dogs by name ("Polka Dash takes the lead!")', () => {
    const setup = generateRaceSetup(8, gameData, {});
    const rec = new Set(allClips().map((c) => c.id));
    const ann = new Announcer(setup, null, rec);
    const e = setup.entries.find((x) => nameWords(x.dog.name))!;
    ann.event({ tick: 0, kind: 'leaderChange', trap: e.trap }, 1);
    const c = ann.next(1)!;
    expect(c.say).toContain(nameWords(e.dog.name)!.join(' '));
    expect(c.clips!.some((id) => id.startsWith('nm-'))).toBe(true);
    expect(c.clips!.every((id) => rec.has(id))).toBe(true);
    // Pups named after your kennel are called by their last word; names he can't say fall back.
    expect(nameWords('Moonrise Comet')).toEqual(['Comet']);
    expect(nameWords('Bob')).toBeNull();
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
    expect(new Set(clips.map((c) => c.id)).size).toBe(clips.length);
    expect(clips.filter((c) => c.id.startsWith('winner-0-')).length).toBe(8);
    for (const c of clips) expect(c.text).not.toMatch(/\{|\}/);
  });

  it('with recordings, Barry only says lines he has recorded', () => {
    const setup = generateRaceSetup(8, gameData, {});
    const rec = new Set(allClips().filter((c) => !c.id.startsWith('fastBreak-0') && !c.id.startsWith('nl-fastBreak-0') && !c.id.startsWith('nm-')).map((c) => c.id));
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

  it('Barry parades the runners by trap and style, tells stories in order, and spots rare coats', () => {
    const ann = new Announcer(null, null, null);
    const p = ann.parade(3, 'railSpecialist', 1);
    expect(p.say).toMatch(/^In trap three, in the white, a rail specialist/);
    expect(p.segments[0]).toEqual({ trap: 3 });
    // Stories take turns between the three pools and carry on where they left off.
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    const a = ann.story(1).say, b = ann.story(2).say, c = ann.story(3).say, e = ann.story(4).say, d = ann.story(5).say;
    expect(a).toBe(A.lines.greyhoundLore[0]);
    expect(b).toBe(A.lines.palmLore[0]);
    expect(c).toBe(A.lines.barryLife[0]);
    expect(e).toBe(A.lines.egyptLore[0]); // Barry the amateur Egyptologist
    expect(d).toBe(A.lines.greyhoundLore[1]);
    vi.unstubAllGlobals();
    // A Tie-Dye in the field gets its own line before the off.
    const setup = generateRaceSetup(12, gameData, {});
    setup.entries[2].dog.look = { ...setup.entries[2].dog.look!, rare: { id: 'tiedye', tier: 'ultra' } };
    const r = new Announcer(setup, null, null, { firstRace: true });
    r.update(0, 'countdown', 3.6, [], { backStraight: false, homeStraight: false }, 0);
    const says = [r.next(0), r.next(0.01), r.next(0.02)].map((x) => x?.say ?? '');
    expect(says.some((x) => /Tie-Dye/.test(x))).toBe(true);
    expect(says.some((x) => /first race/i.test(x))).toBe(true);
  });

  it('records every parade, lore and rare-coat line within the whole-balance budget', () => {
    const ids = new Set(allClips().map((c) => c.id));
    for (let t = 0; t < 8; t++) expect(ids.has(`paradeTrap-${t}`)).toBe(true);
    expect(ids.has('style_lateCloser-1')).toBe(true);
    expect(ids.has(`greyhoundLore-${A.lines.greyhoundLore.length - 1}`)).toBe(true);
    expect(ids.has(`rareCoats-${A.lines.rareCoats.length - 1}`)).toBe(true);
    expect(ids.has('channelFav-0-8')).toBe(true);
  });

  it('every recorded clip belongs to the plan, and what is left to record fits the CD\'s remaining credits', () => {
    const plan = allClips();
    const ids = new Set(plan.map((c) => c.id));
    const m = JSON.parse(readFileSync('public/voice/announcer/manifest.json', 'utf8')) as { clips: string[]; v: Record<string, string> };
    for (const id of m.clips) {
      expect(ids.has(id), id).toBe(true);
      expect(existsSync(`public/voice/announcer/${id}.mp3`), id).toBe(true);
      expect(m.v[id]).toMatch(/^[0-9a-f]{6}$/);
    }
    const done = new Set(m.clips);
    const toRecord = plan.filter((c) => !done.has(c.id)).reduce((t, c) => t + recordingText(c).length, 0);
    expect(toRecord).toBeLessThan(23000); // 24k left after the first two sessions: keep room for retakes
  });

  it('Barry has a recorded line for every moment away from the track', () => {
    const moments = ['litterBorn', 'rarePup', 'auctionOpen', 'auctionDone', 'exoticLoved', 'exoticMeh', 'retired', 'rehomed', 'pickWon', 'pickLost', 'pickOutsider'] as const;
    const plan = new Set(allClips().map((c) => c.id));
    const rec = new Set(plan);
    const ann = new Announcer(null, null, rec);
    for (const m of moments) {
      const lines = A.lines[m] as string[];
      expect(lines.length).toBeGreaterThan(1);
      for (let i = 0; i < lines.length; i++) expect(plan.has(`${m}-${i}`), `${m}-${i}`).toBe(true);
      const c = ann.line(m, 0);
      expect(lines).toContain(c.say);
      expect(c.clips?.[0]).toMatch(new RegExp(`^${m}-\\d+$`));
    }
  });

  it('welcomes you to each raceway by name (and falls back to his usual intros until those are recorded)', () => {
    const setup = { ...generateRaceSetup(3, gameData, {}), trackId: 'neonSands' };
    const a = new Announcer(setup, null, null);
    a.update(0, 'countdown', 3.6, [], { backStraight: false, homeStraight: false }, 0);
    expect(a.next(0)!.say).toMatch(/Cairo Metropolitan|big city/);
    const rec = new Set(allClips().filter((c) => !c.id.startsWith('intro_')).map((c) => c.id));
    const b = new Announcer(setup, null, rec);
    b.update(0, 'countdown', 3.6, [], { backStraight: false, homeStraight: false }, 0);
    const say = b.next(0)!.say;
    expect(A.lines.intro).toContain(say);
    expect(say).not.toMatch(/Palm Valley/);
  });
});

