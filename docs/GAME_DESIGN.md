# GREYHOUND OWNERS CLUB — Game Design

*Tiny Mana Studios · living document · current milestone: **Phase 1 — Racing Prototype**, with breeding, feeding, training and aging pulled forward (see [BREEDING.md](BREEDING.md))*

## Vision

A browser-based greyhound racing RPG that feels like a lost Sega NAOMI arcade cabinet from 2002: in the spirit of *Derby Owners Club*, with *Football Manager* depth, *Gran Turismo* career progression and *Monster Rancher* breeding. You raise, train, race, retire and breed greyhounds to build a dynasty across generations.

It is **not** a gambling game. There is no wagering, all currency is fictional, and there is no pay-to-win.

Design pillars:

1. **The race is the show.** Every race must look and sound like a broadcast event, with lead changes, bumping at the first bend, late charges and photo finishes, all produced by the simulation and never scripted.
2. **You and your dog are a team.** Greyhounds have no jockey, so the owner's influence is encouragement, timing and the bond you have built. You never steer.
3. **Every dog is a character.** Running style, personality and hidden traits make two dogs with the same rating race differently.
4. **Welfare is mechanical, not decorative.** Dogs never benefit from neglect, overtraining or racing unfit. Retirement is a celebration.
5. **Short sessions, long arcs.** A session lasts 5–15 minutes, and a dynasty spans generations.

## Core loop (full game)

Select dog → check condition → feed and bond → train (mini-games) → enter a suitable race → race (CPU or humans) → prize money, XP, reputation → recover → progress through grades → retire → breed the next generation.

Phase 1 builds only the **race** step of this loop, and makes it fun on its own.

## Phase 1 scope (this milestone)

| Feature | Status |
|---|---|
| One oval track (Palm Valley Raceway, 480m) | ✅ |
| Eight animated greyhounds (Meshy model, runtime rig, rotary gallop) | ✅ |
| Starting traps with opening doors | ✅ |
| Deterministic, seeded race simulation decoupled from rendering | ✅ |
| Eight running styles with distinct behaviour | ✅ |
| Stamina / fatigue / reserve kick | ✅ |
| ENCOURAGE / SETTLE / FINAL BURST controls, cooldowns, diminishing returns | ✅ |
| CPU owners using the same three controls | ✅ |
| Broadcast camera director (auto) plus five manual cameras | ✅ |
| Race HUD (position, name, jacket, stamina, cooldowns, burst, distance, speed, leaderboard, minimap) | ✅ |
| Finish results with greyhound margins, slow-motion finish, photo-finish freeze | ✅ |
| Simulation-only mode | ✅ |
| Attract-mode title screen and race card | ✅ (presentation extras pulled forward because they were cheap) |
| Placeholder SFX (synthesised) and event-driven captions | ✅ (cheap stand-ins; the real commentary system is Phase 4) |

### Pulled forward at the CD's request (4 Dec 2026)
| Feature | Status |
|---|---|
| Main menu (concept-art tiles; unbuilt items shown as locked with their phase) | ✅ |
| Kennel saved on the device (Riverside Kennel: 4 foundation dogs, 6-sire stud book, 12 places) | ✅ |
| Coat genetics (E, K, B, D, S, T + polygenes) painted on the 3D dogs | ✅ |
| Performance genes, pedigrees, COI, eligibility rules, litter scouting report, Breeding Center | ✅ |
| Feeding with genetic likes/dislikes, diets that support training, dam nutrition | ✅ |
| Six training mini-games with S–D grades | ✅ |
| Aging: learning speed and ceilings change with age; stages; retirement and rehoming | ✅ |
| Race your own kennel dog against a matched field; results go on its record | ✅ |

Details: [BREEDING.md](BREEDING.md). Since pulled forward at the CD's request: owner creation, economy, career calendar and grades, multiplayer, extra tracks and distances (docs/RACING.md, docs/TRACKS.md). Still out of scope: staff, facilities.

## The race

### Field and seeding
Eight runners. As at real tracks, the racing office **seeds** the draw: railers go inside and wide runners outside, with noise so the draw still matters. (Unseeded draws gave trap 1 five times trap 8's win rate; seeding brought it back to a realistic slight inside bias.)

### What is simulated
Trap reaction, acceleration curves, top speed, cornering speed limits (grip × bend radius), running wide on bends when a dog carries too much speed, stamina drain (∝ speed³), fatigue, energy-to-speed **reserve kick** late in the race, path selection and lane changes, traffic (checking, being boxed in), bumping and crowding at the first bend, overtaking, and post-finish pull-up.

Dogs do **not** run in fixed lanes. Each dog has a preferred lane from its style, funnels toward the rail on the run-up, looks for gaps on the side its style prefers, holds when boxed in, and is pushed wide on bends.

Finish times are interpolated inside the tick, so photo finishes are decided on real crossing times.

### Running styles

| Style | Behaviour | Strong when |
|---|---|---|
| Explosive Starter | Fastest reaction, high early effort, fades | Short trips, clear run to the bend |
| Front Runner | Wants the lead, runs from the front | Leads into the first bend |
| Early Pace | Prominent early, then holds | Most races at 480m |
| Balanced Runner | Even pace, adapts | Messy races |
| Rail Specialist | Hugs the rail, saves ground on bends | Inside draws, tight bends |
| Wide Runner | Races in clear air out wide, rarely boxed | Wide draws, traffic-heavy races |
| Late Closer | Saves energy, big kick down the home straight | Fast early pace collapses |
| Endurance Specialist | Low drain, grinds | Longer trips (dominant at 720m+) |

### Personalities
Twelve personalities (Loyal, Stubborn, Playful, Nervous, Confident, Independent, Competitive, Lazy, Focused, Excitable, Curious, Gentle). In Phase 1 they affect responsiveness to each control, the chance an input is ignored, break consistency, nerves in traffic, fight when a rival is alongside, and behaviour while leading. Training and bonding multipliers already live in the data for Phase 2.

### Owner controls

| Control | Effect | Cost / limit |
|---|---|---|
| **ENCOURAGE** | +effort and acceleration for 2s; makes a boxed-in dog look for a gap | 1.9× drain; 4s cooldown; repeated use and mashing build "heat", which shrinks the gain |
| **SETTLE** | Caps effort for 3s and cuts drain, saving energy for the reserve kick | Slower while active; wasted late in the race |
| **FINAL BURST** | One sharp finishing effort (up to 3.5s) | Once per race; only inside the last 140m; needs ≥12% energy; drains fast, so going too early means fading |

Effectiveness scales with owner bond, confidence, personality and the race situation (encouraging a boxed-in dog is half as effective). You influence; you never steer.

Measured effect on one dog over 600 seeded races (CPU owners on the other seven):

| Policy | Win % |
|---|---|
| No input at all | 8.5% |
| CPU-owner logic (60% skill) | 13.2% |
| Good timing (drive out, settle mid-race, late burst) | 15.3% |
| Burst as soon as the window opens | 1.5% |
| Button masher | 0.3% |

Controls give a real edge without deciding races. Mashing is punished.

### Presentation
- **Broadcast director:** trap camera → low trackside break → elevated infield on bends → side-on gantry on the home straight → across the infield on the back straight → low tracking shot charging home → finish-line camera → pull-up.
- **Manual cameras (V):** side-on, elevated, trackside, my dog, leader.
- **Slow motion** when the leaders hit the last 7m within a length of each other.
- **Photo finish** (<0.05s): slow-motion replay from the finish camera that freezes on the winner's crossing frame in monochrome, with the judge's line.
- **Captions** generated only from real race events.

## Welfare principles (apply to every phase)
- Racing is never possible while unfit or injured (Phase 2 condition system).
- No mechanic rewards neglect or overtraining.
- Retirement routes are positive: companion, mascot, breeding, adoption, Hall of Fame.

## Open design questions for the creative director
1. **Distance balance:** at 280m explosive starters win ~47% of races, and at 720m endurance specialists win ~50%. Is this "distances reward different styles" as intended, or should it be softened before Phase 4? *(Dec 5: shipped as 'distances reward styles' with each dog's best trip shown; DECISIONS #49; approved by the CD, Dec 5.)*
2. **Favourite strength:** the best dog on paper wins ~42% of the time. Real favourites win ~30–35%. Should form variance go up? *(Dec 5: yes, "a tad": now 36% with the weather; DECISIONS #80; approved by the CD, Dec 5.)*
3. **Logo:** the title uses the logo cut from your concept art. Is it approved as the working logo, or should we commission a vector version (see ASSET_MANIFEST)? *(Dec 5: replaced by the CD's laurel crest PNG.)*
