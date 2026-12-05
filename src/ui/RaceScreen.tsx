import { AudioPanel } from './AudioPanel';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gameData from '../data';
import { RaceSession, ReplaySession, COUNTDOWN_SECONDS } from '../game/RaceSession';
import { CutsceneArt, loadingArt, racewayArt } from './Cutscene';
import { Announcer, type BarryContext, type Call } from '../game/announcer';
import { hush, prefetch, recordings, say, voiceOn } from '../audio/voice';
import type { ControlStatus } from '../sim/race';
import type { RaceAction, RaceInput, RaceResult, RaceSetup } from '../sim/types';
import { CAMERA_LABELS, type CameraMode } from '../render/RaceRenderer';
import { toWorld } from '../render/trackPath';
import * as sfx from '../audio/sfx';
import { RaceView } from './RaceView';
import { TrapChip, ordinal, marginLabel } from './format';

interface Props {
  setup: RaceSetup;
  playerTrap: number;
  simOnly: boolean;
  onFinished: (r: RaceResult) => void;
  onQuit: () => void;
  /** Online race: the session is driven by the room's clock (no pausing). */
  externalSession?: RaceSession;
  spectating?: boolean;
  onlineLabel?: string;
  /** Watch a finished race again from its recorded inputs (no controls, nothing is credited). */
  replayInputs?: RaceInput[];
  /** What Barry knows about your dog (first race, streak, veteran, lost last time). */
  barry?: BarryContext;
}

interface HudState {
  order: { trap: number; name: string; gap: number; finished: boolean }[];
  position: number;
  speedKmh: number;
  remaining: number;
  time: number;
  status: ControlStatus | null;
  phase: string;
  countdown: number;
}

const CAMERA_CYCLE: CameraMode[] = ['broadcast', 'side', 'elevated', 'trackside', 'player', 'leader'];

export function RaceScreen({ setup, playerTrap, simOnly, onFinished, onQuit, externalSession, spectating, onlineLabel, barry, replayInputs }: Props) {
  const [soundOpen, setSoundOpen] = useState(false);
  const online = !!externalSession;
  const session = useMemo(() => {
    if (externalSession) return externalSession;
    if (replayInputs) return new ReplaySession(setup, gameData, replayInputs);
    const s = new RaceSession(setup, gameData);
    // Dev hook: ?ff=seconds fast-forwards the race (for screenshots and tests).
    const ff = Number(new URLSearchParams(location.search).get('ff') ?? 0);
    if (ff > 0) {
      s.countdown = COUNTDOWN_SECONDS;
      s.phase = 'racing';
      for (let t = 0; t < ff; t += 0.05) s.advance(0.05);
    }
    return s;
  }, [setup, externalSession]);
  const [hud, setHud] = useState<HudState | null>(null);
  const [caption, setCaption] = useState<Call | null>(null);
  // Barry calls the race: one line at a time, voiced when the voice is on.
  const announcer = useMemo(() => new Announcer(setup, simOnly && !externalSession ? null : playerTrap, recordings(), barry), [setup, playerTrap, simOnly, externalSession]);
  useEffect(() => {
    // Warm up the openers so the first calls are instant.
    const r = recordings();
    if (r) prefetch([...r].filter((id) => /^(intro|traps|trapsOpen)-/.test(id)));
  }, [announcer]);
  const clock = useRef(0);
  const busyUntil = useRef(0);
  const speakingCall = useRef<Call | null>(null);
  const captionUntil = useRef(0);
  const homeDone = useRef(false);
  const signOffAt = useRef<number | null>(null);
  const [camera, setCamera] = useState<CameraMode>('broadcast');
  const [shot, setShot] = useState('');
  const [paused, setPaused] = useState(() => new URLSearchParams(location.search).get('hold') === '1');
  const freezeOnly = useMemo(() => new URLSearchParams(location.search).get('hold') === '1', []);
  const [menuOpen, setMenuOpen] = useState(false);
  // Dev hook: ?clean=1 hides the HUD for press screenshots.
  const cleanShot = useMemo(() => new URLSearchParams(location.search).get('clean') === '1', []);
  const [photo, setPhoto] = useState<'none' | 'rolling' | 'frozen'>('none');
  const [flash, setFlash] = useState<RaceAction | null>(null);
  const [loading, setLoading] = useState(true);
  const eventCursor = useRef(0);
  const hudTimer = useRef(0);
  const beeps = useRef(new Set<number>());
  const finishHandled = useRef(false);
  const finishTimer = useRef(0);
  const controllable = !simOnly && !replayInputs;

  const press = useCallback((action: RaceAction) => {
    if (!controllable || session.phase !== 'racing') return;
    const st = session.sim.controlStatus(playerTrap);
    const ok = st && (action === 'encourage' ? st.encourageCooldown === 0 : action === 'settle' ? st.settleCooldown === 0 : st.burstAvailable);
    session.input(action);
    if (ok) {
      setFlash(action);
      setTimeout(() => setFlash(null), 250);
      if (action === 'encourage') sfx.playEncourage();
      else if (action === 'settle') sfx.playSettle();
      else sfx.playBurst();
    } else sfx.playDenied();
    navigator.vibrate?.(ok ? 18 : 6);
  }, [controllable, session, playerTrap]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (['z', 'j', 'arrowleft'].includes(k)) press('encourage');
      else if (['x', 'k', 'arrowdown'].includes(k)) press('settle');
      else if (['c', 'l', ' ', 'arrowup'].includes(k)) { e.preventDefault(); press('burst'); }
      else if (k === 'v') setCamera((c) => CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(c) + 1) % CAMERA_CYCLE.length]);
      else if ((k === 'p' || k === 'escape') && !online) {
        setPaused((p) => !p);
        setMenuOpen((m) => !m);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [press]);

  useEffect(() => {
    sfx.startAmbience();
    return () => {
      sfx.stopAmbience();
      hush();
    };
  }, []);
  useEffect(() => {
    if (paused) hush();
  }, [paused]);

  const onTick = useCallback((s: RaceSession, dt: number) => {
    // Countdown beeps.
    if (s.phase === 'countdown') {
      const left = Math.ceil(COUNTDOWN_SECONDS - s.countdown);
      if (left <= 3 && left >= 1 && !beeps.current.has(left)) {
        beeps.current.add(left);
        sfx.playBeep(false);
      }
    }
    // Race events -> the announcer + sound.
    clock.current += dt;
    const now = clock.current;
    const evs = s.sim.events;
    while (eventCursor.current < evs.length) {
      const e = evs[eventCursor.current++];
      if (e.kind === 'trapsOpen') {
        sfx.playBeep(true);
        sfx.playTrapsOpen();
      }
      if (e.kind === 'homeStraight') homeDone.current = true;
      announcer.event(e, now);
      // The first two are home: the winner can be called (photo, close or easy).
      if (e.kind === 'finish' && e.value === 2) {
        const fin = s.sim.currentOrder();
        const w = fin[0], second = s.sim.runnerByTrap(e.trap)!;
        announcer.winnerDecided(w.trap, second.finishTime - w.finishTime, gameData.physics.photoFinishSeconds, gameData.physics.secondsPerLength, now);
        signOffAt.current = now + 7;
      }
    }
    {
      const order = s.sim.currentOrder();
      const lead = order[0];
      const gapLengths = order.length > 1 ? (lead.s - order[1].s) / Math.max(order[1].v, 1) / gameData.physics.secondsPerLength : 0;
      const back = lead.s > setup.distance * 0.38 && !homeDone.current;
      announcer.update(now, s.phase, COUNTDOWN_SECONDS - s.countdown, order, { backStraight: back, homeStraight: homeDone.current }, gapLengths);
    }
    if (signOffAt.current !== null && now >= signOffAt.current) {
      signOffAt.current = null;
      announcer.signOff(now);
    }
    // Something big is waiting: cut a routine line short.
    if (speakingCall.current && speakingCall.current.priority < 3 && announcer.urgent()) {
      hush();
      busyUntil.current = 0;
    }
    if (now >= busyUntil.current) {
      const call = announcer.next(now);
      if (call) {
        setCaption(call);
        speakingCall.current = call;
        const words = call.say.split(/\s+/).length;
        captionUntil.current = now + Math.max(2, words * 0.32 + 0.6);
        if (voiceOn()) {
          busyUntil.current = now + 30; // until the voice finishes
          void say(call.say, call.excite, call.clips).then(() => {
            busyUntil.current = Math.min(busyUntil.current, clock.current + 0.25);
            speakingCall.current = null;
          });
        } else {
          busyUntil.current = now + Math.max(1.6, words * 0.28);
          speakingCall.current = null;
        }
      } else if (now > captionUntil.current + 0.8) {
        setCaption((c) => (c ? null : c));
      }
    }
    // Finish flow: photo-finish replay when it is close, otherwise straight to results.
    if (s.phase === 'finished' && !finishHandled.current && s.result) {
      finishHandled.current = true;
      const res = s.result;
      const mine = res.order.find((o) => o.trap === playerTrap)!;
      sfx.playFanfare(mine.position === 1);
      if (res.photoFinish) {
        const tw = res.order[0].time;
        s.startReplay(tw - 1.4, tw + 0.5, 0.18, tw);
        setPhoto('rolling');
        finishTimer.current = 0;
      } else {
        finishTimer.current = 2.8;
      }
    }
    if (finishHandled.current) {
      if (s.phase === 'replay' && s.replayFreezeAt !== null && s.replayTime >= s.replayFreezeAt) {
        setPhoto((p) => {
          if (p !== 'frozen') sfx.playShutter();
          return 'frozen';
        });
        finishTimer.current += dt;
        if (finishTimer.current > 2.6 && s.result) onFinished(s.result);
      } else if (s.phase === 'finished') {
        finishTimer.current -= dt;
        if (finishTimer.current <= 0 && s.result) onFinished(s.result);
      }
    }
    // HUD at ~15 Hz.
    hudTimer.current += dt;
    if (hudTimer.current < 1 / 15) return;
    hudTimer.current = 0;
    const order = s.sim.currentOrder();
    const lead = order[0];
    const me = s.sim.runnerByTrap(playerTrap)!;
    const leadPulse = (lead.v || 1);
    setHud({
      order: order.map((r) => ({
        trap: r.trap,
        name: r.dog.name,
        gap: r.finished && lead.finished ? r.finishTime - lead.finishTime : (lead.s - r.s) / leadPulse,
        finished: r.finished,
      })),
      position: me.position,
      speedKmh: me.v * 3.6,
      remaining: Math.max(0, setup.distance - me.s),
      time: Math.max(0, s.sim.time),
      status: s.sim.controlStatus(playerTrap),
      phase: s.phase,
      countdown: COUNTDOWN_SECONDS - s.countdown,
    });
    const remainingLead = setup.distance - lead.s;
    sfx.updateAmbience(s.phase === 'racing' ? Math.min(1, 0.35 + Math.max(0, 1 - remainingLead / 140) * 0.65) : 0.15, s.phase === 'racing' ? lead.v + 2 : 0);
  }, [setup, playerTrap, onFinished]);

  const status = hud?.status;
  const forceShot = photo !== 'none' ? 'photo' : null;
  const g = session.sim.track;

  return (
    <div className={`screen race-screen ${photo === 'frozen' ? 'photo-frozen' : ''} ${session.slowMo ? 'slowmo' : ''} ${cleanShot ? 'clean' : ''}`}>
      <div className="stage">
        <RaceView
          session={session}
          fieldKey={String(setup.seed) + setup.entries.map((e) => e.dog.id).join()}
          camera={camera}
          forceShot={forceShot}
          paused={paused}
          onTick={onTick}
          onReady={() => setLoading(false)}
          onShot={setShot}
        />
      </div>
      {loading && (
        <div className="loading cs-loading">
          <CutsceneArt id={loadingArt(setup.seed, online)} src={online ? null : racewayArt(setup.trackId, setup.seed)} drift="left" />
          <div className="cutscene-shade" />
          <div className="cs-loading-text"><div className="kicker">{online ? `ONLINE RACE · ${trackName(setup.trackId)}` : `${trackName(setup.trackId)} · ${setup.distance}M`}</div><b>{online ? 'THE OWNERS ARE IN THE STANDS…' : 'THE DOGS ARE GOING INTO THE TRAPS…'}</b></div>
        </div>
      )}
      {onlineLabel && <div className="online-tag">{onlineLabel}</div>}

      {hud && (
        <>
          <div className="hud-top">
            <div className="hud-me">
              <div className="pos-big">{ordinal(hud.position)}</div>
              <div className="me-info">
                <div className="me-name"><TrapChip trap={playerTrap} size="sm" /> {setup.entries[playerTrap - 1].dog.name}</div>
                <div className="me-stats">
                  <span>{hud.speedKmh.toFixed(0)}<small>KM/H</small></span>
                  <span>{hud.remaining.toFixed(0)}<small>M TO GO</small></span>
                  <span>{hud.time.toFixed(2)}<small>SEC</small></span>
                </div>
              </div>
            </div>
            <Minimap order={hud.order} session={session} playerTrap={playerTrap} g={g} />
          </div>

          <ol className="leaderboard">
            {hud.order.map((r, i) => (
              <li key={r.trap} className={r.trap === playerTrap ? 'me' : ''}>
                <span className="lb-pos">{i + 1}</span>
                <TrapChip trap={r.trap} size="sm" />
                <span className="lb-name">{r.name}</span>
                <span className="lb-gap">{i === 0 ? '' : r.finished && hud.order[0].finished ? marginLabel(r.gap / gameData.physics.secondsPerLength) : `+${r.gap.toFixed(2)}`}</span>
              </li>
            ))}
          </ol>

          <div className="captions" aria-live="polite">
            {caption && (
              <div key={caption.id} className={`caption ${caption.tone}`}>
                <span className="caller" aria-hidden>🎙</span>
                {caption.segments.map((seg, i) => (typeof seg === 'string' ? <span key={i}>{seg}</span> : <TrapChip key={i} trap={seg.trap} size="sm" />))}
              </div>
            )}
          </div>

          {hud.phase === 'countdown' && hud.countdown > 0 && (
            <div className="countdown" key={Math.ceil(hud.countdown)}>
              {hud.countdown > 3 ? 'READY' : Math.ceil(hud.countdown)}
            </div>
          )}
          {session.slowMo && photo === 'none' && <div className="slowmo-tag">SLOW MOTION</div>}
          {photo !== 'none' && <div className={`photo-banner ${photo}`}>PHOTO FINISH</div>}
          {photo === 'frozen' && <div className="photo-line" />}

          <div className="hud-bottom">
            <div className="stamina">
              <span>STAMINA</span>
              <div className="stamina-bar"><i style={{ width: `${(status?.energy ?? 1) * 100}%` }} className={(status?.energy ?? 1) < 0.2 ? 'low' : ''} /></div>
            </div>
            {controllable ? (
              <div className="pad">
                <PadButton label="ENCOURAGE" keyHint="Z" color="red" cooldown={status?.encourageCooldown ?? 0} active={!!status?.encourageActive} rhythm={!!status?.inRhythm} sub={status?.inRhythm ? 'IN RHYTHM' : undefined} flash={flash === 'encourage'} onPress={() => press('encourage')} />
                <PadButton label="SETTLE" keyHint="X" color="blue" cooldown={status?.settleCooldown ?? 0} active={!!status?.settleActive} flash={flash === 'settle'} onPress={() => press('settle')} />
                <PadButton
                  label={status?.burst === 'used' ? 'USED' : status?.burst === 'active' ? 'BURST!' : 'FINAL BURST'}
                  keyHint="C"
                  color="gold"
                  cooldown={status?.burst === 'locked' ? 1 : 0}
                  disabled={status?.burst === 'used' || (status?.burst === 'ready' && !status.burstAvailable)}
                  ready={!!status?.burstAvailable}
                  active={status?.burst === 'active'}
                  sub={status?.burst === 'locked' ? `LAST ${gameData.controls.burst.windowMetres}M` : undefined}
                  flash={flash === 'burst'}
                  onPress={() => press('burst')}
                />
              </div>
            ) : (
              <div className="sim-only-tag">{spectating ? 'SPECTATING' : 'SIMULATION ONLY'}</div>
            )}
          </div>
        </>
      )}

      <div className="hud-corner">
        <button className="btn-ghost small" aria-label="Sound" onClick={() => setSoundOpen((o) => !o)}>{sfx.audioSettings().sound ? '🔊' : '🔇'}</button>
        <button className="btn-ghost small" onClick={() => setCamera((c) => CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(c) + 1) % CAMERA_CYCLE.length])}>
          🎥 {CAMERA_LABELS[camera]}{camera === 'broadcast' && shot ? ` · ${shot}` : ''}
        </button>
        {online ? (
          <button className="btn-ghost small" onClick={() => { if (confirm('Leave this race? Your dog runs on without you.')) onQuit(); }}>✕</button>
        ) : (
          <button className="btn-ghost small" onClick={() => { setPaused((p) => !p); setMenuOpen((m) => !m); }}>{paused ? '▶' : '❚❚'}</button>
        )}
      </div>
      {soundOpen && (
        <div className="sound-pop" role="dialog" aria-label="Sound">
          <AudioPanel compact />
          <button className="btn-ghost small" onClick={() => setSoundOpen(false)}>DONE</button>
        </div>
      )}
      {paused && menuOpen && !freezeOnly && (
        <div className="pause">
          <h2>PAUSED</h2>
          <button className="btn-start" onClick={() => { setPaused(false); setMenuOpen(false); }}>RESUME</button>
          <button className="btn-ghost" onClick={onQuit}>QUIT TO RACE CARD</button>
        </div>
      )}
    </div>
  );
}

function PadButton(p: { label: string; keyHint: string; color: string; cooldown: number; active?: boolean; ready?: boolean; rhythm?: boolean; disabled?: boolean; sub?: string; flash?: boolean; onPress: () => void }) {
  return (
    <button
      className={`pad-btn ${p.color} ${p.active ? 'active' : ''} ${p.ready ? 'ready' : ''} ${p.rhythm ? 'rhythm' : ''} ${p.cooldown > 0 || p.disabled ? 'cooling' : ''} ${p.flash ? 'flash' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault();
        p.onPress();
      }}
      aria-label={p.label}
    >
      <span className="pad-fill" style={{ transform: `scaleY(${1 - p.cooldown})` }} />
      <span className="pad-label">{p.label}</span>
      {p.sub && <span className="pad-sub">{p.sub}</span>}
      <kbd>{p.keyHint}</kbd>
    </button>
  );
}

function Minimap({ order, session, playerTrap, g }: { order: HudState['order']; session: RaceSession; playerTrap: number; g: RaceSession['sim']['track'] }) {
  const pts = useMemo(() => {
    const out: string[] = [];
    for (let s = 0; s <= g.lap; s += 6) {
      const p = toWorld(g, s, 0);
      out.push(`${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    }
    return out.join(' ');
  }, [g]);
  const fin = toWorld(g, g.finishS, 0);
  const finO = toWorld(g, g.finishS, g.width + 2);
  const w = g.straight + 2 * (g.radius + g.width) + 8;
  const h = 2 * (g.radius + g.width) + 8;
  return (
    <svg className="minimap" viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden>
      <polyline points={pts} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={g.width * 0.9} strokeLinejoin="round" />
      <polyline points={pts} fill="none" stroke="#c98f5a" strokeWidth={g.width * 0.6} />
      <line x1={fin.x} y1={fin.z} x2={finO.x} y2={finO.z} stroke="#fff" strokeWidth={2} />
      {[...order].reverse().map((o) => {
        const r = session.sim.runnerByTrap(o.trap)!;
        const p = toWorld(g, session.sim.startS + r.s, r.d * 0.8);
        const j = gameData.jackets[o.trap - 1];
        const me = o.trap === playerTrap;
        return <circle key={o.trap} cx={p.x} cy={p.z} r={me ? 7 : 5} fill={j.color} stroke={me ? '#ffcc22' : '#000'} strokeWidth={me ? 3 : 1.2} />;
      })}
    </svg>
  );
}

function trackName(id: string | undefined): string {
  return ((gameData.tracks[id ?? 'palmValley'] as { name?: string } | undefined)?.name ?? 'Giza Royal Raceway').toUpperCase();
}
