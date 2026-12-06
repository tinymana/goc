# Roadmap

Each phase ends with a review and needs creative-director approval before the next begins. Mechanics are never changed silently: changes are recorded in DECISIONS.md.

## Phase 1 — Racing Prototype ✅ *(this build, awaiting approval)*
One oval track · eight animated greyhounds · starting traps · deterministic sim · running styles · stamina · three-button controls · broadcast camera · HUD · finish results.
**Exit criteria:** racing is genuinely fun and varied. Evidence so far: lead changes in most races, 46% of races decided by under 2 lengths, every style wins 9–15% at 480m, controls worth roughly +2 points of win rate over CPU owners for good play while mashing is punished, 28 automated tests green.
**Before sign-off:** play-test on iPhone/iPad and confirm 30+ FPS; decide the open design questions in GAME_DESIGN.md.

## Pulled forward (4 Dec 2026, CD request) ✅
Breeding and coat genetics (Phase 3), feeding with genetic tastes, six training mini-games and aging (Phase 2/3), a local kennel save. See BREEDING.md.

## Phase 2 — Ownership RPG *(core pulled forward, 5 Dec 2026, CD request)*
~~Owner creation~~ ✅ (name, kennel name, country, colours, crest, portrait) · ~~three starter dogs to choose from~~ ✅ · ~~Sales Ring~~ ✅ · ~~local save~~ ✅ · ~~training mini-games~~ ✅ · ~~feeding, water and bonding~~ ✅ · ~~bedding and accessories~~ ✅ (docs/KIT.md) · ~~fatigue and recovery~~ ✅ · ~~career calendar~~ ✅ (seasons, championship weeks, season review) · ~~fictional economy (entry fees, purses)~~ ✅ (in guineas).
Depends on: save format (DATA_SCHEMA.md), welfare rules in BALANCE.md.

## Phase 3 — Kennel and Genetics
~~Kennel upgrades~~ ✅ · ~~staff~~ ✅ (docs/FACILITIES.md) · ~~breeding engine~~ ✅ · ~~pedigrees~~ ✅ · ~~aging~~ ✅ · ~~retirement paths~~ ✅ · ~~Hall of Fame~~ ✅ (legends, trophy room, kennel records; docs/HALL_OF_FAME.md) · ~~bloodline rankings~~ ✅ (docs/BLOODLINES.md) · ~~collectible career cards~~ ✅ (docs/CARDS.md).

## Phase 4 — Expanded Racing *(first slice pulled forward, 5 Dec 2026, CD request)*
~~grades Maiden → Grade 1 with promotion and relegation~~ ✅ · ~~championships~~ ✅ (Puppy Cup, Silver Collar, Veterans' Stakes, Derby; docs/RACING.md) · ~~voiced commentary~~ ✅ (Barry Barker) ·
~~Three distinct tracks (Emerald Park, Neon Sands, Crown Park)~~ ✅ · ~~distances~~ ✅ (four per track; 350/660 didn't fit the geometry, docs/TRACKS.md) · ~~full replays~~ ✅ (▶ WATCH REPLAY) · ~~track records~~ ✅ (docs/TRACKS.md).

Also done Dec 5: ~~rival owners~~ ✅ (docs/RIVALS.md) · ~~championships at the new raceways~~ ✅ · ~~mythic coats~~ ✅ · ~~paddock visitors~~ ✅ (docs/ENCOUNTERS.md) · ~~Club Standing~~ ✅ (docs/STANDING.md) · ~~Barry calls every dog by name~~ ✅ (docs/NAMES.md).

## Phase 5 — Online Multiplayer *(first slice pulled forward, 5 Dec 2026, CD request)*
~~Supabase auth and persistence~~ ✅ (initials + flag + 4-digit PIN; kennel saved online) · ~~eight-player rooms (public matchmaking, private join codes)~~ ✅ · ~~CPU fill~~ ✅ · ~~server-authoritative sim (same `RaceSim`)~~ ✅ (the stewards replay every race) · ~~spectator mode~~ ✅ · ~~reconnect handling~~ ✅ (host hand-over, rejoin after reload) · ~~leaderboards~~ ✅ (owners, dogs, fastest times) · ~~idempotent rewards~~ ✅ · ~~server-owned kennels~~ ✅ (docs/ONLINE.md, DECISIONS #74).

## Phase 6 — Polish
Authored art and audio replacing the placeholders (ASSET_MANIFEST) · authored rig and animation clips · mobile optimisation · accessibility pass · performance testing · expanded content.

## Milestones for Phase 1 sign-off → Phase 2 start
1. CD plays the build on desktop and phone (the Pages URL once enabled).
2. ~~Answer the three open questions in GAME_DESIGN.md.~~ ✅ (Dec 5; every Proposed decision approved by the CD)
3. Approve or adjust the controls feel (cooldowns and burst window are in `controls.json`).
4. Green-light Phase 2.
