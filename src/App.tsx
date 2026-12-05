import { useCallback, useEffect, useState } from 'react';
import gameData from './data';
import { generateRaceSetup } from './sim/generate';
import { randomSeed } from './sim/rng';
import type { RaceResult, RaceSetup } from './sim/types';
import { initAudio } from './audio/sfx';
import { TitleScreen } from './ui/TitleScreen';
import { RaceCard } from './ui/RaceCard';
import { RaceScreen } from './ui/RaceScreen';
import { Results } from './ui/Results';

type Screen = 'title' | 'card' | 'race' | 'results';

function seedFromUrl(): number | null {
  const v = new URLSearchParams(location.search).get('seed');
  return v ? Number(v) >>> 0 : null;
}

// Dev/test hooks: ?screen=race&trap=3&seed=123&raceSeed=9&ff=12&hold=1
const params = new URLSearchParams(location.search);

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => (params.get('screen') === 'card' ? 'card' : 'title'));
  const [fieldSeed, setFieldSeed] = useState(() => seedFromUrl() ?? randomSeed());
  const [playerTrap, setPlayerTrap] = useState<number>(1);
  const [simOnly, setSimOnly] = useState(false);
  const [setup, setSetup] = useState<RaceSetup | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [raceKey, setRaceKey] = useState(0);

  const field = generateRaceSetup(fieldSeed, gameData, { playerTrap, simulationOnly: simOnly });

  useEffect(() => {
    if (params.get('screen') === 'race') {
      setPlayerTrap(Number(params.get('trap') ?? 1));
      const s = generateRaceSetup(fieldSeed, gameData, { playerTrap: Number(params.get('trap') ?? 1) });
      setSetup({ ...s, seed: Number(params.get('raceSeed') ?? 1) >>> 0 });
      setScreen('race');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRace = useCallback((raceSeed?: number) => {
    initAudio();
    const s = generateRaceSetup(fieldSeed, gameData, { playerTrap, simulationOnly: simOnly });
    // The field (dogs) comes from fieldSeed; each race run gets its own seed.
    setSetup({ ...s, seed: raceSeed ?? randomSeed() });
    setResult(null);
    setRaceKey((k) => k + 1);
    setScreen('race');
  }, [fieldSeed, playerTrap, simOnly]);

  return (
    <div className="app">
      {screen === 'title' && <TitleScreen onStart={() => { initAudio(); setScreen('card'); }} />}
      {screen === 'card' && (
        <RaceCard
          setup={field}
          playerTrap={playerTrap}
          simOnly={simOnly}
          onPick={setPlayerTrap}
          onSimOnly={setSimOnly}
          onNewField={() => setFieldSeed(randomSeed())}
          onRace={() => startRace()}
          onBack={() => setScreen('title')}
        />
      )}
      {screen === 'race' && setup && (
        <RaceScreen
          key={raceKey}
          setup={setup}
          playerTrap={playerTrap}
          simOnly={simOnly}
          onFinished={(r) => {
            setResult(r);
            setScreen('results');
          }}
          onQuit={() => setScreen('card')}
        />
      )}
      {screen === 'results' && setup && result && (
        <Results
          setup={setup}
          result={result}
          playerTrap={playerTrap}
          onRematch={() => startRace()}
          onReplay={() => startRace(setup.seed)}
          onNewField={() => {
            setFieldSeed(randomSeed());
            setScreen('card');
          }}
          onCard={() => setScreen('card')}
        />
      )}
    </div>
  );
}
