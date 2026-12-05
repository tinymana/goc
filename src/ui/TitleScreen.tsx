import { useEffect, useMemo, useRef, useState } from 'react';
import gameData from '../data';
import { generateRaceSetup } from '../sim/generate';
import { randomSeed } from '../sim/rng';
import { RaceSession } from '../game/RaceSession';
import { RaceView } from './RaceView';

// The CD's title art (public/title), shown in turn with the live attract race. The art has the logo in it.
// Slides with the logo in the art hide the game's logo; the others show it on top.
const ART: { id: string; logo: boolean }[] = [
  { id: 'title-floodlights', logo: true }, { id: 'art-barry-calling', logo: false }, { id: 'title-clubhouse', logo: true },
  { id: 'art-photo-finish', logo: false }, { id: 'title-traps', logo: true }, { id: 'art-barry-booth', logo: false },
  { id: 'art-grandstand', logo: false }, { id: 'art-giza-trainer', logo: false }, { id: 'art-traps-burst', logo: false }, { id: 'art-champion', logo: false }, { id: 'art-giza-paddock', logo: false }, { id: 'art-giza-night-race', logo: false }, { id: 'art-pharaoh-fireworks', logo: false }, { id: 'art-giza-paddock-cup', logo: false }, { id: 'art-giza-terrace', logo: false }, { id: 'art-cairo-skyline', logo: false },
];
const SLIDE_MS = 7000;

/** Attract mode: eight greyhounds charging at the camera under the floodlights, in turn with the title art. */
export function TitleScreen({ onStart }: { onStart: () => void }) {
  // 0 = the live race; 1..n = title art.
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSlide((n) => (n + 1) % (ART.length + 1)), SLIDE_MS);
    return () => clearInterval(t);
  }, []);
  const base = useMemo(() => generateRaceSetup(randomSeed(), gameData, {}), []);
  const makeSession = () => {
    const s = new RaceSession({ ...base, seed: randomSeed() }, gameData);
    s.phase = 'racing';
    return s;
  };
  const [session, setSession] = useState(makeSession);
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const go = (e: Event) => {
      if (e instanceof KeyboardEvent && ['Tab', 'Shift', 'Alt', 'Meta', 'Control'].includes(e.key)) return;
      if (started.current) return;
      started.current = true;
      onStart();
    };
    window.addEventListener('keydown', go);
    return () => window.removeEventListener('keydown', go);
  }, [onStart]);

  return (
    <div className="screen title-screen" onPointerUp={() => !started.current && ((started.current = true), onStart())}>
      <div className="stage">
        <RaceView
          session={session}
          fieldKey="attract"
          attract
          camera="broadcast"
          onReady={() => setReady(true)}
          onTick={(s) => {
            // Loop the attract race before the field reaches the bend.
            const lead = Math.max(...s.sim.runners.map((r) => r.s));
            if (lead > 62) setSession(makeSession());
          }}
        />
      </div>
      {ART.map((a, i) => (
        <img key={a.id} className={`title-art ${slide === i + 1 ? 'on' : ''}`} src={`${import.meta.env.BASE_URL}title/${a.id}.webp`} alt="" aria-hidden loading={i < 2 ? 'eager' : 'lazy'} />
      ))}
      <div className="title-vignette" />
      <div className="title-content">
        <img className={`title-logo ${slide && ART[slide - 1].logo ? 'hidden' : ''}`} src={`${import.meta.env.BASE_URL}brand/logo.webp`} alt="Greyhound Owners Club" />
        <div className={`press-start ${ready ? 'on' : ''}`}>PRESS START</div>
        <div className="title-footer">
          <span>© 2026 TINY MANA STUDIOS</span>
          <span className="phase-tag">EARLY PROTOTYPE · MULTIPLAYER LIVE</span>
        </div>
      </div>
    </div>
  );
}
