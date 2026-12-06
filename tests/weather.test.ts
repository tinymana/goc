import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data/index';
import { generateRaceSetup, goingFor, weatherFor } from '../src/sim/generate';
import { runRace } from '../src/sim/race';
import { createStarterKennel } from '../src/game/kennel';
import { applyAction } from '../src/game/actions';
import { kennelRaceSetup } from '../src/game/kennelRace';

describe('Cairo weather', () => {
  it('is mostly clear, sometimes scorching, and a rain shower is an event', () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) { const w = weatherFor(i * 7919 + 3, gameData, 'palmValley')!; n[w.weather] = (n[w.weather] ?? 0) + 1; }
    expect(n.clear / 4000).toBeGreaterThan(0.45);
    expect(n.heat).toBeGreaterThan(n.khamsin);
    expect(n.rain / 4000).toBeLessThan(0.06);
    expect(weatherFor(42, gameData, 'palmValley')).toEqual(weatherFor(42, gameData, 'palmValley'));
  });

  it('moves the going: heat speeds it up, the khamsin and rain slow it down', () => {
    const t = Object.keys(gameData.tracks).find((id) => gameData.tracks[id].surface === 'normal')!;
    expect(goingFor(gameData, t, 'clear')).toBe('normal');
    expect(goingFor(gameData, t, 'heat')).toBe('fast');
    expect(goingFor(gameData, t, 'khamsin')).toBe('slow');
    expect(goingFor(gameData, t, 'rain')).toBe('heavy');
  });

  it('heat costs stamina: the same race in the heat is run slower at the end', () => {
    const base = generateRaceSetup(77, gameData, { surface: 'normal' });
    const cool = runRace({ ...base, weather: 'cool' }, gameData);
    const hot = runRace({ ...base, weather: 'heat' }, gameData);
    expect(hot.winningTime).toBeGreaterThan(cool.winningTime);
  });

  it('a raceway keeps the same weather all day: new rivals do not change it', () => {
    const s = createStarterKennel(5);
    applyAction(s, { t: 'starter', dogId: s.starterOffer![0].id, owner: { name: 'W', nation: 'GB', colours: ['#112233', '#445566'], crest: 'paw' }, kennelName: 'Weather' }, { now: 0, channelSeed: () => null });
    s.dogs[0].ageMonths = 24;
    const v = { trackId: 'palmValley', distIndex: 1 };
    const a = kennelRaceSetup(s, s.dogs[0].id, false, v)!.setup;
    applyAction(s, { t: 'newRivals' }, { now: 0, channelSeed: () => null });
    const b = kennelRaceSetup(s, s.dogs[0].id, false, v)!.setup;
    expect(a.weather).toBeDefined();
    expect(b.weather).toBe(a.weather);
    expect(b.seed).not.toBe(a.seed);
  });
});
