# Raceways and race lengths

Added 5 Dec 2026 (CD: "make sure there are different length races", "you have notes to have different race ways"). Data: `src/data/tracks.json`. Looks: `src/render/themes.ts` + `src/render/stadium.ts`. Checks: `tests/career.test.ts` ("raceways"), `npm run sim:batch -- <races> <distance> 55 <trackId>`.

## The four raceways

| Raceway | Shape | Lap | Surface | Look | Distances (sprint · standard · stayers · marathon) |
|---|---|---|---|---|---|
| Palm Valley (Egyptian desert, near Giza) | straights 85m, bends r40 | 421m | normal | desert sunset, palms, the pyramids | 270 · **480** · 690 · 900 |
| Emerald Park | long straights 100m, bends r37 | 433m | normal | bright day, green hills, oak trees | 265 · 480 · 700 · 915 |
| Neon Sands | tight bullring, 78m, r33 | 363m | fast | night, neon pylons, city skyline | 240 · 420 · 600 · 785 |
| The Pharaoh's Oval, Giza | Palm Valley's shape | 421m | normal | night, the pyramids lit gold, stars | 270 · 480 · 690 · 900 (the Pharaoh's Cup runs 480) |
| Crown Park | big circuit, 95m, r45, wider | 473m | slow | dusk, pine woods, clock towers, red-brick stands | 290 · 525 · 760 · 1000 |

**Why these distances.** A race starts wherever it must to finish on the line, so its length decides where the traps sit. Every distance here starts on a straight about 70m from the first bend, like Palm Valley's 480 always has. Lengths that start in a bend are unfair: at Palm Valley a 350m race starts mid-bend and trap 1 won 42% of 600 races while trap 8 never won; 660m left only 41m to the first bend. The test checks every distance starts on a straight 60–80m from the bend.

**Trap fairness** (300 races each, quality 55): every trap won 7–18% at all 12 new track/distance pairs; no inside or outside bias beyond noise.

## Distance and running style

Each length has its specialists (Palm Valley, 600 races each, fair share 12.5%):

| Distance | Strongest styles |
|---|---|
| Sprint 270 | explosive starter 49%, front runner 21%, early pace 15% |
| Standard 480 | the most even: early pace, rail and front runners ~15% |
| Stayers 690 | endurance specialist 39%, late closer 29% |
| Marathon 900 | endurance specialist 37%, late closer 25% |

So choosing the right race for your dog is part of the game: the race card marks the dog's best trip with ★ and the kennel, starter and Sales Ring cards say "Best over: …" (racing.json `bestTrip`). This answers GAME_DESIGN open question 1 as "distances reward different styles" (**Proposed**: the CD can ask to soften it).

## Where you race

- **Graded kennel races and quick races:** pick the raceway and distance on the race card (remembered on the device). Grade fields are the same quality everywhere.
- **Championships** have their own venue: Puppy Cup at Emerald Park (sprint), Silver Collar at Neon Sands (standard), Veterans' Stakes at Crown Park (stayers), Derby at Palm Valley (480).
- **Online rooms and the Race Channel** stay at Palm Valley 480 (the server replay and the channel's odds model are calibrated there). The online replay fingerprint is unchanged (b757d342).
- Track records are per raceway and distance.

## Barry

Barry calls every raceway. Away from Palm Valley he skips race calls that name it ("They're off and running at Palm Valley!"); his Palm Valley stories stay. Each other raceway has its own welcome (two lines) and a local remark for quiet moments (`intro_<trackId>`, `lull_<trackId>` in announcer.json; 9 clips, ~1,015 credits, written Dec 5). Until they're recorded he uses his usual intros there.
