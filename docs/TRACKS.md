# Raceways and race lengths

Added 5 Dec 2026 (CD: "make sure there are different length races", "you have notes to have different race ways"). Data: `src/data/tracks.json`. Looks: `src/render/themes.ts` + `src/render/stadium.ts`. Checks: `tests/career.test.ts` ("raceways"), `npm run sim:batch -- <races> <distance> 55 <trackId>`.

## The eight raceways (Egypt, renamed Dec 5 2026)

The CD moved the world to a fictional modern Egypt (docs/WORLD.md) and named eight raceways. Internal ids stayed the same so saves, records and championships keep working; only the names and looks changed. Each raceway has the CD's paintings in `public/raceways/<id>-<n>.webp` (race card banner and race loading screen; sources in `assets/raceways/source`) and its own 3D backdrop (`src/render/scenery.ts`).

| Raceway (id) | Shape | Lap | Surface | Look | Distances (sprint · standard · stayers · marathon) | Art |
|---|---|---|---|---|---|---|
| **Giza Royal Raceway** (palmValley), home of the Palm Valley club | straights 85m, bends r40 | 421m | normal | desert sunset, sunlit pyramids | 270 · **480** · 690 · 900 | 1 |
| **Cairo Metropolitan** (neonSands) | tight bullring, 78m, r33 | 363m | fast | night, neon pylons, skyscrapers | 240 · 420 · 600 · 785 | 2 |
| **Luxor Heritage Park** (emeraldPark) | long straights 100m, r37 | 433m | normal | pink-gold sunset, pylons, seated colossi, obelisks, colonnade | 265 · 480 · 700 · 915 | 3 |
| **Alexandria Grand** (crownPark) | big circuit, 95m, r45, wider | 473m | slow | bright day, the bay, the citadel, the Corniche, yachts | 290 · 525 · 760 · 1000 | 3 |
| **Aswan Desert Circuit** (aswan, new) | big desert circuit, 110m, r42, wider | 484m | slow | hot day, the Nile, feluccas, a small temple, dunes | 290 · 535 · 775 · 1020 | 2 |
| **Suez International** (suez, new) | 90m, r36 | 406m | normal | sunset, the quay, gantry cranes, a container ship | 260 · 460 · 665 · 865 | 2 |
| **Sharm El Sheikh Diamond Club** (sharm, new) | 88m, r39 | 421m | fast | dusk, turquoise Red Sea, white resort hotels, Sinai ridges, yachts | 265 · 475 · 685 · 895 | 1 |
| **Pharaoh's Crown Stadium** (pharaohsOval) | Giza Royal's shape | 421m | normal | night, the pyramids lit gold, stars | 270 · 480 · 690 · 900 (the Pharaoh's Cup runs 480) | 1 |

New raceways (300 races each, quality 55): every trap won 6–18% at all 12 distances, the same spread as the original tracks. Records were set just under the fastest time in those runs.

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
- **Championships** have their own venue: Puppy Cup at Luxor (sprint), Silver Collar at Cairo (standard), Veterans' Stakes at Alexandria (stayers), the Palm Valley Derby at Giza Royal (480), the Pharaoh's Cup at the Pharaoh's Crown Stadium (480).
- **Online rooms and the Race Channel** stay at Giza Royal 480 (the server replay and the channel's odds model are calibrated there). The online replay fingerprint is unchanged by the rename (5d93393e).
- Track records are per raceway and distance.

## Barry

Palm Valley is now the name of the home club, which races at Giza Royal Raceway, so his Palm Valley stories and race calls stay. Away from Giza Royal he skips race calls that name Palm Valley. Every raceway has its own welcome (two lines) and a local remark for quiet moments (`intro_<id>`, `lull_<id>`, rewritten for the Egyptian names on Dec 5; the old Emerald, Neon and Crown clips were removed). All recorded Dec 5 (the Luxor, Cairo and Alexandria lines as retakes: `--only` records over old takes). 992 clips in all. Recorder: `npx tsx scripts/announcerRecorder.ts --skip-recorded`.

## Track records (Dec 5 2026, CD: "each race track should have a record")

Every raceway has a record at each of its 4 distances, so 32 records in all. Code: `src/game/records.ts`.

- **Where they start:** each record begins with a fictional legend from the club's history, for example "Polka Dash, Saqqara Lodge, 1997". The time is the record in tracks.json, and the legend is the same in every career.
- **How a record changes:** if any dog wins one of your races faster than the record, the record is theirs in this career. That includes your dog, a rival's and a CPU runner. Barry calls it, and the results show TRACK RECORD.
- **Where they show:** the race card's raceway banner shows the record you're racing against, and the Hall of Fame's Records tab lists all 32. Records your dogs hold are marked YOURS.
- **Online races** still use the tracks' own records, since the server replay doesn't know any career's records.

