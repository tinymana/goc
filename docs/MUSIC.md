# Music

Now: the CD's **Giza score** (seven Suno tracks, Dec 5 2026, `public/music/theme-giza-2…8.mp3`) leads every playlist, with the original ten themes behind it as backups. One playlist per screen (`src/data/music.json`), crossfaded, ducked under Barry.

First placement (by tempo and energy, before the CD listened in game; swap ids in `music.json` to taste):

| Screen | Tracks | Why |
|---|---|---|
| Title | Giza 7, 2 | 7 is the punchiest and brightest |
| Menu | Giza 2, 3, 8 | |
| Kennel | Giza 5, 8 | 5 is the warmest, darkest mix |
| Online / Race Channel | Giza 8, 5 | |
| Race card | Giza 3, 4 | |
| Race | Giza 6 | the only fast one (~150 bpm) |
| Results | Giza 7, 4 | |
| Pharaoh's Cup card | Giza 4 | 4 ends big |
| Pharaoh's Cup race | Giza 6, 4 | |

## A score for the new world (brief, Dec 5 2026)

The setting moved to a fictional, modern Egypt: an Egyptian-owned club with British sporting heritage, pyramids on the horizon, Barry in tweed (docs/WORLD.md). The music should sound like that meeting: **British racing brass and strings, with Egyptian colour** (oud, qanun, ney flute, darbuka and riq), arranged with the bounce of an early-2000s arcade cabinet. Use Egyptian maqam (Hijaz, Nahawand, Rast) with taste and authenticity: no "snake charmer" clichés, nothing that mocks. All instrumental, loopable, and original (no imitation of existing songs or composers).

Generate in your music tool of choice (ElevenLabs Music, Suno, Udio…). Suggested prompts, one or two takes each:

| Screen (context) | Length | Prompt |
|---|---|---|
| **Title** (`title`) | 2:00, loops | Grand, joyful sporting anthem. British brass band and full strings, a soaring oud and qanun counter-melody in maqam Hijaz, snare rolls, crash cymbals. Sunset over the pyramids, floodlights coming on. 108 bpm, triumphant, instrumental. |
| **Main menu** (`menu`) | 2:00, loops | Upbeat arcade-sports menu theme. Bright brass stabs, funky bass, darbuka groove, a catchy ney flute hook, light synth sparkle. Cheerful, confident, 120 bpm, instrumental. |
| **Kennel** (`kennel`) | 2:30, loops | Relaxed afternoon in the kennels. Fingerpicked acoustic guitar and oud trading phrases, soft riq, warm upright bass, a hint of English tea-room charm. Calm, homely, 90 bpm, instrumental. |
| **Race card / paddock** (`card`) | 1:30, loops | Building anticipation before a race. Pizzicato strings, ticking hi-hat, low darbuka pulse, rising brass swells, qanun runs. Tense but fun, 128 bpm, instrumental. |
| **Race** (`race`) | 1:30, loops | Driving race music under a commentator. Galloping string ostinato, snare and darbuka in a fast 4/4, brass hits, no melody that fights the voice. Urgent, exciting, 150 bpm, instrumental. |
| **Results** (`results`) | 1:00 | Victory fanfare. British brass fanfare that blossoms into a festive Egyptian dabke-style rhythm with oud and handclaps. Celebratory, 116 bpm, instrumental. |
| **Multiplayer / Race Channel** (`online`) | 2:00, loops | Smooth lounge for the clubhouse. Muted trumpet, nylon guitar, soft oud, brushed drums, warm Rhodes. Evening by the pyramids, 96 bpm, instrumental. |
| **The Pharaoh's Cup** (new, `pharaoh`) | 2:00, loops | Epic championship night at Giza. Full orchestra and choir (wordless), ney flute solo, thundering darbuka and timpani, golden brass in maqam Hijaz, a huge build to a triumphant theme. 112 bpm, instrumental. |

## Adding new tracks

1. Name each file for its screen and number: `title-1.mp3`, `menu-1.mp3`, `menu-2.mp3`, `kennel-1.mp3`, `card-1.mp3`, `race-1.mp3`, `results-1.mp3`, `online-1.mp3`, `pharaoh-1.mp3`.
2. Put them in a folder (or zip) and send it over, or run `node scripts/importMusic.mjs <folder|zip>`.
3. The script levels every track to -16 LUFS (like the current themes), saves `public/music/theme-<name>.mp3`, adds it to `music.json`, and puts each screen's new tracks at the front of its playlist (the old themes stay as backups). A `pharaoh-*` track goes to both Pharaoh's Cup contexts: `pharaoh` (its race card) and `pharaohRace` (under its races, at race level). Until then those contexts borrow themes 1 and 9.
