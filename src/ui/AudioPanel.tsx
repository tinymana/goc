import { useEffect, useState } from 'react';
import { audioSettings, initAudio, onAudioSettings, setAudioSetting, type AudioSettings } from '../audio/sfx';
import { nowPlaying } from '../audio/music';
import { say, voiceAvailable } from '../audio/voice';
import A from '../data/announcer.json';

// Volume sliders with a mute button each: everything, music, sound effects and Barry.
// Used in Options and from the speaker button during a race.

type Row = { on: keyof AudioSettings; vol: keyof AudioSettings; label: string; sub?: string };

export function AudioPanel({ compact = false }: { compact?: boolean }) {
  const [a, setA] = useState<AudioSettings>(audioSettings());
  useEffect(() => onAudioSettings(() => setA(audioSettings())), []);
  const rows: Row[] = [
    { on: 'sound', vol: 'masterVol', label: 'ALL SOUND' },
    { on: 'music', vol: 'musicVol', label: 'MUSIC', sub: compact ? undefined : nowPlaying() ?? undefined },
    { on: 'effects', vol: 'effectsVol', label: 'EFFECTS', sub: compact ? undefined : 'crowd, traps, hare' },
    ...(voiceAvailable() ? [{ on: 'voice', vol: 'voiceVol', label: 'ANNOUNCER', sub: compact ? undefined : A.name } as Row] : []),
  ];
  return (
    <div className={`audio-panel ${compact ? 'compact' : ''}`}>
      {rows.map((r) => {
        const on = a[r.on] as boolean;
        const vol = a[r.vol] as number;
        const off = !on || (r.on !== 'sound' && !a.sound);
        return (
          <div key={r.on} className={`audio-row ${off ? 'off' : ''}`}>
            <button
              className="mute-btn"
              aria-pressed={!on}
              aria-label={`${on ? 'Mute' : 'Unmute'} ${r.label.toLowerCase()}`}
              onClick={() => {
                initAudio();
                setAudioSetting(r.on, !on as never);
                if (r.on === 'voice' && !on) void say(A.lines.intro[2], 0.5, ['intro-2']);
              }}
            >
              {on ? '🔊' : '🔇'}
            </button>
            <div className="audio-label">
              <b>{r.label}</b>
              {r.sub && <small>{r.sub}</small>}
            </div>
            <input
              type="range" min={0} max={100} step={5} value={Math.round(vol * 100)}
              aria-label={`${r.label.toLowerCase()} volume`}
              onChange={(e) => {
                initAudio();
                setAudioSetting(r.vol, (Number(e.target.value) / 100) as never);
                if (!on && Number(e.target.value) > 0) setAudioSetting(r.on, true as never);
              }}
            />
            <span className="audio-pct">{off ? 'OFF' : `${Math.round(vol * 100)}%`}</span>
          </div>
        );
      })}
    </div>
  );
}
