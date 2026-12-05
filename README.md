# GREYHOUND OWNERS CLUB

*A Tiny Mana Studios arcade greyhound racing RPG: raise, race, retire and breed a dynasty.*
Not a gambling game: all currency is fictional and there is no wagering.

**Current milestone: Phase 1 — Racing Prototype.** One floodlit oval (Palm Valley Raceway, 480m), eight animated greyhounds, a deterministic race simulation, and the three-button owner controls.

## Play
```bash
npm install
npm run dev        # http://localhost:5173
```
Pick a dog on the race card, then race.

| Action | Keyboard | Touch |
|---|---|---|
| ENCOURAGE | Z / J / ← | red button |
| SETTLE | X / K / ↓ | blue button |
| FINAL BURST (last 140m, once) | C / L / Space / ↑ | gold button |
| Camera | V | 🎥 button |
| Pause | P / Esc | ❚❚ |

## Develop
```bash
npm test                      # Vitest: determinism, timing, finish order, stamina, controls, traffic
npm run build                 # typecheck + production build to dist/ (static, any host)
npm run sim:batch -- 1000     # balance report over 1000 seeded races
npm run sim:controls -- 600   # how much owner input matters
```
Dev hooks: `/?screen=race&trap=3&seed=777&raceSeed=5&ff=12&hold=1` (jump into a race, fast-forward, freeze); `/rig.html` (gallop pose sheet, dev server only).

## Docs
[Game design](docs/GAME_DESIGN.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Data schema](docs/DATA_SCHEMA.md) · [Assets](docs/ASSET_MANIFEST.md) · [Balance](docs/BALANCE.md) · [Decisions](docs/DECISIONS.md)

## Deploy
Pushing to `main` runs tests, builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`. One-time setup: **Settings → Pages → Source: GitHub Actions**.
