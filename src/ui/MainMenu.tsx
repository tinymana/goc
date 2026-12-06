import { useState } from 'react';
import { useKennel, activeDogs, kennel, needsSetup } from '../game/kennel';
import { calendarOf } from '../game/racing';
import { Crest } from './Crest';
import { Face } from './Face';
import { AudioPanel } from './AudioPanel';

export type MenuTarget = 'race' | 'kennel' | 'training' | 'breeding' | 'online' | 'rankings' | 'channel' | 'calendar' | 'market' | 'careers' | 'hall' | 'facilities' | 'rivals';

// The CD's premium menu pack (assets/menu/source, docs/ASSET_MANIFEST.md): one cinematic button per
// screen. The labels are painted into the art, so each button carries its name for screen readers only.
const TILES: { id: MenuTarget; label: string; art: string }[] = [
  { id: 'race', label: 'Race now', art: 'race_now' },
  { id: 'kennel', label: 'My kennel', art: 'my_kennel' },
  { id: 'training', label: 'Training', art: 'training' },
  { id: 'breeding', label: 'Breeding', art: 'breeding' },
  { id: 'calendar', label: 'Race calendar', art: 'race_calendar' },
  { id: 'market', label: 'Sales ring', art: 'sales_ring' },
  { id: 'online', label: 'Multiplayer', art: 'multiplayer' },
  { id: 'channel', label: 'Race channel', art: 'race_channel' },
  { id: 'rankings', label: 'Rankings', art: 'rankings' },
  { id: 'facilities', label: 'Upgrades and staff', art: 'upgrades_staff' },
  { id: 'hall', label: 'Hall of fame', art: 'hall_of_fame' },
  { id: 'rivals', label: 'Rivals', art: 'rivals' },
];
const ART = `${import.meta.env.BASE_URL}menu/`;

const HELP: [string, string][] = [
  ['Race now', 'A quick race at any raceway: pick a dog, press the buttons, cheer it home.'],
  ['My kennel', 'Feed, water and bond with your dogs, enter championships, end the day.'],
  ['Training', 'Mini-games that build speed, stamina and race craft.'],
  ['Breeding', 'Pair a sire and a dam; keep the best pups, sell the rest at auction.'],
  ['Race calendar', 'The season: graded races, championship heats and finals.'],
  ['Sales ring', 'New dogs to buy every Monday.'],
  ['Multiplayer', 'Race up to 8 owners online with your online kennel (career 1).'],
  ['Race channel', 'A race every 90 seconds: bet credits on the card and watch it live.'],
  ['Upgrades & staff', 'Build better runs, gallops and barns; hire a trainer, a vet and a kennel hand.'],
];

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  } catch {
    /* not allowed here (e.g. iPhone Safari) */
  }
}
const canFullscreen = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

export function MainMenu({ onGo, onTitle }: { onGo: (t: MenuTarget) => void; onTitle: () => void }) {
  const k = useKennel();
  const [options, setOptions] = useState(false);
  const [sound, setSound] = useState(false);
  const [help, setHelp] = useState(false);
  const fresh = needsSetup(k);
  const dogs = activeDogs(k).length;
  return (
    <div className="screen menu-screen premium">
      <img className="menu-bg" src={`${import.meta.env.BASE_URL}title/art-giza-terrace.webp`} alt="" aria-hidden draggable={false} />
      <div className="menu-shade" aria-hidden />
      <header className="menu-top">
        <button className="menu-logo-btn" onClick={onTitle} aria-label="Greyhound Owners Club: back to the title screen">
          <img className="menu-logo" src={`${ART}logo.webp`} alt="" draggable={false} />
        </button>
        <div className="menu-side">
          <button className="kennel-banner" onClick={() => onGo(fresh ? 'kennel' : 'careers')} aria-label={fresh ? 'New kennel: open My Kennel to begin' : `${k.name}: careers`}>
            <span className="kb-badge">
              {!fresh && k.owner?.face !== undefined ? <Face id={k.owner.face} size={46} round /> : !fresh && k.owner ? <Crest owner={k.owner} size={38} /> : <img src={`${ART}badge.webp`} alt="" draggable={false} />}
            </span>
            <span className="kb-text">
              <b>{fresh ? 'New Kennel' : k.name}</b>
              <span>{fresh ? 'Tap My Kennel to begin' : `Career ${kennel.activeSlot()} · ${calendarOf(k.day).label}`}</span>
              {!fresh && <span className="kb-stats">{dogs} dog{dogs === 1 ? '' : 's'} · {k.credits.toLocaleString()} cr</span>}
            </span>
          </button>
          <nav className="menu-utils" aria-label="Game options">
            <button className="util" onClick={() => setSound((v) => !v)} aria-label="Sound" aria-expanded={sound}><img src={`${ART}icons/sound.webp`} alt="" /></button>
            {canFullscreen && <button className="util" onClick={toggleFullscreen} aria-label="Full screen"><img src={`${ART}icons/fullscreen.webp`} alt="" /></button>}
            <button className="util" onClick={() => setHelp(true)} aria-label="How to play"><img src={`${ART}icons/help.webp`} alt="" /></button>
            <button className="util" onClick={() => onGo('careers')} aria-label="Careers and profile"><img src={`${ART}icons/profile.webp`} alt="" /></button>
            <button className="util" onClick={() => setOptions(true)} aria-label="Options"><img src={`${ART}icons/settings.webp`} alt="" /></button>
          </nav>
          {sound && <div className="menu-sound"><AudioPanel compact /></div>}
        </div>
      </header>
      <div className="menu-tiles">
        {TILES.map((t, i) => (
          <button key={t.id} className={`menu-art ${i === 0 ? 'primary' : ''}`} style={{ animationDelay: `${i * 35}ms` }} onClick={() => onGo(t.id)} aria-label={t.label}>
            <img src={`${ART}buttons/${t.art}.webp`} alt="" draggable={false} />
          </button>
        ))}
      </div>
      {help && (
        <div className="modal" onClick={() => setHelp(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>HOW IT WORKS</h2>
            <ul className="help-list">{HELP.map(([a, b]) => <li key={a}><b>{a}</b> {b}</li>)}</ul>
            <button className="btn-start" onClick={() => setHelp(false)}>GOT IT</button>
          </div>
        </div>
      )}
      {options && (
        <div className="modal" onClick={() => setOptions(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>OPTIONS</h2>
            <AudioPanel />
            <button className="btn-ghost" onClick={() => { setOptions(false); onGo('careers'); }}>CAREERS (3 SAVE SLOTS) ▶</button>
            <p className="fine">Careers 2 and 3 are saved on this device. Career 1 becomes your online kennel when you sign in to Multiplayer, kept by the club on every device.</p>
            <button className="btn-start" onClick={() => setOptions(false)}>DONE</button>
          </div>
        </div>
      )}
    </div>
  );
}
