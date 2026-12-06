# Asset Manifest

Everything the game needs as an authored asset, with what is shipping now. "Placeholder" means it is generated in code or adapted, and should be replaced.

## In use

| Asset | Current | File | Notes |
|---|---|---|---|
| Greyhound model (default) | **Supplied by CD (Meshy AI "Realistic Greyhound")**, decimated | `public/models/greyhound-realistic.glb` | Source: 36MB, 196k tris, 4K textures, static. Shipped: 11.4k tris, 1024px WebP, 543KB. Sculpted pose has a ~35° head turn and offset legs; the rig straightens the head (`restRotation`) and the fawn texture is desaturated at load so any coat colour can be tinted. Has a collar. |
| Greyhound model (alt, `?model=ornate`) | **Supplied by CD (Meshy AI "Ornate Greyhound")**, decimated | `public/models/greyhound.glb` | Source: 30.1MB, 252k tris, 4K textures, static (no rig). Shipped: 11.4k tris, 1024px WebP (base, normal, metal-rough, emissive), 571KB. Rigged at runtime (see below). Facing +Z, Y up, bbox ≈ 0.33 × 1.49 × 1.90 units, rendered at 0.62 scale. |
| Title logo | **CD laurel crest logo** (transparent PNG, 1920×819, supplied Dec 5) on the title, the main menu and the website | `public/menu/logo.webp`, `site/assets/logo-crest.webp` (source `assets/brand/logo-crest-2026-12-05.png`) | 1200 px raster. The older cut-out `public/brand/logo.webp` (edge repaired) is kept for reference. Replace with vector when one exists. |
| Concept art | CD-supplied reference | `docs/concept/title-concept.png` | Reference only; not shipped. |
| App icons and favicons | **From the CD's laurel crest** on black with a navy glow (Dec 5) | `public/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `favicon-64.png` (and the website's copies) | Final unless the CD wants a dedicated square emblem |
| Racing jackets | Placeholder canvas textures | generated in `greyhoundModel.ts` | Colours from `jackets.json`. |
| Stadium, track, crowd, palms, mountains, sky | Placeholder procedural low-poly | `render/stadium.ts` | |
| Title and story art | **CD art**: 16 title slides (3 with the logo baked in), two Pharaoh's Cup winner cutscenes and the litter art | `public/title/*.webp`, `public/cutscenes/pharaoh*.webp` (sources in `assets/title/source`, `assets/cutscenes/source`) | Final (CD-supplied) |
| Raceway looks | Procedural placeholder scenery for Emerald Park (oaks, hills), Neon Sands (neon pylons, skyline), Crown Park (clock towers, pine woods), Palm Valley (palms, mountains) | `src/render/themes.ts`, `src/render/stadium.ts` | Replace with authored stadium art per raceway |
| Kennel crests | 8 procedural emblems on a two-colour shield (paw, star, crown, bolt, moon, heart, diamond, flame) | `src/ui/Crest.tsx` | Placeholder until authored crest art |
| Sponsor boards | **ARENA 50's finished board art** (fictional brands, CD-supplied there) + Palm Valley's own drawn boards | `assets/ads/board-*.png` → `public/ads/strip-a.webp`, `strip-b.webp` (+ `strip-a-emerald|neon|crown.webp` with each raceway's own name board) (`python3 scripts/adStrips.py`, list in `assets/ads/strips.json`) | 19 of ARENA 50's 31 boards; left out the A50 league mark and the football puns. Same clearance note as ARENA 50: check every name before commercial release (parodies especially). |
| Cutscene art (18 images) | **Supplied by CD** | `public/cutscenes/<id>.webp` (1600px) and `<id>-sm.webp` (800px, phones); sources `assets/cutscenes/source/*.jpg` | winner, finish (win), duel (close win), photo (photo finish), breeding, trainer (welcome), retirement; race loading rotates traps, intraps, off, bend, turn, sunset, palms, skyline, duel, pack, crowd. `vista` is spare (title screen candidate). |
| Sound effects, ambience | Placeholder WebAudio synthesis | `audio/sfx.ts` | |
| Music | **Supplied by CD** (10 themes, "Intro Menu 1–9" and "1 (II)") | `public/music/theme-*.mp3` (112 kbps, -16 LUFS; originals kept by the CD) | Playlists per screen in `src/data/music.json` |
| Announcer voice | **Final:** Barry Barker, 952 ElevenLabs Eleven v4 clips (+ 28 Giza lines written, not yet recorded) (CD's voice `a7I9d1Ry5iJrFlEm3pZG`, recorded Dec 5 2026); device text-to-speech only for lines not yet recorded | `public/voice/announcer/*.mp3` + `manifest.json` | docs/ANNOUNCER.md |
| Coat patterns | Procedural shader (brindle, white spotting, mask, ticking) | `render/coatShader.ts` | Replace or augment with authored coat masks per pattern (1024², R=white, G=brindle, B=mask) |
| Main menu buttons, utility icons, kennel badge | **CD premium menu pack**: 12 cinematic buttons, 5 utility icons, the gold greyhound badge (cut from the pack's kennel banner) | `public/menu/` (sources and reference in `assets/menu/source`) | Final (CD-supplied). Background: the CD's clubhouse backdrop, pyramids at sunset, grandstand and rail (`public/menu/bg.webp`, also the website hero; source `assets/menu/source/background.png`) |
| UI skin: panel frame (9-slice), gold and black buttons (normal and pressed), header bar and back button | **CD art** (Dec 5) | `public/ui/*.webp` (sources `assets/ui/source`) | Final (CD-supplied). The header's baked back chevron was cut out as its own button and the bar's left end mirrored from its right |
| Screen backgrounds: kennel courtyard, parade ring, winner's enclosure, broadcast booth | **CD art** (Dec 5) | `public/ui/bg/*.webp` | Final. Multiplayer, Hall, Careers and Rankings use the clubhouse backdrop; no multiplayer-lounge art yet |
| Icons: six foods, treat, water, pet, six training exercises, stopwatch, five beds, five kit items | **CD art** (Dec 5) | `public/ui/icons/*.webp` | Final. Exotic foods show their flavour's food |
| Career card frames (Bronze, Silver, Gold, Legend) and coat portraits (black, blue, red, fawn, brindle, parti) | **CD art** (Dec 5) | `public/ui/cards`, `public/ui/portraits` | Final. Rare coats use the nearest portrait with a colour finish (Nubis gold, Sphinx onyx, Ra glowing) |
| Mini-game art | Placeholder emoji and shapes | `ui/MiniGames.tsx` | Replace with trap/track/pool illustrations |

## Greyhound rig (runtime) — what an authored replacement must provide
Each supplied mesh gets a fit table in `src/data/greyhoundModels.json` (joint positions, skin-weight regions, jacket bounds, pose corrections). Adding a new Meshy export means measuring it and adding an entry, with no code changes. The runtime rig fits 18 bones: `root, pelvis, chest, neck, head, tail, shoulderL/R, elbowL/R, wristL/R, hipL/R, stifleL/R, hockL/R` (L = dog's left = +X). 

**Requested replacement (Phase 6):** `greyhound_rigged.glb`
- glTF 2.0 binary, Y-up, facing +Z, metres, origin at ground between the feet
- ≤ 12k triangles (LOD0), ≤ 4k (LOD1); one material; 1024² base colour, normal, ORM
- Skeleton with the bone names above (extra bones allowed: ears, toes, spine2)
- Animation clips: `gallop` (rotary double-suspension, 1 stride, loops, root motion off), `canter`, `idle`, `trap_wait` (crouched in box), `pull_up`, `celebrate`, `walk`, `sit`, `lie_down`, `pet_reaction`, `eat`, `drink`
- Coat variants by texture swap, not separate meshes: `coat_black`, `coat_brindle`, `coat_fawn`, `coat_blue`, `coat_red`, `coat_white`, `coat_parti_*`
- Racing muzzle as a separate skinned mesh (`muzzle`)
- Jacket as a separate skinned mesh with a UV island per side (512×256 decal area) for numbers

## Needed for later phases

### Art (3D)
| Filename | Spec | Phase |
|---|---|---|
| `tracks/palm_valley.glb` | Full venue: track, rails, lure rail, traps (animated doors), grandstand with crowd cards, floodlights, palms, desert backdrop. ≤ 80k tris, lightmapped | 6 |
| `tracks/emerald_park.glb`, `crown_park.glb`, `neon_sands.glb`, `southern_cross.glb`, `tokyo_velocity_dome.glb`, `thunder_bay.glb`, `monte_carlo.glb` | Same spec, venue-specific lighting and weather | 4/6 |
| `props/traps.glb` | 8-box starting traps, door hinge bones `door_1..8` | 6 |
| `props/lure.glb` | Lure arm and lure, ~200 tris | 6 |
| `kennel/kennel_basic.glb` + upgrade sets | Interactive kennel scene: bed, bowls, toys, grooming kit | 2–3 |

### Art (2D / UI)
| Filename | Spec | Phase |
|---|---|---|
| `brand/logo.svg` | Vector of the concept logo; horizontal and stacked lockups | 6 (sooner if approved) |
| `ui/jacket_numbers.png` | Number atlas 1–8, italic heavy, 256² each | 6 |
| `ui/menu_icons.svg` | Race Now, My Kennel, Training, Breeding, Race Calendar, Marketplace, Multiplayer, Rankings, Hall of Fame, Options. 64px grid, matching the concept art tiles | 2 |
| `ui/portraits/owner_*.png` | 12 owner portraits, 512², bust, arcade style | 2 |
| `ui/kennel_logos/*.svg` | 24 kennel crests | 2 |
| `ui/career_card_frame.png` | Collectible card frame, 750×1050, holo variants | 3 |
| `ui/grade_badges.svg` | Maiden, D, C, B, A, G3, G2, G1 | 4 |

### Audio
| Filename | Spec | Phase |
|---|---|---|
| `music/title.ogg`, `menu.ogg`, `race_build.ogg`, `victory.ogg`, `championship.ogg` | Original early-2000s arcade sports style, loopable, −14 LUFS | 6 |
| `sfx/trap_open.ogg` | Metallic clang plus spring | 6 |
| `sfx/crowd_loop.ogg`, `crowd_roar.ogg` | Stadium crowd bed and swell | 6 |
| `sfx/paws_sand_loop.ogg` | Gallop footfall on sand, tempo-matchable | 6 |
| `sfx/lure_motor_loop.ogg` | Electric whine, pitchable | 6 |
| `sfx/countdown_beep.ogg`, `go.ogg`, `photo_shutter.ogg`, `ui_move.ogg`, `ui_select.ogg`, `train_s.ogg`..`train_d.ogg` | Short UI cues | 6 |
| `vo/manifest.json` + clips | Commentary lines keyed by event (`race_intro`, `dog_intro_{n}`, `traps_open`, `explosive_start`, `unexpected_leader`, `overtake`, `strong_corner`, `late_charge`, `final_stretch`, `photo_finish`, `upset_victory`, `track_record`, `championship_victory`), ElevenLabs-ready | 4 |

## Raceways (Dec 5 2026)

| Asset | Status |
|---|---|
| `public/raceways/*.webp`: the CD's raceway paintings (Giza Royal 1, Cairo 2, Luxor 3, Alexandria 3, Aswan 2, Suez 2, Sharm 1, Pharaoh's Crown 1; logo corner cropped from three) | CD art, final |
| `src/render/scenery.ts` 3D backdrops (temples, citadel, Nile, port, resort) and sunlit pyramids | Placeholder (procedural low-poly) |
| `public/ads/strip-a-{luxor,cairo,alex,aswan,suez,sharm,giza}.webp` raceway name boards | Placeholder (drawn by scripts/adStrips.py) |
| `assets/characters/barry/barry-reference.png` | CD art: Barry's locked reference look (docs/BARRY_LOOK.md) |
| `public/barry/avatar.webp` (Barry's face on his speech bubble) and `public/barry/sasquatch.webp` (shown when he tells his sasquatch story), cut from the CD's collage `assets/characters/barry/barry-adventure-collage.jpg`. The collage's whisky, cigar and card-table panels are not used (family friendly, no gambling) | CD art |
| `public/faces/atlas.webp` (189 portraits, 120×141, 14 per row; index in `src/data/faces.json`), cut from the CD's four character-portrait sheets (`assets/faces/source/sheet-a…d.png`). Barry's own tiles and portraits with cigars or pipes are left out (family friendly), as is one that looks under 18. Used for: the owner's portrait (new careers pick one; existing owners can pick in the profile editor), rival owners (rivals.json `face`), staff (facilities.json `face`), and pup-auction bidders | CD art |

