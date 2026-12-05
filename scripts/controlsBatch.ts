// Measures how much owner controls matter: the same seeded races run with
// different input policies on one dog. npm run sim:controls -- [races=600]
import { gameData } from '../src/data/index';
import { generateRaceSetup } from '../src/sim/generate';
import { RaceSim } from '../src/sim/race';
type Policy = (sim: RaceSim, trap: number) => void;
const none: Policy = () => {};
const masher: Policy = (sim, trap) => { if (sim.tick % 10 === 0) sim.queueInput(trap, 'encourage'); if (sim.tick % 15 === 0) sim.queueInput(trap, 'burst'); };
const earlyBurst: Policy = (sim, trap) => { const r = sim.runnerByTrap(trap)!; if (r.burst === 'ready') sim.queueInput(trap, 'burst'); };
const good: Policy = (sim, trap) => {
  const r = sim.runnerByTrap(trap)!; if (!r.released || r.finished) return;
  const st = sim.controlStatus(trap)!; const rem = 480 - r.s; const f = r.s / 480;
  if (f < 0.08 && st.encourageCooldown === 0 && sim.tick > 20) sim.queueInput(trap, 'encourage');
  else if (f > 0.15 && f < 0.65 && !st.settleActive && st.settleCooldown === 0) sim.queueInput(trap, 'settle');
  else if (rem < 60 && st.burstAvailable) sim.queueInput(trap, 'burst');
  else if (f > 0.8 && st.encourageCooldown === 0 && r.burst === 'used') sim.queueInput(trap, 'encourage');
};
// Timing test: encourage inside the style's rhythm window and settle outside it (inRhythm), or the
// reverse (offRhythm). Same buttons, same burst; only the timing differs.
const rhythm = (want: boolean): Policy => (sim, trap) => {
  const r = sim.runnerByTrap(trap)!; if (!r.released || r.finished) return;
  const st = sim.controlStatus(trap)!; const rem = sim.setup.distance - r.s;
  if (rem < 60 && st.burstAvailable) sim.queueInput(trap, 'burst');
  else if (st.inRhythm === want && st.encourageCooldown === 0 && sim.tick > 20) sim.queueInput(trap, 'encourage');
  else if (st.inRhythm !== want && rem > 100 && !st.settleActive && st.settleCooldown === 0) sim.queueInput(trap, 'settle');
};
const inRhythm = rhythm(true), offRhythm = rhythm(false);
const cpuAi: Policy = () => {};
const policies: Record<string, Policy> = { none, masher, earlyBurst, good, inRhythm, offRhythm, cpuAi };
const N = Number(process.argv[2] ?? 600);
for (const [name, pol] of Object.entries(policies)) {
  let wins = 0, posSum = 0;
  for (let i = 0; i < N; i++) {
    const trap = (i % 8) + 1;
    const setup = generateRaceSetup(5000 + i * 104729, gameData, { playerTrap: name === 'cpuAi' ? null : trap });
    const sim = new RaceSim(setup, gameData);
    while (!sim.allFinished()) { pol(sim, trap); sim.step(); }
    const r = sim.runnerByTrap(trap)!; if (r.position === 1) wins++; posSum += r.position;
  }
  console.log(name.padEnd(12), `win ${(100 * wins / N).toFixed(1)}%  avgPos ${(posSum / N).toFixed(2)}`);
}
