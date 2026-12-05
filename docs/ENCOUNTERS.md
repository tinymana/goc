# Paddock encounters

Added Dec 5 2026, after **Vegas Stakes** (CD: "your dog is doing well, the prince wants to buy him; other people want to make friends, rob you, scam you, romance you, steal your prize hound; others bet with you or against you"). Code: `src/game/encounters.ts`, `src/ui/EncounterCard.tsx`. Values, names and odds: `src/data/encounters.json`. Tests: `tests/encounters.test.ts`.

## How it works

Each new day there's a **32%** chance someone turns up at the kennel gate, at least 2 days after the last visitor. Who comes is drawn by weight from the visitors who fit your situation. The card opens in the kennel once any other screens (season review, retirement) are closed. Faces come from the CD's portrait sheets: thieves and the wager man use the gangster portraits, and Zizi always has the same face (the red bandana).

| Visitor | Choices | What can happen |
|---|---|---|
| 👑 **Prince Tarek of the Golden Sands** (only for a dog with 6+ wins) | Sell · Ask for more · Not for sale | He pays 3.2× the dog's value. Asking for more gets +30%, or he walks off offended (50/50). A sold dog goes to his palace kennels. |
| 🙂 **A friendly regular** | Mint tea (10) · Too busy | You make a friend. 60% of the time they spend the afternoon with the dogs: every dog's mood and bond go up. |
| 🧪 **Zizi Zaki**, the recurring con artist (named by the CD), with a different fake royal treasure each visit: Pharaoh's Elixir, Cleopatra's Collar, a map to Ra's kennel, Nile Speed Sand | Buy (150) · Call the stewards · No thanks, Zizi | Buying: 85% it's a fake, 15% it accidentally helps your dog. Calling the stewards: 50% they catch her and the club pays you 50. She always comes back. |
| 🕵️ **A thief** | Pay the finder's fee (200) · Wait for the police | Your best dog is taken. Pay and it's back at once, or it comes home safe after 3 days. A **Kennel Hand** or a **level 2 Kennel Block** stops the theft entirely. |
| 🌹 **An admirer** (a PG romance) | Dinner on the Nile terrace (60) · Not tonight | 45%: true love. You have a sweetheart, and the dogs are a little happier every day. 30%: they were spying for a rival, and that rival's dogs get sharper against yours. Otherwise: a con artist who leaves you with a 100-credit bill. |
| 🎓 **Professor Magdy Hassan**, retired trainer and Egyptologist (Barry's Thursday pyramid-argument partner) | Lesson (80) · Another time | Your next 3 training sessions get +25%. |
| 🎲 **A side wager** | Accept · Decline | **Against you:** he stakes that your dog won't win its next race. You put up 50, 100 or 200, and a win pays double. **With you:** a fan shares their winnings if your dog finishes in the top 3, at no risk to you. |

## Tone

Family friendly, per the studio's rules:

- The romance is dinners and heartbreak, nothing more.
- Stolen dogs always come home safe.
- Wagers are small, credits-only side bets. Credit betting is already approved for the Race Channel (DECISIONS #42).

## Values

All odds, prices and weights are **Proposed**.

## Voices

The CD picked an ElevenLabs voice for each recurring character (`src/data/npcVoices.json`). Each visitor speaks as their card opens.

- **Prince Tarek:** a deep voice. He also says your dog's name and his exact offer, assembled from recorded pieces: 60 name clips cover every generated name, and about 30 number words cover every amount. Dogs with other names (renamed dogs, pups named after your kennel) get "Your dog".
- **Zizi Zaki:** a soft French accent.
- **Lucky Lenny**, the wager man: casual British.
- **The admirer:** Imogen Ashby (British) or Julien Morel (French).
- **Colette Marchand:** French.
- **Professor Magdy Hassan:** a documentary narrator.

Extra voiced moments: the Prince replies to your answer ("I do not haggle", "The limousine is waiting"), and Zizi protests when the stewards catch her.

Record with `npx tsx scripts/npcRecorder.ts > record-npcs.command` (116 clips, about 2,900 credits). Import with `node scripts/importAnnouncer.mjs <zip> --voice npc`. All 116 were recorded and imported on Dec 5 2026 (`public/voice/npc`, 2 MB).

