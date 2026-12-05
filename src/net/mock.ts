// ?net=mock: an in-browser stand-in for the `goc` edge function, for testing the
// online screens without a network (and in headless browsers). Same field builder
// and race replay as the real server; a few bot owners keep the lobby busy.

import gameData from '../data';
import { generateRaceSetup } from '../sim/generate';
import { buildRoomSetup, sanitizeInputs, MAX_OWNERS } from '../sim/multiplayer';
import { runRace } from '../sim/race';
import type { Greyhound, RaceResult } from '../sim/types';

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
let kennelSave: unknown = null;
let n = 0;
const id = () => `m-${++n}-${Math.random().toString(36).slice(2, 8)}`;

function botRoom() {
  const bots: [string, string][] = [['SpeedyPete', 'IE'], ['RailQueen', 'AU'], ['NeonNana', 'GB']];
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
      if (owners.some((o) => o.name.toLowerCase() === String(b.name).toLowerCase())) throw err(409, 'That owner name is taken. Sign in, or pick another.');
      const o = { id: id(), name: String(b.name), nationality: String(b.nationality ?? 'US'), pin: String(b.pin) };
      owners.push(o);
      const t = crypto.randomUUID();
      tokens.set(t, o.id);
      return { token: t, owner: { id: o.id, name: o.name, nationality: o.nationality }, kennel: null };
    }
    case 'login': {
      const o = owners.find((x) => x.name.toLowerCase() === String(b.name).toLowerCase());
      if (!o) throw err(404, 'No owner by that name. Create one?');
      if (o.pin !== b.pin) throw err(403, 'Wrong PIN.');
      const t = crypto.randomUUID();
      tokens.set(t, o.id);
      return { token: t, owner: { id: o.id, name: o.name, nationality: o.nationality }, kennel: kennelSave ? { state: kennelSave, version: 1, updated_at: new Date().toISOString() } : null };
    }
    case 'saveKennel':
      me(b);
      kennelSave = b.state;
      return { version: 1 };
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
      join(r, o, b.dog as Greyhound);
      // In the mock the newest human hosts, so the race can start from this phone.
      r.host_owner = o.id;
      r.starts_at = new Date(Date.now() + 20_000).toISOString();
      return { roomId: r.id };
    }
    case 'createRoom': {
      const o = me(b);
      const r: MRoom = { id: id(), kind: 'private', pin: String(1000 + Math.floor(Math.random() * 9000)), host_owner: o.id, status: 'open', track: 'palmValley', distance: 480, starts_at: null, setup: null, seats: null, entries: [], race: null, started_at: null };
      rooms.push(r);
      join(r, o, (b.dog as Greyhound) ?? null);
      return { roomId: r.id, pin: r.pin };
    }
    case 'joinRoom': {
      const o = me(b);
      const r = rooms.find((x) => (b.pin ? x.pin === b.pin : x.id === b.roomId) && (x.status === 'open' || x.status === 'racing'));
      if (!r) throw err(404, 'No open room with that PIN.');
      join(r, o, b.spectator ? null : ((b.dog as Greyhound) ?? null));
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
    default:
      throw err(400, `Unknown op ${op}`);
  }
}
