# The track announcer

**Calling dogs by name (Dec 5 2026, CD: "yes").** Barry calls dogs by name ("Polka Dash takes the lead!") whenever his name recordings exist.

- **How it's recorded:** each of his 85 lines that names a dog is also recorded in pieces around the name (`nl-<category>-<line>-<piece>`). Every name word is recorded twice (`nm-x-…` excited, `nm-s-…` shouting for the home straight, late charges and the winner). Running-order calls get their own pieces (`on-1..3`).
- **Who he can name:** every name the game generates (names.json) works. Pups named after your kennel ("Moonrise Comet") get their last word ("Comet!"), the way race callers shorten names. Dogs renamed to anything else fall back to trap number and colour.
- **Without the name clips** he calls by number as before, and the device voice (when there are no recordings) says the names.
- **Cost:** 244 clips, about 5,000 credits, recorded Dec 5. The expanded name list adds 276 more (docs/NAMES.md).

**Character notes (CD, Dec 5 2026):** Barry is an **amateur Egyptologist** in his spare time and drops rare facts about the pyramids and the Old Kingdom between races (`egyptLore`, 27 lines, in his story rotation). The facts are real, checked against sources. Harold's ancient-astronaut and Anunnaki theories are always framed as Harold's, and Barry debunks them (the Anunnaki are Sumerian, so it's the wrong country). He also swears he once saw a **sasquatch walk into a little door at the bottom of the Sphinx**, and nobody believes him except Harold.

**Look:** locked to the CD's reference image (docs/BARRY_LOOK.md).

**Barry Barker** (named by the CD, Dec 5), the voice of Palm Valley, with a **British voice**, the sound of classic greyhound commentary (CD, Dec 5 2026). Voice `a7I9d1Ry5iJrFlEm3pZG` (the CD's pick, Dec 5), Eleven v4. The recorder asks for a voice ID (Enter keeps this one) and remembers the choice for retakes.

**Personality:** loud, warm, over-caffeinated, superstitious (lucky socks that don't match), forever losing his hot dog, a mum (Maureen) who texts him mid-race, and a feud with Harold the mechanical hare ("never been caught, very smug about it"). Family-friendly; he never talks about betting odds or money.

## Away from the race
- **The parade:** on the race card he introduces the runner you're looking at ("In trap four, in the black, plenty of early pace..."), one recorded take per trap plus two per running style, joined at the comma. On the Race Channel he hosts the card: welcome, all eight runners, the favourite, then "last chance".
- **Stories:** after every race (and now and then in a quiet stretch) he tells one, taking turns between three pools, and each pool carries on where it left off (saved on the device), so they unfold over many races:
  - *Greyhound lore*, real and checked: 45 mph in six strides, the double-suspension gallop, "45-mph couch potatoes", roaching, O.P. Smith's mechanical hare (Emeryville, 1919), Belle Vue 1926, Swaffham 1776, the Duke of Norfolk's coursing rules, Mick the Miller (back-to-back Derbies 1929–30, the film *Wild Boy*, Tring), Ballyregan Bob's 32 in a row (the BBC Nine O'Clock News interrupted for the 32nd).
  - *Palm Valley lore* (ours): opening night by car headlights, Harold the hare, Big Dot's palm trees, Comet Annie, the wobbly finish line.
  - *Barry's life*: the village-fete goat, Mum Maureen's ratings, Uncle Clive's dachshund saga, his retired greyhound Biscuit.
  - Third batch (Dec 5, CD's remaining 24k credits): sixteen more checked history stories (the Waterloo Cup, 1836 to 2005, and William Lynn who also started the Grand National; Master McGrath's three Cups, the frozen river and Queen Victoria; Fullerton's four in a row; Entry Badge and the first Derby at White City in 1927; the four double Derby winners; Westmead Hawk siring two Derby winners; Scurlogue Champ, swapped for a cow; Henry VII's white greyhound; greyhounds as blood donors; how the Greyhound bus got its name; Shakespeare's "greyhounds in the slips"; Proverbs 30:31 in the King James Bible), seven more from Palm Valley (Gerald the stunt hare, Lucky Sixpence's hat) and eight more of Barry's life.
- **Championships and grades** (Dec 5): the round at the off (heat, semi-final, final), and after the race a title, a promotion or a place in the next round. Recorded Dec 5 (14 clips): 943 in the game.
- **Raceways** (Dec 5): his own welcome to Emerald Park, Neon Sands and Crown Park, and a local remark in quiet moments (9 clips, ~1,015 credits).
- **Off the track:** a new litter (louder for a rare coat), the pup auction opening and closing, a dog that loves (or snubs) its exotic supper, a retirement or a rehoming, and your Race Channel picks coming in, missing, or an outsider landing. He talks about "your pick", never bets, odds or money (the family-friendly rule; a test checks the whole script).
- **Situational calls:** each of the 15 rare coats by name, your dog's first race, a winning streak, a veteran, and a comeback win.

## How he calls a race

- Dogs are called by **trap number or jacket colour** ("the three", "number five", "the Red"), never by name. That keeps every spoken line recordable once per number (8 clips).
- `src/data/announcer.json` is the script (category → lines, best first). `src/game/announcer.ts` turns race events and the running order into one call at a time: priorities 0–3, stale chatter dropped (routine lines after 1.6–3.2 s), big moments cut a routine line short.
- Calls: welcome and "in the traps" during the countdown, the break, first bend, lead changes, bumping, wide runners (yours, and now and then others), moves into the places, the back straight, a dog going clear, running order in quiet stretches (and one tangent per race at most), the home straight, late charges, your Final Burst, the finish (photo / close / by a street), your win or place, records and upsets, and a sign-off.
- The winner is called the moment the second dog crosses: a photo when the margin is under the photo-finish line, "by a street" at 4+ lengths.
- Captions show his line with the dogs' jacket chips. The race music ducks while he talks.

## Voice

- **Now:** the device's own text-to-speech (Web Speech API), free and offline. Quality varies by device (Apple devices sound best). Options → Announcer voice turns it off.
- **Recorded:** once his clips are imported, he plays them and stays quiet on any line he hasn't recorded.

### Recording the announcer (ElevenLabs)

The plan records the first N lines of each category (`voice.voiced`; now every line that names at most one dog), each once per trap number when it names a dog, plus the running-order pieces ("the five leads," / "from the two," / "and the one third."). Each line is preceded by the category's audio tag (`voice.tags`, e.g. `[shouting]`), which Eleven v4 uses for delivery.

```bash
npx tsx scripts/announcerRecorder.ts --dry                        # the plan: clips and credits
npx tsx scripts/announcerRecorder.ts --skip-recorded > record-announcer.command   # only clips not yet in the game; send to the CD's Mac, double-click
node scripts/importAnnouncer.mjs <folder|zip>                     # trims, levels, 64 kbps mono -> public/voice/announcer + manifest (with a hash per clip, so retakes reach phones)
npx tsx scripts/announcerRecorder.ts --only winner-0-3,winner-1-5 > retake.command   # retakes
```

**Recorded (Dec 5, 2026):** two sessions on the CD's Mac, 640 clips (38,623 characters), all imported: every race call ×8 numbers, the parade, the stories, the situational calls and the Race Channel. 19 MB of 64 kbps mono. The CD had 24,000 credits left afterwards. A test checks every recorded clip belongs to the plan and that whatever is still unrecorded fits the remaining credits (under 23,000, room for retakes).

**Third batch (Dec 5, 2026):** 289 more clips, about 21,100 credits of the CD's remaining 24,000 (leaving ~2,900 for retakes): 23 new race calls ×8 numbers, about 40 one-off lines (intros, lulls, wins, places, the Race Channel), 31 stories and the off-track moments. Recorded and imported the same morning: **929 clips in the game** (29 MB, about 20 more minutes of Barry).

To add a line: add it to the category in `announcer.json` (a voiced line must not use `{b}`, `{gap}` or places), raise that category's `voiced` count if it should be recorded, and record just the new clips with `--only`.
