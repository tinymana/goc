// GREYHOUND OWNERS CLUB — server (Supabase edge function `goc`, project tiny-mana-jams).
// Owners sign in with a name, nationality and 4-digit PIN (bcrypt, lockout after 5 misses),
// keep their kennel in the cloud, meet in race rooms (private PIN rooms and public races on a
// timer), and the server builds every field and replays every race from the owners' button
// presses to write the official result. Clients never submit a result.
//
// Deploy: npm run server:bundle, commit and push, then deploy a one-line index.ts that imports this file
// from raw.githubusercontent.com at that commit (as the studio's other functions do), verify_jwt off
// (this function checks its own session tokens, like the studio's other games).

import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js';
import { buildRoomSetup, gameData, runRace, sanitizeInputs, MAX_OWNERS } from './sim.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 4, idle_timeout: 20 });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const PUBLIC_COUNTDOWN_S = 40;
const MAX_RACE_TICKS = 60 * 120;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const fail = (status: number, msg: string): never => {
  throw new HttpError(status, msg);
};

type Body = Record<string, unknown>;
const str = (b: Body, k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

async function auth(b: Body) {
  const token = str(b, 'token');
  if (!/^[0-9a-f-]{36}$/i.test(token)) fail(401, 'Please sign in again.');
  const rows = await sql`
    update goc.sessions s set last_used = now()
      from goc.owners o
     where s.token = ${token} and o.id = s.owner_id
    returning o.id, o.name, o.nationality`;
  if (!rows.length) fail(401, 'Please sign in again.');
  await sql`update goc.owners set last_seen = now() where id = ${rows[0].id}`;
  return rows[0] as { id: string; name: string; nationality: string };
}

function checkName(name: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._'-]{1,15}$/.test(name)) fail(400, 'Owner names are 2–16 letters or numbers.');
}
function checkPin(pin: string) {
  if (!/^\d{4}$/.test(pin)) fail(400, 'Your PIN is 4 digits.');
}

async function roomView(roomId: string) {
  const [room] = await sql`select id, kind, pin, host_owner, status, track, distance, starts_at, race_seed, setup, seats, started_at, finished_at from goc.rooms where id = ${roomId}`;
  if (!room) fail(404, 'That room has closed.');
  const entries = await sql`
    select e.owner_id, o.name, o.nationality, e.role, e.joined_at,
           e.dog->>'name' as dog_name, e.dog->'look' as dog_look, e.dog->>'runningStyle' as dog_style
      from goc.room_entries e join goc.owners o on o.id = e.owner_id
     where e.room_id = ${roomId} and e.left_at is null
     order by e.joined_at`;
  const [race] = await sql`select result, hash from goc.races where room_id = ${roomId}`;
  return { room, entries, race: race ?? null, now: new Date().toISOString() };
}

async function join(roomId: string, ownerId: string, dog: unknown, spectator: boolean) {
  const [room] = await sql`select status from goc.rooms where id = ${roomId} for update`;
  if (!room) fail(404, 'That room has closed.');
  if (!spectator && room.status !== 'open') fail(409, 'That race has already started. You can watch it.');
  if (spectator && !['open', 'racing'].includes(room.status)) fail(409, 'That race is over.');
  if (!spectator) {
    if (!dog || typeof dog !== 'object') fail(400, 'Choose a dog to enter.');
    const [{ n }] = await sql`select count(*)::int as n from goc.room_entries where room_id = ${roomId} and role = 'racer' and left_at is null and owner_id <> ${ownerId}`;
    if (n >= MAX_OWNERS) fail(409, 'That race is full (8 owners).');
  }
  await sql`
    insert into goc.room_entries (room_id, owner_id, role, dog)
    values (${roomId}, ${ownerId}, ${spectator ? 'spectator' : 'racer'}, ${spectator ? null : sql.json(dog as object)})
    on conflict (room_id, owner_id) do update set role = excluded.role, dog = excluded.dog, left_at = null, joined_at = now()`;
}

async function handle(b: Body) {
  const op = str(b, 'op');
  switch (op) {
    case 'signup': {
      const name = str(b, 'name'), pin = str(b, 'pin');
      const nat = (str(b, 'nationality') || 'US').toUpperCase().slice(0, 2);
      checkName(name);
      checkPin(pin);
      try {
        const [o] = await sql`
          insert into goc.owners (name, nationality, pin_hash)
          values (${name}, ${nat}, extensions.crypt(${pin}, extensions.gen_salt('bf', 8)))
          returning id, name, nationality`;
        const [s] = await sql`insert into goc.sessions (owner_id) values (${o.id}) returning token`;
        return { token: s.token, owner: o, kennel: null };
      } catch (e) {
        if (String((e as Error).message).includes('goc_owners_name_ci')) fail(409, 'That owner name is taken. Sign in, or pick another.');
        throw e;
      }
    }
    case 'login': {
      const name = str(b, 'name'), pin = str(b, 'pin');
      checkName(name);
      checkPin(pin);
      const [o] = await sql`select id, name, nationality, locked_until, (pin_hash = extensions.crypt(${pin}, pin_hash)) as ok from goc.owners where lower(name) = lower(${name})`;
      if (!o) fail(404, 'No owner by that name. Create one?');
      if (o.locked_until && new Date(o.locked_until) > new Date()) fail(429, 'Too many wrong PINs. Try again in a few minutes.');
      if (!o.ok) {
        await sql`update goc.owners
                     set failed_pins = case when failed_pins + 1 >= 5 then 0 else failed_pins + 1 end,
                         locked_until = case when failed_pins + 1 >= 5 then now() + interval '10 minutes' else null end
                   where id = ${o.id}`;
        fail(403, 'Wrong PIN.');
      }
      await sql`update goc.owners set failed_pins = 0, locked_until = null, last_seen = now() where id = ${o.id}`;
      const [s] = await sql`insert into goc.sessions (owner_id) values (${o.id}) returning token`;
      const [k] = await sql`select state, version, updated_at from goc.kennels where owner_id = ${o.id}`;
      return { token: s.token, owner: { id: o.id, name: o.name, nationality: o.nationality }, kennel: k ?? null };
    }
    case 'me': {
      const me = await auth(b);
      const [k] = await sql`select version, updated_at from goc.kennels where owner_id = ${me.id}`;
      return { owner: me, kennel: k ?? null };
    }
    case 'getKennel': {
      const me = await auth(b);
      const [k] = await sql`select state, version, updated_at from goc.kennels where owner_id = ${me.id}`;
      return { kennel: k ?? null };
    }
    case 'saveKennel': {
      const me = await auth(b);
      const state = b.state;
      if (!state || typeof state !== 'object') fail(400, 'Nothing to save.');
      if (JSON.stringify(state).length > 3_000_000) fail(413, 'Kennel save too large.');
      const [k] = await sql`
        insert into goc.kennels (owner_id, state) values (${me.id}, ${sql.json(state as object)})
        on conflict (owner_id) do update set state = excluded.state, version = goc.kennels.version + 1, updated_at = now()
        returning version, updated_at`;
      return { version: k.version, updated_at: k.updated_at };
    }
    case 'lobby': {
      await auth(b);
      await sql`select goc.expire_rooms()`;
      const rooms = await sql`
        select r.id, r.kind, r.status, r.starts_at, r.started_at, r.track, r.distance, h.name as host_name,
               count(e.owner_id) filter (where e.role = 'racer' and e.left_at is null)::int as racers,
               coalesce(json_agg(json_build_object('name', o.name, 'nationality', o.nationality))
                        filter (where e.role = 'racer' and e.left_at is null), '[]') as owners
          from goc.rooms r
          left join goc.owners h on h.id = r.host_owner
          left join goc.room_entries e on e.room_id = r.id
          left join goc.owners o on o.id = e.owner_id
         where r.kind = 'public' and (r.status = 'open' or (r.status = 'racing' and r.started_at > now() - interval '90 seconds'))
         group by r.id, h.name
         order by r.status, r.starts_at
         limit 20`;
      const recent = await sql`
        select r.id, r.finished_at, x.result->'order'->0->>'name' as winner, x.result->>'winningTime' as time
          from goc.rooms r join goc.races x on x.room_id = r.id
         where r.finished_at > now() - interval '2 hours'
         order by r.finished_at desc limit 8`;
      return { rooms, recent, now: new Date().toISOString() };
    }
    case 'quickRace': {
      const me = await auth(b);
      return await sql.begin(async (tx) => {
        const [open] = await tx`
          select r.id from goc.rooms r
           where r.kind = 'public' and r.status = 'open' and r.starts_at > now() + interval '8 seconds'
             and (select count(*) from goc.room_entries e where e.room_id = r.id and e.role = 'racer' and e.left_at is null) < ${MAX_OWNERS}
           order by r.starts_at limit 1 for update skip locked`;
        let roomId = open?.id as string | undefined;
        if (!roomId) {
          const [r] = await tx`insert into goc.rooms (kind, host_owner, starts_at) values ('public', ${me.id}, now() + make_interval(secs => ${PUBLIC_COUNTDOWN_S})) returning id`;
          roomId = r.id;
        }
        await join(roomId!, me.id, b.dog, false);
        return { roomId };
      });
    }
    case 'createRoom': {
      const me = await auth(b);
      for (let i = 0; i < 12; i++) {
        const pin = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        try {
          const [r] = await sql`insert into goc.rooms (kind, pin, host_owner) values ('private', ${pin}, ${me.id}) returning id, pin`;
          if (b.dog) await join(r.id, me.id, b.dog, false);
          else await join(r.id, me.id, null, true);
          return { roomId: r.id, pin: r.pin };
        } catch (e) {
          if (!String((e as Error).message).includes('goc_rooms_open_pin')) throw e;
        }
      }
      fail(503, 'Could not find a free PIN. Try again.');
      return null;
    }
    case 'joinRoom': {
      const me = await auth(b);
      const pin = str(b, 'pin');
      let roomId = str(b, 'roomId');
      if (pin) {
        checkPin(pin);
        const [r] = await sql`select id from goc.rooms where pin = ${pin} and status in ('open', 'racing')`;
        if (!r) fail(404, 'No open room with that PIN.');
        roomId = r.id;
      }
      if (!roomId) fail(400, 'Which room?');
      await join(roomId, me.id, b.dog ?? null, !!b.spectator || !b.dog);
      return { roomId };
    }
    case 'leaveRoom': {
      const me = await auth(b);
      const roomId = str(b, 'roomId');
      await sql.begin(async (tx) => {
        await tx`update goc.room_entries set left_at = now() where room_id = ${roomId} and owner_id = ${me.id}`;
        const [r] = await tx`select host_owner, status from goc.rooms where id = ${roomId} for update`;
        if (r && r.status === 'open' && r.host_owner === me.id) {
          const [next] = await tx`select owner_id from goc.room_entries where room_id = ${roomId} and left_at is null and role = 'racer' order by joined_at limit 1`;
          if (next) await tx`update goc.rooms set host_owner = ${next.owner_id} where id = ${roomId}`;
          else await tx`update goc.rooms set status = 'abandoned' where id = ${roomId}`;
        }
      });
      return { ok: true };
    }
    case 'room': {
      await auth(b);
      return await roomView(str(b, 'roomId'));
    }
    case 'startRace': {
      const me = await auth(b);
      const roomId = str(b, 'roomId');
      return await sql.begin(async (tx) => {
        const [r] = await tx`select * from goc.rooms where id = ${roomId} for update`;
        if (!r) fail(404, 'That room has closed.');
        if (r.status === 'racing' && r.setup) return { setup: r.setup, seats: r.seats, hostOwner: r.host_owner };
        if (r.status !== 'open') fail(409, 'That race is over.');
        const runners = await tx`
          select e.owner_id, o.name, e.dog from goc.room_entries e join goc.owners o on o.id = e.owner_id
           where e.room_id = ${roomId} and e.role = 'racer' and e.left_at is null order by e.joined_at limit ${MAX_OWNERS}`;
        const isRacer = runners.some((x) => x.owner_id === me.id);
        const due = r.kind === 'public' && r.starts_at && new Date(r.starts_at).getTime() <= Date.now() + 1000;
        const canStart = r.host_owner === me.id || (due && isRacer);
        if (!canStart) fail(403, 'Only the host can start this race.');
        if (!runners.length) fail(409, 'Nobody has entered a dog yet.');
        const seed = Math.floor(Math.random() * 4294967296);
        const { setup, seats } = buildRoomSetup(seed, runners.map((x) => ({ ownerId: x.owner_id, ownerName: x.name, dog: x.dog })), gameData, r.track, r.distance);
        // Whoever starts the race keeps its clock (the host when there is one).
        const clockOwner = isRacer || r.host_owner === me.id ? me.id : r.host_owner;
        await tx`update goc.rooms set status = 'racing', race_seed = ${seed}, setup = ${sql.json(setup)}, seats = ${sql.json(seats)},
                   host_owner = ${clockOwner}, started_at = now() where id = ${roomId}`;
        return { setup, seats, hostOwner: clockOwner };
      });
    }
    case 'submitRace': {
      const me = await auth(b);
      const roomId = str(b, 'roomId');
      const [done] = await sql`select result, hash from goc.races where room_id = ${roomId}`;
      if (done) return { result: done.result, hash: done.hash, duplicate: true };
      const [r] = await sql`select status, setup from goc.rooms where id = ${roomId}`;
      if (!r || !r.setup) fail(404, 'No race to check.');
      const [member] = await sql`select 1 from goc.room_entries where room_id = ${roomId} and owner_id = ${me.id}`;
      if (!member) fail(403, 'You were not in this race.');
      const inputs = sanitizeInputs(Array.isArray(b.inputLog) ? (b.inputLog as never[]) : [], r.setup, MAX_RACE_TICKS);
      const result = runRace(r.setup, gameData, inputs);
      await sql.begin(async (tx) => {
        await tx`insert into goc.races (room_id, setup, input_log, result, hash, submitted_by)
                 values (${roomId}, ${sql.json(r.setup)}, ${sql.json(inputs)}, ${sql.json(result)}, ${result.hash}, ${me.id})
                 on conflict (room_id) do nothing`;
        await tx`update goc.rooms set status = 'finished', finished_at = now() where id = ${roomId}`;
      });
      const [stored] = await sql`select result, hash from goc.races where room_id = ${roomId}`;
      return { result: stored.result, hash: stored.hash };
    }
    default:
      fail(400, `Unknown op ${op}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = (await req.json()) as Body;
    const out = await handle(body);
    return new Response(JSON.stringify(out), { headers: { ...CORS, 'Content-Type': 'application/json' } });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof HttpError ? e.message : 'Server error';
    if (status === 500) console.error(e);
    return new Response(JSON.stringify({ error: message }), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
