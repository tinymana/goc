# Architecture

## Stack
TypeScript · React 19 (menus/HUD) · Three.js (3D) · Vite · Vitest · static hosting (GitHub Pages workflow included) · PWA (manifest + service worker). Supabase is planned for Phase 5 (the studio's `tiny-mana-studios` org) and is not used yet.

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
| Runtime auto-rig quality on future models | Bad deformation | Joint table is per-model data; Phase 6 should replace it with an authored rig and gallop clip (see ASSET_MANIFEST) |
| Mobile GPU performance | <30 FPS on low-end phones | Measured budget is low; next step is on-device profiling (iPhone/iPad); fallbacks: lower pixel ratio, fewer crowd instances |
| Bundle size (~950KB JS, 260KB gzip, mostly Three.js) | Slower first load | Code-split the race view; tree-shake Three imports in Phase 6 |
| Supabase realtime latency for 8-player races | Laggy inputs | Inputs are tiny and tick-stamped; server sim runs slightly behind real time with input delay buffering |
| Balance at other distances | Style dominance | `npm run sim:batch -- N distance` reports per-style win rates; tune before Phase 4 ships extra distances |
| Concept-art logo is a raster crop | Fuzzy at large sizes | Commission a vector logo (ASSET_MANIFEST) |
