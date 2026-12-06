# Balance

All numbers are in `src/data/*.json`. Re-measure after any change:

```
npm run sim:batch -- 1000            # 1000 races at 480m: times, closeness, styles, traps, favourites
npm run sim:batch -- 400 720         # same at another distance
npm run sim:controls -- 600          # how much owner input matters
```

## Physics model (per tick, 60 Hz)
- **Top speed:** `vmax = 16.9 + 2.0 × topSpeed/100` m/s (60.8–68 km/h), × form (seeded per race, ±3% × (1 − 0.8·consistency)) × surface.
- **Acceleration:** approach target at `k = 0.85 + 0.75·acc` per second, capped at `8 + 4·acc` m/s².
- **Bends:** speed capped at `√(grip · g · (R + d))`, with `grip = (0.60 + 0.28·cornering)` × surface grip. Entering above the cap drifts the dog outward ("ran wide"); smart dogs brake before the bend.
- **Stamina:** tank `0.72 + 0.56·stamina`; drain `0.0385 · (v/18)³ · styleDrain · controlDrain` per second. Fatigue below 20% of tank, down to 86% of target speed when empty.
- **Reserve kick:** after 70% of the race, surplus energy (`energy − remaining fraction`) × 0.6 becomes extra effort. This is what makes pacing, SETTLE and the closer styles work.
- **Traffic:** dogs are 1.15m long and occupy a 0.62m lane. Blocked dogs are speed-limited behind the dog ahead (with a hard no-overlap guarantee), look for gaps on their preferred side, and bump on the run-up and when drifting wide.

## Measured results (1000 seeded races, 480m, field quality 55)

| Metric | Value | Target |
|---|---|---|
| Winning time | 28.63s avg (27.64–29.27) | Realistic for 480m |
| Decided by < 2 lengths | 45.7% | Lots of close races |
| Photo finishes (< 0.025s) | 9.6% | Rare enough to be special |
| Lead changes | 1.37 per race | ≥ 1 |
| First-bend leader wins | 34% | Early pace matters but isn't decisive |
| Bumps / checks per race | 9.7 / 3.1 | Busy first bend |
| Winner rated 5th+ in field | 9.8% | Upsets happen |

**Win % by running style (fair = 12.5%)**

| Rail | Early Pace | Front | Explosive | Wide | Closer | Balanced | Endurance |
|---|---|---|---|---|---|---|---|
| 14.9 | 15.3 | 14.9 | 14.1 | 11.2 | 10.2 | 10.1 | 9.3 |

**Win % by trap:** T1 18.3 · T2 12.5 · T3 13.4 · T4 11.1 · T5 11.3 · T6 12.8 · T7 8.1 · T8 12.5 (with seeding).

**Win % by paper rank in field:** #1 42.1 · #2 22.7 · #3 14.0 · #4 8.3 · #5 6.2 · #6 3.7 · #7 2.1 · #8 0.9

**Other distances (style index, 1.0 = fair):** 280m: explosive starters 3.8, closers 0.02. 720m: endurance 4.0, closers 2.1, explosive 0.1. Distances clearly favour different styles; the extremes need softening before Phase 4 ships them (open question for the CD).

## Controls (600 races, policy applied to one dog)

| Policy | Win % | Avg pos |
|---|---|---|
| None | 8.5 | 5.03 |
| CPU-owner logic (skill 0.6) | 13.2 | 4.49 |
| Good timing | 15.3 | 4.26 |
| Burst as soon as the window opens | 1.5 | 6.42 |
| Masher | 0.3 | 7.46 |

## Tuning history (Phase 1)
1. First pass: early-pace styles dominated (closers 2.5%) and trap 1 won 25% vs 4.5% for trap 8. **Fix:** seeded draw, lower preferred lanes (running 3m wide around both bends cost ~1s).
2. Every dog was exhausted for ~9s, and CPU bursts were too long and expensive. **Fix:** drain recalibrated, burst shortened to 3.5s at 2.2× drain.
3. Closers sat 13m back at 70% with little energy saved. **Fix:** added the reserve kick and sharper style drain multipliers.
4. Rail specialists won 29% because nobody else could corner. **Fix:** reduced their cornering bias and the wide-drift penalty.
5. Controls were too strong (good play won 45%), and CPU owners were *hurting* their own dogs. **Fix:** smaller encourage/settle effects, and CPU owners rebuilt on the good-timing pattern with a skill roll.
6. The best dog on paper won 50%. **Fix:** narrower speed range (2.6 → 2.0 m/s) and more form variance. Now 42%.

## Kennel economy (credits, placeholder name)

- Start 600. Purses: 120 / 60 / 35 for 1st–3rd, 10 to start; online purses ×2.
- Spend: exotic foods 70–100, stud fees 80–300.
- Earn: pup auctions. A first litter from the foundation dogs sold about 300–380 a pup in testing (3 pups ≈ 1,000).
- Watch: auctions could out-earn racing. Dams are limited to 3 litters with 14 days' rest, and the kennel holds 12. If breeding-to-sell dominates, lower `auction.basePrice` or add a sale commission.

## Race Channel
- Odds model checked against 3,000 races: predicted vs actual win rates agree in every band (e.g. 30–40% predicted → 35.6% won); favourites win 49.8%.
- Margins: win and place 18%, forecast 25%. Backing every dog returns about 85% of stakes over time (tested: between 70% and 98% over 400 races).
- Stakes 10–250 per bet (max 500), never more than your credits.

## Grades and championships (npm run sim:grades, 120 races a cell, sim-only)

A dog rated at its grade's field quality wins about 12% (its fair share) and places in the top three about 41%: 0.73–0.88 grading points a race, so about 7–8 races to promotion. Every 5 rating points roughly doubles or halves the win rate:

| Rating | Maiden | G4 | G3 | G2 | G1 |
|---|---|---|---|---|---|
| 45 | 13% | 4% | 0% | 0% | 0% |
| 50 | 28% | 22% | 4% | 0% | 0% |
| 55 | 54% | 37% | 13% | 3% | 1% |
| 60 | 75% | 58% | 31% | 9% | 3% |
| 65 | 93% | 80% | 55% | 25% | 13% |
| 70 | 98% | 93% | 76% | 48% | 29% |

Starters (rated 40–53) mostly win their maiden in about four races; fully trained starters (potential up to ~67) can reach Grade 1. Chance to win a title (through heat and semi, then win the final):

| | r50 | r55 | r60 | r65 | r70 | r75 |
|---|---|---|---|---|---|---|
| Puppy Cup | 5% | 20% | 44% | 72% | 91% | 97% |
| Silver Collar | 2% | 6% | 22% | 43% | 75% | 89% |
| Veterans' Stakes | 1% | 5% | 25% | 44% | 70% | 89% |
| Derby | 0% | 0% | 0% | 2% | 8% | 24% |

The first draft (fields 4 points higher) made the Silver Collar 1–8% for its own dogs; eased on 5 Dec. The Derby is meant to need a bred champion. Human control adds a little (see Controls).

## Riding rhythm (Dec 5, CD: "like Derby Owners Club, a front runner spends its stamina early")

Each running style has a rhythm window (runningStyles.json `rhythm`): explosive starter first 18% of the race, front runner 30%, early pace 5–38%, rail 30–70%, balanced and wide 35–75%, endurance 45–95%, late closer last 45%. ENCOURAGE pressed inside it gives 1.5× the gain for half the extra stamina (scaled per style by `rhythmGain`, 0.8 for explosive starters to 1.3 for stayers, because early pushes buy position at the first bend); outside it, 0.75× the gain for 1.15× the stamina. CPU owners push in their dog's rhythm too (early types also drive out of the traps). Explosive starters and front runners got a touch less natural early pace so the styles stay even.

600 races, one dog, same seeds: encourage in rhythm and settle outside it 13.3% · no buttons 11.8% · CPU owner 12.8% · the same presses out of rhythm 2.2% · mashing 1.2% · good all-round riding 17.3%.

480m styles after: rail 14.9 · early pace 14.4 · front 16.3 · explosive 13.7 · balanced 11.9 · endurance 10.4 · closer 9.4 · wide 9.0 (close to before). Distances got more specialised: 690m endurance 52.7% (was 39), 270m explosive 47.5%. **Watch:** if stayers' races feel one-sided, lower endurance `rhythmGain` or widen other styles' windows.

## Owner career (Dec 5)

- **New owners** start with 1,200 credits and pick one pup from a random litter (3–6 pups, 18 months old, 60% developed, by a stud-book sire out of a breeder's bitch). Existing kennels keep their dogs. Three career save slots per device.
- **Sales Ring** (weekly): 2 pups (8–13 months), 2 young racers (21–30 months), 1 brood bitch (40–52 months). Price = (120 + (potential − 45) × 14) × kind (pup 1.0, racer 1.7, brood 1.5) × markup 1.45, so buying costs about 45% more than the pup auctions pay. In testing: pups ~300–450, young racers ~600–900.
- **Entry fees** on graded races (8–30) are a small sink against purses 1.25–2.8× the base; a mid-field finish roughly breaks even.
- Championship odds were calibrated at Palm Valley 480; at their new venues each favours its distance's specialists (docs/TRACKS.md).

## Watch list
- Grades: if dogs bounce between grades, raise `promoteAt` or lengthen the relegation run. If the Derby is never won in play-tests, lower its fields by 2.
- Mashing is very punishing (0.3%). Fine for skill, but watch new players in play-tests.
- Trap 7 is lowest at 8.1%; check over more races before acting.

## Raceways (Dec 5 2026, Egypt)

New tracks Aswan, Suez and Sharm: 300 races at each of their 12 distances (quality 55), every trap 6–18%; records set just under the fastest time seen. Existing tracks only changed name and look (geometry, surfaces and the online replay fingerprint 5d93393e are unchanged). Details in docs/TRACKS.md.

## Kennel upgrades and staff (Dec 5 2026)

First-guess costs and bonuses in `src/data/facilities.json` (docs/FACILITIES.md). They change training, recovery and capacity, not the race sim, so race balance (sim:batch, sim:controls) is unaffected. Watch: whether the gallops plus head trainer (×1.34 training) make dogs reach their ceilings too quickly; ceilings themselves are unchanged.

## Career balance check (Dec 5 2026, `npx tsx scripts/careerSoak.ts [careers] [seasons] [honest|rogue|both]`)

The script plays whole careers headlessly. The simulated owner feeds and waters every dog, trains on odd days and races every fit dog on even days, all CPU-ridden (a good human rider wins about 35% more often: see the controls batch). It enters championships it qualifies for, buys staff, upgrades and Sales Ring dogs when it can afford them, and answers visitors as an honest or a rogue owner. It doesn't breed, so real players should do better than these numbers.

**What it found with the values as they were:**

- **Titles were nearly impossible.** No title in any of 10 careers over 6 seasons. A dog sits mid-pack in its grade, and a championship field is at that grade's level, so reaching the final meant two top-3 finishes in a row before a 1-in-8 final.
- **Entry fees ate most of the income.** Fees were about 2,300 credits over 6 seasons, against about 4,000 in purses.
- **The owners' table looked rigged.** It was measured after the season reset; with that fixed, rivals' 0–3 weekly wins and every unclaimed title still kept the player near the bottom.
- **A rogue owner never got past Respectable.** Drift pulled them back faster than their choices pushed them down.
- **A bug.** A visitor could be drawn while every dog was away, which crashed the game. Fixed: nobody visits then.

**What changed (all Proposed):**

| Value | Before | After |
|---|---|---|
| Graded-race entry fees (G4 / G3 / G2 / G1) | 8 / 12 / 20 / 30 | 4 / 6 / 10 / 15 |
| Championship places that go through to the next round | top 3 | top 4 |
| Championship round field quality | as set | 2 lower in every round |
| Rivals' wins away from your races, each week | 0–3 | 0–1 |
| Titles not won in your races | always to a rival | half to a rival, half to one of the club's other kennels |
| Standing changes | as set | rogue choices count more (buying from Zizi −6, a wager against you −7), tea +2, stewards +5 |
| Standing drift | 0.5% a day | 0.3% a day |

**After the changes (30 careers each, 6 seasons):**

- **Honest owner:** 0.5 titles per career, with 11 of 30 careers winning one. Mean owners' table place 4.7 of 7. Pillar of the Club by season 4. About 3 dogs by season 4. Credits hover around 1,000–1,300 while it spends on upgrades: 4 of the 12 upgrade levels and all 3 staff by season 6, so a full set of upgrades remains a long-term goal.
- **Rogue owner:** reaches Shady by season 3. It lost credits to Zizi and sold 16 dogs to the Prince across 30 careers, and many careers ended with no dogs. Notorious play is risky, as intended.

## A tad more unpredictable, and Cairo weather (Dec 5 2026)

The CD asked for races to be "a tad unpredictable": the best dog on paper won 41% of races, against about 30–35% for real favourites.

| Value | Before | After |
|---|---|---|
| `physics.formRange` (each dog's form on the night) | ±3% | ±5% |
| `physics.formConsistencyDamp` (how much consistency steadies form) | 0.8 (in code) | 0.6 (in data) |
| Weather (docs/WEATHER.md) | none | going and heat change by the day |

`npm run sim:batch -- 2000` (480m, quality 55, with weather):

| | Before | After |
|---|---|---|
| Best dog on paper wins | 41.4% | 36.3% |
| Upsets (winner rated 5th or lower) | 8.7% | 13.1% |
| Photo finishes | 32.8% | 30.6% |
| Within 2 lengths | 47.5% | 46.1% |
| Trap 1 wins | 18.4% | 16.6% |
| Trap 7 wins | 8.9% | 10.8% |

Running styles stay between 10% and 17% at 480m.

`npm run sim:controls`: good riding still pays. Win rates: good riding 16.7%, encouraging in rhythm 13.7%, CPU rider 11.8%, no buttons 11.2%, off rhythm 2.8%, mashing 1.7%.

**Career check** (`careerSoak.ts 40 6`): unchanged.

- **Honest owner:** 0.50 titles per career (10 of 40 careers win one), owners' table place 4.7.
- **Rogue owner:** reaches Shady, and sells to the Prince 28 times across 40 careers.
- **Not modelled:** the soak owner doesn't buy beds and kit. With credits around 1,000–1,250, a Memory Foam Bed is affordable after the first season and the Pharaoh's Daybed is a real goal.
- **Online:** races now include weather, so the online replay fingerprint changes. Phones and the server share the code, so they still agree.
