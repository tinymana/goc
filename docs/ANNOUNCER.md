# The track announcer

**Rusty Barker** (placeholder name, pending CD approval), the voice of Palm Valley, with a **British voice**, the sound of classic greyhound commentary (CD, Dec 5 2026). Default ElevenLabs voice "George" (`JBFqnCBsd6RMkjVDRZzb`), Eleven v4. The recorder asks for a voice ID, so any Voice Library voice (a British sports or racing commentator) can be used instead; it remembers the choice for retakes.

**Personality:** loud, warm, over-caffeinated, superstitious (lucky socks that don't match), forever losing his hot dog, a mum (Maureen) who texts him mid-race, and a feud with Harold the mechanical hare ("never been caught, very smug about it"). Family-friendly; he never talks about betting odds or money.

## How he calls a race

- Dogs are called by **trap number or jacket colour** ("the three", "number five", "the Red"), never by name. That keeps every spoken line recordable once per number (8 clips).
- `src/data/announcer.json` is the script (category → lines, best first). `src/game/announcer.ts` turns race events and the running order into one call at a time: priorities 0–3, stale chatter dropped (routine lines after 1.6–3.2 s), big moments cut a routine line short.
- Calls: welcome and "in the traps" during the countdown, the break, first bend, lead changes, bumping, wide runners (yours, and now and then others), moves into the places, the back straight, a dog going clear, running order in quiet stretches (and one tangent per race at most), the home straight, late charges, your Final Burst, the finish (photo / close / by a street), your win or place, records and upsets, and a sign-off.
- The winner is called the moment the second dog crosses: a photo when the margin is under the photo-finish line, "by a street" at 4+ lengths.
- Captions show his line with the dogs' jacket chips. The race music ducks while he talks.

## Voice

- **Now:** the device's own text-to-speech (Web Speech API), free and offline. Quality varies by device (Apple devices sound best). Options → Announcer voice turns it off.
- **Recorded:** once his clips are imported, he plays them and stays quiet on any line he hasn't recorded.

### Recording the announcer (ElevenLabs, about 28,300 credits)

The plan records the first N lines of each category (`voice.voiced`; now every line that names at most one dog), each once per trap number when it names a dog, plus the running-order pieces ("the five leads," / "from the two," / "and the one third."). Each line is preceded by the category's audio tag (`voice.tags`, e.g. `[shouting]`), which Eleven v4 uses for delivery.

```bash
npx tsx scripts/announcerRecorder.ts --dry                        # 532 clips, ~28,300 credits
npx tsx scripts/announcerRecorder.ts > record-announcer.command   # send to the CD's Mac, double-click
node scripts/importAnnouncer.mjs goc-announcer-voices.zip         # trims, levels, 64 kbps mono -> public/voice/announcer + manifest
npx tsx scripts/announcerRecorder.ts --only winner-0-3,winner-1-5 > retake.command   # retakes
```

Budget: 40,000 credits available (CD, Dec 5). Every line that can be recorded is in the plan (~28,300), leaving ~11,700 for retakes and new lines. A test keeps the plan under 30,000.

To add a line: add it to the category in `announcer.json` (a voiced line must not use `{b}`, `{gap}` or places), raise that category's `voiced` count if it should be recorded, and record just the new clips with `--only`.
