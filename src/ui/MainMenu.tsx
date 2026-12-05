import { useState } from 'react';
import { useKennel, activeDogs, kennel } from '../game/kennel';
import { audioSettings, setAudioSetting, type AudioSettings } from '../audio/sfx';
import { voiceAvailable, say } from '../audio/voice';
import { nowPlaying } from '../audio/music';
import A from '../data/announcer.json';

export type MenuTarget = 'race' | 'kennel' | 'training' | 'breeding' | 'online' | 'rankings' | 'channel';

const TILES: { id: MenuTarget | 'calendar' | 'market' | 'hall' | 'options'; label: string; icon: string; soon?: string }[] = [
  { id: 'race', label: 'RACE NOW', icon: '🏁' },
  { id: 'kennel', label: 'MY KENNEL', icon: '🏠' },
  { id: 'training', label: 'TRAINING', icon: '⏱️' },
  { id: 'breeding', label: 'BREEDING', icon: '🧬' },
  { id: 'calendar', label: 'RACE CALENDAR', icon: '📅', soon: 'Phase 4' },
  { id: 'market', label: 'MARKETPLACE', icon: '🛒', soon: 'Phase 2' },
  { id: 'online', label: 'MULTIPLAYER', icon: '👥' },
  { id: 'channel', label: 'RACE CHANNEL', icon: '📺' },
  { id: 'rankings', label: 'RANKINGS', icon: '🏆' },
  { id: 'hall', label: 'HALL OF FAME', icon: '⭐', soon: 'Phase 3' },
  { id: 'options', label: 'OPTIONS', icon: '⚙️' },
];

export function MainMenu({ onGo, onTitle }: { onGo: (t: MenuTarget) => void; onTitle: () => void }) {
  const k = useKennel();
  const [options, setOptions] = useState(false);
  const [aud, setAud] = useState<AudioSettings>(audioSettings());
  const toggle = (k: keyof AudioSettings, v: boolean) => { setAudioSetting(k, v); setAud(audioSettings()); };
  return (
    <div className="screen menu-screen">
      <header className="menu-top">
        <img className="menu-logo" src={`${import.meta.env.BASE_URL}brand/logo.webp`} alt="Greyhound Owners Club" onClick={onTitle} />
        <div className="kennel-badge">
          <span className="badge-emblem">🐾</span>
          <div>
            <b>{k.name}</b>
            <span>Day {k.day} · {activeDogs(k).length} dogs</span>
          </div>
        </div>
      </header>
      <div className="menu-tiles">
        {TILES.map((t, i) => (
          <button
            key={t.id}
            className={`menu-tile ${i === 0 ? 'primary' : ''} ${t.soon ? 'soon' : ''}`}
            disabled={!!t.soon}
            onClick={() => (t.id === 'options' ? setOptions(true) : onGo(t.id as MenuTarget))}
          >
            <span className="tile-icon" aria-hidden>{t.icon}</span>
            <span className="tile-label">{t.label}</span>
            {t.soon && <span className="tile-soon">{t.soon}</span>}
          </button>
        ))}
      </div>
      {options && (
        <div className="modal" onClick={() => setOptions(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>OPTIONS</h2>
            <label className="toggle">
              <input type="checkbox" checked={aud.sound} onChange={(e) => toggle('sound', e.target.checked)} />
              <span>SOUND</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={aud.music} onChange={(e) => toggle('music', e.target.checked)} />
              <span>MUSIC{nowPlaying() ? <small> · {nowPlaying()}</small> : null}</span>
            </label>
            {voiceAvailable() && (
              <label className="toggle">
                <input type="checkbox" checked={aud.voice} onChange={(e) => {
                  toggle('voice', e.target.checked);
                  if (e.target.checked) void say(A.lines.intro[2], 0.5, ['intro-2']); // his recorded hello (the device voice reads it if there are no recordings)
                }} />
                <span>ANNOUNCER VOICE <small>· {A.name}</small></span>
              </label>
            )}
            <button
              className="btn-ghost"
              onClick={() => {
                if (confirm('Start a brand new kennel? Your dogs on this device will be lost.')) kennel.reset();
              }}
            >
              NEW KENNEL
            </button>
            <p className="fine">Your kennel is saved on this device, and online too once you sign in to Multiplayer. The announcer's voice is your device's own text-to-speech for now.</p>
            <button className="btn-start" onClick={() => setOptions(false)}>DONE</button>
          </div>
        </div>
      )}
    </div>
  );
}
