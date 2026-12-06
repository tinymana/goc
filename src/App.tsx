import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gameData from './data';
import { generateRaceSetup } from './sim/generate';
import { randomSeed } from './sim/rng';
import type { RaceResult, RaceSetup } from './sim/types';
import { initAudio } from './audio/sfx';
import { barryContext, findDog, kennel, needsSetup, raceBlock, useKennel } from './game/kennel';
import { act } from './game/act';
import { kennelRaceSetup, type Venue } from './game/kennelRace';
import { SetupScreen } from './ui/SetupScreen';
import { CalendarScreen } from './ui/CalendarScreen';
import { MarketScreen } from './ui/MarketScreen';
import { CareersScreen } from './ui/CareersScreen';
import { trackDistances, type RaceOutcome } from './game/racing';
import { runRace } from './sim/race';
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
import { HallScreen } from './ui/HallScreen';
import type { RivalOutcome } from './game/rivals';
import { currentRecord } from './game/records';
import type { CareerCard } from './game/cards';
import { FacilitiesScreen } from './ui/FacilitiesScreen';
import { RivalsScreen } from './ui/RivalsScreen';
import { playMusic, type MusicContext } from './audio/music';

type Screen = 'title' | 'menu' | 'card' | 'race' | 'results' | 'kennel' | 'training' | 'breeding' | 'online' | 'rankings' | 'channel' | 'setup' | 'calendar' | 'market' | 'careers' | 'hall' | 'facilities' | 'rivals';

// Dev/test hooks: ?screen=race&trap=3&seed=123&raceSeed=9&ff=12&hold=1&track=neonSands&dist=420, ?screen=card|menu|kennel|training|breeding|online (online: add &net=mock to test without a server)
const params = new URLSearchParams(location.search);

export type { Venue };
const VENUE_KEY = 'goc.venue.v1';
function savedVenue(): Venue {
  try {
    const v = JSON.parse(localStorage.getItem(VENUE_KEY) ?? 'null');
    if (v && gameData.tracks[v.trackId]) return v;
  } catch {
    /* default */
  }
  return { trackId: 'palmValley', distIndex: 1 };
}

export default function App() {
  const initial = params.get('screen');
  const [screen, setScreenRaw] = useState<Screen>(() => (['card', 'menu', 'kennel', 'training', 'breeding', 'online', 'rankings', 'channel', 'calendar', 'market', 'setup', 'careers'].includes(initial ?? '') ? (initial as Screen) : 'title'));
  // A new kennel sets up its owner and first dog before any kennel screen.
  const KENNEL_SCREENS: Screen[] = ['kennel', 'training', 'breeding', 'calendar', 'market'];
  const setScreen = (s: Screen) => setScreenRaw(KENNEL_SCREENS.includes(s) && needsSetup(kennel.getState()) ? 'setup' : s);
  useEffect(() => {
    if (KENNEL_SCREENS.includes(screen) && needsSetup(kennel.getState())) setScreenRaw('setup');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);
  const [fieldSeed, setFieldSeed] = useState(() => (params.get('seed') ? Number(params.get('seed')) >>> 0 : randomSeed()));
  const [playerTrap, setPlayerTrap] = useState<number>(1);
  const [simOnly, setSimOnly] = useState(false);
  const [venue, setVenueState] = useState<Venue>(savedVenue);
  const setVenue = (v: Venue) => {
    setVenueState(v);
    try {
      localStorage.setItem(VENUE_KEY, JSON.stringify(v));
    } catch {
      /* fine */
    }
  };
  const quickOpts = { trackId: venue.trackId, distance: trackDistances(venue.trackId)[venue.distIndex] };
  const [setup, setSetup] = useState<RaceSetup | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [purse, setPurse] = useState(0);
  const [outcome, setOutcome] = useState<RaceOutcome | null>(null);
  const [rivalOut, setRivalOut] = useState<RivalOutcome | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [cut, setCut] = useState<ReturnType<typeof raceCutscene>>(null);
  const finishedKey = useRef<number | null>(null);
  const [raceKey, setRaceKey] = useState(0);
  const [kennelDogId, setKennelDogId] = useState<string | null>(null);
  // Music by screen (the online screen picks its own: lobby, race, results).
  useEffect(() => {
    const ctx: Partial<Record<Screen, MusicContext>> = {
      title: 'title', menu: 'menu', kennel: 'kennel', training: 'kennel', breeding: 'kennel', rankings: 'online', card: 'card', race: 'race', results: 'results', setup: 'kennel', calendar: 'kennel', market: 'kennel', careers: 'menu', hall: 'title', facilities: 'kennel', rivals: 'online',
    };
    let m = ctx[screen];
    // The Pharaoh's Cup gets its own music on its race card and under its races.
    const cup = kennelDogId ? findDog(kennel.getState(), kennelDogId)?.champ?.id === 'pharaohsCup' : false;
    if (cup && m === 'card') m = 'pharaoh';
    if (cup && m === 'race') m = 'pharaohRace';
    if (m) playMusic(m);
  }, [screen, kennelDogId]);
  const [focusDog, setFocusDog] = useState<string | null>(null);

  // A kennel dog's race card comes from the kennel itself (game/kennelRace.ts): its seeds move on with each start.
  const ks = useKennel();
  const kf = useMemo(() => (kennelDogId ? kennelRaceSetup(ks, kennelDogId, simOnly, venue) : null), [ks, kennelDogId, simOnly, screen, venue]);
  const quitting = useRef(false);
  const field = useMemo(
    () => (kennelDogId ? kf?.setup ?? null : generateRaceSetup(fieldSeed, gameData, { playerTrap, simulationOnly: simOnly, ...quickOpts, weather: 'auto' })),
    [kennelDogId, kf, fieldSeed, playerTrap, simOnly, venue],
  );
  const lockedTrap = kf?.trap ?? null;

  useEffect(() => {
    if (params.get('screen') === 'race') {
      setPlayerTrap(Number(params.get('trap') ?? 1));
      const s = generateRaceSetup(fieldSeed, gameData, { playerTrap: Number(params.get('trap') ?? 1), trackId: params.get('track') ?? undefined, distance: params.get('dist') ? Number(params.get('dist')) : undefined });
      setSetup({ ...s, seed: Number(params.get('raceSeed') ?? 1) >>> 0 });
      setScreen('race');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRace = useCallback((raceSeed?: number) => {
    initAudio();
    let s: RaceSetup;
    quitting.current = false;
    if (kennelDogId) {
      const k2 = kennelRaceSetup(kennel.getState(), kennelDogId, simOnly, venue);
      if (!k2) return;
      s = k2.setup;
      setPlayerTrap(k2.trap);
      setSetup(s);
    } else {
      s = generateRaceSetup(fieldSeed, gameData, { playerTrap, simulationOnly: simOnly, ...quickOpts, weather: 'auto' });
      // The record to beat is this career's (records broken in earlier races count).
      const rec = currentRecord(kennel.getState(), s.trackId, s.distance);
      setSetup({ ...s, seed: raceSeed ?? randomSeed(), record: rec?.time });
    }
    setResult(null);
    setRaceKey((k) => k + 1);
    setScreen('race');
  }, [fieldSeed, playerTrap, simOnly, kennelDogId, venue]);

  const finish = (r: RaceResult) => {
    // The finish fires every frame until the screen changes: handle it once per race.
    if (finishedKey.current === raceKey) return;
    finishedKey.current = raceKey;
    // A replay changes nothing: back to the same results.
    if (replaying) {
      setReplaying(false);
      setScreen('results');
      return;
    }
    let o: RaceOutcome | null = null;
    setRivalOut(null);
    const quit = quitting.current;
    quitting.current = false;
    if (kennelDogId) {
      // The kennel replays the race from your button presses and pays out from its own result
      // (the club's server does the same for an online kennel).
      try {
        const ran = act<{ outcome: RaceOutcome | null; rivals: RivalOutcome | null; cards: CareerCard[] }>({ t: 'race', dogId: kennelDogId, venue, simOnly, inputs: r.inputLog, quit });
        o = ran.outcome;
        if (o && ran.cards.length) o.note = `${o.note} 🃏 New career card${ran.cards.length === 1 ? '' : 's'}: ${ran.cards.map((c) => c.label).join(', ')}.`;
        setRivalOut(ran.rivals);
      } catch {
        o = null;
      }
    } else if (setup) {
      try {
        act({ t: 'quickRace', fieldSeed, raceSeed: setup.seed, trackId: setup.trackId, distance: setup.distance, playerTrap, simOnly, inputs: r.inputLog, quit });
      } catch {
        /* a record that doesn't stand */
      }
    }
    setOutcome(o);
    setPurse(o?.purse ?? 0);
    setCut(raceCutscene(r, playerTrap, { purse: o?.purse ?? 0, title: o?.title, trackId: setup?.trackId }));
    setResult(r);
    setScreen('results');
  };

  const go = (t: MenuTarget) => {
    initAudio();
    if (t === 'race') {
      setKennelDogId(null);
      setFieldSeed(randomSeed());
      setScreen('card');
    } else setScreen(t);
  };

  const kennelDog = kennelDogId ? findDog(kennel.getState(), kennelDogId) : null;
  const kennelBlock = kennelDog ? raceBlock(kennelDog, kennel.getState().day) : null;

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
      {screen === 'rivals' && <RivalsScreen onBack={() => setScreen('menu')} />}
      {screen === 'facilities' && <FacilitiesScreen onBack={() => setScreen('menu')} />}
      {screen === 'hall' && <HallScreen onBack={() => setScreen('menu')} />}
      {screen === 'careers' && <CareersScreen onBack={() => setScreen('menu')} onPlay={() => { setFocusDog(null); setKennelDogId(null); setScreen('kennel'); }} />}
      {screen === 'setup' && <SetupScreen onBack={() => setScreenRaw('menu')} onDone={() => setScreenRaw('kennel')} />}
      {screen === 'calendar' && <CalendarScreen onBack={() => setScreen('menu')} onKennel={() => setScreen('kennel')} />}
      {screen === 'market' && <MarketScreen onBack={() => setScreen('menu')} onKennel={(id) => { setFocusDog(id); setScreen('kennel'); }} />}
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
          onNewField={() => (kennelDogId ? act({ t: 'newRivals' }) : setFieldSeed(randomSeed()))}
          onRace={() => startRace()}
          event={kf?.race ?? null}
          venue={venue}
          onVenue={setVenue}
          onBack={() => setScreen(kennelDogId ? 'kennel' : 'menu')}
        />
      )}
      {screen === 'race' && setup && (
        <RaceScreen
          key={raceKey}
          setup={setup}
          playerTrap={playerTrap}
          simOnly={simOnly}
          barry={kennelDog ? { ...barryContext(kennelDog), champRound: kennelDog.champ?.round } : undefined}
          onFinished={finish}
          replayInputs={replaying && result ? result.inputLog : undefined}
          onlineLabel={replaying ? '▶ REPLAY' : undefined}
          onQuit={() => {
            if (replaying) { setReplaying(false); setScreen('results'); return; }
            // A kennel race still counts: the dog runs on without you (the CPU rides it home).
            if (kennelDogId && setup) { quitting.current = true; finish(runRace({ ...setup, entries: setup.entries.map((e) => ({ ...e, controller: 'cpu' as const })) }, gameData)); }
            else setScreen('card');
          }}
        />
      )}
      {screen === 'results' && cut && <Cutscene {...cut} onDone={() => setCut(null)} />}
      {screen === 'results' && setup && result && !cut && (
        <Results
          setup={setup}
          result={result}
          playerTrap={playerTrap}
          kennelNote={kennelDog ? `${purse ? `+${purse} guineas. ` : ''}${outcome?.note ? `${outcome.note} ` : ''}${kennelBlock ? kennelBlock : `${kennelDog.name} can race again today.`}` : null}
          barryMoment={outcome?.title ? 'titleWon' : outcome?.promoted && outcome.gradeBefore !== 'maiden' ? 'promoted' : outcome?.advanced ? 'champThrough' : rivalOut?.lostTo.length && rivalOut.rivalWon ? 'rivalWon' : rivalOut?.beat.length && !rivalOut.lostTo.length ? 'rivalBeaten' : null}
          canRematch={!kennelBlock}
          canRerun={!kennelDogId}
          onRematch={() => startRace()}
          onReplay={() => startRace(setup.seed)}
          onWatch={() => { setReplaying(true); setCut(null); setRaceKey((k) => k + 1); setScreen('race'); }}
          onNewField={() => {
            if (kennelDogId) act({ t: 'newRivals' });
            else setFieldSeed(randomSeed());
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
