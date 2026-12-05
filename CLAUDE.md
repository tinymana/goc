# GREYHOUND OWNERS CLUB — working rules

- Creative director (Tiny Mana Studios) approves major design decisions. Do not silently change approved mechanics; log changes in `docs/DECISIONS.md` (mark mechanic changes "Proposed").
- Do not expand beyond the current milestone (see `docs/ROADMAP.md`) without approval.
- `src/sim/` must stay pure and deterministic: no DOM/React/Three imports, no `Math.random`, no trig/exp/pow in the step, seeded `Rng` only, read other runners from the previous-tick snapshot.
- Balance values belong in `src/data/*.json`, not in code. After changing them, run `npm run sim:batch -- 1000` and `npm run sim:controls` and update `docs/BALANCE.md`.
- Keep `npm test` and `npm run build` green. Add tests for new sim behaviour.
- Every placeholder asset must be listed in `docs/ASSET_MANIFEST.md`.
- Finished work is merged to `main` (Pages deploys from it).
- Every user-facing update gets a player-facing entry at the top of `site/devnotes.json`.
