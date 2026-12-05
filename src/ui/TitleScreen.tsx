import { useEffect, useMemo, useRef, useState } from 'react';
import gameData from '../data';
import { generateRaceSetup } from '../sim/generate';
import { randomSeed } from '../sim/rng';
import { RaceSession } from '../game/RaceSession';
import { RaceView } from './RaceView';

/** Attract mode: eight greyhounds charging at the camera under the floodlights. */
export function TitleScreen({ onStart }: { onStart: () => void }) {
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
      <div className="title-vignette" />
      <div className="title-content">
        <img className="title-logo" src={`${import.meta.env.BASE_URL}brand/logo.webp`} alt="Greyhound Owners Club" />
        <div className={`press-start ${ready ? 'on' : ''}`}>PRESS START</div>
        <div className="title-footer">
          <span>© 2026 TINY MANA STUDIOS</span>
          <span className="phase-tag">EARLY PROTOTYPE · MULTIPLAYER LIVE</span>
        </div>
      </div>
    </div>
  );
}
