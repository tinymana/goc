# Data Schema

Types live in `src/sim/types.ts`; balance tables in `src/data/*.json`. This document covers what exists now and the planned persistent schema.

## Implemented (Phase 1)

### Greyhound
```ts
Greyhound {
  id: string                  // "gh_" + 12 hex
  name: string
  sex: 'dog' | 'bitch'
  ageMonths: number
  coat: { color: 'black'|'brindle'|'fawn'|'blue'|'red'|'white', pattern: 'solid'|'brindle'|'parti'|'ticked' }
  physique: { weightKg: number, build: 'lean'|'standard'|'powerful' }
  personality: PersonalityId  // 12 values, see personalities.json
  runningStyle: RunningStyleId // 8 values, see runningStyles.json
  preferredDistance: number   // one of 280..900
  preferredSurface: 'fast'|'normal'|'slow'|'heavy'
  attributes: { topSpeed, acceleration, trapReaction, stamina, cornering, agility,
                raceIntelligence, consistency, confidence, focus, recovery, ownerBond }  // 1..100
  hidden: { geneticPotential, developmentCeiling, competitiveTemperament, trafficTolerance,
            latePotential, trackAdaptability, maturityRate }  // 1..100, revealed over time (Phase 2)
}
```
Pedigree, generation, career/championship/training history and retirement status are added in Phases 2–3 (below).

### Race
```ts
RaceSetup  { seed: uint32, trackId: string, distance: number, surface: SurfaceId, entries: RaceEntry[] }
RaceEntry  { trap: 1..8, dog: Greyhound, controller: 'player'|'cpu'|'none' }
RaceInput  { tick: number, trap: number, action: 'encourage'|'settle'|'burst' }
RaceEvent  { tick, kind, trap, other?, value? }
RaceResult { seed, trackId, distance, order: RunnerResult[], winningTime, photoFinish,
             leadChanges, events, inputLog, ticks, hash }
RunnerResult { trap, dogId, name, position, time, behind, lengths, distanceRun, topSpeed }
```
`(RaceSetup, GameData, inputLog)` fully determines a race, so a replay is stored as those three plus the result hash for verification.

### Balance tables
| File | Contents |
|---|---|
| physics.json | tick rate, speed/accel/grip/capacity ranges, drain, fatigue, reserve kick, traffic geometry, wide-drift, form variance |
| runningStyles.json | effort profile, preferred lane, pass side, drain multiplier, reaction bonus, generator attribute bias |
| personalities.json | control responsiveness, ignore chance, break variance, traffic nerves, competitive/lead boosts, training/bond multipliers |
| controls.json | encourage/settle/burst durations, cooldowns, gains, drain, heat (diminishing returns), CPU-owner skill |
| tracks.json | geometry (straight, radius, width, finish offset), surface, lighting, distances, records |
| surfaces.json | speed and grip multipliers |
| jackets.json | trap colours and number colours |
| names.json, coats.json | generator vocabularies and coat phenotypes |

## Kennel save (implemented, localStorage `goc.kennel.v1`)
```ts
KennelState { version: 1, name, day, seed, counter, dogs: KennelDog[], studs: KennelDog[], registry: Registry }
KennelDog {
  id, name, sex, ageMonths, genome: Genome, look: CoatLook, potentials: Potentials,   // genetic ceilings
  stats: Record<Trainable, number>,   // current, floats; races use Math.round
  bond, personality, runningStyle, preferredDistance, preferredSurface, weightKg,
  sireId, damId, generation, condition, fatigue, mood, fedDay, waterDay, petDay, treats,
  knownTastes, diet: { focus, mult, sessionsLeft, name }, nutrition,
  litters, lastLitterDay, covers, record: { starts, wins, seconds, thirds, bestTime },
  trainingLog[], status: 'active'|'retired'|'rehomed', origin: 'foundation'|'bred'|'stud'
}
Genome { coat: Record<E|K|B|D|S|T, [a, b]>, coatPoly: { intensity, brindleDensity, whiteModifier }: number[],
         perf: Record<PerfTrait, number[]>, taste: Record<Flavor, [a, b]> }
CoatLook { name, color, pattern, base, stripe, brindle, white, mask, ticking, pigment, seed }
Registry: Record<id, { id, name, sex, sireId, damId, generation, look }>
```
Random choices in the kennel come from `hash(seed, counter)`, so a save replays deterministically.

### Kennel save additions (5 Dec 2026)
```
KennelState += credits: number, pantry: { exoticId: count }, litter: PendingLitter | null, sales: SaleRecord[] (last 20)
KennelDog   += longevity (1..100), lifeShift (months), agedRoll?, bloom?: { day, level, food }, titles?: string[], hallOfFame?: { day, season } (inducted on retiring, game/hall.ts),
               record.onlineWins?, record.earnings?
Genome      += life?: number[]  (longevity alleles)
PendingLitter { day, sireId, damId, boost, keepMax, pups: KennelDog[] }
SaleRecord    { day, pupName, look, sex, price, buyer, nation, bids: { house, nation, amount }[] }
KennelDog   += raceGrade?: 'maiden'|'g4'|'g3'|'g2'|'g1', gradePoints?, poorRuns?,
               champ?: { id, round 0..2, day } | null, champLast?: { [champId]: day }   (racing.ts, docs/RACING.md)
               titles: `${championshipId}@${day}`
```
KennelState += owner?: { name, nation, colours: [a, b], crest }, starterOffer?: KennelDog[] | null,
               market?: { week, lots: { id, kind, label, price, dog, sold? }[] }, seasonStats?, lastSeason? (+ seen)
KennelDog   += champ.season, champLast: { [champId]: season }, origin 'bought'
```
New kennels are made by `createStarterKennel` (no dogs until a starter is chosen). Racing fields are filled in lazily: a dog without `raceGrade` is a maiden, or placed by rating if it already has wins.
`migrateKennel` fills these in for older saves (longevity genes seeded from the dog's id, so every device agrees).

## Online schema (implemented, Supabase `tiny-mana-jams`, schema `goc`)
RLS is on with no policies: only the `goc` edge function (service connection) reads or writes. Migrations: `supabase/migrations/`.

```
owners        (id uuid pk, name text (initials, 2-3 letters, not unique), nationality char(2),
               pin_hash text (bcrypt), created_at, last_seen)   -- initials + PIN identify an owner
pin_attempts  (key text pk ('i:<initials>' | 'ip:<address>'), fails int, window_start, locked_until)
sessions      (token uuid pk, owner_id fk, created_at, last_used_at)
kennels       (owner_id pk fk, state json (the real kennel; key order kept), version int, batches text[], updated_at)   -- server-owned: phones send actions (docs/ONLINE.md)
config        (key pk, value)   -- server-only settings, e.g. the Race Channel secret
rooms         (id uuid pk, kind private|public, pin char(4) null (unique while open), host_owner fk,
               status open|racing|finished|abandoned, track, distance, starts_at, race_seed bigint,
               setup jsonb, seats jsonb [{ownerId, ownerName, trap}], created_at, started_at, finished_at)
room_entries  (room_id fk, owner_id fk, role racer|spectator, dog jsonb (race snapshot, no genome),
               joined_at, left_at, primary key (room_id, owner_id))
races         (room_id pk fk, setup jsonb, input_log jsonb, result jsonb, hash text, submitted_by, created_at)
race_results  (room_id fk, trap, owner_id fk null (CPU), dog_id, dog_name, dog_look jsonb, position, time,
               track, distance, field_owners, finished_at, primary key (room_id, trap))   -- feeds rankings
goc.expire_rooms()  -- rooms older than an hour become abandoned
```

## Planned persistent schema (Phase 2+; Supabase Postgres in Phase 5)

```
owners        (id uuid pk, auth_user_id, owner_name, kennel_name, location, nationality,
               logo jsonb, colors jsonb, portrait text, funds bigint, reputation int, created_at)
greyhounds    (id pk, owner_id fk, name, sex, born_at, generation int, sire_id fk null, dam_id fk null,
               coat jsonb, genotype jsonb, physique jsonb, personality, running_style,
               attributes jsonb, hidden jsonb, revealed jsonb, condition jsonb,
               career_stage, retired_at null, retirement_route null)
races         (id pk, seed bigint, track_id, distance, surface, grade, starts_at, status,
               setup jsonb, result jsonb, result_hash text)
race_entries  (race_id fk, trap, greyhound_id fk, owner_id fk null, controller, input_log jsonb,
               position, time numeric, purse bigint, primary key (race_id, trap))
training_log  (id, greyhound_id, exercise, grade, deltas jsonb, at)
transactions  (id, owner_id, amount bigint, kind, ref_id, idempotency_key unique, at)   -- server-only writes
hall_of_fame  (id, kind, greyhound_id null, owner_id null, value numeric, season, at)
```
Rules: currency and results are written only by server functions; `idempotency_key` prevents duplicate rewards; RLS restricts each owner to their own rows. Pedigree depth is unlimited via self-referencing `sire_id` / `dam_id`.

KennelState += facilities?: Partial<Record<'kennelBlock'|'gallops'|'recoveryBarn'|'whelping', level>>, staff?: ('trainer'|'vet'|'hand')[]  (game/facilities.ts, Dec 5 2026)
KennelState += rivals?: Rival[] (owner, kennel, nation, colours, crest, blurb, dogs: one per grade { name, seed, grade, style, personality, edge, starts, wins, vsYou, titles }, retired, seasonWins), honours?: { season, champ, kennel, dog, mine, rivalId? }[]  (game/rivals.ts)
