# Kennel upgrades and staff

Added Dec 5 2026 (CD picked it as the next gameplay feature). Code: `src/game/facilities.ts`, `src/ui/FacilitiesScreen.tsx` (main menu, 🏗️ UPGRADES & STAFF; Careers is still on the kennel badge and in Options). Values: `src/data/facilities.json`. Tests: `tests/facilities.test.ts`.

Upgrades give owners something to save their purses for. All values are first guesses (**Proposed**).

## Facilities

Each facility is bought level by level, and each career keeps what it has built.

| Facility | Effect by level | Costs (credits) |
|---|---|---|
| 🏠 Kennel Block | 12 → 14 → 16 → 20 racing places | 900 · 2,200 · 5,000 |
| 🏃 Training Gallops | training gains ×1.08 → ×1.15 → ×1.22 | 700 · 1,800 · 4,200 |
| 💧 Hydro & Rest Barn | overnight fatigue recovery ×1.15 → ×1.30 → ×1.45 | 600 · 1,500 · 3,500 |
| 🍼 Whelping Suite | keep 3 → 4 pups from each litter (was 2) | 1,500 · 4,000 |

## Staff

Staff are paid every Monday. The first week's wage is paid when you hire them. Anyone you can't pay leaves, with a note in the day summary.

| Staff | Wage a week | Effect |
|---|---|---|
| 🧢 Head Trainer | 60 | training gains ×1.10 (stacks with the gallops) |
| 🩺 Track Vet | 50 | overnight recovery ×1.15 (stacks with the barn), +2 condition a night |
| 🧹 Kennel Hand | 35 | each night, feeds (Kennel Mix) and waters every dog you forgot |

## Scale

For comparison:

- A Grade 1 win pays 336 credits, a maiden win 120, and the Derby 3,000.
- A full set of upgrades costs about 27,000 credits.
- All three staff together cost 145 credits a week.

Welfare rules stay as they are. No upgrade lets a dog race or train more tired than before; upgrades only make recovery faster.

## Barry

`upgradeBuilt` (2 lines) and `staffHired` (2 lines): 4 clips, recorded Dec 5.
