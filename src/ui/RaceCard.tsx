import { useEffect, useRef, useState } from 'react';
import gameData from '../data';
import type { Call } from '../game/announcer';
import { BarryBubble, barry } from './BarryBubble';
import { kennel } from '../game/kennel';
import { rivalFace, rivalOfEntry } from '../game/rivals';
import { currentRecord } from '../game/records';
import { Face } from './Face';
import { overallRating } from '../sim/generate';
import type { Greyhound, RaceSetup } from '../sim/types';
import { TrapChip } from './format';
import { CoatSwatch } from './DogViewer';
import { racewayArt } from './Cutscene';
import { DISTANCE_NAMES, bestTrip, distanceLabel, trackDistances, type NextRace } from '../game/racing';

interface Props {
  setup: RaceSetup;
  playerTrap: number;
  /** Set when racing your own kennel dog: the runner can't be swapped. */
  lockedTrap?: number | null;
  simOnly: boolean;
  onPick: (trap: number) => void;
  onSimOnly: (v: boolean) => void;
  onNewField: () => void;
  onRace: () => void;
  onBack: () => void;
  /** Kennel races: the grade or championship round this race is. */
  event?: NextRace | null;
  /** Where and how far (graded and quick races; championship rounds have their own). */
  venue?: { trackId: string; distIndex: number };
  onVenue?: (v: { trackId: string; distIndex: number }) => void;
}

const BARS: [keyof Greyhound['attributes'], string][] = [
  ['topSpeed', 'SPD'], ['acceleration', 'ACC'], ['trapReaction', 'BRK'], ['stamina', 'STA'], ['cornering', 'CRN'], ['ownerBond', 'BND'],
];

function Stars({ rating }: { rating: number }) {
  const stars = Math.max(1, Math.min(5, Math.round((rating - 30) / 9)));
  return <span className="stars" aria-label={`${stars} of 5`}>{'★'.repeat(stars)}<span className="dim">{'★'.repeat(5 - stars)}</span></span>;
}

export function RaceCard({ setup, playerTrap, lockedTrap, simOnly, onPick, onSimOnly, onNewField, onRace, onBack, event, venue, onVenue }: Props) {
  const track = gameData.tracks[setup.trackId];
  const mine = setup.entries.find((e) => e.trap === playerTrap)!;
  const style = gameData.styles[mine.dog.runningStyle];
  const pers = gameData.personalities[mine.dog.personality];
  // Barry's parade: he introduces whichever runner you're looking at.
  const [call, setCall] = useState<Call | null>(null);
  const firstLook = useRef<number | null>(null);
  useEffect(() => {
    const t = performance.now() / 1000;
    const k = kennel.getState();
    const rivalsHere = setup.entries.some((e) => rivalOfEntry(k, e.dog.id));
    setCall(rivalsHere && firstLook.current !== setup.seed ? barry().line('rivalInField', t) : barry().parade(playerTrap, mine.dog.runningStyle, t));
    firstLook.current = setup.seed;
  }, [playerTrap, setup.seed]);
  return (
    <div className="screen card-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>BACK</button>
        <div className="header-title">
          <div className="kicker">{event ? `${event.kind === 'graded' ? `${event.short.toUpperCase()} · ` : ''}` : ''}{track.name.toUpperCase()} · {distanceLabel(setup.trackId, setup.distance).toUpperCase()} · {gameData.surfaces[setup.surface].name.toUpperCase()}</div>
          <h1 className={event?.kind === 'champ' ? 'champ-title' : ''}>{event?.kind === 'champ' ? event.label.toUpperCase() : lockedTrap ? 'RACE CARD' : 'CHOOSE YOUR GREYHOUND'}</h1>
        </div>
        {event?.kind === 'champ'
          ? <span className="draw-made" title="Championship fields are drawn by the racing office">THE DRAW IS MADE</span>
          : <button className="btn-ghost" onClick={onNewField}>{lockedTrap ? 'NEW RIVALS ⟳' : 'NEW FIELD ⟳'}</button>}
      </header>

      <VenueBanner trackId={setup.trackId} seed={setup.seed} distance={setup.distance} weather={setup.weather} surface={setup.surface} />
      {venue && onVenue && event?.kind !== 'champ' && (
        <div className="venue-bar" role="group" aria-label="Raceway and distance">
          <div className="venue-row">
            {Object.entries(gameData.tracks).map(([id, t]) => (
              <button key={id} className={`venue-chip ${venue.trackId === id ? 'on' : ''}`} onClick={() => onVenue({ trackId: id, distIndex: venue.distIndex })}>
                {(t as { short?: string }).short ?? t.name}
              </button>
            ))}
          </div>
          <div className="venue-row">
            {trackDistances(venue.trackId).map((m, i) => (
              <button key={m} className={`venue-chip dist ${venue.distIndex === i ? 'on' : ''}`} onClick={() => onVenue({ ...venue, distIndex: i })}>
                <b>{DISTANCE_NAMES[i]}</b> {m}m{bestTrip(mine.dog.runningStyle) === i ? ' ★' : ''}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="card-body">
        <div className="runner-grid" role="radiogroup" aria-label="Runners">
          {setup.entries.map((e) => {
            const a = e.dog.attributes;
            const st = gameData.styles[e.dog.runningStyle];
            const selected = e.trap === playerTrap;
            return (
              <button key={e.trap} role="radio" aria-checked={selected} className={`runner ${selected ? 'selected' : ''} ${lockedTrap && !selected ? 'locked' : ''}`} onClick={() => !lockedTrap && onPick(e.trap)}>
                <div className="runner-top">
                  <TrapChip trap={e.trap} size="lg" />
                  {e.dog.look && <CoatSwatch look={e.dog.look} size={22} />}
                  <div className="runner-name">
                    <strong>{e.dog.name}</strong>
                    {(() => {
                      const rv = rivalOfEntry(kennel.getState(), e.dog.id);
                      return rv
                        ? <span className="rival-tag"><Face id={rivalFace(rv.rival)} size={18} round /> RIVAL · {rv.rival.kennel}{rv.dog.vsYou.ahead + rv.dog.vsYou.behind ? ` · you ${rv.dog.vsYou.behind}-${rv.dog.vsYou.ahead}` : ''}</span>
                        : <span>{st.name} · {gameData.personalities[e.dog.personality].name}</span>;
                    })()}
                  </div>
                  <Stars rating={overallRating(a)} />
                </div>
                <div className="bars">
                  {BARS.map(([k, label]) => (
                    <div className="bar" key={k}>
                      <span>{label}</span>
                      <i style={{ width: `${a[k]}%` }} className={a[k] >= 65 ? 'hi' : a[k] <= 40 ? 'lo' : ''} />
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <aside className="profile">
          <BarryBubble call={call} className="in-card" />
          <div className="profile-head">
            <TrapChip trap={mine.trap} size="lg" />
            <div>
              <div className="kicker">YOUR RUNNER</div>
              <h2>{mine.dog.name}</h2>
              <div className="meta">{mine.dog.sex === 'dog' ? 'Dog' : 'Bitch'} · {Math.floor(mine.dog.ageMonths / 12)}y {mine.dog.ageMonths % 12}m · {mine.dog.look?.name ?? gameData.coats.colors[mine.dog.coat.color].name} · {mine.dog.physique.weightKg}kg</div>
            </div>
          </div>
          <p><b>{style.name}.</b> {style.blurb} <span className="best-trip">Best over: {DISTANCE_NAMES[bestTrip(mine.dog.runningStyle)].toLowerCase()} ★</span></p>
          <p className="rhythm-tip"><b>How to ride it:</b> {style.rhythmTip} ENCOURAGE lights up <i>IN RHYTHM</i> at the right moment.</p>
          <p><b>{pers.name}.</b> {personalityTip(mine.dog.personality)}</p>
          <div className="howto">
            <div><kbd>Z</kbd><b>ENCOURAGE</b> burst of effort, costs stamina</div>
            <div><kbd>X</kbd><b>SETTLE</b> save energy for the run home</div>
            <div><kbd>C</kbd><b>FINAL BURST</b> once, inside the last {gameData.controls.burst.windowMetres}m</div>
            <div><kbd>V</kbd>camera</div>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={simOnly} onChange={(e) => onSimOnly(e.target.checked)} />
            <span>SIMULATION ONLY <small>(your dog runs on autopilot)</small></span>
          </label>
          <button className="btn-start desktop-start" onClick={onRace}>TO THE TRAPS ▶</button>
        </aside>
      </div>
      <div className="mobile-start">
        <span><b>{mine.trap}</b> {mine.dog.name}</span>
        <button className="btn-start" onClick={onRace}>TO THE TRAPS ▶</button>
      </div>
    </div>
  );
}

function personalityTip(p: string): string {
  const tips: Record<string, string> = {
    loyal: 'Responds to everything you ask.',
    stubborn: 'Does things its own way and often ignores SETTLE.',
    playful: 'Loves encouragement, slow to calm down.',
    nervous: 'Unpredictable at the break and hates traffic. SETTLE works well.',
    confident: 'Thrives in front and finishes strongly.',
    independent: 'Only half listens to you. Pick your moments.',
    competitive: 'Fights back when a rival comes alongside.',
    lazy: 'Needs encouragement to give its best.',
    focused: 'Reliable out of the traps and does what it is told.',
    excitable: 'Explodes with encouragement but hard to settle.',
    curious: 'Occasionally distracted. Keep it focused.',
    gentle: 'Calm and easy to settle, dislikes bumping.',
  };
  return tips[p] ?? '';
}

/** The CD's painting of the raceway with its name, along the top of the race card. */
function VenueBanner({ trackId, seed, distance, weather, surface }: { trackId?: string; seed: number; distance?: number; weather?: string; surface?: string }) {
  const wx = weather ? gameData.weather?.[weather] : null;
  const t = gameData.tracks[trackId ?? 'palmValley'] as { name: string; location?: string; blurb?: string } | undefined;
  const art = racewayArt(trackId, seed);
  const rec = distance ? currentRecord(kennel.getState(), trackId ?? 'palmValley', distance) : null;
  if (!t) return null;
  return (
    <div className={`venue-banner ${art ? '' : 'no-art'}`}>
      {art && <img src={`${art}-sm.webp`} srcSet={`${art}-sm.webp 800w, ${art}.webp 1600w`} sizes="100vw" alt="" draggable={false} />}
      <div className="venue-banner-text">
        <b>{t.name.toUpperCase()}{distance ? ` · ${distance}M` : ''}</b>
        <span>{t.location}</span>
        {rec && <span className={`venue-record ${rec.mine ? 'mine' : ''}`}>⏱ Track record {rec.time.toFixed(2)}s · {rec.dog} ({rec.mine ? 'yours' : rec.when})</span>}
      </div>
      {wx && (
        <div className="venue-weather" title={wx.blurb}>
          <span className="wx-icon" aria-hidden>{wx.icon}</span>
          <span><b>{wx.name}</b><small>Going: {gameData.surfaces[surface as keyof typeof gameData.surfaces]?.name ?? 'Normal'}</small></span>
        </div>
      )}
    </div>
  );
}
