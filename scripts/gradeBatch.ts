// Grade calibration: how a kennel dog of a given rating fares in each grade's field
// and each championship round (sim-only: the CPU rides the dog, so a good human does a bit better).
//   npm run sim:grades -- [races per cell=150]
import { gameData } from '../src/data/index';
import R from '../src/data/racing.json';
import { generateRaceSetup } from '../src/sim/generate';
import { runRace } from '../src/sim/race';
import { createKennel, rating, toGreyhound, TRAINABLE, type KennelDog } from '../src/game/kennel';

const N = Number(process.argv[2] ?? 150);
const base = createKennel(7).dogs[1];
function atRating(d: KennelDog, r: number): KennelDog {
  const c = structuredClone(d);
  const cur = rating(c);
  for (const t of TRAINABLE) c.stats[t] = (c.stats[t] * r) / cur;
  return c;
}
function run(d: KennelDog, quality: number): { win: number; top3: number; pts: number } {
  let win = 0, top3 = 0, pts = 0;
  for (let i = 0; i < N; i++) {
    const setup = generateRaceSetup(9000 + i * 7919 + quality * 31, gameData, { quality, qualitySpread: R.qualitySpread });
    const e = setup.entries[i % 8];
    e.dog = toGreyhound(d);
    const pos = runRace(setup, gameData).order.findIndex((o) => o.trap === e.trap) + 1;
    if (pos === 1) win++;
    if (pos <= 3) top3++;
    pts += (R.points as Record<string, number>)[String(pos)] ?? 0;
  }
  return { win: win / N, top3: top3 / N, pts: pts / N };
}
const pct = (x: number) => `${Math.round(100 * x)}%`.padStart(4);

console.log(`\n=== Grades: a dog rated at the field's quality (${N} races each) ===`);
console.log('grade   field  win  top3  pts/race  races to promote');
for (const g of R.grades) {
  const r = run(atRating(base, g.quality), g.quality);
  const need = g.id === 'maiden' ? `${(1 / Math.max(r.win, 0.001)).toFixed(1)} (first win)` : g.id === 'g1' ? '-' : (R.promoteAt / r.pts).toFixed(1);
  console.log(`${g.short.padEnd(7)} ${String(g.quality).padStart(5)} ${pct(r.win)} ${pct(r.top3)}  ${r.pts.toFixed(2).padStart(8)}  ${need}`);
}

console.log(`\n=== Grade fields by dog rating (win %) ===`);
console.log('rating ' + R.grades.map((g) => g.short.padStart(5)).join(''));
for (const rt of [40, 45, 50, 55, 60, 65, 70, 75]) {
  const d = atRating(base, rt);
  console.log(String(rt).padStart(6) + ' ' + R.grades.map((g) => pct(run(d, g.quality).win).padStart(5)).join(''));
}

console.log(`\n=== Championships: chance to win the title (top ${R.championships.advance} through heat and semi, then win the final) ===`);
console.log('championship      ' + [50, 55, 60, 65, 70, 75].map((x) => `r${x}`.padStart(6)).join(''));
for (const c of R.championships.list) {
  const cells = [50, 55, 60, 65, 70, 75].map((rt) => {
    const d = atRating(base, rt);
    const [h, s, f] = c.quality.map((q) => run(d, q));
    return pct(h.top3 * s.top3 * f.win).padStart(6);
  });
  console.log(c.short.padEnd(18) + cells.join(''));
}
