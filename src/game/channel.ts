// The Race Channel: CPU races around the clock on a shared schedule. Every race's seed comes
// from its time slot, so every player sees the same race at the same moment with no server.
// Credits can be bet on Win, Place (1st or 2nd) and Forecast (1st and 2nd in order) at odds
// from the field's ratings (calibrated against the sim: p ∝ e^(0.3 × rating)) with a house margin.
// Game layer, not sim: Math.exp is fine here.

import gameData from '../data';
import { generateRaceSetup, overallRating } from '../sim/generate';
import { runRace } from '../sim/race';
import { hashSeed } from '../sim/rng';
import type { RaceResult, RaceSetup } from '../sim/types';

export const CHANNEL = {
  cycleSeconds: 90, // one race every 90 s
  betSeconds: 45, // betting window on the card before the traps
  closeBeforeSeconds: 3,
  ratingK: 0.3,
  margin: { win: 1.18, place: 1.18, forecast: 1.25 },
  maxOdds: 500,
  stakes: [10, 25, 50, 100, 250],
  maxStake: 500,
  keepSettled: 30,
};

export type BetKind = 'win' | 'place' | 'forecast';
export interface Bet {
  id: string;
  slot: number;
  kind: BetKind;
  picks: number[]; // traps: [winner] or [first, second]
  stake: number;
  odds: number; // decimal odds (stake × odds is returned on a win)
  placedAt: number;
  settled?: { won: boolean; payout: number };
}

export const slotAt = (ms: number) => Math.floor(ms / 1000 / CHANNEL.cycleSeconds);
export function slotTimes(slot: number) {
  const start = slot * CHANNEL.cycleSeconds * 1000;
  const raceStart = start + CHANNEL.betSeconds * 1000;
  return { start, raceStart, closes: raceStart - CHANNEL.closeBeforeSeconds * 1000, end: start + CHANNEL.cycleSeconds * 1000 };
}

const setups = new Map<number, RaceSetup>();
/** The race for a time slot: eight CPU dogs, the same for everyone. */
export function slotSetup(slot: number): RaceSetup {
  let s = setups.get(slot);
  if (!s) {
    s = generateRaceSetup(hashSeed(0x60c, `channel-${slot}`), gameData, { simulationOnly: true, weather: 'auto' });
    setups.set(slot, s);
    if (setups.size > 6) setups.delete(setups.keys().next().value!);
  }
  return s;
}
// Who runs the race once the traps open. The card (dogs and odds) comes from the public slot
// seed, but the race itself runs on a seed only the club's server knows until betting closes, so
// nobody can work the result out in advance and bet on it (docs/ONLINE.md). Playing offline, the
// public seed runs the race.
const revealed = new Map<number, number>();
let serverSeeds = false;
/** True while the owner's online kennel is in play: races wait for the server's seed. */
export function setServerSeeds(on: boolean): void {
  serverSeeds = on;
}
export const serverSeedsOn = () => serverSeeds;
export function revealSeed(slot: number, seed: number): void {
  revealed.set(slot, seed >>> 0);
  if (revealed.size > 40) revealed.delete(revealed.keys().next().value!);
}
/** The seed the slot's race runs on, or null while it is still the server's secret. */
export function raceSeedOf(slot: number): number | null {
  return serverSeeds ? revealed.get(slot) ?? null : slotSetup(slot).seed;
}
/** The race as it is run (the card with the race seed). */
export function slotRace(slot: number, seed = raceSeedOf(slot) ?? slotSetup(slot).seed): RaceSetup {
  return { ...slotSetup(slot), seed };
}

const results = new Map<string, RaceResult>();
/** The result of a slot's race (all CPU, no inputs, so it can be worked out any time its seed is known). */
export function slotResult(slot: number, seed = raceSeedOf(slot) ?? slotSetup(slot).seed): RaceResult {
  const key = `${slot}:${seed}`;
  let r = results.get(key);
  if (!r) {
    r = runRace(slotRace(slot, seed), gameData);
    results.set(key, r);
    if (results.size > 12) results.delete(results.keys().next().value!);
  }
  return r;
}

/** A bet's picks are real traps, the right number of them, no repeats. */
export function validPicks(kind: BetKind, picks: unknown): picks is number[] {
  if (!Array.isArray(picks) || picks.length !== (kind === 'forecast' ? 2 : 1)) return false;
  if (!picks.every((t) => Number.isInteger(t) && t >= 1 && t <= 8)) return false;
  return new Set(picks).size === picks.length;
}

/** Win probabilities by trap (index 0 = trap 1). */
export function winChances(setup: RaceSetup): number[] {
  const r = [...setup.entries].sort((a, b) => a.trap - b.trap).map((e) => overallRating(e.dog.attributes));
  const m = Math.max(...r);
  const e = r.map((x) => Math.exp(CHANNEL.ratingK * (x - m)));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / z);
}

/** Odds on the board, rounded to friendly steps. */
export function niceOdds(x: number): number {
  const steps = x < 2 ? 0.05 : x < 5 ? 0.1 : x < 10 ? 0.25 : x < 20 ? 0.5 : x < 50 ? 1 : 5;
  return Math.min(CHANNEL.maxOdds, Math.max(1.05, Math.round(x / steps) * steps));
}

export function oddsFor(setup: RaceSetup, kind: BetKind, picks: number[]): number {
  const p = winChances(setup);
  const P = (t: number) => p[t - 1];
  let prob: number;
  if (kind === 'win') prob = P(picks[0]);
  else if (kind === 'place') {
    // Harville: first, or second behind any other winner.
    const i = picks[0];
    prob = P(i) + p.reduce((t, pj, j) => (j + 1 === i ? t : t + (pj * P(i)) / (1 - pj)), 0);
  } else prob = (P(picks[0]) * P(picks[1])) / (1 - P(picks[0]));
  return niceOdds(1 / (prob * CHANNEL.margin[kind]));
}

export function betWins(bet: Bet, r: RaceResult): boolean {
  const pos = (t: number) => r.order.find((o) => o.trap === t)?.position ?? 9;
  if (bet.kind === 'win') return pos(bet.picks[0]) === 1;
  if (bet.kind === 'place') return pos(bet.picks[0]) <= 2;
  return pos(bet.picks[0]) === 1 && pos(bet.picks[1]) === 2;
}

export const formatOdds = (x: number) => (x >= 10 ? x.toFixed(x % 1 ? 1 : 0) : x.toFixed(2));
