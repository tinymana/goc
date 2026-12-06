// GREYHOUND OWNERS CLUB — server (Supabase edge function `goc`, project tiny-mana-jams).
// Owners sign in arcade-style with initials (2-3 letters) and a 4-digit PIN; the pair identifies
// them (bcrypt; wrong PINs throttled per initials and per network address),
// keep their kennel in the cloud, meet in race rooms (private PIN rooms and public races on a
// timer), and the server builds every field and replays every race from the owners' button
// presses to write the official result. Clients never submit a result.
// The server also keeps the real copy of every online kennel: phones send the actions their owners
// took and the server replays them with the game's own rules (docs/ONLINE.md). Dogs are entered in
// races from that copy, never from what a phone says a dog is.
//
// Deploy: npm run server:bundle, commit and push, then deploy a one-line index.ts that imports this file
// from raw.githubusercontent.com at that commit (as the studio's other functions do), verify_jwt off
// (this function checks its own session tokens, like the studio's other games).

import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js';
import {
  buildRoomSetup, channelSeedFor, channelSlotsIn, entryFromKennel, gameData, newOnlineKennel, onlineRoomsIn, parseSync, runRace, sanitizeInputs, slotTimes, syncKennel, MAX_OWNERS,
} from './sim.js';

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

function initialsOf(b: Body) {
  const i = str(b, 'initials').toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(i)) fail(400, 'Initials are 2 or 3 letters.');
  return i;
}

// Wrong-PIN throttle: 10 misses on one set of initials, or 20 from one address, in 10 minutes
// locks that key for 10 minutes. Initials + PIN is the whole secret, so this is what stops guessing.
const LIMITS: Record<string, number> = { i: 10, ip: 20 };
async function guard(keys: string[]) {
  const [l] = await sql`select 1 from goc.pin_attempts where key = any(${keys}) and locked_until > now() limit 1`;
  if (l) fail(429, 'Too many wrong tries. Wait a few minutes and try again.');
}
async function miss(keys: string[]) {
  for (const key of keys) {
    const limit = LIMITS[key.split(':')[0]] ?? 10;
    await sql`
      insert into goc.pin_attempts as a (key, fails) values (${key}, 1)
      on conflict (key) do update set
        fails = case when a.window_start < now() - interval '10 minutes' then 1 when a.fails + 1 >= ${limit} then 0 else a.fails + 1 end,
        window_start = case when a.window_start < now() - interval '10 minutes' then now() else a.window_start end,
        locked_until = case when a.window_start >= now() - interval '10 minutes' and a.fails + 1 >= ${limit} then now() + interval '10 minutes' else a.locked_until end`;
  }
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

// ------------------------------------------------------------------ online kennels

type Kennel = { state: Record<string, unknown>; version: number; batches: string[] };
async function kennelOf(ownerId: string, lock = false, tx = sql): Promise<Kennel> {
  const rows = lock
    ? await tx`select state, version, batches from goc.kennels where owner_id = ${ownerId} for update`
    : await tx`select state, version, batches from goc.kennels where owner_id = ${ownerId}`;
  if (rows.length) return { state: rows[0].state, version: rows[0].version, batches: rows[0].batches ?? [] };
  // Every owner has an online kennel: made here, from the server's own seed.
  const k = newOnlineKennel(crypto.getRandomValues(new Uint32Array(1))[0]);
  const [r] = await tx`
    insert into goc.kennels (owner_id, state, version, batches) values (${ownerId}, ${sql.json(k.state)}, ${k.version}, '{}')
    on conflict (owner_id) do update set owner_id = excluded.owner_id
    returning state, version, batches`;
  return { state: r.state, version: r.version, batches: r.batches ?? [] };
}
const kennelOut = (k: Kennel) => ({ state: k.state, version: k.version, updated_at: new Date().toISOString() });

let channelSecret: string | null = null;
async function secret(): Promise<string> {
  if (!channelSecret) {
    const [r] = await sql`select value from goc.config where key = 'channel_secret'`;
    if (!r) fail(500, 'Server not set up.');
    channelSecret = r.value as string;
  }
  return channelSecret!;
}
/** Race Channel seeds for slots whose betting has closed (never earlier). */
async function channelSeeds(slots: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const now = Date.now();
  for (const n of slots.slice(0, 60)) {
    if (!Number.isInteger(n) || now < slotTimes(n).closes) continue;
    out.set(n, await channelSeedFor(await secret(), n));
  }
  return out;
}

async function dogFromKennel(ownerId: string, dogId: unknown) {
  const k = await kennelOf(ownerId);
  const dog = entryFromKennel(k.state, dogId);
  if (typeof dog === 'string') fail(409, dog);
  return dog;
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

async function handle(b: Body, ip: string) {
  const op = str(b, 'op');
  switch (op) {
    case 'signup': {
      const initials = initialsOf(b), pin = str(b, 'pin');
      const nat = (str(b, 'nationality') || 'US').toUpperCase().slice(0, 2);
      checkPin(pin);
      const keys = [`i:${initials}`, `ip:${ip}`];
      await guard(keys);
      const o = await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext(${'goc-initials:' + initials}))`;
        const [taken] = await tx`select 1 from goc.owners where upper(name) = ${initials} and pin_hash = extensions.crypt(${pin}, pin_hash) limit 1`;
        if (taken) return null;
        const [row] = await tx`
          insert into goc.owners (name, nationality, pin_hash)
          values (${initials}, ${nat}, extensions.crypt(${pin}, extensions.gen_salt('bf', 8)))
          returning id, name, nationality`;
        return row;
      });
      if (!o) {
        await miss(keys);
        fail(409, 'Those initials and PIN are taken. Pick a different PIN.');
      }
      const [s] = await sql`insert into goc.sessions (owner_id) values (${o!.id}) returning token`;
      const k = await kennelOf(o!.id);
      return { token: s.token, owner: o, kennel: kennelOut(k) };
    }
    case 'login': {
      const initials = initialsOf(b), pin = str(b, 'pin');
      checkPin(pin);
      const keys = [`i:${initials}`, `ip:${ip}`];
      await guard(keys);
      const [o] = await sql`select id, name, nationality from goc.owners where upper(name) = ${initials} and pin_hash = extensions.crypt(${pin}, pin_hash) order by created_at limit 1`;
      if (!o) {
        await miss(keys);
        fail(403, 'No owner with those initials and PIN.');
      }
      await sql`update goc.owners set last_seen = now() where id = ${o.id}`;
      const [s] = await sql`insert into goc.sessions (owner_id) values (${o.id}) returning token`;
      const k = await kennelOf(o.id);
      return { token: s.token, owner: { id: o.id, name: o.name, nationality: o.nationality }, kennel: kennelOut(k) };
    }
    case 'me': {
      const me = await auth(b);
      const [k] = await sql`select version, updated_at from goc.kennels where owner_id = ${me.id}`;
      return { owner: me, kennel: k ?? null };
    }
    case 'getKennel': {
      const me = await auth(b);
      return { kennel: kennelOut(await kennelOf(me.id)) };
    }
    case 'saveKennel':
      // Phones used to upload whole kennels; the server now keeps the real copy.
      fail(426, 'The game has been updated. Reload the page to carry on.');
      return null;
    case 'kennelSync': {
      const me = await auth(b);
      const req = parseSync(b);
      if (typeof req === 'string') fail(400, req);
      const r = req as Exclude<typeof req, string>;
      // What the actions need from the server: official online results and channel race seeds.
      const rooms = onlineRoomsIn(r.actions).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x));
      const results = new Map<string, { dogId: string; position: number; time: number }>();
      if (rooms.length) {
        const rows = await sql`select room_id, dog_id, position, time::float as time from goc.race_results where owner_id = ${me.id} and room_id = any(${rooms}::uuid[])`;
        for (const x of rows) results.set(x.room_id, { dogId: x.dog_id, position: x.position, time: x.time });
      }
      const seeds = await channelSeeds(channelSlotsIn(r.actions));
      return await sql.begin(async (tx) => {
        const k = await kennelOf(me.id, true, tx);
        const { store, res } = syncKennel(k as never, r, {
          now: Date.now(),
          online: (id: string) => results.get(id) ?? null,
          channelSeed: (n: number) => seeds.get(n) ?? null,
        });
        if (store) {
          if (JSON.stringify(store.state).length > 3_000_000) fail(413, 'Kennel too large.');
          await tx`update goc.kennels set state = ${sql.json(store.state)}, version = ${store.version}, batches = ${store.batches}, updated_at = now() where owner_id = ${me.id}`;
        }
        return res;
      });
    }
    case 'resetKennel': {
      const me = await auth(b);
      return await sql.begin(async (tx) => {
        const old = await kennelOf(me.id, true, tx);
        const k = newOnlineKennel(crypto.getRandomValues(new Uint32Array(1))[0]);
        const version = old.version + 1;
        await tx`update goc.kennels set state = ${sql.json(k.state)}, version = ${version}, batches = '{}', updated_at = now() where owner_id = ${me.id}`;
        return { kennel: kennelOut({ state: k.state as never, version, batches: [] }) };
      });
    }
    case 'channelSeeds': {
      await auth(b);
      const slots = Array.isArray(b.slots) ? (b.slots as unknown[]).filter((x): x is number => Number.isInteger(x)) : [];
      return { seeds: Object.fromEntries(await channelSeeds(slots)) };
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
      const dog = await dogFromKennel(me.id, b.dogId);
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
        await join(roomId!, me.id, dog, false);
        return { roomId };
      });
    }
    case 'createRoom': {
      const me = await auth(b);
      const dog = b.dogId ? await dogFromKennel(me.id, b.dogId) : null;
      for (let i = 0; i < 12; i++) {
        const pin = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        try {
          const [r] = await sql`insert into goc.rooms (kind, pin, host_owner) values ('private', ${pin}, ${me.id}) returning id, pin`;
          if (dog) await join(r.id, me.id, dog, false);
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
      const watch = !!b.spectator || !b.dogId;
      await join(roomId, me.id, watch ? null : await dogFromKennel(me.id, b.dogId), watch);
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
      await recordResults(roomId);
      const [stored] = await sql`select result, hash from goc.races where room_id = ${roomId}`;
      return { result: stored.result, hash: stored.hash };
    }
    case 'myRoom': {
      // The room this owner is still in, for rejoining after a reload or a dropped connection.
      const me = await auth(b);
      const [r] = await sql`
        select r.id, r.status, e.role from goc.room_entries e join goc.rooms r on r.id = e.room_id
         where e.owner_id = ${me.id} and e.left_at is null
           and (r.status = 'open' or (r.status = 'racing' and r.started_at > now() - interval '3 minutes')
                or (r.status = 'finished' and r.finished_at > now() - interval '10 minutes'))
         order by e.joined_at desc limit 1`;
      return { room: r ?? null };
    }
    case 'rankings': {
      // Open to anyone; a signed-in owner also gets their own line.
      const token = str(b, 'token');
      const me = /^[0-9a-f-]{36}$/i.test(token) ? (await sql`select owner_id from goc.sessions where token = ${token}`)[0]?.owner_id ?? null : null;
      const since = str(b, 'period') === 'week' ? sql`and x.finished_at > now() - interval '7 days'` : sql``;
      const owners = await sql`
        select o.id, o.name, o.nationality, count(*)::int as races,
               count(*) filter (where x.position = 1)::int as wins,
               count(*) filter (where x.position <= 3)::int as places,
               min(x.time)::float as best
          from goc.race_results x join goc.owners o on o.id = x.owner_id
         where x.owner_id is not null ${since}
         group by o.id order by wins desc, places desc, races desc, best limit 50`;
      const dogs = await sql`
        select x.dog_id, (array_agg(x.dog_name order by x.finished_at desc))[1] as name,
               (array_agg(x.dog_look order by x.finished_at desc))[1] as look,
               o.name as owner, o.nationality, count(*)::int as races,
               count(*) filter (where x.position = 1)::int as wins, min(x.time)::float as best
          from goc.race_results x join goc.owners o on o.id = x.owner_id
         where x.owner_id is not null ${since}
         group by x.dog_id, o.id order by wins desc, best limit 50`;
      const fastest = await sql`
        select x.dog_name as name, x.dog_look as look, o.name as owner, o.nationality, x.time::float as time, x.finished_at
          from goc.race_results x join goc.owners o on o.id = x.owner_id
         where x.owner_id is not null and x.track = 'palmValley' and x.distance = 480 ${since}
         order by x.time limit 10`;
      let mine = null;
      if (me) {
        const [m] = await sql`
          select count(*)::int as races, count(*) filter (where x.position = 1)::int as wins,
                 count(*) filter (where x.position <= 3)::int as places, min(x.time)::float as best
            from goc.race_results x where x.owner_id = ${me} ${since}`;
        mine = { id: me, ...m };
      }
      return { owners, dogs, fastest, mine };
    }
    default:
      fail(400, `Unknown op ${op}`);
  }
}

async function recordResults(roomId: string) {
  const [x] = await sql`select r.setup, r.result, m.seats, m.track, m.distance from goc.races r join goc.rooms m on m.id = r.room_id where r.room_id = ${roomId}`;
  if (!x) return;
  const seats = (x.seats ?? []) as { ownerId: string; trap: number }[];
  const entries = (x.setup.entries ?? []) as { trap: number; dog: { id: string; name: string; look?: unknown } }[];
  for (const row of x.result.order as { trap: number; dogId: string; name: string; position: number; time: number }[]) {
    const owner = seats.find((s) => s.trap === row.trap)?.ownerId ?? null;
    const look = entries.find((e) => e.trap === row.trap)?.dog.look ?? null;
    await sql`
      insert into goc.race_results (room_id, trap, owner_id, dog_id, dog_name, dog_look, position, time, track, distance, field_owners)
      values (${roomId}, ${row.trap}, ${owner}, ${row.dogId}, ${row.name}, ${look ? sql.json(look as object) : null}, ${row.position}, ${row.time}, ${x.track}, ${x.distance}, ${seats.length})
      on conflict (room_id, trap) do nothing`;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = (await req.json()) as Body;
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const out = await handle(body, ip);
    return new Response(JSON.stringify(out), { headers: { ...CORS, 'Content-Type': 'application/json' } });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof HttpError ? e.message : 'Server error';
    if (status === 500) console.error(e);
    return new Response(JSON.stringify({ error: message }), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
