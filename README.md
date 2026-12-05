# GREYHOUND OWNERS CLUB

*A Tiny Mana Studios arcade greyhound racing RPG: raise, race, retire and breed a dynasty.*
Not a gambling game: all currency is fictional and there is no wagering.

**Current milestone: Phase 1 — Racing Prototype**, plus breeding, feeding, training and aging pulled forward. One floodlit oval (Palm Valley Raceway, 480m), eight animated greyhounds with genetic coats, a deterministic race simulation, three-button owner controls, and a kennel (saved on the device) where you feed, train, race and breed across generations. See [docs/BREEDING.md](docs/BREEDING.md).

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
Dev hooks: `/?screen=race&trap=3&seed=777&raceSeed=5&ff=12&hold=1` (jump into a race, fast-forward, freeze; add `&clean=1` to hide the HUD); `/?screen=menu|kennel|training|breeding`; `/rig.html` (gallop pose sheet) and `/rig.html?coats=1&seed=N` (16 random genetic coats), dev server only.

## Docs
[Game design](docs/GAME_DESIGN.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Data schema](docs/DATA_SCHEMA.md) · [Assets](docs/ASSET_MANIFEST.md) · [Balance](docs/BALANCE.md) · [Decisions](docs/DECISIONS.md) · [Breeding, feeding, training, aging](docs/BREEDING.md)

## Website and dev notes
`npm run build` produces the whole site in `dist/`:

| URL | What |
|---|---|
| `/` | Landing page: hero, Play now / Play here (game in the page, with full screen), features, running styles, roadmap, dev notes |
| `/play/` | The game on its own |
| `/devnotes.json` | The dev notes feed |

Preview locally with `npm run build && npm run site:serve` (http://localhost:4180).

### Posting a dev note
Add an entry at the **top** of `site/devnotes.json` (`version`, `date`, `title`, `items` tagged `new`, `improved` or `fixed`) and push. The page reads the file on load; nothing else needs editing. The build fails if the file isn't valid JSON.

## Deploy
Pushing to `main` runs tests, builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`. One-time setup: **Settings → Pages → Source: GitHub Actions**. The site is then at `https://tinymana.github.io/goc/`, with the game at `/goc/play/`.
