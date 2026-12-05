import { useState } from 'react';
import { useKennel, activeDogs, kennel } from '../game/kennel';
import { isMuted, setMuted } from '../audio/sfx';

export type MenuTarget = 'race' | 'kennel' | 'training' | 'breeding';

const TILES: { id: MenuTarget | 'calendar' | 'market' | 'multi' | 'rankings' | 'hall' | 'options'; label: string; icon: string; soon?: string }[] = [
  { id: 'race', label: 'RACE NOW', icon: '🏁' },
  { id: 'kennel', label: 'MY KENNEL', icon: '🏠' },
  { id: 'training', label: 'TRAINING', icon: '⏱️' },
  { id: 'breeding', label: 'BREEDING', icon: '🧬' },
  { id: 'calendar', label: 'RACE CALENDAR', icon: '📅', soon: 'Phase 4' },
  { id: 'market', label: 'MARKETPLACE', icon: '🛒', soon: 'Phase 2' },
  { id: 'multi', label: 'MULTIPLAYER', icon: '👥', soon: 'Phase 5' },
  { id: 'rankings', label: 'RANKINGS', icon: '🏆', soon: 'Phase 5' },
  { id: 'hall', label: 'HALL OF FAME', icon: '⭐', soon: 'Phase 3' },
  { id: 'options', label: 'OPTIONS', icon: '⚙️' },
];

export function MainMenu({ onGo, onTitle }: { onGo: (t: MenuTarget) => void; onTitle: () => void }) {
  const k = useKennel();
  const [options, setOptions] = useState(false);
  const [muted, setM] = useState(isMuted());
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
              <input type="checkbox" checked={!muted} onChange={(e) => { setMuted(!e.target.checked); setM(!e.target.checked); }} />
              <span>SOUND</span>
            </label>
            <button
              className="btn-ghost"
              onClick={() => {
                if (confirm('Start a brand new kennel? Your dogs on this device will be lost.')) kennel.reset();
              }}
            >
              NEW KENNEL
            </button>
            <p className="fine">Your kennel is saved on this device. Online saves arrive with multiplayer.</p>
            <button className="btn-start" onClick={() => setOptions(false)}>DONE</button>
          </div>
        </div>
      )}
    </div>
  );
}
