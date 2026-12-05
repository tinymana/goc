// Glue between the fixed-step simulation and the variable-rate renderer.
// Owns race flow (countdown -> race -> finish -> replays), records a full
// snapshot history for replays and the photo finish, and applies time scaling
// for slow motion without touching the sim.

import { RaceSim } from '../sim/race';
import type { GameData, RaceAction, RaceInput, RaceResult, RaceSetup } from '../sim/types';
import { SNAP_STRIDE } from '../render/RaceRenderer';

export type SessionPhase = 'countdown' | 'racing' | 'finished' | 'replay';

export const COUNTDOWN_SECONDS = 3.6;

export class RaceSession {
  readonly sim: RaceSim;
  readonly setup: RaceSetup;
  readonly playerTrap: number | null;
  phase: SessionPhase = 'countdown';
  countdown = 0;
  protected acc = 0;
  protected history: Float32Array[] = [];
  private interp: Float32Array;
  timeScale = 1;
  result: RaceResult | null = null;
  /** Replay cursor in race seconds. */
  replayTime = 0;
  replaySpeed = 1;
  replayEnd = 0;
  replayFreezeAt: number | null = null;
  private finishedAtReal = 0;
  private slowMoArmed = true;
  slowMo = false;

  constructor(setup: RaceSetup, data: GameData) {
    this.setup = setup;
    this.sim = new RaceSim(setup, data);
    this.playerTrap = setup.entries.find((e) => e.controller === 'player')?.trap ?? null;
    this.interp = new Float32Array(this.sim.runners.length * SNAP_STRIDE);
    this.history.push(this.capture());
  }

  protected capture(): Float32Array {
    const out = new Float32Array(this.sim.runners.length * SNAP_STRIDE);
    this.sim.runners.forEach((r, i) => {
      const o = i * SNAP_STRIDE;
      out[o] = r.s;
      out[o + 1] = r.d;
      out[o + 2] = r.v;
      out[o + 3] = r.stride;
      out[o + 4] = r.finished ? 1 : 0;
    });
    return out;
  }

  /** Highest tick the sim may reach now (null = no limit; online races override). */
  protected tickLimit(): number | null {
    return null;
  }
  /** Called just before each tick is simulated (online races apply confirmed inputs here). */
  protected beforeStep(_tick: number): void {}

  input(action: RaceAction): void {
    if (this.phase !== 'racing' || !this.playerTrap) return;
    this.sim.queueInput(this.playerTrap, action);
  }

  get simDt(): number {
    return this.sim.dt;
  }

  /** Race clock in seconds, including the in-between-ticks fraction (negative during countdown). */
  get raceTime(): number {
    if (this.phase === 'countdown') return this.countdown - COUNTDOWN_SECONDS;
    if (this.phase === 'replay') return this.replayTime;
    return this.sim.time + this.acc;
  }

  get trapsOpen(): number {
    const t = this.raceTime;
    return t < 0 ? 0 : Math.min(1, t / 0.25);
  }

  advance(realDt: number): void {
    const dt = Math.min(realDt, 0.1);
    if (this.phase === 'countdown') {
      this.countdown += dt;
      if (this.countdown >= COUNTDOWN_SECONDS) {
        this.phase = 'racing';
        this.acc = (this.countdown - COUNTDOWN_SECONDS) * 0;
      }
      return;
    }
    if (this.phase === 'racing' || this.phase === 'finished') {
      this.updateSlowMo();
      this.acc += dt * this.timeScale;
      const step = this.sim.dt;
      // Online races (NetRaceSession): never run past the tick the race's clock has confirmed,
      // and catch up quickly when behind.
      const limit = this.tickLimit();
      if (limit !== null && limit - this.sim.tick > 18) this.acc += step * Math.min(6, (limit - this.sim.tick - 18) / 6);
      while (this.acc >= step && !this.sim.isComplete() && (limit === null || this.sim.tick < limit)) {
        this.beforeStep(this.sim.tick);
        this.sim.step();
        this.history.push(this.capture());
        this.acc -= step;
      }
      if (limit !== null && this.sim.tick >= limit) this.acc = Math.min(this.acc, step);
      if (this.sim.isComplete()) this.acc = Math.min(this.acc, step);
      if (this.phase === 'racing' && this.sim.allFinished()) {
        this.phase = 'finished';
        this.finishedAtReal = 0;
      }
      if (this.phase === 'finished') {
        this.finishedAtReal += dt;
        if (!this.result && this.sim.isComplete()) this.result = this.sim.result();
      }
      return;
    }
    if (this.phase === 'replay') {
      if (this.replayFreezeAt !== null && this.replayTime >= this.replayFreezeAt) {
        this.replayTime = this.replayFreezeAt;
        return;
      }
      this.replayTime = Math.min(this.replayEnd, this.replayTime + dt * this.replaySpeed);
    }
  }

  /** Slow the clock when the leaders hit the last few metres locked together. */
  private updateSlowMo(): void {
    if (this.phase !== 'racing') {
      this.timeScale = 1;
      this.slowMo = false;
      return;
    }
    const order = this.sim.currentOrder();
    const a = order[0], b = order[1];
    const remaining = this.setup.distance - a.s;
    if (this.slowMoArmed && !a.finished && remaining < 7 && remaining > 0 && a.s - b.s < 1.8) {
      this.slowMo = true;
      this.timeScale = 0.3;
    } else if (this.slowMo && (a.finished && b.finished)) {
      this.slowMo = false;
      this.slowMoArmed = false;
      this.timeScale = 1;
    }
  }

  get realSecondsSinceFinish(): number {
    return this.phase === 'finished' ? this.finishedAtReal : 0;
  }

  /** Interpolated snapshot for the current clock. */
  frame(): Float32Array {
    const t = this.phase === 'replay' ? this.replayTime : this.sim.time - this.sim.dt + this.acc;
    return this.snapshotAt(t);
  }

  snapshotAt(t: number): Float32Array {
    const h = this.history;
    const f = Math.max(0, t / this.sim.dt);
    const i = Math.min(h.length - 1, Math.floor(f));
    const j = Math.min(h.length - 1, i + 1);
    const a = f - i;
    const A = h[i], Bv = h[j];
    for (let k = 0; k < A.length; k++) this.interp[k] = A[k] + (Bv[k] - A[k]) * a;
    // finished flags are not interpolated
    for (let k = 4; k < A.length; k += SNAP_STRIDE) this.interp[k] = Bv[k];
    return this.interp;
  }

  get historySeconds(): number {
    return (this.history.length - 1) * this.sim.dt;
  }

  startReplay(from: number, to: number, speed: number, freezeAt: number | null = null): void {
    this.phase = 'replay';
    this.replayTime = Math.max(0, from);
    this.replayEnd = Math.min(to, this.historySeconds);
    this.replaySpeed = speed;
    this.replayFreezeAt = freezeAt;
  }

  stopReplay(): void {
    this.phase = 'finished';
    this.replayFreezeAt = null;
  }
}

/** Watch a finished race again: the same setup and the recorded owner inputs, re-simulated tick by
 *  tick (the sim is deterministic, so it plays out exactly as it did). Taps do nothing. */
export class ReplaySession extends RaceSession {
  private byTick = new Map<number, RaceInput[]>();
  constructor(setup: RaceSetup, data: GameData, inputs: RaceInput[]) {
    super(setup, data);
    for (const inp of inputs) this.byTick.set(inp.tick, [...(this.byTick.get(inp.tick) ?? []), inp]);
  }
  protected override beforeStep(tick: number): void {
    for (const inp of this.byTick.get(tick) ?? []) this.sim.queueInput(inp.trap, inp.action);
  }
  override input(): void {}
}

