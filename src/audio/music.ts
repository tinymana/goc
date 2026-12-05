// Music: the CD's themes, streamed (they're full songs, so nothing is downloaded until it
// plays). Each screen asks for a context; switching context crossfades to that context's
// playlist, and the race keeps music low under the crowd and announcer. Routed through
// WebAudio gain nodes because iOS ignores <audio>.volume.

import M from '../data/music.json';
import { audioContext, musicBus } from './sfx';

export type MusicContext = keyof typeof M.contexts;

interface Deck { el: HTMLAudioElement; gain: GainNode; trackId: string | null }

let decks: [Deck, Deck] | null = null;
let live = 0;
let current: MusicContext | null = null;
let wanted: MusicContext | null = null;
const position: Partial<Record<MusicContext, number>> = {};
let duck = 1;

const url = (id: string) => `${import.meta.env.BASE_URL}music/theme-${id}.mp3`;

function setup(): [Deck, Deck] | null {
  if (decks) return decks;
  const ctx = audioContext();
  const bus = musicBus();
  if (!ctx || !bus) return null;
  const mk = (): Deck => {
    const el = new Audio();
    el.preload = 'none';
    el.crossOrigin = 'anonymous';
    (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(bus);
    return { el, gain, trackId: null };
  };
  decks = [mk(), mk()];
  decks.forEach((d, i) => d.el.addEventListener('ended', () => {
    if (i === live && current) next(current);
  }));
  return decks;
}

function level(ctx: MusicContext) {
  return M.contexts[ctx].volume * duck;
}

function fadeTo(d: Deck, v: number, seconds: number) {
  const ctx = audioContext();
  if (!ctx) return;
  d.gain.gain.cancelScheduledValues(ctx.currentTime);
  d.gain.gain.setValueAtTime(d.gain.gain.value, ctx.currentTime);
  d.gain.gain.linearRampToValueAtTime(v, ctx.currentTime + seconds);
}

function start(ctx: MusicContext, trackId: string) {
  const ds = setup();
  if (!ds) return;
  const out = ds[live];
  live = 1 - live;
  const inc = ds[live];
  inc.trackId = trackId;
  inc.el.src = url(trackId);
  inc.el.currentTime = 0;
  void inc.el.play().catch(() => {});
  fadeTo(inc, level(ctx), M.crossfadeSeconds);
  fadeTo(out, 0, M.crossfadeSeconds);
  setTimeout(() => {
    if (out !== ds[live]) out.el.pause();
  }, M.crossfadeSeconds * 1000 + 100);
}

function next(ctx: MusicContext) {
  const list = M.contexts[ctx].playlist;
  const i = ((position[ctx] ?? -1) + 1) % list.length;
  position[ctx] = i;
  start(ctx, list[i]);
}

/** Ask for a screen's music. Same context: keep playing. New context: crossfade to its playlist
 *  (unless it's already playing a track from that list, which just changes level). */
export function playMusic(ctx: MusicContext): void {
  wanted = ctx;
  const ds = setup();
  if (!ds) return; // audio not unlocked yet; unlockMusic() starts it
  if (current === ctx) return;
  const prev = current;
  current = ctx;
  const playing = ds[live].trackId;
  if (prev && playing && M.contexts[ctx].playlist.includes(playing) && !ds[live].el.paused) {
    fadeTo(ds[live], level(ctx), M.crossfadeSeconds);
    return;
  }
  next(ctx);
}

/** Called after the first tap (when browsers allow sound). */
export function unlockMusic(): void {
  if (wanted && !current) playMusic(wanted);
  else if (decks && current && decks[live].el.paused) void decks[live].el.play().catch(() => {});
}

/** Lower the music while the announcer talks. */
export function duckMusic(on: boolean): void {
  duck = on ? M.duckUnderVoice : 1;
  if (decks && current) fadeTo(decks[live], level(current), on ? 0.25 : 0.8);
}

export function nowPlaying(): string | null {
  const id = decks?.[live].trackId;
  return id ? (M.tracks as Record<string, string>)[id] ?? id : null;
}
