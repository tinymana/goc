// Imports new music: node scripts/importMusic.mjs <folder|zip>   (docs/MUSIC.md)
// Files are named <context>-<n>.mp3 (title, menu, kennel, card, race, results, online, pharaoh).
// Each is levelled to -16 LUFS into public/music/theme-<context>-<n>.mp3, added to music.json, and put
// at the front of its context's playlist (existing themes stay behind it as backups).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/importMusic.mjs <folder|zip>'); process.exit(1); }
let dir = src;
if (src.endsWith('.zip')) {
  dir = mkdtempSync(join(tmpdir(), 'music-'));
  execFileSync('unzip', ['-q', src, '-d', dir]);
}
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(mp3|wav|m4a|flac)$/i.test(f)) files.push(p); } };
walk(dir);
const CONTEXTS = ['title', 'menu', 'kennel', 'card', 'race', 'results', 'online', 'pharaoh'];
const cfgPath = 'src/data/music.json';
const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
const added = {};
for (const f of files.sort()) {
  const m = basename(f).toLowerCase().match(/^([a-z]+)-(\d+)\.(mp3|wav|m4a|flac)$/);
  if (!m || !CONTEXTS.includes(m[1])) { console.warn(`skipped ${basename(f)} (name it <context>-<n>.mp3; contexts: ${CONTEXTS.join(', ')})`); continue; }
  const id = `${m[1]}-${m[2]}`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '44100', '-b:a', '112k', `public/music/theme-${id}.mp3`]);
  cfg.tracks[id] = `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}`;
  (added[m[1]] ??= []).push(id);
}
for (const [ctx, ids] of Object.entries(added)) {
  // Pharaoh's Cup tracks play on its race card ('pharaoh') and under its races ('pharaohRace').
  for (const c2 of ctx === 'pharaoh' ? ['pharaoh', 'pharaohRace'] : [ctx]) {
    const c = (cfg.contexts[c2] ??= { playlist: [], volume: c2 === 'pharaohRace' ? 0.32 : 0.8 });
    c.playlist = [...ids, ...c.playlist.filter((x) => !ids.includes(x))];
  }
}
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Imported ${Object.values(added).flat().length} tracks:`, added);
