// Training mini-games. Each reports a 0..1 score; kennel.applyTraining turns
// it into an S–D grade and stat gains. Touch and keyboard both work.

import { useEffect, useRef, useState } from 'react';
import type { ExerciseId } from '../game/kennel';
import { playBeep, playDenied, playEncourage, playSettle } from '../audio/sfx';

type Finish = (score: number, detail: string) => void;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function useRaf(cb: (dt: number, t: number) => void, active: boolean) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = performance.now();
    const t0 = last;
    const loop = (now: number) => {
      ref.current(Math.min(0.05, (now - last) / 1000), (now - t0) / 1000);
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

function useKeys(down: (k: string) => void, up?: (k: string) => void) {
  const d = useRef(down), u = useRef(up);
  d.current = down;
  u.current = up;
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) e.preventDefault();
      d.current(e.key);
    };
    const ku = (e: KeyboardEvent) => u.current?.(e.key);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);
}

const isTap = (k: string) => k === ' ' || k === 'Enter';

// ---------------------------------------------------------------- 1. traps

function TrapGame({ onFinish }: { onFinish: Finish }) {
  const ROUNDS = 5;
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<'steady' | 'go' | 'shown'>('steady');
  const [msg, setMsg] = useState('STEADY…');
  const times = useRef<number[]>([]);
  const goAt = useRef(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const next = (rt: number, text: string) => {
    times.current.push(rt);
    setMsg(text);
    setPhase('shown');
    timers.current.push(window.setTimeout(() => {
      if (times.current.length >= ROUNDS) {
        const avg = times.current.reduce((a, b) => a + b, 0) / ROUNDS;
        onFinish(clamp((0.62 - avg) / (0.62 - 0.2), 0, 1), `Average reaction ${(avg * 1000).toFixed(0)} ms`);
      } else setRound((r) => r + 1);
    }, 750));
  };
  useEffect(() => {
    setPhase('steady');
    setMsg('STEADY…');
    const delay = 900 + Math.random() * 1800;
    timers.current.push(window.setTimeout(() => {
      goAt.current = performance.now();
      setPhase('go');
      setMsg('GO!');
      playBeep(true);
      timers.current.push(window.setTimeout(() => {
        if (times.current.length === round) next(0.8, 'TOO SLOW');
      }, 1200));
    }, delay));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  const press = () => {
    if (phase === 'steady') {
      timers.current.forEach(clearTimeout);
      playDenied();
      next(0.62, 'FALSE START!');
    } else if (phase === 'go') {
      const rt = (performance.now() - goAt.current) / 1000;
      next(rt, `${(rt * 1000).toFixed(0)} ms`);
    }
  };
  useKeys((k) => isTap(k) && press());
  return (
    <div className="mg mg-trap" onPointerDown={press}>
      <div className="mg-round">BREAK {Math.min(round + 1, ROUNDS)}/{ROUNDS}</div>
      <div className={`trapbox ${phase === 'go' || phase === 'shown' ? 'open' : ''}`}>
        <div className="trapdoor" />
        <span className="trapdog">🐕</span>
      </div>
      <div className={`mg-msg ${phase === 'go' ? 'go' : ''}`}>{msg}</div>
      <p className="mg-hint">Tap (or Space) the instant the trap flies open.</p>
    </div>
  );
}

// ---------------------------------------------------------------- 2. sprint

function SprintGame({ onFinish }: { onFinish: Finish }) {
  const beats = useRef<number[]>([]);
  if (!beats.current.length) {
    let t = 1.0;
    for (let i = 0; i < 18; i++) {
      beats.current.push(t);
      t += 0.62 - (0.22 * i) / 17;
    }
  }
  const judged = useRef<number[]>(beats.current.map(() => -1));
  const penalty = useRef(0);
  const [t, setT] = useState(0);
  const [fb, setFb] = useState<{ text: string; at: number }>({ text: '', at: 0 });
  const done = useRef(false);
  useRaf((_, time) => {
    setT(time);
    beats.current.forEach((b, i) => {
      if (judged.current[i] < 0 && time > b + 0.22) {
        judged.current[i] = 0;
        setFb({ text: 'MISS', at: time });
      }
    });
    if (!done.current && time > beats.current[beats.current.length - 1] + 0.6) {
      done.current = true;
      const sum = judged.current.reduce((a, b) => a + Math.max(0, b), 0);
      const score = clamp(sum / beats.current.length - penalty.current * 0.04, 0, 1);
      const perfect = judged.current.filter((j) => j === 1).length;
      onFinish(score, `${perfect} perfect strides of ${beats.current.length}`);
    }
  }, true);
  const press = () => {
    let best = -1, bestErr = 9;
    beats.current.forEach((b, i) => {
      if (judged.current[i] >= 0) return;
      const e = Math.abs(t - b);
      if (e < bestErr) {
        bestErr = e;
        best = i;
      }
    });
    if (best < 0 || bestErr > 0.22) {
      penalty.current++;
      setFb({ text: 'OFF BEAT', at: t });
      return;
    }
    const v = bestErr < 0.06 ? 1 : bestErr < 0.12 ? 0.6 : 0.25;
    judged.current[best] = v;
    setFb({ text: v === 1 ? 'PERFECT' : v === 0.6 ? 'GOOD' : 'LATE', at: t });
    if (v === 1) playEncourage();
  };
  useKeys((k) => isTap(k) && press());
  return (
    <div className="mg mg-sprint" onPointerDown={press}>
      <div className="beat-stage">
        <div className="beat-target" />
        {beats.current.map((b, i) => {
          const d = b - t;
          if (judged.current[i] >= 0 || d > 1.1 || d < -0.25) return null;
          return <div key={i} className="beat-ring" style={{ transform: `translate(-50%,-50%) scale(${1 + Math.max(0, d) * 2.4})`, opacity: d < 0 ? 0.4 : 1 }} />;
        })}
        <span className="beat-dog">🐕</span>
      </div>
      <div className="mg-msg" key={fb.at}>{fb.text}</div>
      <p className="mg-hint">Tap as each ring lands on the circle. The tempo builds.</p>
    </div>
  );
}

// ---------------------------------------------------------------- 3. corner

function CornerGame({ onFinish }: { onFinish: Finish }) {
  const BENDS = 6;
  const [bend, setBend] = useState(0);
  const [pos, setPos] = useState(0);
  const [hold, setHold] = useState<{ score: number; text: string } | null>(null);
  const phase = useRef(Math.random() * 6);
  const scores = useRef<number[]>([]);
  const zone = 0.24 - (bend / (BENDS - 1)) * 0.13;
  useRaf((dt) => {
    if (hold) return;
    phase.current += dt * (2.3 + bend * 0.38);
    setPos(Math.sin(phase.current));
  }, true);
  const press = () => {
    if (hold || bend >= BENDS) return;
    const a = Math.abs(pos);
    const s = a <= zone ? 1 - 0.3 * (a / zone) : clamp(0.5 - (a - zone) * 1.6, 0, 0.5);
    scores.current.push(s);
    setHold({ score: s, text: s > 0.9 ? 'APEX!' : s > 0.6 ? 'CLEAN' : s > 0.3 ? 'WIDE' : 'RAN OFF' });
    if (s > 0.9) playEncourage();
    setTimeout(() => {
      if (scores.current.length >= BENDS) {
        const avg = scores.current.reduce((x, y) => x + y, 0) / BENDS;
        onFinish(avg, `${scores.current.filter((x) => x > 0.9).length} perfect apexes of ${BENDS}`);
      } else {
        setBend((b) => b + 1);
        setHold(null);
      }
    }, 650);
  };
  useKeys((k) => isTap(k) && press());
  const ang = pos * 70;
  return (
    <div className="mg mg-corner" onPointerDown={press}>
      <div className="mg-round">BEND {Math.min(bend + 1, BENDS)}/{BENDS}</div>
      <svg viewBox="-110 -110 220 130" className="arc">
        <path d="M -94 -34 A 100 100 0 0 1 94 -34" className="arc-track" />
        <path d={`M ${-100 * Math.sin((zone * 70 * Math.PI) / 180)} ${-100 * Math.cos((zone * 70 * Math.PI) / 180)} A 100 100 0 0 1 ${100 * Math.sin((zone * 70 * Math.PI) / 180)} ${-100 * Math.cos((zone * 70 * Math.PI) / 180)}`} className="arc-zone" />
        <line x1="0" y1="0" x2={100 * Math.sin((ang * Math.PI) / 180)} y2={-100 * Math.cos((ang * Math.PI) / 180)} className="arc-needle" />
        <circle r="8" className="arc-hub" />
      </svg>
      <div className="mg-msg">{hold?.text ?? ''}</div>
      <p className="mg-hint">Stop the needle in the green apex. The bends get tighter.</p>
    </div>
  );
}

// ---------------------------------------------------------------- 4. endurance

function EnduranceGame({ onFinish }: { onFinish: Finish }) {
  const DUR = 15;
  const [pace, setPace] = useState(0.3);
  const [time, setTime] = useState(0);
  const holding = useRef(false);
  const inBand = useRef(0);
  const done = useRef(false);
  const center = (t: number) => 0.55 + 0.17 * Math.sin(t * 0.7) + 0.06 * Math.sin(t * 1.9);
  const HALF = 0.09;
  useRaf((dt, t) => {
    if (done.current) return;
    setTime(t);
    setPace((p) => {
      const np = clamp(p + (holding.current ? 0.55 : -0.45) * dt, 0, 1);
      if (Math.abs(np - center(t)) <= HALF) inBand.current += dt;
      return np;
    });
    if (t >= DUR) {
      done.current = true;
      onFinish(clamp((inBand.current / DUR) * 1.12, 0, 1), `${Math.round((100 * inBand.current) / DUR)}% of the run at target pace`);
    }
  }, true);
  useKeys((k) => { if (isTap(k)) holding.current = true; }, (k) => { if (isTap(k)) holding.current = false; });
  const c = center(time);
  const ok = Math.abs(pace - c) <= HALF;
  return (
    <div className="mg mg-endurance" onPointerDown={() => (holding.current = true)} onPointerUp={() => (holding.current = false)} onPointerLeave={() => (holding.current = false)}>
      <div className="mg-round">{Math.max(0, DUR - time).toFixed(1)}s</div>
      <div className="pace-meter">
        <div className="pace-band" style={{ bottom: `${(c - HALF) * 100}%`, height: `${HALF * 200}%` }} />
        <div className={`pace-marker ${ok ? 'ok' : ''}`} style={{ bottom: `${pace * 100}%` }}>🐕</div>
      </div>
      <div className="mg-msg">{ok ? 'GOOD PACE' : pace > c ? 'TOO FAST' : 'TOO SLOW'}</div>
      <p className="mg-hint">Hold to push, release to ease off. Keep the dog in the green band.</p>
    </div>
  );
}

// ---------------------------------------------------------------- 5. recall

const PADS = [
  { key: 'ArrowUp', label: '↑', color: '#e5262b' },
  { key: 'ArrowLeft', label: '←', color: '#1f5fd6' },
  { key: 'ArrowRight', label: '→', color: '#1f9a4a' },
  { key: 'ArrowDown', label: '↓', color: '#f6d21c' },
];

function RecallGame({ onFinish }: { onFinish: Finish }) {
  const LENGTHS = [3, 4, 5, 6];
  const [round, setRound] = useState(0);
  const [seq, setSeq] = useState<number[]>([]);
  const [lit, setLit] = useState<number | null>(null);
  const [phase, setPhase] = useState<'show' | 'input' | 'end'>('show');
  const [msg, setMsg] = useState('WATCH…');
  const step = useRef(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    const s = Array.from({ length: LENGTHS[round] }, () => Math.floor(Math.random() * 4));
    setSeq(s);
    setPhase('show');
    setMsg('WATCH…');
    step.current = 0;
    s.forEach((p, i) => {
      timers.current.push(window.setTimeout(() => { setLit(p); playBeep(false); }, 500 + i * 560));
      timers.current.push(window.setTimeout(() => setLit(null), 500 + i * 560 + 380));
    });
    timers.current.push(window.setTimeout(() => { setPhase('input'); setMsg('YOUR TURN'); }, 500 + s.length * 560));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  const press = (p: number) => {
    if (phase !== 'input') return;
    setLit(p);
    timers.current.push(window.setTimeout(() => setLit(null), 160));
    if (seq[step.current] !== p) {
      setPhase('end');
      setMsg('WRONG CALL');
      playDenied();
      const score = (round + step.current / seq.length) / LENGTHS.length;
      timers.current.push(window.setTimeout(() => onFinish(score, `Recalled ${round} of ${LENGTHS.length} whistle sequences`), 800));
      return;
    }
    step.current++;
    if (step.current >= seq.length) {
      playSettle();
      if (round + 1 >= LENGTHS.length) {
        setPhase('end');
        setMsg('PERFECT RECALL!');
        timers.current.push(window.setTimeout(() => onFinish(1, 'Every whistle sequence recalled'), 800));
      } else {
        setPhase('end');
        setMsg('GOOD DOG!');
        timers.current.push(window.setTimeout(() => setRound((r) => r + 1), 700));
      }
    }
  };
  useKeys((k) => {
    const i = PADS.findIndex((p) => p.key === k);
    if (i >= 0) press(i);
  });
  return (
    <div className="mg mg-recall">
      <div className="mg-round">SEQUENCE {round + 1}/{LENGTHS.length}</div>
      <div className="pads">
        {PADS.map((p, i) => (
          <button key={p.key} className={`pad-cell p${i} ${lit === i ? 'lit' : ''}`} style={{ '--pc': p.color } as React.CSSProperties} onPointerDown={() => press(i)}>{p.label}</button>
        ))}
      </div>
      <div className="mg-msg">{msg}</div>
      <p className="mg-hint">Watch the whistle calls, then repeat them (tap or arrow keys).</p>
    </div>
  );
}

// ---------------------------------------------------------------- 6. swim

function SwimGame({ onFinish }: { onFinish: Finish }) {
  const DUR = 14;
  const strokes = useRef<{ t: number; side: 'L' | 'R' }[]>([]);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(0);
  const [splash, setSplash] = useState(0);
  const inBand = useRef(0);
  const done = useRef(false);
  const LO = 1.4, HI = 2.6;
  useRaf((dt, t) => {
    if (done.current) return;
    setTime(t);
    const recent = strokes.current.filter((s) => t - s.t < 2);
    const r = recent.length / 2;
    setRate(r);
    const active = strokes.current.length && t - strokes.current[strokes.current.length - 1].t < 1;
    if (t > 1.5 && active && r >= LO && r <= HI) inBand.current += dt;
    if (t >= DUR) {
      done.current = true;
      onFinish(clamp((inBand.current / (DUR - 1.5)) * 1.1 - splash * 0.03, 0, 1), `${Math.round((100 * inBand.current) / (DUR - 1.5))}% of the swim at a calm rhythm`);
    }
  }, true);
  const stroke = (side: 'L' | 'R') => {
    const last = strokes.current[strokes.current.length - 1];
    if (last && last.side === side) {
      setSplash((s) => s + 1);
      return;
    }
    strokes.current.push({ t: time, side });
  };
  useKeys((k) => {
    if (k === 'ArrowLeft' || k === 'a') stroke('L');
    if (k === 'ArrowRight' || k === 'd') stroke('R');
  });
  const state = rate > HI ? 'TOO FAST, EASY!' : rate < LO ? 'KEEP PADDLING' : 'NICE AND CALM';
  return (
    <div className="mg mg-swim">
      <div className="mg-round">{Math.max(0, DUR - time).toFixed(1)}s</div>
      <div className="pool"><span className="swimmer" style={{ transform: `translateX(${Math.sin(time * 2) * 30}px)` }}>🐕</span><div className="ripples" /></div>
      <div className="rate">
        <div className="rate-band" style={{ left: `${(LO / 4) * 100}%`, width: `${((HI - LO) / 4) * 100}%` }} />
        <div className="rate-marker" style={{ left: `${clamp(rate / 4, 0, 1) * 100}%` }} />
      </div>
      <div className="mg-msg">{state}</div>
      <div className="paddles">
        <button onPointerDown={() => stroke('L')}>◀ LEFT</button>
        <button onPointerDown={() => stroke('R')}>RIGHT ▶</button>
      </div>
      <p className="mg-hint">Alternate left and right at a calm, steady rhythm.</p>
    </div>
  );
}

const GAMES: Record<ExerciseId, (p: { onFinish: Finish }) => React.ReactElement> = {
  trap: TrapGame, sprint: SprintGame, corner: CornerGame, endurance: EnduranceGame, recall: RecallGame, swim: SwimGame,
};

/** Intro, 3-2-1, then the game. */
export function MiniGameHost({ exercise, title, onFinish, onCancel }: { exercise: ExerciseId; title: string; onFinish: Finish; onCancel: () => void }) {
  const [stage, setStage] = useState<'intro' | 'count' | 'play'>('intro');
  const [count, setCount] = useState(3);
  useEffect(() => {
    if (stage !== 'count') return;
    if (count === 0) {
      setStage('play');
      return;
    }
    playBeep(false);
    const t = setTimeout(() => setCount((c) => c - 1), 650);
    return () => clearTimeout(t);
  }, [stage, count]);
  useKeys((k) => {
    if (stage === 'intro' && isTap(k)) setStage('count');
    if (k === 'Escape') onCancel();
  });
  const Game = GAMES[exercise];
  return (
    <div className="mg-host">
      <div className="mg-title">{title}</div>
      {stage === 'intro' && (
        <div className="mg-intro">
          <button className="btn-start" onClick={() => setStage('count')}>START ▶</button>
          <button className="btn-ghost" onClick={onCancel}>BACK</button>
        </div>
      )}
      {stage === 'count' && <div className="mg-count" key={count}>{count}</div>}
      {stage === 'play' && <Game onFinish={onFinish} />}
    </div>
  );
}
