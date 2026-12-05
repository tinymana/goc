import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gameData from '../data';
import { activeDogs, findDog, kennel, raceBlock, rating, recordRace, toGreyhound, useKennel } from '../game/kennel';
import { NetRaceSession } from '../net/NetRaceSession';
import { MemoryHub, realtimeTransport, type Transport } from '../net/transport';
import { MOCK } from '../net/mock';
import {
  ApiError, NATIONS, adoptCloudKennel, api, flag, isFreshKennel, pushKennel, signIn, signOut, signUp, useOwner, type CloudKennel,
} from '../net/account';
import type { CoatLook } from '../sim/genetics';
import type { RaceResult, RaceSetup } from '../sim/types';
import { initAudio } from '../audio/sfx';
import { CoatSwatch } from './DogViewer';
import { RaceScreen } from './RaceScreen';
import { Cutscene, raceCutscene } from './Cutscene';
import { playMusic } from '../audio/music';
import { Results } from './Results';
import { TrapChip } from './format';

type View = 'lobby' | 'room' | 'race' | 'results';
interface Seat { ownerId: string; ownerName: string; trap: number }
interface RoomData {
  room: { id: string; kind: 'private' | 'public'; pin: string | null; host_owner: string | null; status: string; starts_at: string | null; started_at: string | null; setup: RaceSetup | null; seats: Seat[] | null };
  race: { result: RaceResult; hash: string } | null;
  entries: { owner_id: string; name: string; nationality: string; role: string; dog_name: string | null; dog_look: CoatLook | null; dog_style: string | null }[];
  now: string;
}
interface LobbyData {
  rooms: { id: string; status: string; starts_at: string | null; racers: number; owners: { name: string; nationality: string }[]; host_name: string | null }[];
  recent: { id: string; winner: string; time: string }[];
  now: string;
}

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
const secs = (ms: number) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) % 60000) / 1000)).padStart(2, '0')}`;

/** Race-ready snapshot of a kennel dog (genes stay at home). */
function snapshot(dogId: string) {
  const d = findDog(kennel.getState(), dogId);
  if (!d) return null;
  const g = toGreyhound(d);
  delete g.genome;
  return g;
}

function PinPad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="pinpad">
      <div className="pin-dots">{[0, 1, 2, 3].map((i) => <span key={i} className={value.length > i ? 'on' : ''} />)}</div>
      <div className="pin-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
          <button key={k} type="button" onClick={() => onChange(k === 'C' ? '' : k === '⌫' ? value.slice(0, -1) : (value + k).slice(0, 4))}>{k}</button>
        ))}
      </div>
    </div>
  );
}

function SignIn({ onDone }: { onDone: (isNew?: boolean) => void }) {
  const [mode, setMode] = useState<'new' | 'back'>('new');
  const [name, setName] = useState('');
  const ini = name.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3);
  const [nat, setNat] = useState('US');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cloud, setCloud] = useState<CloudKennel | null>(null);
  const submit = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'new') {
        await signUp(ini, nat, pin);
        onDone(true);
      } else {
        const r = await signIn(ini, pin);
        // The online copy belongs to career slot 1; other careers stay on this device.
        if (kennel.activeSlot() !== 1) onDone();
        else if (r.kennel && !isFreshKennel(kennel.getState())) setCloud(r.kennel);
        else {
          if (r.kennel) adoptCloudKennel(r.kennel);
          else await pushKennel();
          onDone();
        }
      }
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };
  if (cloud) {
    const here = kennel.getState();
    return (
      <div className="online-card">
        <h2>WHICH KENNEL?</h2>
        <p className="fine">You have a kennel online and a different one on this device.</p>
        <button className="btn-start" onClick={() => { adoptCloudKennel(cloud); onDone(); }}>ONLINE: Day {cloud.state.day} · {cloud.state.dogs.filter((d) => d.status === 'active').length} dogs</button>
        <button className="btn-ghost" onClick={async () => { await pushKennel(); onDone(); }}>THIS DEVICE: Day {here.day} · {activeDogs(here).length} dogs</button>
        <p className="fine">The one you don't pick is replaced.</p>
      </div>
    );
  }
  return (
    <div className="online-card">
      <div className="seg">
        <button className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>NEW OWNER</button>
        <button className={mode === 'back' ? 'on' : ''} onClick={() => setMode('back')}>SIGN IN</button>
      </div>
      <label className="field"><span>YOUR INITIALS</span>
        <input className="initials" value={ini} maxLength={3} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} placeholder="AAA" aria-label="Initials, 2 or 3 letters" />
      </label>
      {mode === 'new' && (
        <label className="field"><span>NATIONALITY</span>
          <select value={nat} onChange={(e) => setNat(e.target.value)}>
            {NATIONS.map(([c, n]) => <option key={c} value={c}>{flag(c)} {n}</option>)}
          </select>
        </label>
      )}
      <div className="field"><span>{mode === 'new' ? 'CHOOSE A 4-DIGIT PIN' : 'PIN'}</span><PinPad value={pin} onChange={setPin} /></div>
      {msg && <p className="fine warn">{msg}</p>}
      <button className="btn-start" disabled={busy || ini.length < 2 || pin.length !== 4} onClick={submit}>{busy ? '…' : mode === 'new' ? 'CREATE OWNER ▶' : 'SIGN IN ▶'}</button>
      <p className="fine">{mode === 'new' ? 'Your initials and PIN are your key, like a cabinet card. Remember both: your kennel is saved online with them and follows you to any device.' : 'Enter the initials and PIN you made your owner with.'}</p>
    </div>
  );
}

export function OnlineScreen({ onBack, onRankings }: { onBack: () => void; onRankings: () => void }) {
  const owner = useOwner();
  const k = useKennel();
  const [view, setView] = useState<View>('lobby');
  const eligible = useMemo(() => activeDogs(k).filter((d) => !raceBlock(d)), [k]);
  const [dogId, setDogId] = useState<string | null>(null);
  useEffect(() => {
    if (!dogId || !eligible.some((d) => d.id === dogId)) setDogId(eligible[0]?.id ?? null);
  }, [eligible, dogId]);
  const [lobby, setLobby] = useState<LobbyData | null>(null);
  const [skew, setSkew] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joinPin, setJoinPin] = useState('');
  const [roomId, setRoomId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomData | null>(null);
  const transport = useRef<Transport | null>(null);
  const [race, setRace] = useState<{ setup: RaceSetup; seats: Seat[]; session: NetRaceSession | null; myTrap: number | null; key: number } | null>(null);
  const [result, setResult] = useState<{ local: RaceResult; official: RaceResult | null; ok: boolean | null; myDog: string | null } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [purse, setPurse] = useState(0);
  const starting = useRef(false);
  const raceStarted = useRef(false);
  const finished = useRef(false);
  const [cut, setCut] = useState<ReturnType<typeof raceCutscene>>(null);
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    playMusic(view === 'race' ? 'race' : view === 'results' ? 'results' : 'online');
  }, [view]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  // ---------------------------------------------------------------- rejoin
  // Back after a reload or a dropped connection: go straight back to the room you were in.
  const checkedRejoin = useRef(false);
  useEffect(() => {
    if (!owner || checkedRejoin.current) return;
    checkedRejoin.current = true;
    api<{ room: { id: string; status: string } | null }>('myRoom').then((r) => {
      if (!r.room) return;
      if (r.room.status === 'finished' && (kennel.getState().creditedRooms ?? []).includes(r.room.id)) return;
      void enterRoom(r.room.id).catch(() => {});
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  // ---------------------------------------------------------------- lobby
  useEffect(() => {
    if (!owner || view !== 'lobby') return;
    let alive = true;
    const load = () => api<LobbyData>('lobby').then((d) => { if (alive) { setLobby(d); setSkew(Date.parse(d.now) - Date.now()); } }).catch((e) => alive && setMsg(errText(e)));
    load();
    const t = setInterval(load, 3000);
    return () => { alive = false; clearInterval(t); };
  }, [owner, view]);

  const act = async (fn: () => Promise<{ roomId: string }>) => {
    initAudio();
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      await enterRoom(r.roomId);
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------- room
  const enterRoom = async (id: string) => {
    transport.current?.close();
    const role = (await api<RoomData>('room', { roomId: id })).entries.find((e) => e.owner_id === owner!.id)?.role === 'racer' ? 'racer' : 'spectator';
    transport.current = MOCK ? new MemoryHub().transport({ ownerId: owner!.id, name: owner!.name, role }) : await realtimeTransport(id, { ownerId: owner!.id, name: owner!.name, role });
    transport.current.on('go', (p) => startNetRace(p as unknown as { setup: RaceSetup; seats: Seat[]; hostOwner: string }));
    starting.current = false;
    raceStarted.current = false;
    finished.current = false;
    setRoomId(id);
    setRoom(null);
    setRace(null);
    setResult(null);
    setView('room');
  };

  const leaveRoom = async () => {
    if (roomId) await api('leaveRoom', { roomId }).catch(() => {});
    transport.current?.close();
    transport.current = null;
    setRoomId(null);
    setRoom(null);
    setRace(null);
    setView('lobby');
  };

  const startNetRace = useCallback((p: { setup: RaceSetup; seats: Seat[]; hostOwner: string }, rejoin = false) => {
    // One session per room visit (built outside a state updater, which StrictMode runs twice).
    if (raceStarted.current || !owner || !transport.current) return;
    raceStarted.current = true;
    const myTrap = p.seats.find((s) => s.ownerId === owner.id)?.trap ?? null;
    const session = new NetRaceSession(p.setup, gameData, { me: owner.id, myTrap, hostOwner: p.hostOwner, seats: p.seats, transport: transport.current, rejoin });
    setRace({ setup: p.setup, seats: p.seats, session, myTrap, key: Date.now() });
    setView('race');
  }, [owner]);

  const callStart = useCallback(async () => {
    if (!roomId || starting.current) return;
    starting.current = true;
    try {
      const r = await api<{ setup: RaceSetup; seats: Seat[]; hostOwner: string }>('startRace', { roomId });
      transport.current?.send('go', r as unknown as Record<string, unknown>);
      startNetRace(r);
    } catch (e) {
      starting.current = false;
      setMsg(errText(e));
    }
  }, [roomId, startNetRace]);

  useEffect(() => {
    if (view !== 'room' || !roomId) return;
    let alive = true;
    const load = () => api<RoomData>('room', { roomId }).then((d) => {
      if (!alive) return;
      setRoom(d);
      setSkew(Date.parse(d.now) - Date.now());
      if (d.room.status === 'racing' && d.room.setup && d.room.seats) {
        // Well past the off: this phone is coming back to (or dropping in on) a race already running.
        const running = d.room.started_at ? Date.parse(d.now) - Date.parse(d.room.started_at) > 4500 : false;
        startNetRace({ setup: d.room.setup, seats: d.room.seats, hostOwner: d.room.host_owner ?? '' }, running);
      }
      if (d.room.status === 'finished' && d.race && d.room.setup && d.room.seats && !raceStarted.current) showOfficial(d);
      if (d.room.status === 'abandoned') { setMsg('That room closed.'); void leaveRoom(); }
    }).catch((e) => alive && setMsg(errText(e)));
    load();
    const t = setInterval(load, 1500);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, roomId]);

  // Public races start on their timer: the host starts it, or any owner if the host has gone.
  useEffect(() => {
    if (view !== 'room' || !room || room.room.status !== 'open' || room.room.kind !== 'public' || !room.room.starts_at || !owner) return;
    const left = Date.parse(room.room.starts_at) - (now + skew);
    const iRace = room.entries.some((e) => e.owner_id === owner.id && e.role === 'racer');
    if ((left <= 0 && room.room.host_owner === owner.id) || (left <= -6000 && iRace)) void callStart();
  }, [now, room, view, owner, skew, callStart]);

  // A race that finished while this phone was away: show the stewards' result and credit the dog.
  const showOfficial = (d: RoomData) => {
    if (!owner || !d.race || !d.room.setup || !d.room.seats || finished.current) return;
    raceStarted.current = true;
    finished.current = true;
    const seats = d.room.seats;
    const myTrap = seats.find((x) => x.ownerId === owner.id)?.trap ?? null;
    const myDog = myTrap ? d.room.setup.entries.find((e) => e.trap === myTrap)?.dog.id ?? null : null;
    const row = myTrap ? d.race.result.order.find((o) => o.trap === myTrap) : null;
    if (myDog && row) setPurse(kennel.update((s) => recordRace(s, myDog, row.position, row.time, d.room.id)));
    setRace({ setup: d.room.setup, seats, session: null, myTrap, key: Date.now() });
    setResult({ local: d.race.result, official: d.race.result, ok: false, myDog });
    setView('results');
  };

  // ---------------------------------------------------------------- finish
  const finish = async (local: RaceResult) => {
    if (!race || !roomId || !owner || finished.current) return;
    finished.current = true;
    const myDog = race.myTrap ? race.setup.entries.find((e) => e.trap === race.myTrap)?.dog.id ?? null : null;
    setResult({ local, official: null, ok: null, myDog });
    setCut(raceCutscene(local, race.myTrap, { online: true }));
    setView('results');
    try {
      const r = await api<{ result: RaceResult; hash: string }>('submitRace', { roomId, inputLog: race.session?.confirmed ?? [] });
      const ok = r.hash === local.hash;
      let won = 0;
      if (myDog) {
        const row = r.result.order.find((o) => o.trap === race.myTrap);
        if (row) won = kennel.update((s) => recordRace(s, myDog, row.position, row.time, roomId));
      }
      setPurse(won);
      setResult({ local, official: r.result, ok, myDog });
    } catch (e) {
      setMsg(errText(e));
    }
  };

  // ---------------------------------------------------------------- views
  if (!owner) {
    return (
      <div className="screen page-screen online-screen">
        <header className="arcade-header">
          <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
          <div className="header-title"><div className="kicker">UP TO 8 OWNERS PER RACE</div><h1>MULTIPLAYER</h1></div>
          <span />
        </header>
        <div className="online-body center"><SignIn onDone={(isNew) => { setView('lobby'); if (isNew) setWelcome(true); }} /></div>
      </div>
    );
  }

  if (view === 'race' && race && race.session) {
    const watch = race.myTrap === null;
    return (
      <RaceScreen
        key={race.key}
        setup={race.setup}
        playerTrap={race.myTrap ?? race.seats[0]?.trap ?? 1}
        simOnly={watch}
        spectating={watch}
        externalSession={race.session}
        onlineLabel={`ONLINE · ${race.seats.length} OWNER${race.seats.length === 1 ? '' : 'S'}`}
        onFinished={finish}
        onQuit={() => void leaveRoom()}
      />
    );
  }

  if (welcome) {
    return (
      <Cutscene
        id="trainer"
        kicker="WELCOME TO THE CLUB"
        title={`${flag(owner.nationality)} ${owner.name}`}
        lines={['Your kennel is saved online now: it goes wherever you go.', 'Race up to 8 owners at a time. See you at the traps.']}
        duration={5500}
        onDone={() => setWelcome(false)}
      />
    );
  }
  if (view === 'results' && cut) return <Cutscene {...cut} onDone={() => setCut(null)} />;
  if (view === 'results' && race && result) {
    const shown = result.official ?? result.local;
    return (
      <Results
        setup={race.setup}
        result={shown}
        playerTrap={race.myTrap ?? 0}
        online
        owners={race.seats}
        verified={result.ok}
        kennelNote={result.myDog ? (result.official ? `Result added to your dog's record.${purse ? ` +${purse} credits.` : ''}` : 'Checking the result with the stewards…') : 'You watched this race.'}
        canRematch={!!dogId}
        onRematch={() => { void leaveRoom().then(() => act(() => api('quickRace', { dog: snapshot(dogId!) }))); }}
        onReplay={() => {}}
        onNewField={() => {}}
        onCard={() => void leaveRoom()}
        cardLabel="LOBBY"
        onMenu={() => { void leaveRoom(); onBack(); }}
      />
    );
  }

  if (view === 'room' && roomId) {
    const r = room?.room;
    const racers = room?.entries.filter((e) => e.role === 'racer') ?? [];
    const watchers = room?.entries.filter((e) => e.role !== 'racer') ?? [];
    const host = r?.host_owner === owner.id;
    const online = new Set((transport.current?.members() ?? []).map((m) => m.ownerId));
    const left = r?.starts_at ? Date.parse(r.starts_at) - (now + skew) : null;
    return (
      <div className="screen page-screen online-screen">
        <header className="arcade-header">
          <button className="btn-ghost" onClick={() => void leaveRoom()}>◀ LEAVE</button>
          <div className="header-title">
            <div className="kicker">{r?.kind === 'private' ? 'PRIVATE ROOM' : 'PUBLIC RACE'} · PALM VALLEY · 480M</div>
            <h1>{r?.kind === 'private' ? <>PIN <span className="pin-big">{r.pin}</span></> : left !== null && left > 0 ? `OFF IN ${secs(left)}` : 'STARTING…'}</h1>
          </div>
          <span />
        </header>
        <div className="online-body">
          <div className="seats">
            {Array.from({ length: 8 }, (_, i) => {
              const e = racers[i];
              return (
                <div key={i} className={`seat ${e ? 'taken' : ''} ${e?.owner_id === owner.id ? 'me' : ''}`}>
                  {e ? (
                    <>
                      <span className="seat-flag">{flag(e.nationality)}</span>
                      <div className="seat-main"><b>{e.name}{r?.host_owner === e.owner_id ? ' ★' : ''}</b><span>{e.dog_look && <CoatSwatch look={e.dog_look} size={14} />} {e.dog_name} · {e.dog_style ? gameData.styles[e.dog_style as keyof typeof gameData.styles]?.name : ''}</span></div>
                      <i className={`dot ${online.has(e.owner_id) || e.owner_id === owner.id ? 'on' : ''}`} title="connected" />
                    </>
                  ) : (
                    <span className="seat-empty">OPEN · CPU DOG IF EMPTY</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="room-side">
            {r?.kind === 'private' && <p className="fine">Friends join from MULTIPLAYER → JOIN WITH PIN → <b className="gold">{r.pin}</b>.</p>}
            {r?.kind === 'public' && <p className="fine">Anyone can join until the off. Empty traps get CPU dogs, so you never wait for a full field.</p>}
            {watchers.length > 0 && <p className="fine">Watching: {watchers.map((w) => `${flag(w.nationality)} ${w.name}`).join(', ')}</p>}
            {host && r?.status === 'open' && <button className="btn-start" onClick={() => void callStart()} disabled={!racers.length}>{r.kind === 'public' ? 'START NOW ▶' : 'START RACE ▶'}</button>}
            {!host && r?.status === 'open' && <p className="fine">Waiting for {r.kind === 'public' ? 'the timer' : 'the host'} to start the race…</p>}
            {msg && <p className="fine warn">{msg}</p>}
          </div>
        </div>
      </div>
    );
  }

  // Lobby.
  const pick = eligible.find((d) => d.id === dogId);
  const dog = dogId ? snapshot(dogId) : null;
  return (
    <div className="screen page-screen online-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title"><div className="kicker">UP TO 8 OWNERS PER RACE</div><h1>MULTIPLAYER</h1></div>
        <button className="btn-ghost" onClick={() => { if (confirm('Sign out on this device?')) signOut(); }}>{flag(owner.nationality)} {owner.name}</button>
      </header>
      <div className="online-body">
        <div className="lobby-main">
          <div className="panel">
            <h3>YOUR RUNNER</h3>
            <div className="dog-strip inline">
              {eligible.map((d) => (
                <button key={d.id} className={`dog-chip ${d.id === dogId ? 'selected' : ''}`} onClick={() => setDogId(d.id)}>
                  <CoatSwatch look={d.look} size={20} /> {d.name} <small>{rating(d)}</small>
                </button>
              ))}
              {eligible.length === 0 && <p className="fine">No dog is fit to race right now. Rest them in the kennel, or watch a race.</p>}
            </div>
          </div>
          <div className="lobby-actions">
            <button className="btn-start big" disabled={busy || !dog} onClick={() => act(() => api('quickRace', { dog }))}>🏁 QUICK RACE{pick ? ` · ${pick.name}` : ''}</button>
            <div className="private-box">
              <h3>RACE YOUR FRIENDS</h3>
              <p className="fine">Open a private room and share its 4-digit PIN. Up to 8 owners; empty traps get CPU dogs. Friends can also come in just to watch.</p>
              <button className="btn-start alt" disabled={busy || !dog} onClick={() => act(() => api('createRoom', { dog }))}>🔒 CREATE PRIVATE ROOM</button>
            </div>
            <div className="join-pin">
              <PinPad value={joinPin} onChange={setJoinPin} />
              <div className="join-btns">
                <button className="btn-start alt" disabled={busy || joinPin.length !== 4 || !dog} onClick={() => act(() => api('joinRoom', { pin: joinPin, dog }))}>JOIN WITH PIN</button>
                <button className="btn-ghost" disabled={busy || joinPin.length !== 4} onClick={() => act(() => api('joinRoom', { pin: joinPin, spectator: true }))}>WATCH</button>
              </div>
            </div>
          </div>
          {msg && <p className="fine warn">{msg}</p>}
        </div>
        <aside className="lobby-side">
          <h3>PUBLIC RACES</h3>
          {(lobby?.rooms ?? []).length === 0 && <p className="fine">No public races right now. Quick Race opens one and starts it in 40 seconds.</p>}
          {(lobby?.rooms ?? []).map((r) => {
            const l = r.starts_at ? Date.parse(r.starts_at) - (now + skew) : 0;
            return (
              <div key={r.id} className="pub-room">
                <div className="pub-top">
                  <b>{r.status === 'racing' ? 'RACING NOW' : l > 0 ? `OFF IN ${secs(l)}` : 'STARTING'}</b>
                  <span>{r.racers}/8 owners</span>
                </div>
                <div className="pub-owners">{r.owners.map((o) => `${flag(o.nationality)} ${o.name}`).join(' · ') || '—'}</div>
                <div className="pub-btns">
                  {r.status === 'open' && <button className="btn-ghost small" disabled={busy || !dog || r.racers >= 8} onClick={() => act(() => api('joinRoom', { roomId: r.id, dog }))}>ENTER</button>}
                  <button className="btn-ghost small" disabled={busy} onClick={() => act(() => api('joinRoom', { roomId: r.id, spectator: true }))}>WATCH</button>
                </div>
              </div>
            );
          })}
          <button className="btn-ghost" onClick={onRankings}>🏆 RANKINGS</button>
          {(lobby?.recent ?? []).length > 0 && (
            <>
              <h3>LATEST WINNERS</h3>
              {lobby!.recent.map((x) => <p key={x.id} className="fine">🏆 {x.winner} · {Number(x.time).toFixed(2)}s</p>)}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export { TrapChip };
