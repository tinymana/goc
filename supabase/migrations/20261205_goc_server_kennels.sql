-- GREYHOUND OWNERS CLUB: the club's server keeps the real copy of every online kennel
-- (docs/ONLINE.md). Phones send actions; the edge function replays them with the game's rules.

-- json (not jsonb) keeps the kennel's keys in the order the game wrote them, so the phone and
-- the server walk a kennel in the same order when they replay actions.
alter table goc.kennels alter column state type json using state::json;
-- The last few action batches applied (a batch re-sent after a lost answer is not applied twice).
alter table goc.kennels add column if not exists batches text[] not null default '{}';

-- Server-only settings. The Race Channel secret seeds every channel race; it is never sent to phones
-- (a race's seed is handed out only once betting on it has closed).
create table if not exists goc.config (
  key text primary key,
  value text not null
);
alter table goc.config enable row level security;
insert into goc.config (key, value)
values ('channel_secret', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;
