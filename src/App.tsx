import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gameData from './data';
import { generateRaceSetup } from './sim/generate';
import { randomSeed } from './sim/rng';
import type { RaceResult, RaceSetup } from './sim/types';
import { initAudio } from './audio/sfx';
import { barryContext, findDog, kennel, raceBlock, rating, recordRace, toGreyhound } from './game/kennel';
import { TitleScreen } from './ui/TitleScreen';
import { MainMenu, type MenuTarget } from './ui/MainMenu';
import { RaceCard } from './ui/RaceCard';
import { RaceScreen } from './ui/RaceScreen';
import { Results } from './ui/Results';
import { KennelScreen } from './ui/KennelScreen';
import { TrainingScreen } from './ui/TrainingScreen';
import { BreedingScreen } from './ui/BreedingScreen';
import { OnlineScreen } from './ui/OnlineScreen';
import { RankingsScreen } from './ui/RankingsScreen';
import { ChannelScreen } from './ui/ChannelScreen';
import { Cutscene, raceCutscene } from './ui/Cutscene';
import { playMusic, type MusicContext } from './audio/music';

type Screen = 'title' | 'menu' | 'card' | 'race' | 'results' | 'kennel' | 'training' | 'breeding' | 'online' | 'rankings' | 'channel';

// Dev/test hooks: ?screen=race&trap=3&seed=123&raceSeed=9&ff=12&hold=1, ?screen=card|menu|kennel|training|breeding|online (online: add &net=mock to test without a server)
const params = new URLSearchParams(location.search);

/** A field of CPU dogs at your dog's level, with your dog drawn into the trap its style would be seeded to. */
function kennelField(seed: number, dogId: string, simOnly: boolean): { setup: RaceSetup; trap: number } | null {
  const d = findDog(kennel.getState(), dogId);
  if (!d) return null;
  const dog = toGreyhound(d);
  const setup = generateRaceSetup(seed, gameData, { quality: rating(d) - 2, qualitySpread: 4 });
  const lane = gameData.styles[dog.runningStyle].preferredLane;
  let best = setup.entries[0];
  for (const e of setup.entries) {
    if (Math.abs(gameData.styles[e.dog.runningStyle].preferredLane - lane) < Math.abs(gameData.styles[best.dog.runningStyle].preferredLane - lane)) best = e;
  }
  best.dog = dog;
  best.controller = simOnly ? 'cpu' : 'player';
  return { setup, trap: best.trap };
}

export default function App() {
  const initial = params.get('screen');
  const [screen, setScreen] = useState<Screen>(() => (['card', 'menu', 'kennel', 'training', 'breeding', 'online', 'rankings', 'channel'].includes(initial ?? '') ? (initial as Screen) : 'title'));
  const [fieldSeed, setFieldSeed] = useState(() => (params.get('seed') ? Number(params.get('seed')) >>> 0 : randomSeed()));
  const [playerTrap, setPlayerTrap] = useState<number>(1);
  const [simOnly, setSimOnly] = useState(false);
  const [setup, setSetup] = useState<RaceSetup | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [purse, setPurse] = useState(0);
  const [cut, setCut] = useState<ReturnType<typeof raceCutscene>>(null);
  const finishedKey = useRef<number | null>(null);
  // Music by screen (the online screen picks its own: lobby, race, results).
  useEffect(() => {
    const ctx: Partial<Record<Screen, MusicContext>> = {
      title: 'title', menu: 'menu', kennel: 'kennel', training: 'kennel', breeding: 'kennel', rankings: 'online', card: 'card', race: 'race', results: 'results',
    };
    const m = ctx[screen];
    if (m) playMusic(m);
  }, [screen]);
  const [raceKey, setRaceKey] = useState(0);
  const [kennelDogId, setKennelDogId] = useState<string | null>(null);
  const [focusDog, setFocusDog] = useState<string | null>(null);

  const kf = useMemo(() => (kennelDogId ? kennelField(fieldSeed, kennelDogId, simOnly) : null), [fieldSeed, kennelDogId, simOnly, screen]);
  const field = useMemo(
    () => (kennelDogId ? kf?.setup ?? null : generateRaceSetup(fieldSeed, gameData, { playerTrap, simulationOnly: simOnly })),
    [kennelDogId, kf, fieldSeed, playerTrap, simOnly],
  );
  const lockedTrap = kf?.trap ?? null;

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
    let s: RaceSetup;
    if (kennelDogId) {
      const k2 = kennelField(fieldSeed, kennelDogId, simOnly);
      if (!k2) return;
      s = k2.setup;
      setPlayerTrap(k2.trap);
    } else {
      s = generateRaceSetup(fieldSeed, gameData, { playerTrap, simulationOnly: simOnly });
    }
    setSetup({ ...s, seed: raceSeed ?? randomSeed() });
    setResult(null);
    setRaceKey((k) => k + 1);
    setScreen('race');
  }, [fieldSeed, playerTrap, simOnly, kennelDogId]);

  const go = (t: MenuTarget) => {
    initAudio();
    if (t === 'race') {
      setKennelDogId(null);
      setFieldSeed(randomSeed());
      setScreen('card');
    } else setScreen(t);
  };

  const kennelDog = kennelDogId ? findDog(kennel.getState(), kennelDogId) : null;
  const kennelBlock = kennelDog ? raceBlock(kennelDog) : null;

  return (
    <div className="app">
      {screen === 'title' && <TitleScreen onStart={() => { initAudio(); setScreen('menu'); }} />}
      {screen === 'menu' && <MainMenu onGo={go} onTitle={() => setScreen('title')} />}
      {screen === 'kennel' && (
        <KennelScreen
          selectedId={focusDog}
          onBack={() => setScreen('menu')}
          onTrain={(id) => { setFocusDog(id); setScreen('training'); }}
          onBreed={(id) => { setFocusDog(id); setScreen('breeding'); }}
          onRace={(id) => {
            setKennelDogId(id);
            setFocusDog(id);
            setFieldSeed(randomSeed());
            setScreen('card');
          }}
        />
      )}
      {screen === 'online' && <OnlineScreen onBack={() => setScreen('menu')} onRankings={() => setScreen('rankings')} />}
      {screen === 'rankings' && <RankingsScreen onBack={() => setScreen('menu')} />}
      {screen === 'channel' && <ChannelScreen onBack={() => setScreen('menu')} />}
      {screen === 'training' && <TrainingScreen preselect={focusDog} onBack={() => setScreen('menu')} />}
      {screen === 'breeding' && (
        <BreedingScreen preselect={focusDog} onBack={() => setScreen('menu')} onKennel={(id) => { if (id) setFocusDog(id); setScreen('kennel'); }} />
      )}
      {screen === 'card' && field && (
        <RaceCard
          setup={field}
          playerTrap={lockedTrap ?? playerTrap}
          lockedTrap={lockedTrap}
          simOnly={simOnly}
          onPick={setPlayerTrap}
          onSimOnly={setSimOnly}
          onNewField={() => setFieldSeed(randomSeed())}
          onRace={() => startRace()}
          onBack={() => setScreen(kennelDogId ? 'kennel' : 'menu')}
        />
      )}
      {screen === 'race' && setup && (
        <RaceScreen
          key={raceKey}
          setup={setup}
          playerTrap={playerTrap}
          simOnly={simOnly}
          barry={kennelDog ? barryContext(kennelDog) : undefined}
          onFinished={(r) => {
            // The finish fires every frame until the screen changes: handle it once per race.
            if (finishedKey.current === raceKey) return;
            finishedKey.current = raceKey;
            let won = 0;
            if (kennelDogId) {
              const mine = r.order.find((o) => o.trap === playerTrap);
              if (mine) won = kennel.update((s) => recordRace(s, kennelDogId, mine.position, mine.time));
            }
            setPurse(won);
            setCut(raceCutscene(r, playerTrap, { purse: won }));
            setResult(r);
            setScreen('results');
          }}
          onQuit={() => setScreen(kennelDogId ? 'kennel' : 'card')}
        />
      )}
      {screen === 'results' && cut && <Cutscene {...cut} onDone={() => setCut(null)} />}
      {screen === 'results' && setup && result && !cut && (
        <Results
          setup={setup}
          result={result}
          playerTrap={playerTrap}
          kennelNote={kennelDog ? `${purse ? `+${purse} credits. ` : ''}${kennelBlock ? kennelBlock : `${kennelDog.name} can race again today.`}` : null}
          canRematch={!kennelBlock}
          onRematch={() => startRace()}
          onReplay={() => startRace(setup.seed)}
          onNewField={() => {
            setFieldSeed(randomSeed());
            setScreen('card');
          }}
          onCard={() => setScreen(kennelDogId ? 'kennel' : 'card')}
          cardLabel={kennelDogId ? 'BACK TO KENNEL' : 'CHANGE DOG'}
          onMenu={() => setScreen('menu')}
        />
      )}
    </div>
  );
}
