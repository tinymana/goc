# Breeding, Feeding, Training and Aging

Status: **playable prototype** (pulled forward from Phases 2–3 at the CD's request, 4 Dec 2026). Rules live in `src/data/genetics.json` and `src/data/kennel.json`; the engine is `src/sim/genetics.ts` (pure, seeded); kennel rules are `src/game/kennel.ts`.

## Coat genetics

Real canine colour loci, as they show up in greyhounds. Each dog carries two alleles per locus, one from each parent.

| Locus | Alleles (dominant → recessive) | Effect |
|---|---|---|
| E | Em > E > e | e/e: no black pigment in the coat (red, fawn, cream). Em: black mask, shown on fawn and brindle |
| K | KB > kbr > ky | KB: solid black-family. kbr: brindle. ky/ky: fawn (sable) pattern shows |
| B | B > b | b/b: black pigment becomes liver (nose too) |
| D | D > d | d/d: dilute (black → blue, liver → isabella, red → blue fawn) |
| S | S > si > sp > sw | White spotting: solid → flashes → Irish → parti → extreme white (colour mostly on the head) |
| T | T > t | Ticking: coloured flecks inside white areas |

Polygenes (additive) set **red intensity** (cream ↔ deep red), **brindle density** (light ↔ dark brindle) and nudge the **amount of white**.

What players see: hidden recessives surface. Two black dogs that each carry `e` and `d` throw red pups about a quarter of the time and blue pups about a fifth of the time. Brindle carriers give roughly 3 brindle : 1 fawn. Two partis always give partis. These ratios are covered by tests.

Rendering: `render/coatShader.ts` paints the base colour, brindle stripes, white patches (biased to chest, feet, belly and tail tip, with the head staying coloured on extreme whites), masks and ticking in the model's bind-pose space, so patterns move with the skeleton. Each dog's seed places its own patches.

## Performance genes

16 traits (the 11 trainable attributes plus competitive temperament, traffic tolerance, late speed, adaptability and maturity rate). Each trait has 10 loci with integer alleles in [−2, 2]: `potential = 50 + 2 × sum(alleles)`, plus birth noise (±4), a 3% chance of a ±10 "sport", and inbreeding depression (40 points × COI).

- A champion bred to an average dog gives pups in between: regression to the mean from Mendelian sampling.
- Two average dogs occasionally produce a star.
- Alleles are bounded, so selective breeding plateaus. No runaway power creep (tested over 15 generations).
- Potentials are **ceilings**. Pups start at about 35% of them (plus up to 6% more from a well-fed dam), and training and age develop them.

## Pedigree and welfare rules

- Unlimited-depth pedigree via a registry of sire and dam ids. Wright's coefficient of inbreeding (COI) is computed for every planned litter.
- Blocked: parent × offspring, grandparent × grandchild, full or half siblings, or any COI ≥ 12.5%. Warning above 6.25%.
- Minimum age 20 months; dams retire from breeding after 96 months or 3 litters, with 14 days' rest between litters; sires cover at most 2 a day; both need condition ≥ 60; the kennel needs room (12 places).
- Litters of **3–6** pups (25/35/28/12%; real greyhound litters run 6–9, halved per the CD). Personality: 35% the sire's, 35% the dam's, 30% fresh. Running style is derived from the pup's potentials, with a 35% chance of taking a parent's style.
- **Scouting report:** 500 simulated pups give the coat odds, 10th–90th percentile potential ranges, and the chance a pup outclasses both parents.
- **Stud book:** six proven outside sires (quality 68–78) are always available.

## Breeding form (DOC-style)

Each parent has a **breeding form** from 0 to 1: `0.6 × prestige + 0.5 × bloom`, capped at 1. The litter's boost is the parents' average.

- **Prestige** fills at 12 points: 1 per win (2 per online win), 0.3 per second or third, 8 per championship title (titles arrive with Phase 4). Stud-book sires count as at least 0.4.
- **Bloom** comes from an **exotic food** (six of them, 70–100 credits, bought into the pantry). How much depends on the dog's inherited taste for its flavour: loves 1.0, likes 0.7, neutral 0.35, dislikes or hates nothing. Bloom fades over 6 days and is spent on the next litter.
- **Effect:** each pup's genes are the best of 1 + up to 3 extra combinations of its parents' genes (by breeding value), and there's a chance of one extra pup. Pups can only carry genes their parents actually have, so form makes good litters likelier, never impossible pups.
- Measured (600 litters each, parents around 62): no form → mean potential 61.4, 1.5% of pups at 70+; peak form → 63.9 and 4.3% (about 3×), litters 4.3 → 4.7 pups.

## Rare coats (Derby Owners Club's rare horses, expanded)

Fifteen rare coats in four tiers, cosmetic only (races stay fair):

| Tier | Coats | Auction value |
|---|---|---|
| Rare | Blue Merle, Tricolour, Dalmatian, Silver | ×2.5 |
| Very rare | Tiger, Panda, Zebra, Leopard, Snow Leopard | ×5 |
| Legendary | Golden, Ghost, Galaxy | ×12 |
| Ultra rare | **Tie-Dye**, **Mini Horse** (a greyhound in a racehorse coat, for DOC) | ×30 |
| **Mythic** (Dec 5 2026, CD) | **Nubis** the golden hound, **Sphinx** the onyx, **Ra** the glowing white. Open with Ultra but weighted 0.04 (Ultra 0.5): under one pup in 5,000 even from the best pair, and never passed down from a mythic parent | ×100 |

- Each pup rolls once: `0.2% + 4% × breeding form`, ×2 for each parent carrying the hidden rare gene, ×3 for each parent wearing a rare coat (capped at 25%). Measured per pup: ordinary pair 1 in 450; champion pair in bloom 1 in 24; both carriers 1 in 6.
- The tier is drawn by weight (70 / 25 / 4.5 / 0.5). **Legendary** needs both parents' prestige ≥ 0.5 (champions); **ultra rare** needs breeding form ≥ 0.85 and both parents' prestige ≥ 0.8. Otherwise the draw falls to the tier below.
- **Bloodlines:** a rare parent's own coat comes back 35% of the time when a rare pup is born, and rare pups always carry the gene, which passes on like any recessive (3% of foundation and stud dogs carry it).
- The Breeding Center shows the pair's odds ("about 1 in N pups") and which tiers are open. A rare pup gets its own reveal, a badge everywhere, and Hank mentions it when it races.
- Painted by the coat shader (spots, rosettes, bold stripes, patches, metallic sheen for Silver and Golden, glow for Ghost and Galaxy, rainbow swirls for Tie-Dye). `/rig.html?coats=1&rare=1` shows them (`&offset=9` for Golden through Ra). Nubis, Sphinx and Ra animate (sheen, gold veins, glow).

## Pick of the litter and pup auctions

- When a litter arrives you keep up to **2** pups (fewer if the kennel is nearly full). Each pup shows its coat, sex, style, personality and a **breeder's eye** star rating that can be a little off.
- The rest go to **auction**: 3–6 CPU kennels bid. They value the pup's true potential (`120 + 14 × (potential − 45)` credits), rare coats (×1.25: parti, ticked, blue, isabella, liver) and famous parents (up to +60%). Each bidder's limit is 70–130% of that; the runner-up's limit sets the price (English auction), never below 40.
- Stud-book sires charge a **stud fee** (`120 + 10 × (potential − 60)`, rounded, min 80). Your own dogs are free.

## Longevity

A separate polygene (8 loci, −2…+2, its own random stream so older dogs and race fields are unchanged): `longevity = 50 + 2.5 × sum`, ±5 birth noise.

- A dog's decline moves **0.35 months per point** away from 50 (about ±10 months at the extremes), plus birth luck (sd 3 months). The shift phases in from 30 to 42 months, so youngsters are unaffected.
- On reaching veteran age by its own clock, a dog rolls once: 30% **ages gracefully** (+4 months), 20% **starts showing its years** (−4), 50% neither.
- Learning speed, the ability ceiling, the Veteran stage and the retirement advice all follow this personal clock. The Kennel shows how a dog is ageing once it's a veteran; the Breeding Center forecasts the litter's longevity range.

## Feeding

- One meal a day (no overfeeding), plus fresh water, petting and up to two treats.
- **Tastes are genetic.** Six flavour loci (chicken, beef, fish, lamb, turkey, liver) with like / neutral / dislike alleles give −2 (hates) to +2 (loves). They're inherited like any other gene, so preferences run in bloodlines, and you discover them by feeding.
  - Loves: 125% portion, +15 mood, +2 bond. Likes: 110%, +8, +1. Neutral: 100%. Dislikes: 60%, −8 mood. Hates: 25%, −15, −1 bond.
- **Diets support goals, not stats** (per the brief): sprint, power, stamina and mind diets give +25% (scaled by how much was eaten) to matching training for the next 3 sessions. Recovery stew and the stamina feast reduce fatigue.
- **Trickle-down:** a dam's rolling nutrition score raises her pups' starting development.

## Training

Six mini-games, each 10–20 seconds, graded S/A/B/C/D (multipliers 1.0 / 0.8 / 0.6 / 0.4 / 0.2):

| Exercise | Mini-game | Trains | Fatigue |
|---|---|---|---|
| Starting Traps | Reaction to the door opening (5 breaks, false starts punished) | Trap Reaction, Acceleration | +15 |
| Sprint Track | Rhythm: tap as rings land, tempo builds | Top Speed, Acceleration | +20 |
| Bend Work | Timing meter: stop the needle on the apex, zones narrow | Cornering, Agility | +15 |
| Endurance Run | Hold or release to keep pace in a moving band | Stamina, Consistency | +25 |
| Recall Training | Repeat whistle sequences (3–6 calls) | Focus, Race IQ, Confidence, bond | +8 |
| Hydro & Recovery | Calm alternating strokes in a target rhythm | Recovery, Stamina | −25 |

`gain = base × grade × personality trainingMult × age factor × mood (0.8–1.12) × tiredness × condition × diet × headroom`, where headroom shrinks to 0 at the age-adjusted ceiling.

**Welfare:** no training above 80 fatigue (except hydro), no racing above 60 fatigue or below 50 condition, puppies (6–12 months) only do recall and hydro.

## Aging

- One kennel day = half a month (END DAY in the kennel).
- **Learning speed** (age factor): 0.45 at birth, 0.85 at 12 months, 1.0 from 20 to 40 months, then 0.55 at 54, 0.2 at 66 and 0 by 78. Early maturers peak sooner.
- **Ceiling:** 100% of genetic potential until 48 months, 92% at 62, 80% at 80. Above the ceiling, abilities ease back 0.4 a day.
- All of the above runs on each dog's **own clock** (see Longevity).
- Stages: Puppy, Young Prospect (12m), Developing Racer (20m), Prime Racer (30m), Veteran (54m). Retirement is suggested at 66 months. Retired dogs stay as companions and can still breed; rehoming is always available.
- **Prototype shortcut:** "Raise to racing age" brings a pup to 20 months until the career calendar exists.
