// The announcer's placeholder voice: the device's own text-to-speech (Web Speech API).
// Free and offline; quality depends on the device. Recorded lines can replace it later
// (docs/ANNOUNCER.md): the script calls dogs by number, so the clip list is finite.

import { audioContext, audioSettings, isMuted, voiceBus } from './sfx';
import { duckMusic } from './music';

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
let chosen: SpeechSynthesisVoice | null = null;
let speaking = false;
let token = 0;

// Lively English voices first (names differ by platform); any English voice will do.
// British first: greyhound racing's classic commentary sound.
const PREFERRED = [/Daniel/i, /Arthur/i, /Oliver/i, /Google UK English Male/i, /Ryan/i, /Thomas/i, /George/i, /Harry/i, /Lee/i, /Gordon/i, /Karen/i, /Aaron/i, /Fred/i];
const LANGS = ['en-GB', 'en-IE', 'en-AU', 'en-NZ', 'en-US', 'en'];

function pick(): SpeechSynthesisVoice | null {
  if (!synth) return null;
  const all = synth.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('en'));
  if (!all.length) return null;
  for (const re of PREFERRED) {
    const v = all.find((x) => re.test(x.name));
    if (v) return v;
  }
  for (const l of LANGS) {
    const v = all.find((x) => x.lang.toLowerCase().startsWith(l.toLowerCase()));
    if (v) return v;
  }
  return all[0];
}
if (synth) {
  chosen = pick();
  synth.addEventListener?.('voiceschanged', () => (chosen = pick()));
}

// ---------------------------------------------------------------- recorded clips
// The announcer's ElevenLabs recordings (public/voice/announcer, manifest from scripts/importAnnouncer.mjs).
// When they exist, the announcer plays them; otherwise the device voice reads the line.
let recorded: Set<string> | null = null;
let manifestTried = false;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let versions: Record<string, string> = {};
const clipUrl = (id: string) => `${import.meta.env.BASE_URL}voice/announcer/${id}.mp3${versions[id] ? `?v=${versions[id]}` : ''}`;

export async function loadRecordings(): Promise<Set<string> | null> {
  if (manifestTried) return recorded;
  manifestTried = true;
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}voice/announcer/manifest.json`, { cache: 'no-cache' });
    if (r.ok) {
      const m = (await r.json()) as { clips: string[]; v?: Record<string, string> };
      if (m.clips?.length) recorded = new Set(m.clips);
      versions = m.v ?? {};
    }
  } catch {
    /* no recordings yet */
  }
  return recorded;
}
export const recordings = () => recorded;

function buffer(id: string): Promise<AudioBuffer | null> {
  let b = buffers.get(id);
  if (!b) {
    const ctx = audioContext();
    b = ctx
      ? fetch(clipUrl(id)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((a) => ctx.decodeAudioData(a)).catch(() => null)
      : Promise.resolve(null);
    buffers.set(id, b);
  }
  return b;
}
/** Warm up clips that are likely soon (they're small, but the network isn't instant). */
export function prefetch(ids: string[]): void {
  if (!recorded || !audioContext()) return;
  for (const id of ids) if (recorded.has(id)) void buffer(id);
}

let current: AudioBufferSourceNode | null = null;
async function playClips(ids: string[], my: number): Promise<void> {
  const ctx = audioContext();
  const bus = voiceBus();
  if (!ctx || !bus) return;
  for (const id of ids) {
    const b = await buffer(id);
    if (!b || my !== token) return;
    await new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(bus);
      src.onended = () => resolve();
      current = src;
      src.start();
      setTimeout(resolve, b.duration * 1000 + 400);
    });
    if (my !== token) return;
  }
}

export const voiceAvailable = () => !!synth || !!recorded;
export const voiceOn = () => (!!synth || !!recorded) && audioSettings().voice && !isMuted();
export const isSpeaking = () => speaking;

/** iOS only lets speech start from a tap the first time: say nothing, quietly, on the first tap. */
export function unlockVoice(): void {
  if (!synth) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  } catch {
    /* fine */
  }
}

/** Speak a line. `excite` 0..1 speeds and lifts the delivery. Resolves when done (or on a timeout,
 *  because some browsers never fire `end`). */
export function say(text: string, excite = 0.4, clips?: string[]): Promise<void> {
  if (!voiceOn()) return Promise.resolve();
  // With recordings, the announcer plays his clips (and stays quiet on lines he hasn't recorded).
  if (recorded) {
    if (!clips?.length || !clips.every((c) => recorded!.has(c))) return Promise.resolve();
    const my = ++token;
    synth?.cancel();
    stopClip(); // one Barry at a time: a new line never plays over the last one
    speaking = true;
    duckMusic(true);
    return playClips(clips, my).then(() => {
      if (my !== token) return;
      speaking = false;
      duckMusic(false);
    });
  }
  if (!synth) return Promise.resolve();
  const my = ++token;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (chosen) u.voice = chosen;
  u.lang = chosen?.lang ?? 'en-GB';
  u.rate = 1.05 + excite * 0.35;
  u.pitch = 1.0 + excite * 0.25;
  u.volume = Math.min(1, audioSettings().voiceVol * audioSettings().masterVol / 0.8);
  speaking = true;
  duckMusic(true);
  return new Promise((resolve) => {
    const done = () => {
      if (my !== token) return resolve();
      speaking = false;
      duckMusic(false);
      resolve();
    };
    u.onend = done;
    u.onerror = done;
    const words = text.split(/\s+/).length;
    setTimeout(done, (words / (2.6 * u.rate)) * 1000 + 1500);
    synth.speak(u);
  });
}

function stopClip(): void {
  try {
    current?.stop();
  } catch {
    /* already stopped */
  }
  current = null;
}

export function hush(): void {
  token++;
  speaking = false;
  pending = null;
  synth?.cancel();
  stopClip();
  duckMusic(false);
}

// Lines away from the race (the race card, the channel, the kennel) wait their turn: if Barry is
// mid-sentence, the newest line waits for him to finish (older waiting lines are dropped).
let pending: { text: string; excite: number; clips?: string[] } | null = null;
let draining = false;
export function sayInTurn(text: string, excite = 0.4, clips?: string[]): void {
  pending = { text, excite, clips };
  if (draining) return;
  draining = true;
  void (async () => {
    try {
      while (pending) {
        // Let whatever he is saying now finish first.
        for (let i = 0; speaking && i < 200; i++) await new Promise((r) => setTimeout(r, 100));
        const next = pending;
        pending = null;
        if (next) await say(next.text, next.excite, next.clips);
      }
    } finally {
      draining = false;
    }
  })();
}
