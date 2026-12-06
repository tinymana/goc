// The paddock characters' voices (public/voice/npc, recorded by scripts/npcRecorder.ts). Clips play one
// after another on the voice bus (the Prince's offer is joined from name and number pieces). Silent
// until the clips are recorded, or when the voice is turned off.

import N from '../data/npcVoices.json';
import { audioContext, audioSettings, isMuted, voiceBus } from './sfx';
import { duckMusic } from './music';

let manifest: { clips: Set<string>; v: Record<string, string> } | null = null;
let tried: Promise<void> | null = null;
function load(): Promise<void> {
  tried ??= fetch(`${import.meta.env.BASE_URL}voice/npc/manifest.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => { if (m?.clips) manifest = { clips: new Set(m.clips), v: m.v ?? {} }; })
    .catch(() => {});
  return tried;
}
const url = (id: string) => `${import.meta.env.BASE_URL}voice/npc/${id}.mp3${manifest?.v[id] ? `?v=${manifest.v[id]}` : ''}`;

let token = 0;
let current: AudioBufferSourceNode | null = null;
export function hushNpc(): void {
  token++;
  try { current?.stop(); } catch { /* fine */ }
  current = null;
  duckMusic(false);
}

/** Play a character's clips in order (skips if any are missing). An id starting with "?" is optional:
 *  it is left out when it hasn't been recorded yet. */
export async function playNpc(wanted: string[]): Promise<void> {
  await load();
  const ids = wanted.filter((id) => !id.startsWith('?') || manifest?.clips.has(id.slice(1))).map((id) => id.replace(/^\?/, ''));
  const ctx = audioContext(), bus = voiceBus();
  if (!manifest || !ctx || !bus || !audioSettings().voice || isMuted() || !ids.length || !ids.every((id) => manifest!.clips.has(id))) return;
  const my = ++token;
  const buffers = await Promise.all(ids.map((id) => fetch(url(id)).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).catch(() => null)));
  if (my !== token || buffers.some((b) => !b)) return;
  duckMusic(true);
  for (const b of buffers) {
    if (my !== token) return;
    await new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = b!;
      src.connect(bus);
      src.onended = () => resolve();
      current = src;
      src.start();
      setTimeout(resolve, b!.duration * 1000 + 300);
    });
  }
  if (my === token) duckMusic(false);
}

const slug = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Clip ids for a dog's name, or null if any word isn't in the recorded list. */
export function nameClips(name: string): string[] | null {
  const whole = `name-${slug(name)}`;
  if (whole in N.names) return [whole]; // one-piece names ("Sofa Legend")
  const ids = name.split(/\s+/).map((w) => `name-${slug(w)}`);
  return ids.every((id) => id in N.names) ? ids : null;
}
/** Clip ids for an amount, British style: 5,410 = five thousand, four hundred and ten. */
export function numberClips(n: number): string[] {
  const out: string[] = [];
  const under100 = (x: number) => {
    if (x === 0) return;
    if (x < 20) { out.push(`num-${x}`); return; }
    out.push(`num-${Math.floor(x / 10) * 10}`);
    if (x % 10) out.push(`num-${x % 10}`);
  };
  const under1000 = (x: number, andBefore: boolean) => {
    const h = Math.floor(x / 100), r = x % 100;
    if (h) out.push(`num-${h}`, 'num-100');
    if (r && (h || andBefore)) out.push('num-and');
    under100(r);
  };
  const th = Math.floor(n / 1000), rest = n % 1000;
  if (th) { under1000(th, false); out.push('num-1000'); }
  if (rest || !th) under1000(rest, th > 0);
  return out;
}
