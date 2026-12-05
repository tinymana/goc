# Graded racing and championships

Phase 4 slice, started 5 Dec 2026 at the CD's request ("Grades + championships"). Data: `src/data/racing.json`. Code: `src/game/racing.ts`. Tests: `tests/racing.test.ts`. Calibration: `npm run sim:grades`.

## Grades

Every kennel dog races in a grade. Each grade runs a **fixed field quality** (the CPU dogs' mean attribute level), so a dog's rating against its grade says how competitive it is, and climbing the grades is the measure of progress. (Before this, every kennel race was matched to the dog's own rating, so nothing ever got harder.)

| Grade | Field | Purse × | Who |
|---|---|---|---|
| Maiden | 44 | 1.0 | Dogs still looking for a first win |
| Grade 4 | 49 | 1.25 | Winners finding their feet |
| Grade 3 | 54 | 1.6 | Honest, useful racers |
| Grade 2 | 59 | 2.1 | Quality dogs on the way up |
| Grade 1 | 64 | 2.8 | The best at Palm Valley |

- **Maiden:** any first win (graded race or championship) lifts a dog to Grade 4. That's what a maiden is.
- **Promotion:** grading points (win 3, second 2, third 1); 6 points in a grade moves the dog up and resets the count.
- **Relegation:** 4 races in a row finishing 6th or worse drops the dog one grade (never back to maiden). A top-five finish resets the run.
- Dogs that won races before grades existed start in the highest grade whose field is at least one point below their rating (Grade 4 at least).
- Only kennel races count. Online rooms and the Race Channel don't change grades.
- **Entry fees** (graded races): Maiden free, Grade 4 8, Grade 3 12, Grade 2 20, Grade 1 30 credits.

## Championships

Each has three rounds, run as the dog's next three kennel races: **heat → semi-final → final.** The top four in the heat and the semi go through (three until the Dec 5 balance check); the winner of the final takes the **title**. Titles show on the dog, count toward breeding prestige (8 points each; prestige fills at 12, so one title opens the legendary rare-coat tier), and stay on the record.

| Championship | Who can enter | Fee | Fields (heat, semi, final) | Winner |
|---|---|---|---|---|
| 🍼 The Emerald Puppy Cup | Under 24 months, any grade | 60 | 44, 46, 48 | 700 |
| 🥈 The Silver Collar | Grade 4 and Grade 3 | 100 | 49, 51, 53 | 1,100 |
| 🎖 The Veterans' Stakes | Veterans (54+ months, effective age), any grade | 80 | 48, 50, 52 | 900 |
| 🏆 The Palm Valley Derby | Grade 2 and Grade 1 | 250 | 61, 63, 65 | 3,000 |
| 𓂀 **The Pharaoh's Cup** (week 5, the season finale, at the Pharaoh's Crown Stadium, Giza) | Grade 1 dogs and title holders | 500 | 66, 68, 70 | 10,000 |
| ⚓ The Suez Canal Sprint (week 1, Suez 260m) | Maiden and Grade 4 | 40 | 45, 47, 49 | 500 |
| 💎 The Sharm Diamond Stakes (week 2, Sharm 475m) | Grade 2 and Grade 1 | 200 | 59, 61, 63 | 2,200 |
| 🐪 The Aswan Desert Marathon (week 3, Aswan 1,020m) | Grade 3 and up | 150 | 54, 56, 58 | 1,600 |

- **Calendar (added the same day):** seasons are 35 days. Each championship runs once a season in its own week (Puppy Cup week 1, Silver Collar 2, Veterans' Stakes 3, Derby 4, the Pharaoh's Cup 5; docs/WORLD.md): heat Tuesday, semi-final Thursday, final Saturday. The three cups at the new raceways (added Dec 5 with the Egyptian raceways) share weeks 1–3 but run Monday, Wednesday and Friday, so they never clash with the week's main championship. Enter any time before the heat; run the dog on its round day or it's scratched at the end of that day. Between rounds the dog can still run graded races.
- **Venues:** Puppy Cup at Luxor (sprint), Silver Collar at Cairo (420m), Veterans' Stakes at Alexandria (760m stayers), Derby at Giza Royal (480m), Suez Canal Sprint at Suez (260m), Diamond Stakes at Sharm (475m), Desert Marathon at Aswan (1,020m), the Pharaoh's Cup at the Pharaoh's Crown Stadium (480m). docs/TRACKS.md.
- One championship at a time per dog; you can withdraw (no refund).
- Heats and semis pay the usual purse × 1.3–3.2; the final pays the prize table (second and third too).
- Championship races don't earn grading points (a maiden that wins one still stops being a maiden).
- The racing office makes the draw: no "new rivals" on a championship race card, and the heat, semi and final have different fields.
- Leaving a kennel race part-way counts: the dog runs on with the CPU riding (this also stops dodging a bad result).

## Barry

At the off he announces the round (heat, semi-final, final); after the race he cheers a title, a promotion or a place in the next round. These 14 lines were recorded the same day (943 clips in all).
