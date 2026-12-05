import { useState } from 'react';
import { useKennel, activeDogs, kennel, needsSetup } from '../game/kennel';
import { calendarOf } from '../game/racing';
import { Crest } from './Crest';
import { Face } from './Face';
import { AudioPanel } from './AudioPanel';

export type MenuTarget = 'race' | 'kennel' | 'training' | 'breeding' | 'online' | 'rankings' | 'channel' | 'calendar' | 'market' | 'careers' | 'hall' | 'facilities' | 'rivals';

const TILES: { id: MenuTarget | 'options'; label: string; icon: string; soon?: string }[] = [
  { id: 'race', label: 'RACE NOW', icon: '🏁' },
  { id: 'kennel', label: 'MY KENNEL', icon: '🏠' },
  { id: 'training', label: 'TRAINING', icon: '⏱️' },
  { id: 'breeding', label: 'BREEDING', icon: '🧬' },
  { id: 'calendar', label: 'RACE CALENDAR', icon: '📅' },
  { id: 'market', label: 'SALES RING', icon: '🛒' },
  { id: 'online', label: 'MULTIPLAYER', icon: '👥' },
  { id: 'channel', label: 'RACE CHANNEL', icon: '📺' },
  { id: 'rankings', label: 'RANKINGS', icon: '🏆' },
  { id: 'facilities', label: 'UPGRADES & STAFF', icon: '🏗️' },
  { id: 'hall', label: 'HALL OF FAME', icon: '⭐' },
  { id: 'rivals', label: 'RIVALS', icon: '🥊' },
];

export function MainMenu({ onGo, onTitle }: { onGo: (t: MenuTarget) => void; onTitle: () => void }) {
  const k = useKennel();
  const [options, setOptions] = useState(false);
  return (
    <div className="screen menu-screen">
      <header className="menu-top">
        <img className="menu-logo" src={`${import.meta.env.BASE_URL}brand/logo.webp`} alt="Greyhound Owners Club" onClick={onTitle} />
        <button className="menu-gear" aria-label="Options" title="Options" onClick={() => setOptions(true)}>⚙️</button>
        <div className="kennel-badge" role="button" tabIndex={0} title="Careers" onClick={() => onGo('careers')}>
          {k.owner?.face !== undefined && <Face id={k.owner.face} size={40} round />}
          {k.owner ? <Crest owner={k.owner} size={34} /> : <span className="badge-emblem">🐾</span>}
          <div>
            <b>{needsSetup(k) ? 'New kennel' : k.name}</b>
            <span>{needsSetup(k) ? 'Tap My Kennel to begin' : `Career ${kennel.activeSlot()} · ${calendarOf(k.day).label} · ${activeDogs(k).length} dog${activeDogs(k).length === 1 ? '' : 's'}`}</span>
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
            <AudioPanel />
            <button className="btn-ghost" onClick={() => { setOptions(false); onGo('careers'); }}>CAREERS (3 SAVE SLOTS) ▶</button>
            <p className="fine">Your kennel is saved on this device, and online too once you sign in to Multiplayer. </p>
            <button className="btn-start" onClick={() => setOptions(false)}>DONE</button>
          </div>
        </div>
      )}
    </div>
  );
}
