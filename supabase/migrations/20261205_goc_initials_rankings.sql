-- GREYHOUND OWNERS CLUB: owners sign in with initials + PIN (CD, 5 Dec 2026),
-- sign-in rate limits, and per-runner race results for the rankings.

-- Owners are now arcade initials (2-3 letters). Many owners can share initials;
-- the initials + PIN pair identifies an owner (checked by the edge function).
drop index if exists goc.goc_owners_name_ci;
create index if not exists goc_owners_initials on goc.owners (upper(name));

-- Wrong-PIN throttling, per initials and per network address.
create table if not exists goc.pin_attempts (
  key text primary key,
  fails int not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
alter table goc.pin_attempts enable row level security;

-- One row per runner in every official (server-replayed) race.
create table if not exists goc.race_results (
  room_id uuid not null references goc.rooms(id) on delete cascade,
  trap int not null,
  owner_id uuid references goc.owners(id) on delete cascade, -- null for CPU dogs
  dog_id text not null,
  dog_name text not null,
  dog_look jsonb,
  position int not null,
  time numeric not null,
  track text not null,
  distance int not null,
  field_owners int not null, -- humans in the race
  finished_at timestamptz not null default now(),
  primary key (room_id, trap)
);
create index if not exists goc_results_owner on goc.race_results (owner_id, finished_at) where owner_id is not null;
create index if not exists goc_results_dog on goc.race_results (dog_id) where owner_id is not null;
create index if not exists goc_results_time on goc.race_results (track, distance, time) where owner_id is not null;
alter table goc.race_results enable row level security;

-- Test owners from the first deploy.
delete from goc.owners where name like 'ZzTest%';
