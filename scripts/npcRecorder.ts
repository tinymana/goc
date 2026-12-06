/**
 * Writes a one-file recorder for the paddock-encounter characters (src/data/npcVoices.json): each
 * line in its character's ElevenLabs voice (the CD's picks), plus the Prince's dog-name and number
 * pieces. Run on a Mac; it asks for the API key, skips clips it already has, and zips the folder.
 *
 *   npx tsx scripts/npcRecorder.ts --dry                 # count clips and credits
 *   npx tsx scripts/npcRecorder.ts > record-npcs.command # then double-click it on the Mac
 *   --only <id,id> records just those (over old takes); --skip-recorded skips clips in public/voice/npc
 */
import { existsSync, readdirSync } from 'node:fs';
import N from '../src/data/npcVoices.json';
import NAMES from '../src/data/names.json';

const argv = process.argv.slice(2);
const only = argv.includes('--only') ? new Set(argv[argv.indexOf('--only') + 1].split(',')) : null;
const recordedDir = 'public/voice/npc';
const have = argv.includes('--skip-recorded') && existsSync(recordedDir) ? new Set(readdirSync(recordedDir).map((f) => f.replace(/\.mp3$/, ''))) : new Set<string>();
const prefixes = new Set(NAMES.prefixes);
const all: { id: string; voice: string; text: string }[] = [
  ...Object.entries(N.lines).map(([id, [who, text]]) => ({ id, voice: (N.voices as Record<string, string>)[who], text })),
  // Name pieces in the Prince's voice: first words run on, last words end the name.
  ...Object.entries(N.names).map(([id, w]) => ({ id, voice: N.voices.prince, text: prefixes.has(w) ? `${w}...` : `${w}.` })),
  ...Object.entries(N.numbers).map(([id, w]) => ({ id, voice: N.voices.prince, text: w })),
];
const clips = all.filter((c) => (!only || only.has(c.id)) && !have.has(c.id));
const chars = clips.reduce((t, c) => t + c.text.length, 0);
if (argv.includes('--dry')) {
  console.log(`${clips.length} clips, about ${chars} ElevenLabs credits.`);
  process.exit(0);
}
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const folder = 'goc-npc-voices';
const lines = clips.map((c) => `rec ${q(c.id)} ${q(c.voice)} ${q(JSON.stringify(c.text))}${only ? ' force' : ''}`);
process.stdout.write(`#!/bin/zsh
# GREYHOUND OWNERS CLUB: records the paddock-encounter characters (each in their own voice) with ElevenLabs.
# ${clips.length} clips, about ${chars} characters (credits). Safe to stop and run again: it skips clips it already has.
HERE="\${0:A:h}"
OUT="$HERE/${folder}"
mkdir -p "$OUT"
MODEL=${q(N.model)}
echo ""
echo "Paddock characters: ${clips.length} clips (about ${chars} ElevenLabs credits)."
echo "Paste your ElevenLabs API key and press Enter (it won't show while you paste):"
read -rs KEY
echo ""
[[ -z "$KEY" ]] && { echo "No key entered. Run it again."; exit 1; }
DONE=0; SKIP=0; FAIL=0; STREAK=0; TOTAL=${clips.length}
rec() {
  local id=$1 VOICE=$2 text=$3 f="$OUT/$1.mp3"
  [[ -s "$f" && "$4" != force ]] && { SKIP=$((SKIP+1)); return; }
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
    echo ""; echo "Voice $VOICE isn't in your ElevenLabs account yet: open it in the Voice Library, choose 'Add to my voices', and run this again."; exit 1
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
