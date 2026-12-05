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

interface RaceOpts {
  dropHostAtTick?: number;
  latencyMs?: number;
  /** This owner's phone reloads at `tick` and rejoins `gapFrames` later. */
  reload?: { id: string; tick: number; gapFrames: number };
}

async function race(seed: number, opts: RaceOpts = {}) {
  const { setup, seats } = room(seed);
  const hub = new MemoryHub(opts.latencyMs ?? 0);
  let now = 0;
  const clock = () => now;
  const mk = (id: string, role: Member['role'], rejoin = false) => {
    const t = hub.transport({ ownerId: id, name: id, role });
    const seat = seats.find((s) => s.ownerId === id);
    return { id, t, s: new NetRaceSession(JSON.parse(JSON.stringify(setup)), gameData, { me: id, myTrap: seat?.trap ?? null, hostOwner: 'a-owner', seats, transport: t, now: clock, rejoin }) };
  };
  const phones = [mk('a-owner', 'racer'), mk('b-owner', 'racer'), mk('c-owner', 'racer'), mk('z-watcher', 'spectator')];
  let live = phones;
  const byId = (id: string) => live.find((p) => p.id === id);
  let reloadedAt: number | null = null;
  let burst = false;
  for (let frame = 0; frame < 60 * 70; frame++) {
    now += 1000 / 60;
    for (const p of live) p.s.advance(1 / 60);
    // Owners press their buttons at different moments (by the furthest-along phone's tick).
    const tick = Math.max(...live.map((p) => p.s.sim.tick));
    const press = (id: string, a: 'encourage' | 'settle') => byId(id)?.s.input(a);
    if (tick === 30) press('b-owner', 'encourage');
    if (tick === 45) press('a-owner', 'encourage');
    if (tick === 400) press('c-owner', 'settle');
    if (tick === 700) press('b-owner', 'settle');
    if (tick >= 1450 && !burst) {
      burst = true;
      for (const p of live) p.s.input('burst');
    }
    if (opts.dropHostAtTick && byId('a-owner') && tick >= opts.dropHostAtTick) {
      byId('a-owner')!.t.close();
      live = live.filter((p) => p.id !== 'a-owner');
    }
    const r = opts.reload;
    if (r && reloadedAt === null && tick >= r.tick) {
      byId(r.id)!.t.close();
      live = live.filter((p) => p.id !== r.id);
      reloadedAt = frame;
    }
    if (r && reloadedAt !== null && frame === reloadedAt + r.gapFrames) live = [...live, mk(r.id, 'racer', true)];
    await flush();
    if (frame % 4 === 0 && opts.latencyMs) await new Promise((res) => setTimeout(res, opts.latencyMs));
    if (live.every((p) => p.s.sim.isComplete()) && (!r || live.some((p) => p.id === r.id))) break;
  }
  return { setup, phones, live };
}

describe('online races (lockstep)', () => {
  it('every phone sees the identical race, and it matches the server replay', async () => {
    const { setup, phones } = await race(1234);
    const hashes = phones.map((p) => p.s.sim.result().hash);
    expect(new Set(hashes).size).toBe(1);
    expect(phones.every((p) => p.s.sim.isComplete())).toBe(true);
    // Nobody grabbed the clock at the off: the host kept it all race.
    expect(phones.filter((p) => p.s.isHost).map((p) => p.id)).toEqual(['a-owner']);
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

  it('an owner who reloads mid-race rejoins, catches up and still rides their dog', async () => {
    const { setup, live } = await race(555, { reload: { id: 'c-owner', tick: 500, gapFrames: 120 } });
    expect(live.every((p) => p.s.sim.isComplete())).toBe(true);
    const hashes = live.map((p) => p.s.sim.result().hash);
    expect(new Set(hashes).size).toBe(1);
    const host = live.find((p) => p.s.isHost)!;
    expect(host.id).toBe('a-owner');
    // c's burst after rejoining reached the host and counts.
    const cTrap = room(555).seats.find((s) => s.ownerId === 'c-owner')!.trap;
    expect(host.s.confirmed.some((i) => i.trap === cTrap && i.action === 'burst')).toBe(true);
    expect(runRace(setup, gameData, sanitizeInputs(host.s.confirmed, setup, 7200)).hash).toBe(hashes[0]);
  }, 60000);

  it('the host reloads: someone else keeps the clock and the old host follows', async () => {
    const { setup, live } = await race(808, { reload: { id: 'a-owner', tick: 600, gapFrames: 240 } });
    expect(live.every((p) => p.s.sim.isComplete())).toBe(true);
    const hashes = live.map((p) => p.s.sim.result().hash);
    expect(new Set(hashes).size).toBe(1);
    const hosts = live.filter((p) => p.s.isHost).map((p) => p.id);
    expect(hosts).toEqual(['b-owner']);
    const host = live.find((p) => p.id === 'b-owner')!;
    expect(runRace(setup, gameData, sanitizeInputs(host.s.confirmed, setup, 7200)).hash).toBe(hashes[0]);
  }, 60000);
});
