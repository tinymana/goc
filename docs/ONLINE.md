# Online kennels

How an owner's online kennel works, and why a phone can't cheat it. See DECISIONS #74.

## The short version

- **Career 1 is the owner's online kennel.** The club's server (the `goc` edge function) keeps the real copy. Careers 2 and 3 live only on the device and never go online.
- **Phones send actions, not kennels.** Every change to a kennel is a named action in `src/game/actions.ts` ("feed this dog this food", "keep these pups", "the buttons I pressed in this race"). The phone applies the action at once, so play never waits on the network. It also queues the action, and every few seconds it sends the queue to the server (`kennelSync`). The server applies the same actions with the same code (`src/server/kennelServer.ts`, bundled into `supabase/functions/goc/sim.js`) to its own copy.
- **Fingerprints keep the copies in step.** After each batch the phone sends a fingerprint of its kennel (`kennelHash`, which ignores key order). If it differs from the server's, or the server refused an action, the server sends its kennel back and the phone takes it (it re-applies anything it queued since). The console notes this as `[goc] took the club's kennel (…)`.
- **Online races use the server's dog.** Entering a race sends only the dog's id. The server enters the dog as it stands in its own copy of the kennel, and refuses a dog that isn't there or isn't fit to race (`entryFromKennel`).

## What an action may carry

Only what the owner chose: which dog, which food, which pups to keep, which championship to enter, the buttons pressed in a race. Anything that decides an outcome is worked out by the rules from the kennel itself, or by the server:

| Thing | Where it comes from |
|---|---|
| A kennel race's field and race seed | The kennel's seed, the day, the dog's starts and the "new rivals" count (`kennelRaceSeeds`). A race can't be re-rolled until it goes your way. "New rivals" stays a real choice and moves the seeds on. |
| A kennel race's result | Re-run on the server from the owner's button presses (`runKennelRace`). Purses, grades, titles, records and wagers are paid from that result. |
| An online race's purse | The stewards' official result (`goc.race_results`), read by the server. It is paid once per room. |
| Race Channel odds | The board (`oddsFor`), never the bet slip. Picks must be real traps; stakes are whole credits up to the limit. |
| Race Channel results | Online, each channel race runs on a seed from the server: an HMAC of the slot with a secret held in `goc.config`. The server hands a slot's seed out only once betting on it has closed (`channelSeeds`), so nobody can work out a result and then bet on it. The card (dogs and odds) still comes from the public slot seed, so everyone sees the same card. Offline careers use the public seed for the race too, as before. |
| Names | Only names on the royal naming scroll (`namingScroll`), chosen by scroll number and position. |
| A new online kennel | Made by the server from its own seed (`newOnlineKennel`). A kennel played offline can't be uploaded. |

The server refuses the old "raise to racing age" prototype shortcut for online kennels. Pups grow up day by day. The button only appears in offline careers.

## Signing in on a device

Signing up makes a fresh online kennel. Signing in loads the existing one. In both cases it goes into career 1 on this device:

- If career 1 here is unplayed, or is already this online kennel, it is simply loaded.
- If career 1 holds an offline career, that career moves to a free slot (2 or 3) first.
- If every slot is in use, the game asks before replacing career 1. Cancelling leaves everything as it was.

Deleting career 1 while signed in starts the online kennel again on the server too (`resetKennel`).

## Protocol (`kennelSync`)

A request carries `{ base, batch, actions, hash }`:

- `base` is the kennel version the phone last saw.
- `batch` is a random id, reused when the batch is re-sent after a dropped connection.
- `hash` is the phone's fingerprint after the actions, or null when more actions are queued behind them.

How the server answers:

- **Duplicate batch:** the batch id is among the last 20 applied. The server answers with its version and fingerprint (and its kennel, if the fingerprints differ) and applies nothing.
- **Stale base:** another device changed the kennel first. The server answers `conflict` with its kennel. The phone takes it, re-applies its queue and sends again.
- **Otherwise:** the server applies the actions in order, stopping at the first one the rules refuse. It saves the result (version + 1) and answers with its fingerprint. It includes its kennel if there was an error or a mismatch.

Kennels are stored as `json`, not `jsonb`, so key order survives the round trip. The phone and the server then walk a kennel in the same order.

## What's left (known limits)

- **Mini-game scores** are reported by the phone (clamped to 0..1). A cheat could always report a perfect session. Training is still capped by the dog's potential, its age and its fatigue.
- **Foresight:** the kennel's seed is on the phone, so a determined cheat could predict a roll (a litter, an auction) before choosing. They can't change the roll, only pick between choices. Moving key rolls to server-only seeds is possible later if it matters.
- **Race inputs** are the owner's own. A bot could find the best button presses for a known race, as in any replay-verified game.
