// Placeholder audio, synthesised with WebAudio so the prototype ships no
// sound files. Every cue here is listed in docs/ASSET_MANIFEST.md for
// replacement with authored audio.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let crowdGain: GainNode | null = null;
let lureOsc: OscillatorNode | null = null;
let lureGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let voiceGain: GainNode | null = null;
let sfxGain: GainNode | null = null;

// Player audio settings, kept on this device. sound/music/voice/effects are on-off (mute);
// the *Vol values are 0..1 sliders.
export interface AudioSettings {
  sound: boolean; music: boolean; voice: boolean; effects: boolean;
  masterVol: number; musicVol: number; voiceVol: number; effectsVol: number;
}
const DEFAULTS: AudioSettings = { sound: true, music: true, voice: true, effects: true, masterVol: 0.8, musicVol: 0.7, voiceVol: 0.9, effectsVol: 0.8 };
const SETTINGS_KEY = 'goc.audio.v1';
let settings: AudioSettings = (() => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
})();
// Bus levels from the settings (master 0.7 at full keeps the old loudness as the ceiling).
const masterLevel = () => (muted ? 0 : 0.875 * settings.masterVol);
const musicLevel = () => (settings.music ? settings.musicVol : 0);
const voiceLevel = () => (settings.voice ? 1.25 * settings.voiceVol : 0);
const effectsLevel = () => (settings.effects ? settings.effectsVol / 0.8 : 0);
function applyLevels(t = 0.08) {
  if (!ctx) return;
  master?.gain.setTargetAtTime(masterLevel(), ctx.currentTime, t);
  musicGain?.gain.setTargetAtTime(musicLevel(), ctx.currentTime, t);
  voiceGain?.gain.setTargetAtTime(voiceLevel(), ctx.currentTime, t);
  sfxGain?.gain.setTargetAtTime(effectsLevel(), ctx.currentTime, t);
}
let muted = !settings.sound;
export const audioSettings = () => settings;
export function setAudioSetting<K extends keyof AudioSettings>(k: K, v: AudioSettings[K]): void {
  settings = { ...settings, [k]: v };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* fine */
  }
  if (k === 'sound') muted = !v;
  applyLevels();
  listeners.forEach((l) => l());
}
const listeners = new Set<() => void>();
/** For UI that shows the settings (e.g. the race screen's speaker button). */
export function onAudioSettings(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function initAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = masterLevel();
  master.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = musicLevel();
  musicGain.connect(master);
  voiceGain = ctx.createGain();
  voiceGain.gain.value = voiceLevel();
  voiceGain.connect(master);
  sfxGain = ctx.createGain();
  sfxGain.gain.value = effectsLevel();
  sfxGain.connect(master);
}

export const audioContext = () => ctx;
/** Where music plays (under the master volume, with its own on/off). */
export const musicBus = () => musicGain;
/** The announcer's recorded clips. */
export const voiceBus = () => voiceGain;

export function setMuted(m: boolean): void {
  setAudioSetting('sound', !m);
}

export function isMuted(): boolean {
  return muted;
}

function noiseBuffer(seconds: number): AudioBuffer {
  const c = ctx!;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < d.length; i++) {
    b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
    d[i] = b * 6;
  }
  return buf;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.15): void {
  if (!ctx || !master || !sfxGain) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  o.connect(g).connect(sfxGain);
  o.start(start);
  o.stop(start + dur + 0.05);
}

export function playBeep(high = false): void {
  if (!ctx) return;
  tone(high ? 1320 : 660, ctx.currentTime, high ? 0.5 : 0.18, 'square', 0.12);
}

export function playTrapsOpen(): void {
  if (!ctx || !master || !sfxGain) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.4);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 900;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  src.connect(f).connect(g).connect(sfxGain);
  src.start(t);
  tone(90, t, 0.25, 'sine', 0.5);
}

export function startAmbience(): void {
  if (!ctx || !master || crowdGain) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(4);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 700;
  f.Q.value = 0.5;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0.06;
  src.connect(f).connect(crowdGain).connect(sfxGain!);
  src.start();
  lureOsc = ctx.createOscillator();
  lureOsc.type = 'sawtooth';
  lureOsc.frequency.value = 60;
  const lf = ctx.createBiquadFilter();
  lf.type = 'lowpass';
  lf.frequency.value = 500;
  lureGain = ctx.createGain();
  lureGain.gain.value = 0;
  lureOsc.connect(lf).connect(lureGain).connect(sfxGain!);
  lureOsc.start();
}

/** excitement 0..1 drives crowd level; lureSpeed in m/s drives the lure whine. */
export function updateAmbience(excitement: number, lureSpeed: number): void {
  if (!ctx || !crowdGain || !lureOsc || !lureGain) return;
  const t = ctx.currentTime;
  crowdGain.gain.setTargetAtTime(0.05 + excitement * 0.35, t, 0.3);
  lureOsc.frequency.setTargetAtTime(50 + lureSpeed * 9, t, 0.2);
  lureGain.gain.setTargetAtTime(lureSpeed > 1 ? 0.025 : 0, t, 0.3);
}

export function stopAmbience(): void {
  if (crowdGain && ctx) crowdGain.gain.setTargetAtTime(0.03, ctx.currentTime, 0.5);
  if (lureGain && ctx) lureGain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
}

export function playEncourage(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(520, t, 0.08, 'square', 0.1);
  tone(780, t + 0.07, 0.12, 'square', 0.1);
}

export function playSettle(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(440, t, 0.15, 'triangle', 0.14);
  tone(330, t + 0.12, 0.22, 'triangle', 0.12);
}

export function playBurst(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.05, 0.18, 'sawtooth', 0.08));
}

export function playDenied(): void {
  if (!ctx) return;
  tone(140, ctx.currentTime, 0.12, 'square', 0.08);
}

export function playFanfare(win: boolean): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = win ? [523, 659, 784, 1046, 784, 1046, 1318] : [392, 494, 587, 523];
  notes.forEach((f, i) => tone(f, t + i * 0.13, i === notes.length - 1 ? 0.7 : 0.16, 'square', 0.1));
}

export function playShutter(): void {
  if (!ctx || !master || !sfxGain) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.6, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  src.connect(g).connect(sfxGain);
  src.start(t);
}
