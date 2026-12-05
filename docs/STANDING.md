# Club Standing

Added Dec 5 2026. The CD asked whether to have a Skyrim-style good and bad system, and approved a reputation instead ("sure that is fine"). Code: `src/game/standing.ts`, `src/ui/StandingBadge.tsx` (a badge under the kennel header; tap it for details). Values: `src/data/standing.json`. Tests: `tests/standing.test.ts`.

## The scale

Standing runs from −100 to +100 across five tiers: 🕶️ **Notorious** (−100) · 🎩 **Shady** (−60) · 🤝 **Respectable** (−20) · 🎖️ **Honourable** (+20) · 🏛️ **Pillar of the Club** (+60). It fades 0.5% a day back towards the middle.

## What moves it

| Up | Down |
|---|---|
| Call the stewards on Zizi Zaki (+6) | Buy from Zizi (−4) |
| Wait for the police after a theft (+3) | Pay a thief's "finder's fee" (−3) |
| Mint tea with Colette (+3) | Accept a side wager against you (−5), or with you (−2) |
| A lesson with Professor Hassan (+2) | Sell a dog to the Prince (−2), or haggle with him (−3) |
| Decline a wager (+2) or the Prince (+2) | A day when any racing dog wasn't fed (−1) |
| Retire a dog (+2), rehome one (+4) | |
| A Hall of Fame induction (+5) | |
| Win a title (+3) | |

## What it does

Both ends have perks, so neither is the "wrong" way to play.

- **Honourable and Pillar of the Club:**
  - Club patrons pay you 50 or 120 credits each Monday.
  - Pups fetch 6–12% more at auction.
  - Colette, the Professor and the Prince call more often.
  - Zizi and Lenny mostly stay away.
  - At Pillar of the Club, thieves target you a little more, because you're worth robbing.
- **Shady and Notorious:**
  - "Friends" slip you 25 or 60 credits each Monday.
  - Zizi trusts you, so her treasures are real 25–40% of the time.
  - Zizi and Lenny call much more often.
  - Friends and the Professor keep away.
  - Pups fetch 8% less at auction.
  - At Notorious, the stewards hold an inquiry 30% of weeks and fine you 120 credits.
- **Barry** comments when you move up or down a tier (`standingUp`, `standingDown`; recorded).

Every visitor's result card shows how the choice moved your standing.

All values are **Proposed**.
