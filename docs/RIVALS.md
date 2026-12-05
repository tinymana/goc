# Rival owners

Added Dec 5 2026 (CD: "lets finish the game play"). Code: `src/game/rivals.ts`, `src/ui/RivalsScreen.tsx` (main menu 🥊 RIVALS; Options moved to the ⚙️ button at the top of the menu). Values and the owner pool: `src/data/rivals.json`. Tests: `tests/rivals.test.ts`.

## Who they are

Each career draws **6 rivals** from a pool of 10 fictional owners: Egyptian and British-heritage kennels such as Nile Star Kennels, Ashworth Park, Pharaoh's Pride, Shannon Flyers and Desert Rose Racing. Each has a crest, colours, a nation and a one-line personality. Which six you get depends on the career's seed.

## Their dogs

Every rival keeps **one dog in each grade**, from Maiden to Grade 1. A rival dog has a fixed seed, running style and personality, so it runs the same way every time you meet it. It also runs a little above its grade's usual field (by 0.5 to 3.5 points).

Each new season the rival's Grade 1 dog retires into its record, the others move up a grade, and a new maiden joins. The maiden you beat in Season 1 can be the Grade 1 star you face in Season 5.

## In your races

- **Graded races:** up to two runners are rival dogs of your grade (70% chance each).
- **Championship rounds:** always at least one rival dog.
- On the race card, rival dogs show **RIVAL · their kennel**, with your record against that dog.
- After the race, each rival dog's starts, wins and head-to-head with you are updated.
- Barry has lines when rivals are in the field, when you beat them, and when one of them wins (`rivalInField`, `rivalBeaten`, `rivalWon`).

## Titles and the table

**Honours board.** Every championship winner goes on the board, whether it's you or a rival.

- A rival dog that wins a final you're in takes that title.
- At the end of the season, rivals win any title that wasn't settled in your races.

**Owners' table** for the season:

- 10 points a title and 1 point a win.
- Rivals also win 0 to 3 races a week away from your races.

## Values

All values are in rivals.json and are **Proposed**: rivals per career, rival dogs per race and the chance of each, the edge above their grade, points per title, and weekly wins.
