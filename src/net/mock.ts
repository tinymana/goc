// ?net=mock: an in-browser stand-in for the `goc` edge function, for testing the
// online screens without a network (and in headless browsers). Same field builder
// and race replay as the real server; a few bot owners keep the lobby busy.

import gameData from '../data';
import { generateRaceSetup } from '../sim/generate';
import { buildRoomSetup, sanitizeInputs, MAX_OWNERS } from '../sim/multiplayer';
import { runRace } from '../sim/race';
import type { Greyhound, RaceResult } from '../sim/types';
import { slotTimes } from '../game/channel';
import { channelSeedFor, channelSlotsIn, entryFromKennel, newOnlineKennel, onlineRoomsIn, parseSync, syncKennel, type StoredKennel } from '../server/kennelServer';

export const MOCK = typeof location !== 'undefined' && new URLSearchParams(location.search).get('net') === 'mock';

interface MOwner { id: string; name: string; nationality: string; pin: string }
interface MEntry { owner_id: string; name: string; nationality: string; role: 'racer' | 'spectator'; dog: Greyhound | null; joined_at: number }
interface MRoom {
  id: string; kind: 'private' | 'public'; pin: string | null; host_owner: string | null; status: string; track: string; distance: number;
  starts_at: string | null; setup: unknown; seats: unknown; entries: MEntry[]; race: { result: RaceResult; hash: string } | null; started_at: string | null;
}

const owners: MOwner[] = [];
const tokens = new Map<string, string>();
const rooms: MRoom[] = [];
const kennels = new Map<string, StoredKennel>();
const kennelOf = (ownerId: string) => {
  let k = kennels.get(ownerId);
  if (!k) kennels.set(ownerId, (k = newOnlineKennel((Math.random() * 4294967296) >>> 0)));
  return k;
};
const kennelOut = (k: StoredKennel) => ({ state: structuredClone(k.state), version: k.version, updated_at: new Date().toISOString() });
function dogFrom(o: MOwner, dogId: unknown): Greyhound {
  const d = entryFromKennel(structuredClone(kennelOf(o.id).state), dogId);
  if (typeof d === 'string') throw err(409, d);
  return d;
}
async function seedsFor(slots: number[]) {
  const out = new Map<number, number>();
  for (const n of slots) if (Date.now() >= slotTimes(n).closes) out.set(n, await channelSeedFor('mock-secret', n));
  return out;
}
let n = 0;
const id = () => `m-${++n}-${Math.random().toString(36).slice(2, 8)}`;

function botRoom() {
  const bots: [string, string][] = [['SPD', 'IE'], ['RQ', 'AU'], ['NNA', 'GB']];
  const field = generateRaceSetup(4242, gameData, {}).entries;
  const room: MRoom = { id: id(), kind: 'public', pin: null, host_owner: null, status: 'open', track: 'palmValley', distance: 480,
    starts_at: new Date(Date.now() + 75_000).toISOString(), setup: null, seats: null, entries: [], race: null, started_at: null };
  bots.forEach(([name, nat], i) => {
    const o = { id: id(), name, nationality: nat, pin: '0000' };
    owners.push(o);
    room.entries.push({ owner_id: o.id, name, nationality: nat, role: 'racer', dog: field[i].dog, joined_at: Date.now() - 10000 + i });
  });
  room.host_owner = room.entries[0].owner_id;
  rooms.push(room);
}
if (MOCK) botRoom();

const err = (status: number, error: string) => Object.assign(new Error(error), { status });

function me(b: Record<string, unknown>): MOwner {
  const oid = tokens.get(String(b.token));
  const o = owners.find((x) => x.id === oid);
  if (!o) throw err(401, 'Please sign in again.');
  return o;
}
function view(r: MRoom) {
  return {
    room: { id: r.id, kind: r.kind, pin: r.pin, host_owner: r.host_owner, status: r.status, track: r.track, distance: r.distance, starts_at: r.starts_at, setup: r.setup, seats: r.seats, started_at: r.started_at },
    entries: r.entries.map((e) => ({ owner_id: e.owner_id, name: e.name, nationality: e.nationality, role: e.role, dog_name: e.dog?.name ?? null, dog_look: e.dog?.look ?? null, dog_style: e.dog?.runningStyle ?? null })),
    race: r.race, now: new Date().toISOString(),
  };
}
function join(r: MRoom, o: MOwner, dog: Greyhound | null) {
  if (dog && r.status !== 'open') throw err(409, 'That race has already started. You can watch it.');
  if (dog && r.entries.filter((e) => e.role === 'racer' && e.owner_id !== o.id).length >= MAX_OWNERS) throw err(409, 'That race is full (8 owners).');
  r.entries = r.entries.filter((e) => e.owner_id !== o.id);
  r.entries.push({ owner_id: o.id, name: o.name, nationality: o.nationality, role: dog ? 'racer' : 'spectator', dog, joined_at: Date.now() });
}

export async function mockApi(op: string, b: Record<string, unknown>): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 120));
  switch (op) {
    case 'signup': {
      const ini = String(b.initials).toUpperCase();
      if (!/^[A-Z]{2,3}$/.test(ini)) throw err(400, 'Initials are 2 or 3 letters.');
      if (owners.some((o) => o.name === ini && o.pin === b.pin)) throw err(409, 'Those initials and PIN are taken. Pick a different PIN.');
      const o = { id: id(), name: ini, nationality: String(b.nationality ?? 'US'), pin: String(b.pin) };
      owners.push(o);
      const t = crypto.randomUUID();
      tokens.set(t, o.id);
      return { token: t, owner: { id: o.id, name: o.name, nationality: o.nationality }, kennel: kennelOut(kennelOf(o.id)) };
    }
    case 'login': {
      const o = owners.find((x) => x.name === String(b.initials).toUpperCase() && x.pin === b.pin);
      if (!o) throw err(403, 'No owner with those initials and PIN.');
      const t = crypto.randomUUID();
      tokens.set(t, o.id);
      return { token: t, owner: { id: o.id, name: o.name, nationality: o.nationality }, kennel: kennelOut(kennelOf(o.id)) };
    }
    case 'getKennel':
      return { kennel: kennelOut(kennelOf(me(b).id)) };
    case 'kennelSync': {
      const o = me(b);
      const req = parseSync(JSON.parse(JSON.stringify(b)));
      if (typeof req === 'string') throw err(400, req);
      const results = new Map<string, { dogId: string; position: number; time: number }>();
      for (const roomId of onlineRoomsIn(req.actions)) {
        const r = rooms.find((x) => x.id === roomId);
        const trap = ((r?.seats ?? []) as { ownerId: string; trap: number }[]).find((x) => x.ownerId === o.id)?.trap;
        const row = trap ? r?.race?.result.order.find((x) => x.trap === trap) : null;
        if (row) results.set(roomId, { dogId: row.dogId, position: row.position, time: row.time });
      }
      const seeds = await seedsFor(channelSlotsIn(req.actions));
      const k = structuredClone(kennelOf(o.id));
      const { store, res } = syncKennel(k, req, { now: Date.now(), online: (id) => results.get(id) ?? null, channelSeed: (n) => seeds.get(n) ?? null });
      if (store) kennels.set(o.id, store);
      return JSON.parse(JSON.stringify(res));
    }
    case 'resetKennel': {
      const o = me(b);
      const old = kennelOf(o.id);
      const k = newOnlineKennel((Math.random() * 4294967296) >>> 0);
      k.version = old.version + 1;
      kennels.set(o.id, k);
      return { kennel: kennelOut(k) };
    }
    case 'channelSeeds': {
      me(b);
      const slots = Array.isArray(b.slots) ? (b.slots as unknown[]).filter((x): x is number => Number.isInteger(x)) : [];
      return { seeds: Object.fromEntries(await seedsFor(slots)) };
    }
    case 'lobby': {
      me(b);
      if (!rooms.some((r) => r.kind === 'public' && r.status === 'open')) botRoom();
      return {
        rooms: rooms.filter((r) => r.kind === 'public' && (r.status === 'open' || r.status === 'racing')).map((r) => ({
          id: r.id, kind: r.kind, status: r.status, starts_at: r.starts_at, started_at: r.started_at, track: r.track, distance: r.distance,
          host_name: r.entries[0]?.name, racers: r.entries.filter((e) => e.role === 'racer').length,
          owners: r.entries.filter((e) => e.role === 'racer').map((e) => ({ name: e.name, nationality: e.nationality })),
        })),
        recent: rooms.filter((r) => r.race).map((r) => ({ id: r.id, winner: r.race!.result.order[0].name, time: String(r.race!.result.winningTime) })),
        now: new Date().toISOString(),
      };
    }
    case 'quickRace': {
      const o = me(b);
      let r = rooms.find((x) => x.kind === 'public' && x.status === 'open' && x.entries.filter((e) => e.role === 'racer').length < MAX_OWNERS);
      if (!r) {
        botRoom();
        r = rooms[rooms.length - 1];
      }
      join(r, o, dogFrom(o, b.dogId));
      // In the mock the newest human hosts, so the race can start from this phone.
      r.host_owner = o.id;
      r.starts_at = new Date(Date.now() + 20_000).toISOString();
      return { roomId: r.id };
    }
    case 'createRoom': {
      const o = me(b);
      const r: MRoom = { id: id(), kind: 'private', pin: String(1000 + Math.floor(Math.random() * 9000)), host_owner: o.id, status: 'open', track: 'palmValley', distance: 480, starts_at: null, setup: null, seats: null, entries: [], race: null, started_at: null };
      rooms.push(r);
      join(r, o, b.dogId ? dogFrom(o, b.dogId) : null);
      return { roomId: r.id, pin: r.pin };
    }
    case 'joinRoom': {
      const o = me(b);
      const r = rooms.find((x) => (b.pin ? x.pin === b.pin : x.id === b.roomId) && (x.status === 'open' || x.status === 'racing'));
      if (!r) throw err(404, 'No open room with that PIN.');
      join(r, o, b.spectator || !b.dogId ? null : dogFrom(o, b.dogId));
      return { roomId: r.id };
    }
    case 'leaveRoom': {
      const o = me(b);
      const r = rooms.find((x) => x.id === b.roomId);
      if (r) r.entries = r.entries.filter((e) => e.owner_id !== o.id);
      return { ok: true };
    }
    case 'room': {
      me(b);
      const r = rooms.find((x) => x.id === b.roomId);
      if (!r) throw err(404, 'That room has closed.');
      return view(r);
    }
    case 'startRace': {
      const o = me(b);
      const r = rooms.find((x) => x.id === b.roomId)!;
      if (r.status === 'racing') return { setup: r.setup, seats: r.seats, hostOwner: r.host_owner };
      if (r.host_owner !== o.id) throw err(403, 'Only the host can start this race.');
      const runners = r.entries.filter((e) => e.role === 'racer' && e.dog).map((e) => ({ ownerId: e.owner_id, ownerName: e.name, dog: e.dog! }));
      const seed = Math.floor(Math.random() * 4294967296);
      const { setup, seats } = buildRoomSetup(seed, runners, gameData);
      Object.assign(r, { status: 'racing', setup: JSON.parse(JSON.stringify(setup)), seats, started_at: new Date().toISOString(), host_owner: o.id });
      return { setup: r.setup, seats, hostOwner: o.id };
    }
    case 'submitRace': {
      me(b);
      const r = rooms.find((x) => x.id === b.roomId)!;
      if (!r.race) {
        const setup = r.setup as Parameters<typeof runRace>[0];
        const result = runRace(setup, gameData, sanitizeInputs((b.inputLog as never[]) ?? [], setup, 7200));
        r.race = { result, hash: result.hash };
        r.status = 'finished';
      }
      return r.race;
    }
    case 'myRoom': {
      const o = me(b);
      const r = [...rooms].reverse().find((x) => x.entries.some((e) => e.owner_id === o.id) && ['open', 'racing', 'finished'].includes(x.status));
      return { room: r ? { id: r.id, status: r.status } : null };
    }
    case 'rankings': {
      const rows: { owner: MOwner | undefined; dogId: string; dog: string; look: unknown; position: number; time: number }[] = [];
      for (const r of rooms) {
        if (!r.race) continue;
        const seats = (r.seats ?? []) as { ownerId: string; trap: number }[];
        const setup = r.setup as { entries: { trap: number; dog: Greyhound }[] };
        for (const row of r.race.result.order) {
          const ownerId = seats.find((x) => x.trap === row.trap)?.ownerId;
          if (!ownerId) continue;
          rows.push({ owner: owners.find((x) => x.id === ownerId), dogId: row.dogId, dog: row.name, look: setup.entries.find((e) => e.trap === row.trap)?.dog.look, position: row.position, time: row.time });
        }
      }
      const group = <K,>(key: (x: (typeof rows)[number]) => K) => {
        const m = new Map<K, (typeof rows)>();
        for (const x of rows) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
        return [...m.values()];
      };
      const stat = (xs: typeof rows) => ({ races: xs.length, wins: xs.filter((x) => x.position === 1).length, places: xs.filter((x) => x.position <= 3).length, best: Math.min(...xs.map((x) => x.time)) });
      const ownersOut = group((x) => x.owner?.id).map((xs) => ({ id: xs[0].owner?.id, name: xs[0].owner?.name, nationality: xs[0].owner?.nationality, ...stat(xs) })).sort((a, b) => b.wins - a.wins || b.places - a.places);
      const dogs = group((x) => x.dogId).map((xs) => ({ dog_id: xs[0].dogId, name: xs[0].dog, look: xs[0].look, owner: xs[0].owner?.name, nationality: xs[0].owner?.nationality, ...stat(xs) })).sort((a, b) => b.wins - a.wins || a.best - b.best);
      const fastest = [...rows].sort((a, b) => a.time - b.time).slice(0, 10).map((x) => ({ name: x.dog, look: x.look, owner: x.owner?.name, nationality: x.owner?.nationality, time: x.time }));
      const tok = tokens.get(String(b.token));
      const mine = tok ? { id: tok, ...stat(rows.filter((x) => x.owner?.id === tok)) } : null;
      return { owners: ownersOut, dogs, fastest, mine };
    }
    default:
      throw err(400, `Unknown op ${op}`);
  }
}
