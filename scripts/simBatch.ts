// Headless balance report. Runs N seeded races and prints the numbers that
// tell us whether racing is fair, varied and exciting.
//   npm run sim:batch -- [races=500] [distance=480] [quality=55] [trackId=palmValley]
import { gameData } from '../src/data/index';
import { generateRaceSetup } from '../src/sim/generate';
import { runRace } from '../src/sim/race';
import type { RunningStyleId } from '../src/sim/types';

const races = Number(process.argv[2] ?? 500);
const distance = Number(process.argv[3] ?? 480);
const quality = Number(process.argv[4] ?? 55);
const trackId = process.argv[5] ?? 'palmValley';

const styleWins: Record<string, number> = {};
const styleStarts: Record<string, number> = {};
const trapWins = new Array(9).fill(0);
const ratingRankWins = new Array(9).fill(0);
let photo = 0, close = 0, leadChanges = 0, totalWin = 0, minWin = 1e9, maxWin = 0;
let checked = 0, bumps = 0, wide = 0, lateCharges = 0, upsets = 0, burstsUsed = 0, lastPlaceSpread = 0;
let wireToWire = 0;

for (let i = 0; i < races; i++) {
  const seed = 1000 + i * 7919;
  const setup = generateRaceSetup(seed, gameData, { distance, quality, trackId, weather: process.env.NO_WEATHER ? undefined : 'auto' });
  const res = runRace(setup, gameData);
  const w = res.order[0];
  const winEntry = setup.entries.find((e) => e.trap === w.trap)!;
  const style = winEntry.dog.runningStyle;
  styleWins[style] = (styleWins[style] ?? 0) + 1;
  for (const e of setup.entries) styleStarts[e.dog.runningStyle] = (styleStarts[e.dog.runningStyle] ?? 0) + 1;
  trapWins[w.trap]++;
  totalWin += res.winningTime;
  minWin = Math.min(minWin, res.winningTime);
  maxWin = Math.max(maxWin, res.winningTime);
  if (res.photoFinish) photo++;
  if (res.order[1].behind < 0.16) close++;
  leadChanges += res.leadChanges;
  lastPlaceSpread += res.order[7].behind;
  for (const e of res.events) {
    if (e.kind === 'checked') checked++;
    if (e.kind === 'bump') bumps++;
    if (e.kind === 'wide') wide++;
    if (e.kind === 'lateCharge') lateCharges++;
    if (e.kind === 'upset') upsets++;
    if (e.kind === 'burst') burstsUsed++;
  }
  const firstLeader = res.events.find((e) => e.kind === 'firstBend')?.trap;
  if (firstLeader === w.trap) wireToWire++;
  // Which rating rank won (1 = highest rated in field)?
  const ranked = [...setup.entries].sort((a, b) => {
    const ra = Object.values(a.dog.attributes).reduce((x, y) => x + y, 0);
    const rb = Object.values(b.dog.attributes).reduce((x, y) => x + y, 0);
    return rb - ra;
  });
  ratingRankWins[ranked.findIndex((e) => e.trap === w.trap) + 1]++;
}

const pct = (n: number) => `${((100 * n) / races).toFixed(1)}%`;
console.log(`\n=== ${races} races · ${trackId} ${distance}m · quality ${quality} ===`);
console.log(`Winning time  avg ${(totalWin / races).toFixed(2)}s  min ${minWin.toFixed(2)}  max ${maxWin.toFixed(2)}`);
console.log(`Photo finishes (<0.1s) ${pct(photo)} · close (<2 lengths) ${pct(close)} · avg lead changes ${(leadChanges / races).toFixed(2)}`);
console.log(`First-bend leader wins ${pct(wireToWire)} · avg last-place margin ${(lastPlaceSpread / races).toFixed(2)}s`);
console.log(`Per race: checks ${(checked / races).toFixed(2)} · bumps ${(bumps / races).toFixed(2)} · ran wide ${(wide / races).toFixed(2)} · late charges ${(lateCharges / races).toFixed(2)} · CPU bursts ${(burstsUsed / races).toFixed(2)}`);
console.log(`Upsets (winner rated 5th+ by rating) ${pct(upsets)}`);
console.log('\nWin % by running style (fair share = 12.5%):');
for (const s of Object.keys(styleStarts) as RunningStyleId[]) {
  const share = (styleWins[s] ?? 0) / (styleStarts[s] / 8);
  console.log(`  ${s.padEnd(20)} ${(100 * (styleWins[s] ?? 0) / races).toFixed(1).padStart(5)}%   (index ${share.toFixed(2)})`);
}
console.log('\nWin % by trap:');
console.log('  ' + trapWins.slice(1).map((w, i) => `T${i + 1} ${(100 * w / races).toFixed(1)}%`).join('  '));
console.log('\nWin % by raw-attribute rank in field (1 = best on paper):');
console.log('  ' + ratingRankWins.slice(1).map((w, i) => `#${i + 1} ${(100 * w / races).toFixed(1)}%`).join('  '));
