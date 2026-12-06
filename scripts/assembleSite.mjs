// Copies the static website (site/) into dist/, alongside the game in dist/play/.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

if (!existsSync('dist/play/index.html')) throw new Error('Build the game first (vite build -> dist/play).');
JSON.parse(readFileSync('site/devnotes.json', 'utf8')); // fail the build on a broken dev notes file
cpSync('site', 'dist', { recursive: true });
// A fresh offline cache for every build (public/sw.js), so replaced art reaches players.
const swPath = 'dist/play/sw.js';
if (existsSync(swPath)) writeFileSync(swPath, readFileSync(swPath, 'utf8').replace('__BUILD__', Date.now().toString(36)));
console.log('site assembled: dist/ (website) + dist/play/ (game)');
