/**
 * Writes a one-file recorder for the track announcer (zsh + curl only, nothing to install) that
 * the creative director runs on a Mac: it asks for the ElevenLabs API key, records every clip in
 * the plan (src/data/announcer.json "voice") in Barry's British voice (the CD's pick; it asks) on Eleven v4 into
 * goc-announcer-voices/ next to the script, skips clips it already has, and zips the folder.
 *
 *   npx tsx scripts/announcerRecorder.ts --dry                      # count clips and credits
 *   npx tsx scripts/announcerRecorder.ts > record-announcer.command # then double-click it on the Mac
 *   --only <id,id> records just those clips over any old take (retakes); --skip-recorded skips clips already in public/voice/announcer
 */
import { existsSync, readdirSync } from 'node:fs';
import A from '../src/data/announcer.json';
import { allClips, recordingText } from '../src/game/announcerClips';

const argv = process.argv.slice(2);
const only = argv.includes('--only') ? new Set(argv[argv.indexOf('--only') + 1].split(',')) : null;
const recordedDir = 'public/voice/announcer';
const have = argv.includes('--skip-recorded') && existsSync(recordedDir) ? new Set(readdirSync(recordedDir).map((f) => f.replace(/\.mp3$/, ''))) : new Set<string>();
const clips = allClips().filter((c) => (!only || only.has(c.id)) && !have.has(c.id));
const chars = clips.reduce((t, c) => t + recordingText(c).length, 0);

if (argv.includes('--dry')) {
  console.log(`${clips.length} clips, about ${chars} ElevenLabs credits (Eleven v4: 1 credit per character, tags included).`);
  process.exit(0);
}

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const folder = 'goc-announcer-voices';
// --only means retakes: record over the clip even if the folder already has an old take of it.
const lines = clips.map((c) => `rec ${q(c.id)} ${q(JSON.stringify(recordingText(c)))}${only ? ' force' : ''}`);
process.stdout.write(`#!/bin/zsh
# GREYHOUND OWNERS CLUB: records the Palm Valley announcer (a British voice) with ElevenLabs.
# ${clips.length} clips, about ${chars} characters (credits). Safe to stop and run again: it skips clips it already has.
HERE="\${0:A:h}"
OUT="$HERE/${folder}"
mkdir -p "$OUT"
VOICE=${q(A.voice.voiceId)}
MODEL=${q(A.voice.model)}
echo ""
echo "Palm Valley announcer: ${clips.length} clips (about ${chars} ElevenLabs credits)."
echo "Paste your ElevenLabs API key and press Enter (it won't show while you paste):"
read -rs KEY
echo ""
[[ -z "$KEY" ]] && { echo "No key entered. Run it again."; exit 1; }
VFILE="$OUT/.voice"
if [[ -s "$VFILE" ]]; then VOICE=$(cat "$VFILE"); echo "Using the same voice as last time ($VOICE)."
else
  echo "Voice ID? Press Enter for Barry's voice ($VOICE), or paste a different one:"
  read -r V; [[ -n "$V" ]] && VOICE="$V"; echo "$VOICE" > "$VFILE"
fi
DONE=0; SKIP=0; FAIL=0; STREAK=0; TOTAL=${clips.length}
rec() {
  local id=$1 text=$2 f="$OUT/$1.mp3"
  [[ -s "$f" && "$3" != force ]] && { SKIP=$((SKIP+1)); return; }
  local code body
  for attempt in 1 2 3 4; do
    body="{\\"text\\":$text,\\"model_id\\":\\"$MODEL\\"}"
    code=$(curl -s -w '%{http_code}' -o "$f.part" -X POST "https://api.elevenlabs.io/v1/text-to-speech/$VOICE?output_format=mp3_44100_128" \\
      -H "xi-api-key: $KEY" -H 'content-type: application/json' -H 'accept: audio/mpeg' --data-binary "$body")
    if [[ "$code" == "200" ]]; then mv "$f.part" "$f"; DONE=$((DONE+1)); STREAK=0; printf "\\r  recorded %d of %d" $DONE $TOTAL; return; fi
    if [[ "$code" == "401" ]]; then echo ""; echo "ElevenLabs says the API key isn't valid. Check it and run again."; cat "$f.part"; rm -f "$f.part"; exit 1; fi
    if [[ "$code" == "400" || "$code" == "422" ]] && [[ "$MODEL" != "eleven_v3" ]]; then
      echo ""; echo "  ElevenLabs refused $MODEL: $(head -c 300 "$f.part")"; echo "  Switching to Eleven v3 and trying again..."
      MODEL="eleven_v3"; continue
    fi
    [[ "$code" == 4* && "$code" != "429" ]] && break
    sleep $((attempt * 2))
  done
  FAIL=$((FAIL+1)); STREAK=$((STREAK+1)); echo ""; echo "  could not record $id (HTTP $code)"
  local msg; msg=$(head -c 600 "$f.part" 2>/dev/null); rm -f "$f.part"
  echo "  ElevenLabs said: $msg"
  if [[ "$msg" == *voice_not_found* || "$msg" == *"does not exist"* ]]; then
    echo ""; echo "That voice isn't in your ElevenLabs account: add it from the Voice Library ('Add to my voices'), delete $VFILE, and run again."; exit 1
  fi
  if [[ "$msg" == *quota* || "$msg" == *credits* ]]; then echo ""; echo "Out of ElevenLabs credits. Stopped; run again later and it carries on."; exit 1; fi
  if (( STREAK >= 3 )); then
    echo ""; echo "Stopped after 3 failures in a row so nothing is wasted. Copy the 'ElevenLabs said' line to Claude (not your key)."; exit 1
  fi
}
${lines.join('\n')}
echo ""
echo "Done: $DONE new, $SKIP already recorded (skipped, no credits used), $FAIL failed."
if (( DONE == 0 && FAIL == 0 )); then echo "Nothing new to record: every clip was already in the folder."; fi
cd "$HERE" && rm -f ${folder}.zip && zip -qr ${folder}.zip ${folder}
echo "Send Claude the zip (next to this file: $HERE/${folder}.zip)."
open -R "$HERE/${folder}.zip" 2>/dev/null
`);
