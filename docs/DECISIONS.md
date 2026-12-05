# Decisions Log

Format: date · decision · why · status. "Proposed" items need creative-director approval; nothing proposed is treated as approved mechanics.

| # | Date | Decision | Why | Status |
|---|---|---|---|---|
| 1 | 2026-12-04 | Docs live in `docs/`; the brief's seven files are all there | Keeps the repo root clean | Done |
| 2 | 2026-12-04 | Sim uses rail coordinates and only IEEE-exact maths (no trig/exp/pow) | Bit-identical results across JS engines for future server/client verification | Done |
| 3 | 2026-12-04 | Every runner reads the previous tick's snapshot of the others | Update order cannot bias races | Done |
| 4 | 2026-12-04 | Racing-office **trap seeding** (railers inside, wide runners outside) | Unseeded draws produced a 5:1 trap-1 vs trap-8 bias; mirrors real practice | Proposed (mechanic) |
| 5 | 2026-12-04 | Added a **reserve kick** (late surplus energy becomes speed) | Without it, saving energy (SETTLE, closer styles) had no payoff | Proposed (mechanic) |
| 6 | 2026-12-04 | FINAL BURST window = last 140m; once per race; ≥12% energy; 3.5s max | Makes timing a skill: too early fades, too late wastes it | Proposed (tunable in controls.json) |
| 7 | 2026-12-04 | CPU owners press the same three buttons (skill 0.6) | Keeps controls a fair skill contest rather than a buff only the player has | Proposed |
| 8 | 2026-12-04 | **Simulation-only mode** = the player's dog gets the CPU-owner logic | Autopilot shouldn't be a handicap against CPU owners | Proposed |
| 9 | 2026-12-04 | Use the CD-supplied Meshy greyhound, decimated, with a **runtime-fitted rig** and procedural gallop | The model came unrigged; this gets real animation now without blocking on an authored rig | Done (authored rig requested for Phase 6) |
| 10 | 2026-12-04 | Title logo cut from the CD concept art | Matches the approved look; vector version requested | Proposed |
| 11 | 2026-12-04 | Attract-mode title, race card, captions and synthesised SFX built in Phase 1 | Small cost, and they make the prototype feel like the cabinet it's meant to be. No Phase 2+ systems were started | Done |
| 12 | 2026-12-04 | Photo finish declared at < 0.025s; photo replay shown at < 0.05s | 0.04s made photos 15% of races, too common to feel special | Done |
| 13 | 2026-12-04 | GitHub Pages deploy workflow from `main` | Static hosting as the brief requires; matches the studio's other projects | Done (Pages needs enabling in repo settings) |
| 14 | 2026-12-04 | Blob shadows instead of shadow maps | Mobile frame budget | Done |
| 15 | 2026-12-04 | Default greyhound is the CD-supplied **Realistic** Meshy model; Ornate kept as `?model=ornate`; rig fits moved to `greyhoundModels.json` | Better anatomy for "anatomically believable greyhounds"; data-driven fits make future models a data change | Done |
| 16 | 2026-12-04 | Public website at `/` (game at `/play/`) with a `devnotes.json` feed, matching the studio's other game sites | CD request | Done |
| 17 | 2026-12-04 | Breeding (Phase 3) and training mini-games (Phase 2) pulled forward, with a minimal local kennel save to support them | CD request; both need persistent dogs | In progress |
| 18 | 2026-12-04 | Photo-finish replay and the PHOTO badge trigger at < 0.1s (was 0.025s / 0.05s); slow-mo at < 1.8m | CD request: close races should get a photo | Done |
| 19 | 2026-12-04 | Race captions moved to a single lower-third strip with a queue and de-duplication | CD feedback: captions covered the race | Done |
| 20 | 2026-12-04 | Coats are genetic (E, K, B, D, S, T loci + polygenes) and painted by a shader | CD request for robust colour and pattern breeding | Done |
| 21 | 2026-12-04 | Food "genetics trickle down" read as: tastes (likes/dislikes) are genetic and inherited, and a dam's nutrition gives pups a better start. Food never adds stats directly | CD request plus the brief's "food is not a magic stat booster" | Proposed |
| 22 | 2026-12-04 | Aging: learning speed peaks at 20–40 months and reaches 0 by 78; ceilings tighten after 48 months | CD request: older dogs gain more slowly and eventually cap | Proposed |
| 23 | 2026-12-04 | Kennel saved in localStorage until Supabase (Phase 5); one kennel day = half a month | Needed for persistent dogs now | Done |
| 24 | 2026-12-04 | "Raise to racing age" shortcut for pups until the career calendar exists | Lets breeding be played end to end today | Proposed (temporary) |
| 25 | 2026-12-04 | Racing a kennel dog draws a CPU field at its rating and seeds it into its style's trap | Fair, readable races before the grading system | Done |
| 26 | 2026-12-05 | Online multiplayer first slice (Phase 5) pulled forward: PIN rooms, public Quick Race lobby, spectators | CD request: "up to 8 racers can partake in their career with others"; CD chose this slice | Done |
| 27 | 2026-12-05 | Runs on the studio's shared Supabase project `tiny-mana-jams` in its own `goc` schema, through one edge function | CD choice; no new paid project | Done |
| 28 | 2026-12-05 | Lockstep races (host clock, inputs stamped ~100ms ahead, host hand-over) with a server replay as the official result | Deterministic sim makes this cheap and fair; the server never trusts a phone's result | Done |
| 29 | 2026-12-05 | Kennels stay client-authoritative (synced online, stats clamped) until the economy exists | Moving every kennel rule server-side is its own milestone; nothing of value can be won yet | Known risk |
| 30 | 2026-12-05 | Public races go off on a timer (40s after the first owner); empty traps are CPU dogs at the owners' average rating | Nobody waits for a full field, like the cabinet | Approved by CD (5 Dec) |
| 31 | 2026-12-05 | Online owners sign in with **initials + 4-digit PIN** (and pick a flag), no email. Initials can be shared; the pair is the key | CD direction (5 Dec), arcade style | Done |
| 32 | 2026-12-05 | Online rankings (owners, dogs, fastest 480m) from official races only; all-time and this week | Phase 5 leaderboards | Done |
| 33 | 2026-12-05 | Rejoining a running race skips the countdown and waits for the live host; the "host is silent" timer starts at the off | Fixes reloads and a start-of-race host grab found in testing | Done |
| 34 | 2026-12-05 | Litters are 3–6 pups (real litters 6–9, halved) and you keep up to 2; the rest are auctioned to CPU kennels | CD request: "dogs make more offspring… 2, 3, 4 to choose from", "auction puppies" | Proposed (mechanic) |
| 35 | 2026-12-05 | **Breeding form**: race prestige (wins, online wins, titles) plus bloom from an exotic food the dog likes gives each pup the best of up to 4 combinations of its parents' genes | CD request: championship + exotic food it likes should boost the pups. Keeps genetics honest: no gene a parent lacks | Proposed (mechanic) |
| 36 | 2026-12-05 | A small fictional economy started for auctions: credits from purses and pup sales, spent on exotic foods and stud fees. "Credits" is a placeholder name | Auctions need a currency; the Phase 2 economy will build on it | **Open question:** currency name |
| 37 | 2026-12-05 | **Longevity** is a heritable polygene plus birth luck plus a once-per-life veteran roll; it moves each dog's decline, ceiling and retirement advice by up to about ±14 months | CD request: aging out should be a bit random and genetic | Proposed (mechanic) |
| 38 | 2026-12-05 | CD cutscene art used for wins, photo finishes, close wins, breeding, the kennel welcome, retirement and race loading | CD-supplied art | Done |
| 39 | 2026-12-05 | Trackside boards reuse ARENA 50's fictional sponsor art (19 boards) plus Palm Valley's own | CD request | Done (clear names before commercial release) |
| 40 | 2026-12-05 | Music: the CD's ten themes, streamed (112 kbps, levelled to -16 LUFS), one playlist per screen in `src/data/music.json`, kept low under the race | CD-supplied music | Done (assignment is a first guess: the CD can swap ids in music.json) |
| 41 | 2026-12-05 | The track announcer is Barry Barker (named by the CD) with a British voice (ElevenLabs voice a7I9d1Ry5iJrFlEm3pZG, the CD's pick); he calls dogs by trap number and colour so recorded lines stay finite; device text-to-speech until his clips are recorded | CD: announcer with a funny personality, using the dog numbers, then a British voice for greyhounds; 30k ElevenLabs credits (whole balance), Eleven v4; CD asked for as much depth as possible, with lore | Done (recording pending: 408 clips, ~26k credits: stories, parade and situational calls; race calls trimmed to the best lines) |
| 42 | 2026-12-05 | **Credit betting** on a 24/7 CPU race channel | CD chose betting over free predictions (Dec 5), knowing wagering with fictional currency usually brings a "simulated gambling" rating label and store age limits. Credits are never sold for real money | Approved by CD |
| 43 | 2026-12-05 | **Rare coats**: 15 in four tiers (rare, very rare, legendary, ultra rare: Tie-Dye and Mini Horse); chance from breeding form, a heritable rare gene and rare parents; legendary and ultra need champion parents; cosmetic only | CD: DOC's rare horses (panda, tiger…) "even expanded", an ultra-rare tie-dye, and a mini horse in homage to DOC (as a horse coat on a greyhound; the CD's foal model is kept for a later experiment) | Proposed (mechanic) |
| 44 | 2026-12-05 | **Race Channel**: a CPU race every 90 s on a shared clock (seed from the time slot, so everyone sees the same race with no server); 45 s of betting, then live; Win, Place (1st or 2nd) and Forecast; odds from ratings (p ∝ e^(0.3 × rating), checked against 3,000 sim races), 18% house margin on win and place, 25% on forecasts; bets settle even for races run while you were away; stakes 10–250 (max 500), credits only | CD request: bet when not racing, races running 24/7 | Done (tunable in channel.ts) |
| 45 | 2026-12-05 | Mobile pass: every screen checked at 390×844, 844×390; phone-landscape race card and caption fixes, stacked breeding pickers, 44px touch targets, 16px inputs (no iOS zoom), notch-safe headers, audio unlocked on the first tap | CD: make sure it's mobile ready | Done |
