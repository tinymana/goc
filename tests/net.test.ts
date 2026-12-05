import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data/index';
import { generateRaceSetup } from '../src/sim/generate';
import { buildRoomSetup, sanitizeInputs } from '../src/sim/multiplayer';
import { runRace } from '../src/sim/race';
import { MemoryHub, type Member } from '../src/net/transport';
import { NetRaceSession } from '../src/net/NetRaceSession';
import { COUNTDOWN_SECONDS } from '../src/game/RaceSession';

const owners = ['a-owner', 'b-owner', 'c-owner'];
function room(seed: number) {
  const dogs = generateRaceSetup(99, gameData, {}).entries.slice(0, 3).map((e) => e.dog);
  return buildRoomSetup(seed, owners.map((o, i) => ({ ownerId: o, ownerName: o, dog: dogs[i] })), gameData);
}
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

async function race(seed: number, opts: { dropHostAtTick?: number; latencyMs?: number } = {}) {
  const { setup, seats } = room(seed);
  const hub = new MemoryHub(opts.latencyMs ?? 0);
  let now = 0;
  const clock = () => now;
  const mk = (id: string, role: Member['role']) => {
    const t = hub.transport({ ownerId: id, name: id, role });
    const seat = seats.find((s) => s.ownerId === id);
    return { id, t, s: new NetRaceSession(JSON.parse(JSON.stringify(setup)), gameData, { me: id, myTrap: seat?.trap ?? null, hostOwner: 'a-owner', seats, transport: t, now: clock }) };
  };
  const phones = [mk('a-owner', 'racer'), mk('b-owner', 'racer'), mk('c-owner', 'racer'), mk('z-watcher', 'spectator')];
  let live = phones;
  for (let frame = 0; frame < 60 * 70; frame++) {
    now += 1000 / 60;
    for (const p of live) p.s.advance(1 / 60);
    const host = phones[0].s;
    // Owners press their buttons at different moments.
    const tick = host.sim.tick;
    if (tick === 30) phones[1].s.input('encourage');
    if (tick === 45) phones[0].s.input('encourage');
    if (tick === 400) phones[2].s.input('settle');
    if (tick === 700) phones[1].s.input('settle');
    if (tick === 1450) for (const p of live) p.s.input('burst');
    if (opts.dropHostAtTick && live.includes(phones[0]) && tick >= opts.dropHostAtTick) {
      phones[0].t.close();
      live = live.filter((p) => p !== phones[0]);
    }
    await flush();
    if (frame % 4 === 0 && opts.latencyMs) await new Promise((r) => setTimeout(r, opts.latencyMs));
    if (live.every((p) => p.s.sim.isComplete())) break;
  }
  return { setup, phones, live };
}

describe('online races (lockstep)', () => {
  it('every phone sees the identical race, and it matches the server replay', async () => {
    const { setup, phones } = await race(1234);
    const hashes = phones.map((p) => p.s.sim.result().hash);
    expect(new Set(hashes).size).toBe(1);
    expect(phones.every((p) => p.s.sim.isComplete())).toBe(true);
    const host = phones[0].s;
    // Everyone pressed something, and the presses were confirmed.
    expect(host.confirmed.length).toBeGreaterThanOrEqual(6);
    const server = runRace(setup, gameData, sanitizeInputs(host.confirmed, setup, 7200));
    expect(server.hash).toBe(hashes[0]);
  }, 30000);

  it('an owner cannot press another owner\'s buttons', async () => {
    const { setup, seats } = room(77);
    const hub = new MemoryHub();
    let now = 0;
    const tA = hub.transport({ ownerId: 'a-owner', name: 'a', role: 'racer' });
    const tB = hub.transport({ ownerId: 'b-owner', name: 'b', role: 'racer' });
    const host = new NetRaceSession(setup, gameData, { me: 'a-owner', myTrap: seats[0].trap, hostOwner: 'a-owner', seats, transport: tA, now: () => now });
    for (let i = 0; i < 60 * (COUNTDOWN_SECONDS + 1); i++) { now += 1000 / 60; host.advance(1 / 60); }
    const victim = seats.find((s) => s.ownerId === 'c-owner')!.trap;
    tB.send('in', { owner: 'b-owner', trap: victim, action: 'burst' });
    await flush();
    expect(host.confirmed.filter((i) => i.trap === victim)).toHaveLength(0);
  });

  it('the race carries on when the host drops out', async () => {
    const { setup, live } = await race(4321, { dropHostAtTick: 600 });
    const hashes = live.map((p) => p.s.sim.result().hash);
    expect(live.every((p) => p.s.sim.isComplete())).toBe(true);
    expect(new Set(hashes).size).toBe(1);
    const newHost = live.find((p) => p.s.isHost)!;
    expect(newHost.id).toBe('b-owner');
    expect(runRace(setup, gameData, sanitizeInputs(newHost.s.confirmed, setup, 7200)).hash).toBe(hashes[0]);
  }, 60000);
});
