import { describe, expect, it } from 'vitest';
import { CHANNEL, betWins, oddsFor, slotAt, slotResult, slotSetup, slotTimes, winChances } from '../src/game/channel';
import { createKennel, placeBet, settleBets } from '../src/game/kennel';

describe('the Race Channel', () => {
  it('every player gets the same race for the same time slot', () => {
    const t = Date.UTC(2026, 11, 5, 18, 0, 30);
    const slot = slotAt(t);
    expect(slotSetup(slot)).toEqual(slotSetup(slot));
    expect(JSON.stringify(slotSetup(slot))).not.toEqual(JSON.stringify(slotSetup(slot + 1)));
    expect(slotResult(slot).hash).toBe(slotResult(slot).hash);
    const { start, raceStart, closes, end } = slotTimes(slot);
    expect(raceStart - start).toBe(CHANNEL.betSeconds * 1000);
    expect(closes).toBeLessThan(raceStart);
    expect(end - start).toBe(CHANNEL.cycleSeconds * 1000);
  });

  it('prices the board with a house margin, and the odds are honest over many races', () => {
    let staked = 0, returned = 0, favWins = 0;
    for (let slot = 1000; slot < 1400; slot++) {
      const setup = slotSetup(slot);
      const p = winChances(setup);
      expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
      const res = slotResult(slot);
      const fav = p.indexOf(Math.max(...p)) + 1;
      if (res.order[0].trap === fav) favWins++;
      for (let t = 1; t <= 8; t++) {
        const odds = oddsFor(setup, 'win', [t]);
        staked += 10;
        if (betWins({ id: '', slot, kind: 'win', picks: [t], stake: 10, odds, placedAt: 0 }, res)) returned += 10 * odds;
      }
    }
    // Backing every dog returns roughly 1/margin of the stakes (the house keeps the rest).
    expect(returned / staked).toBeGreaterThan(0.7);
    expect(returned / staked).toBeLessThan(0.98);
    expect(favWins / 400).toBeGreaterThan(0.35);
  });

  it('place pays less than win, forecast more', () => {
    const s = slotSetup(4242);
    expect(oddsFor(s, 'place', [3])).toBeLessThan(oddsFor(s, 'win', [3]));
    expect(oddsFor(s, 'forecast', [3, 5])).toBeGreaterThan(oddsFor(s, 'win', [3]));
  });

  it('bets take credits, close before the off, and settle (even for races run while you were away)', () => {
    const k = createKennel(1);
    const slot = 5000;
    const { start, closes, end } = slotTimes(slot);
    const setup = slotSetup(slot);
    const winner = slotResult(slot).order[0].trap;
    const loser = slotResult(slot).order[7].trap;
    const c0 = k.credits;
    expect(placeBet(k, { slot, kind: 'win', picks: [winner], stake: 100, odds: oddsFor(setup, 'win', [winner]) }, start + 1000).ok).toBe(true);
    expect(placeBet(k, { slot, kind: 'win', picks: [loser], stake: 50, odds: oddsFor(setup, 'win', [loser]) }, start + 2000).ok).toBe(true);
    expect(placeBet(k, { slot, kind: 'win', picks: [loser], stake: 50, odds: 2 }, closes + 1).ok).toBe(false);
    expect(placeBet(k, { slot, kind: 'win', picks: [loser], stake: 99999, odds: 2 }, start).ok).toBe(false);
    expect(k.credits).toBe(c0 - 150);
    expect(settleBets(k, start + 5000).won).toBe(0); // not over yet
    const r = settleBets(k, end + 60_000);
    expect(r.won).toBe(1);
    expect(r.lost).toBe(1);
    expect(k.credits).toBe(c0 - 150 + Math.round(100 * oddsFor(setup, 'win', [winner])));
    expect(settleBets(k, end + 120_000).payout).toBe(0); // never twice
  });
});
