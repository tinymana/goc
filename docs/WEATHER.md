# Weather

It's Cairo, so most days are clear, many are scorching, now and then the khamsin blows in off the desert, evenings are often cool, and rain is an event (DECISIONS #81).

- **Values:** `src/data/weather.json`
- **Weather draw:** `weatherFor` in `src/sim/generate.ts`
- **Heat in the race:** `src/sim/race.ts` (each stride's stamina cost is multiplied by the weather's heat)

| Weather | Chance | Going | Heat (stamina per stride) |
|---|---|---|---|
| ☀️ Clear skies | 52% | the raceway's own | ×1.00 |
| 🔥 Scorching heat | 20% | a step faster | ×1.08 |
| 🌙 Cool desert evening | 16% | the raceway's own | ×0.96 |
| 🌪️ Khamsin wind | 9% | a step slower | ×1.04 |
| 🌧️ Rain shower | 3% | two steps slower | ×0.95 |

Going runs fast → normal → slow → heavy. Every dog has a preferred going, and the sim already rewards it (surfaces.json, trackAdaptability), so the weather changes who suits the day.

**Who gets which weather:**

| Race | Weather |
|---|---|
| Your kennel's races | One draw per raceway per day, from the kennel's seed. Every race there that day has the same weather, and "new rivals" doesn't change it. |
| Quick races | Drawn from the field's seed. |
| The Race Channel | Drawn from the slot's public seed, so the card shows it. |
| Online rooms | Drawn from the room's seed (the server builds it). |

**Where you see it:**

- **The race card:** the weather and the going are shown on the raceway banner.
- **Barry:** he mentions the weather before the off. Until his 10 weather lines are recorded, the line shows as a caption only.
