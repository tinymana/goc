# Bloodline rankings

Added Dec 5 2026 (CD: "lets finish the game play"). Code: `src/game/bloodlines.ts`. Screen: the Hall of Fame's 🧬 BLOODLINES tab, plus ⭐ PROVEN badges in the Breeding Center. Values: `src/data/bloodlines.json`. Tests: `tests/bloodlines.test.ts`.

## Rankings

Sires and dams are ranked by what their offspring have done in your kennel. This covers your own dogs, stud-book sires you've used and registry ancestors.

- **Line score:** 1 point per offspring win, 10 per title and 25 per Hall of Famer, plus grandchildren at 35%.
- **Each row shows:** offspring, winners, the best offspring, wins, titles and Hall of Famers.
- **Generations bred:** the depth of the line you have bred yourself (your dynasty).

## Proven parents

A parent becomes **Proven** once its pups have won a title, or once 3 different pups have won races.

Each proven parent adds **+0.06** to a litter's breeding form, capped at 1. Breeding form already drives pup quality and rare-coat odds (docs/BREEDING.md), so a winning line breeds better pups. That gives a reason to keep breeding from your own champions.

Values are **Proposed**.
