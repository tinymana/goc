import { useEffect, useMemo, useRef, useState } from 'react';
import gameData from '../data';
import { COUNTDOWN_SECONDS, RaceSession } from '../game/RaceSession';
import type { RaceSetup } from '../sim/types';
import { CHANNEL, formatOdds, oddsFor, raceSeedOf, slotAt, slotRace, slotResult, slotSetup, slotTimes, winChances, type BetKind } from '../game/channel';
import { settleableSlots, useKennel } from '../game/kennel';
import { act } from '../game/act';
import { ensureChannelSeeds } from '../net/account';
import { overallRating } from '../sim/generate';
import { playMusic } from '../audio/music';
import { initAudio } from '../audio/sfx';
import { CoatSwatch } from './DogViewer';
import { RaceScreen } from './RaceScreen';
import { BarryBubble, barry } from './BarryBubble';
import type { Call } from '../game/announcer';
import { TrapChip, ordinal } from './format';

// The Race Channel: a CPU race every 90 seconds, the same for every player. Bet credits on the
// card, watch it live, collect at the results.

/** A channel race keeps to the wall clock, so every player watching sees the same moment
 *  (it catches up after the 3D view loads, like an online race). */
class ChannelSession extends RaceSession {
  constructor(setup: RaceSetup, private raceStartMs: number) {
    super(setup, gameData);
    const elapsed = (Date.now() - raceStartMs) / 1000;
    this.countdown = Math.min(COUNTDOWN_SECONDS, Math.max(0, elapsed));
    if (elapsed >= COUNTDOWN_SECONDS) this.phase = 'racing';
  }
  protected override tickLimit(): number | null {
    const racing = (Date.now() - this.raceStartMs) / 1000 - COUNTDOWN_SECONDS;
    return Math.max(this.sim.tick, Math.floor(racing * gameData.physics.tickRate));
  }
}

const clock = (ms: number) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) % 60000) / 1000)).padStart(2, '0')}`;
const KIND_LABEL: Record<BetKind, string> = { win: 'WIN', place: 'PLACE', forecast: 'FORECAST' };
const KIND_HELP: Record<BetKind, string> = { win: 'Pick the winner.', place: 'Pick a dog to finish first or second.', forecast: 'Pick the first two, in order.' };

export function ChannelScreen({ onBack }: { onBack: () => void }) {
  const k = useKennel();
  const [now, setNow] = useState(Date.now());
  const [watching, setWatching] = useState<number | null>(null); // slot being watched live
  const [finished, setFinished] = useState<number | null>(null); // slot whose finish you saw
  const [kind, setKind] = useState<BetKind>('win');
  const [picks, setPicks] = useState<number[]>([]);
  const [stake, setStake] = useState<number>(CHANNEL.stakes[1]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const slot = slotAt(now);
  const times = slotTimes(slot);
  const setup = useMemo(() => slotSetup(slot), [slot]);
  const odds = useMemo(() => setup.entries.map((e) => ({ trap: e.trap, win: oddsFor(setup, 'win', [e.trap]), place: oddsFor(setup, 'place', [e.trap]) })).sort((a, b) => a.trap - b.trap), [setup]);
  const fav = useMemo(() => {
    const p = winChances(setup);
    return p.indexOf(Math.max(...p)) + 1;
  }, [setup]);
  const phase = now < times.closes ? 'betting' : now < times.raceStart ? 'closing' : 'live';

  // Settle anything that's finished (including races run while you were away). Barry reacts to your
  // tickets first, and saves his story for a few seconds later.
  const betSpoke = useRef(0);
  const [seeds, setSeeds] = useState(0); // bumps when the server reveals a race seed
  useEffect(() => {
    let live = true;
    const slots = settleableSlots(k, Date.now(), finished ?? undefined);
    if (!slots.length) return;
    void ensureChannelSeeds(slots).then(() => {
      if (!live) return;
      const known = slots.filter((n) => raceSeedOf(n) !== null);
      if (!known.length) return;
      const r = act<{ won: number; lost: number; payout: number; longshot: boolean }>({ t: 'settleBets', slots: known });
      if (r.won + r.lost > 0) {
        betSpoke.current = Date.now();
        setTimeout(() => setBarryCall(barry().line(r.longshot ? 'pickOutsider' : r.won ? 'pickWon' : 'pickLost', Date.now() / 1000)), 400);
        setMsg(r.payout ? `Collected ${r.payout} guineas from ${r.won} winning bet${r.won === 1 ? '' : 's'}!` : `${r.lost} bet${r.lost === 1 ? '' : 's'} lost. There's always the next race.`);
      }
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, finished, seeds]);
  // Online, the race's seed comes from the club's server once betting closes.
  const closed = now >= times.closes;
  useEffect(() => {
    if (!closed || raceSeedOf(slot) !== null) return;
    let live = true;
    const ask = () => void ensureChannelSeeds([slot]).then(() => { if (live) setSeeds((n) => n + 1); });
    ask();
    const t = setInterval(() => { if (raceSeedOf(slot) === null) ask(); }, 3000);
    return () => { live = false; clearInterval(t); };
  }, [closed, slot]);
  const seedKnown = raceSeedOf(slot) !== null;

  useEffect(() => {
    setPicks([]);
  }, [slot, kind]);

  // Barry hosts the card: welcome, the parade of runners, the favourite, then "last chance".
  const [barryCall, setBarryCall] = useState<Call | null>(null);
  const [script, setScript] = useState<{ slot: number; step: number; next: number }>({ slot: -1, step: 0, next: 0 });
  useEffect(() => {
    if (watching !== null) return;
    if (script.slot !== slot) {
      setScript({ slot, step: 0, next: now + 600 });
      return;
    }
    if (now < script.next || now >= times.raceStart) return;
    const b = barry();
    const t = now / 1000;
    const order = [...setup.entries].sort((a, c) => a.trap - c.trap);
    let call: Call | null = null;
    let wait = 6000;
    if (now >= times.closes - 6000 && script.step < 100) {
      setBarryCall(b.line('channelClosing', t));
      setScript({ slot, step: 100, next: Infinity });
      return;
    }
    if (script.step === 0) call = b.line('channelOpen', t);
    else if (script.step <= order.length) {
      const e = order[script.step - 1];
      call = b.parade(e.trap, e.dog.runningStyle, t);
      wait = 4200;
    } else if (script.step === order.length + 1) call = b.favourite(fav, t);
    else wait = Infinity;
    if (call) setBarryCall(call);
    if (script.step < 100) setScript({ slot, step: script.step + 1, next: now + wait });
  }, [now, slot, watching]);
  useEffect(() => {
    if (finished !== slot) return;
    const t = setTimeout(() => setBarryCall(barry().story(Date.now() / 1000)), Date.now() - betSpoke.current < 2000 ? 6500 : 1500);
    return () => clearTimeout(t);
  }, [finished, slot]);

  useEffect(() => {
    playMusic(watching !== null ? 'race' : finished === slot ? 'results' : 'card');
  }, [watching, finished, slot]);

  const pick = (t: number) => {
    setMsg(null);
    if (kind === 'forecast') setPicks((p) => (p.includes(t) ? p.filter((x) => x !== t) : p.length >= 2 ? [p[1], t] : [...p, t]));
    else setPicks([t]);
  };
  const ready = kind === 'forecast' ? picks.length === 2 : picks.length === 1;
  const betOdds = ready ? oddsFor(setup, kind, picks) : null;

  // ---------------------------------------------------------------- live race
  // One session per race you tune into, joined where the broadcast is now.
  const live = useMemo(() => {
    if (watching === null) return null;
    return new ChannelSession(slotRace(watching), slotTimes(watching).raceStart);
  }, [watching]);
  if (watching !== null && live) {
    // (Keeps going if the race runs past its slot: finishes and photo replays take a moment.)
    const session = live;
    const wSetup = slotRace(watching);
    const wBets = (k.bets ?? []).filter((b) => b.slot === watching);
    const backing = wBets[0]?.picks[0] ?? fav;
    return (
      <RaceScreen
        key={`live-${watching}`}
        setup={wSetup}
        playerTrap={backing}
        simOnly
        spectating
        externalSession={session}
        onlineLabel="📺 RACE CHANNEL · LIVE"
        onFinished={() => {
          setFinished(watching);
          setWatching(null);
        }}
        onQuit={() => setWatching(null)}
      />
    );
  }

  // The race you just watched (its result shows until the next card's betting has opened).
  const shownSlot = finished !== null && (finished === slot || now < slotTimes(finished).end + 15000) ? finished : null;
  const result = shownSlot !== null && raceSeedOf(shownSlot) !== null ? slotResult(shownSlot) : null;

  return (
    <div className="screen page-screen online-screen channel-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">📺 RACE CHANNEL · RACE {slot % 1000} · GIZA ROYAL 480M</div>
          <h1>{result ? 'RESULT' : phase === 'betting' ? `OFF IN ${clock(times.raceStart - now)}` : phase === 'closing' ? 'BETTING CLOSED' : 'LIVE NOW'}</h1>
        </div>
        <span className="credits">{k.credits.toLocaleString()} gns</span>
      </header>

      <div className="online-body channel-body">
        <div className="lobby-main">
          {result ? (
            <div className="panel">
              <h3>RESULT</h3>
              <ol className="channel-result">
                {result.order.map((o) => (
                  <li key={o.trap}><b>{ordinal(o.position)}</b><TrapChip trap={o.trap} size="sm" /><span>{o.name}</span><em>{o.time.toFixed(2)}s</em></li>
                ))}
              </ol>
              <p className="fine">Next card opens in {clock(times.end - now)}.</p>
            </div>
          ) : (
            <div className="panel">
              <h3>THE CARD <small>odds update for every race</small></h3>
              <div className="card-board">
                {[...setup.entries].sort((a, b) => a.trap - b.trap).map((e) => {
                  const o = odds.find((x) => x.trap === e.trap)!;
                  const sel = picks.indexOf(e.trap);
                  return (
                    <button key={e.trap} className={`board-row ${sel >= 0 ? 'selected' : ''}`} disabled={phase !== 'betting'} onClick={() => pick(e.trap)}>
                      <TrapChip trap={e.trap} size="sm" />
                      <span className="board-dog">
                        <b>{e.dog.name}{e.trap === fav ? <small className="fav"> FAV</small> : null}</b>
                        <small><CoatSwatch look={e.dog.look!} size={11} /> {gameData.styles[e.dog.runningStyle].name} · rating {Math.round(overallRating(e.dog.attributes))}</small>
                      </span>
                      <span className="board-odds"><b>{formatOdds(o.win)}</b><small>place {formatOdds(o.place)}</small></span>
                      {sel >= 0 && kind === 'forecast' && <span className="pick-n">{sel === 0 ? '1st' : '2nd'}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {phase === 'live' && !result && (
            <button className="btn-start big" disabled={!seedKnown} onClick={() => { initAudio(); setWatching(slot); }}>{seedKnown ? '📺 WATCH LIVE ▶' : 'TUNING IN…'}</button>
          )}
        </div>

        <aside className="lobby-side">
          <BarryBubble call={barryCall} />
          {phase === 'betting' && !result && (
            <div className="panel bet-slip">
              <h3>BET SLIP</h3>
              <div className="seg three">
                {(['win', 'place', 'forecast'] as BetKind[]).map((x) => (
                  <button key={x} className={kind === x ? 'on' : ''} onClick={() => setKind(x)}>{KIND_LABEL[x]}</button>
                ))}
              </div>
              <p className="fine">{KIND_HELP[kind]}</p>
              <div className="slip-picks">
                {picks.length ? picks.map((t) => <TrapChip key={t} trap={t} size="sm" />) : <span className="fine">Tap a dog on the card.</span>}
                {betOdds && <b className="gold">@ {formatOdds(betOdds)}</b>}
              </div>
              <div className="stakes">
                {CHANNEL.stakes.map((s) => (
                  <button key={s} className={`chip-btn ${stake === s ? 'on' : ''}`} disabled={s > k.credits} onClick={() => setStake(s)}>{s}</button>
                ))}
              </div>
              <button
                className="btn-start"
                disabled={!ready || stake > k.credits}
                onClick={() => {
                  const r = act<{ ok: boolean; message: string }>({ t: 'bet', slot, kind, picks, stake });
                  setMsg(r.message);
                  if (r.ok) setPicks([]);
                }}
              >
                {ready ? `BET ${stake} · RETURNS ${Math.round(stake * (betOdds ?? 0))}` : 'PLACE BET'}
              </button>
            </div>
          )}
          {msg && <p className="fine gold">{msg}</p>}
          <div className="panel">
            <h3>YOUR BETS</h3>
            {(k.bets ?? []).length === 0 && <p className="fine">No bets yet. Credits only: they're the game's play money.</p>}
            {(k.bets ?? []).slice(0, 8).map((b) => (
              <div key={b.id} className={`bet-line ${b.settled ? (b.settled.won ? 'won' : 'lost') : 'open'}`}>
                <span>{KIND_LABEL[b.kind]} {b.picks.map((t) => <TrapChip key={t} trap={t} size="sm" />)}</span>
                <span>{b.stake} @ {formatOdds(b.odds)}</span>
                <b>{b.settled ? (b.settled.won ? `+${b.settled.payout}` : 'lost') : b.slot === slot ? 'this race' : 'pending'}</b>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
