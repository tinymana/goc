# Architecture

## Stack
TypeScript · React 19 (menus/HUD) · Three.js (3D) · Vite · Vitest · static hosting (GitHub Pages workflow included) · PWA (manifest + service worker). Supabase (the studio's shared `tiny-mana-jams` project, schema `goc`) for online owners, kennel saves and multiplayer rooms.

## Module map

```
src/
  sim/          Pure, deterministic simulation. No DOM, React or Three imports.
    types.ts      Entities, data-table types, events, results
    rng.ts        mulberry32 seeded PRNG, hashing, forked streams
    track.ts      Rail-coordinate track geometry (no trigonometry)
    generate.ts   Seeded greyhound + field generation, trap seeding
    race.ts       RaceSim: fixed-step engine, controls, CPU owners, events, results
  data/         JSON balance tables (physics, styles, personalities, controls,
                tracks, surfaces, jackets, names, coats) + index.ts loader
  render/       Three.js presentation only
    trackPath.ts  rail coords -> world space
    greyhoundModel.ts  GLB load, runtime skeleton fit + skinning, jacket, gallop
    stadium.ts    procedural Palm Valley Raceway
    RaceRenderer.ts  scene, dogs, lure, camera director
  game/
    RaceSession.ts  sim <-> renderer glue: countdown, fixed-step accumulator,
                    snapshot history, interpolation, slow-mo, replays
    captions.ts     event -> broadcast caption
    kennel.ts       local kennel store (localStorage) and kennel rules
  net/          Online play (Phase 5 slice)
    config.ts       Supabase URL + publishable key
    account.ts      owner sign-up/sign-in, session, `api()` to the edge function, the action queue and kennel sync
    transport.ts    Realtime broadcast + presence channel per room; MemoryHub for tests
    NetRaceSession.ts  lockstep race session (host clock, confirmed inputs, host hand-over)
    mock.ts         ?net=mock in-browser stand-in server for UI testing
  server/entry.ts  what the edge function bundles from the game (buildRoomSetup, runRace, the kennel rules)
  server/kennelServer.ts  the server side of online kennels (replay actions, entries from the server's copy)
  audio/sfx.ts  WebAudio placeholder sound
  ui/           React screens (Title, RaceCard, RaceScreen/HUD, Results)
scripts/        Headless balance tools (sim:batch, sim:controls)
tests/          Vitest suites
docs/           Design docs (this folder)
```

## The simulation contract
- **Fixed timestep** at 60 Hz (`physics.tickRate`). Rendering runs at any frame rate and interpolates between recorded snapshots; outcomes never depend on frame rate (covered by a test that steps in uneven bursts).
- **Deterministic:** `(RaceSetup, GameData, inputLog) → identical RaceResult` (hash-checked in tests).
  - Seeded PRNG streams only (`Rng.fork`), with per-runner streams so one dog's randomness cannot shift another's.
  - The step uses only `+ − × ÷` and `Math.sqrt`, all correctly rounded under IEEE-754. There is no `sin`, `exp` or `pow` in the sim, because those may differ between JS engines. Track geometry is expressed in rail coordinates (distance along the rail, offset from it) for this reason: the curvature factor on a bend is just `R / (R + d)`.
  - Every runner reads the **previous tick's snapshot** of the others, so update order cannot bias a race.
- **Inputs:** player inputs are queued and applied at the start of the next tick, then logged as `{tick, trap, action}`. CPU-owner decisions are derived from sim state inside the step and are *not* logged, because replays re-derive them.
- **Server-authoritative ready:** Phase 5 runs the same `RaceSim` on the server (Node/Deno edge function). Clients send only `{tick, action}`; the server validates, simulates and awards. The client never submits results or balances.

## Multiplayer
Up to 8 owners race their own kennel dogs together; empty traps get CPU dogs at the humans' average rating.

- **Accounts.** Arcade-style initials (2–3 letters), nationality and a 4-digit PIN. Many owners can share initials; the initials + PIN pair is the key (bcrypt). Wrong tries are throttled: 10 per set of initials or 20 per network address in 10 minutes locks that key for 10 minutes. The edge function issues its own session token. The online kennel (career 1) is the server's: phones send the actions their owners take and the server replays them with the same rules (docs/ONLINE.md), so it follows the owner to any device and can't be forged.
- **Rooms.** *Quick Race* joins the next public race (or opens one that goes off in 40s). *Private rooms* get a random 4-digit PIN; the host starts them. Anyone can join a room as a spectator, also mid-race.
- **Server.** One Supabase edge function, `goc` (Deno). It builds the field from the owners' dogs (`buildRoomSetup`: seeded CPU fill, racing-office trap seeding), so every phone gets the identical `RaceSetup`. Deployed as a one-line stub that imports `supabase/functions/goc/index.ts` from a pinned commit on GitHub; the race engine is bundled into `sim.js` by `npm run server:bundle`.
- **Lockstep race.** Every phone runs the same deterministic sim. The host keeps the race clock; owners send button presses to the host, which stamps each one 6 ticks (~100ms) ahead and broadcasts "confirmed up to tick N, plus these inputs" 20 times a second (and the full list every second, so late spectators catch up). No phone simulates past the confirmed tick. If the host goes silent for 2.5s, the connected owner with the lowest id takes over the clock. A phone only accepts a press for the trap that owner was seated in.
- **The stewards.** At the finish each phone submits the confirmed input log. The server sanitises it (only human traps, valid actions), replays the race with `runRace` and stores the official result once (`races.room_id` primary key; later submissions get the stored copy). The phone compares hashes and shows *Verified by the stewards*; the kennel record is credited from the official result, once per room.
- **Rejoining.** On opening Multiplayer the phone asks the server for a room it is still in (`myRoom`). A race well past the off is rejoined without the countdown, and the phone doesn't trust the stored host (it may be its own old self): it waits for the current host's full input list and catches up at up to 6x speed. A race that finished while the phone was away shows the stewards' result and credits the dog. Phones only start listening for a silent host once the race goes off, so nobody grabs the clock during the countdown.
- **Rankings.** Every official race writes one `race_results` row per runner. `rankings` (no sign-in needed) returns owners by wins, dogs by wins, and the 10 fastest Palm Valley 480m times, all-time or this week; humans' dogs only.
- **Testing.** `tests/net.test.ts` races three owners and a spectator over an in-memory hub (identical hashes, impersonation rejected, host drop at tick 600, an owner reloading mid-race, the host reloading). `?screen=online&net=mock` runs the whole UI against an in-browser stand-in server.

## Race Channel (src/game/channel.ts)
A CPU race every 90 seconds, worked out from the wall clock: slot = floor(now / 90 s), seed = hash(slot). Every phone builds the same field and, because the race is all CPU with no inputs, the same result, so the channel needs no server. The live view's session holds to the wall clock (it catches up after the 3D view loads). Bets live in the kennel save and settle from `runRace` of their slot, so a bet on a race you didn't watch still pays. Odds: p ∝ e^(0.3 × rating) (calibrated on 3,000 races; the favourite wins about half), Harville for place and forecast, then the house margin.

## Audio
`audio/sfx.ts` owns the AudioContext (unlocked on the first tap, `main.tsx`) with separate gain for music and the announcer. `audio/music.ts` streams the CD's themes per screen context (`data/music.json`) through WebAudio (iOS ignores `<audio>.volume`) with crossfades and ducking. `audio/voice.ts` speaks the announcer: recorded clips when `public/voice/announcer/manifest.json` exists, else the device's text-to-speech. See ANNOUNCER.md.

## Rendering
- One `WebGLRenderer`, ACES tone mapping, hemisphere + two directional lights, no shadow maps (blob shadows instead) for mobile.
- **Greyhound:** the Meshy GLB (static mesh) is decimated offline to ~11k triangles with 1024px WebP textures (36MB → 543KB). At load, an 18-bone skeleton is fitted using the model's entry in `src/data/greyhoundModels.json` (joints, weight regions, jacket bounds, pose corrections such as straightening the sculpted head turn). Skin weights are computed per vertex by body region (legs, tail, head and neck, spine blend), and eight clones share geometry via `SkeletonUtils.clone`. The jacket is generated from the dog's own torso triangles, offset along normals and skinned with the same weights, so it bends with the spine. Coat colour is a material tint over a texture normalised to grey at load.
- **Gallop:** procedural double-suspension rotary gallop driven by distance travelled (`stride / 4.4m`), so legs never skate. Spine flexion, a bobbing body and a head locked on the lure.
- **Budget (measured, 1280×720):** ~45 draw calls and ~145k triangles per frame. Pixel ratio is capped at 1.5 on touch devices and antialiasing is off on mobile.

## Data-driven design
All balance values live in `src/data/*.json`, and none are hardcoded in logic. The sim takes `GameData` as a parameter, so tests and the future server can inject alternative tables, and designers can tune without touching code.

## Dev hooks
`?screen=race&trap=3&seed=777&raceSeed=5&ff=12&hold=1` jumps straight into a race, fast-forwards 12s and freezes without the pause menu (used for screenshots and visual checks). `?screen=card&seed=N` opens the race card for a given field. `/rig.html` (dev server only) shows the gallop pose sheet.

## Technical risks and dependencies

| Risk | Impact | Mitigation |
|---|---|---|
| Cross-engine float determinism (Safari JSC vs V8) for multiplayer | Desync / disputed results | Sim restricted to IEEE-exact ops; server is authoritative anyway; add a cross-browser hash test in CI (Playwright WebKit) before Phase 5 |
| Kennels are still client-authoritative | A modified client could upload an inflated dog | The field builder clamps every stat to 1–100 and the server replays every race; move kennel rules server-side with the economy (DECISIONS #29) |
| Realtime message limits on the shared project | Laggy races if many rooms run at once | 20 msgs/s per race host; watch the tiny-mana-jams usage; split to a dedicated project if it grows |
| Runtime auto-rig quality on future models | Bad deformation | Joint table is per-model data; Phase 6 should replace it with an authored rig and gallop clip (see ASSET_MANIFEST) |
| Mobile GPU performance | <30 FPS on low-end phones | Measured budget is low; next step is on-device profiling (iPhone/iPad); fallbacks: lower pixel ratio, fewer crowd instances |
| Bundle size (~950KB JS, 260KB gzip, mostly Three.js) | Slower first load | Code-split the race view; tree-shake Three imports in Phase 6 |
| Supabase realtime latency for 8-player races | Laggy inputs | Inputs are tiny and tick-stamped; server sim runs slightly behind real time with input delay buffering |
| Balance at other distances | Style dominance | `npm run sim:batch -- N distance` reports per-style win rates; tune before Phase 4 ships extra distances |
| Concept-art logo is a raster crop | Fuzzy at large sizes | Commission a vector logo (ASSET_MANIFEST) |
