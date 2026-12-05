// Imports recorded announcer clips: node scripts/importAnnouncer.mjs <folder or zip> [--voice npc]
// (--voice npc: the paddock characters' clips from scripts/npcRecorder.ts go to public/voice/npc instead)
// Re-encodes each clip small for phones (mono, 64 kbps, trimmed silence) into public/voice/announcer/
// and writes the manifest the game reads. Re-run any time; it replaces clips it's given.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const src = process.argv[2];
const voice = process.argv.includes('--voice') ? process.argv[process.argv.indexOf('--voice') + 1] : 'announcer';
if (!src) { console.error('usage: node scripts/importAnnouncer.mjs <folder|zip>'); process.exit(1); }
let dir = src;
if (src.endsWith('.zip')) {
  dir = mkdtempSync(join(tmpdir(), 'announcer-'));
  execFileSync('unzip', ['-q', src, '-d', dir]);
}
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.mp3')) files.push(p); } };
walk(dir);
const out = `public/voice/${voice}`;
mkdirSync(out, { recursive: true });
for (const f of files) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-15:TP=-1.5', '-ac', '1', '-ar', '44100', '-b:a', '64k', join(out, basename(f))]);
}
const ids = readdirSync(out).filter((f) => f.endsWith('.mp3')).map((f) => f.replace(/\.mp3$/, '')).sort();
// A short hash per clip: the game asks for <id>.mp3?v=<hash>, so a retake reaches phones that cached the old take.
const v = Object.fromEntries(ids.map((id) => [id, createHash('sha1').update(readFileSync(join(out, `${id}.mp3`))).digest('hex').slice(0, 6)]));
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ voice, clips: ids, v }, null, 0) + '\n');
console.log(`Imported ${files.length} clips; ${ids.length} in the game now.`);
