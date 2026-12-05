import { describe, expect, it } from 'vitest';
import gameData from '../src/data';
import { RaceSession, ReplaySession } from '../src/game/RaceSession';
import { generateRaceSetup } from '../src/sim/generate';

const drive = (s: RaceSession, press: boolean) => {
  let n = 0;
  while (!s.result && n < 20000) {
    if (press && s.phase === 'racing' && n % 37 === 0) s.input(n % 74 === 0 ? 'encourage' : 'settle');
    s.advance(1 / 60);
    n++;
  }
  return s.result!;
};

describe('race replays', () => {
  it('a replay plays the race out exactly as it was run, and ignores taps', () => {
    const setup = generateRaceSetup(77, gameData, { playerTrap: 4 });
    const live = drive(new RaceSession(setup, gameData), true);
    expect(live.inputLog.length).toBeGreaterThan(3);
    const replay = drive(new ReplaySession(setup, gameData, live.inputLog), true); // taps during a replay do nothing
    expect(replay.hash).toBe(live.hash);
    expect(replay.order.map((o) => o.trap)).toEqual(live.order.map((o) => o.trap));
  });
});
