// An online race: every phone runs the same deterministic sim. One phone (the
// host) keeps the race clock; owners' button presses go to the host, which
// stamps each with the tick it takes effect (a few ticks ahead) and streams
// "confirmed up to tick N, plus these inputs" to everyone. Nobody simulates past
// the confirmed tick, so all phones see the identical race. If the host goes
// quiet, the next connected owner (by id) takes over the clock.
// The server later replays the confirmed inputs to write the official result.

import { COUNTDOWN_SECONDS, RaceSession } from '../game/RaceSession';
import type { GameData, RaceAction, RaceInput, RaceSetup } from '../sim/types';
import type { Member, Transport } from './transport';

export const INPUT_DELAY_TICKS = 6; // ~100 ms
const SEND_EVERY_MS = 50;
const FULL_EVERY_MS = 1000;
const HOST_TIMEOUT_MS = 2500;

export interface NetOptions {
  me: string; // owner id
  myTrap: number | null; // null for spectators
  hostOwner: string;
  seats: { ownerId: string; trap: number }[];
  transport: Transport;
  now?: () => number;
  /** Coming back to a race already running (reload, dropped connection): skip the countdown and
   *  don't trust the stored host, which may be this phone's old self; wait to hear the clock. */
  rejoin?: boolean;
}

interface TickMsg {
  epoch: number;
  host: string;
  upTo: number;
  from: number;
  inputs: RaceInput[];
}

export class NetRaceSession extends RaceSession {
  readonly confirmed: RaceInput[] = [];
  private byTick = new Map<number, RaceInput[]>();
  private upTo = 0;
  private host: string;
  private epoch = 0;
  private t0: number | null = null; // host: real time of tick 0
  private lastSent = 0;
  private sentIndex = 0;
  private lastFull = 0;
  private finalSent = false;
  private lastHeard: number;
  private listening = false;
  private readonly now: () => number;
  private readonly opts: NetOptions;
  onHostChange: ((host: string) => void) | null = null;

  constructor(setup: RaceSetup, data: GameData, opts: NetOptions) {
    super(setup, data);
    this.opts = opts;
    this.host = opts.rejoin ? '' : opts.hostOwner;
    if (opts.rejoin) {
      this.countdown = COUNTDOWN_SECONDS;
      this.phase = 'racing';
    }
    this.now = opts.now ?? (() => performance.now());
    this.lastHeard = this.now();
    const t = opts.transport;
    t.on('in', (p) => this.onInputRequest(p));
    t.on('t', (p) => this.onTick(p as unknown as TickMsg));
  }

  get isHost(): boolean {
    return this.host === this.opts.me;
  }
  get hostOwner(): string {
    return this.host;
  }
  get confirmedTick(): number {
    return this.isHost ? this.clockTick() : this.upTo;
  }

  private clockTick(): number {
    if (this.t0 === null) return 0;
    return Math.floor(((this.now() - this.t0) / 1000) * this.data().physics.tickRate);
  }
  private data(): GameData {
    return this.sim.data;
  }

  protected override tickLimit(): number | null {
    return this.isHost ? this.clockTick() : this.upTo;
  }

  protected override beforeStep(tick: number): void {
    for (const inp of this.byTick.get(tick) ?? []) this.sim.queueInput(inp.trap, inp.action);
  }

  override input(action: RaceAction): void {
    if (this.phase !== 'racing' || this.opts.myTrap === null) return;
    if (this.isHost) this.stamp(this.opts.myTrap, action);
    else this.opts.transport.send('in', { owner: this.opts.me, trap: this.opts.myTrap, action });
  }

  override advance(realDt: number): void {
    super.advance(realDt);
    if (this.phase === 'countdown') return;
    const now = this.now();
    // The host can't be "silent" before the off: start listening for it when the race goes.
    if (!this.listening) {
      this.listening = true;
      this.lastHeard = Math.max(this.lastHeard, now);
    }
    if (this.isHost) {
      if (this.t0 === null) this.t0 = now;
      if (!this.raceOver()) {
        if (now - this.lastSent >= SEND_EVERY_MS) this.publish(now);
      } else if (!this.finalSent) {
        // One last full message so every phone can reach the finish.
        this.finalSent = true;
        this.lastFull = -Infinity;
        this.publish(now);
      } else if (now - this.lastSent >= FULL_EVERY_MS) {
        // Keep the clock audible for late or slow phones until everyone's done.
        this.lastFull = -Infinity;
        this.publish(now);
      }
    } else if (!this.raceOver() && now - this.lastHeard > HOST_TIMEOUT_MS) {
      this.electHost(now);
    }
  }

  private raceOver(): boolean {
    return this.sim.isComplete();
  }

  // ---------------------------------------------------------------- host side

  private stamp(trap: number, action: RaceAction): void {
    const last = this.confirmed[this.confirmed.length - 1];
    const tick = Math.max(this.clockTick() + INPUT_DELAY_TICKS, this.sim.tick + 1, last ? last.tick : 0);
    const inp: RaceInput = { tick, trap, action };
    this.confirmed.push(inp);
    const list = this.byTick.get(tick) ?? [];
    list.push(inp);
    this.byTick.set(tick, list);
  }

  private onInputRequest(p: Record<string, unknown>): void {
    if (!this.isHost || this.phase !== 'racing') return;
    const trap = Number(p.trap);
    const action = p.action as RaceAction;
    // Each owner may only press their own dog's buttons.
    const seat = this.opts.seats.find((s) => s.ownerId === p.owner);
    if (!seat || seat.trap !== trap || !['encourage', 'settle', 'burst'].includes(action)) return;
    this.stamp(trap, action);
  }

  private publish(now: number): void {
    const full = now - this.lastFull >= FULL_EVERY_MS;
    const from = full ? 0 : this.sentIndex;
    const msg: TickMsg = { epoch: this.epoch, host: this.opts.me, upTo: this.clockTick(), from, inputs: this.confirmed.slice(from) };
    this.opts.transport.send('t', msg as unknown as Record<string, unknown>);
    this.sentIndex = this.confirmed.length;
    this.lastSent = now;
    if (full) this.lastFull = now;
  }

  // -------------------------------------------------------------- client side

  private onTick(m: TickMsg): void {
    if (m.epoch < this.epoch) return; // an old host still talking
    if (m.epoch > this.epoch || m.host !== this.host) {
      this.epoch = m.epoch;
      if (this.host !== m.host) {
        this.host = m.host;
        this.onHostChange?.(m.host);
      }
    }
    if (this.isHost) return;
    this.lastHeard = this.now();
    if (m.from > this.confirmed.length) return; // gap: wait for the next full list
    for (let i = this.confirmed.length - m.from; i < m.inputs.length; i++) {
      const inp = m.inputs[i];
      if (!inp) continue;
      this.confirmed.push(inp);
      const list = this.byTick.get(inp.tick) ?? [];
      list.push(inp);
      this.byTick.set(inp.tick, list);
    }
    if (m.upTo > this.upTo) this.upTo = m.upTo;
  }

  /** The host went quiet: the first connected racer (by owner id) takes over the clock. */
  private electHost(now: number): void {
    const racers = this.opts.transport.members().filter((m: Member) => m.role === 'racer' && m.ownerId !== this.host).map((m) => m.ownerId).sort();
    if (racers[0] !== this.opts.me) {
      this.lastHeard = now; // give the new host time to start talking
      return;
    }
    this.host = this.opts.me;
    this.epoch++;
    // Carry on from the last tick everyone was confirmed to (no inputs can land before it).
    this.t0 = now - (Math.max(this.upTo, this.sim.tick) / this.data().physics.tickRate) * 1000;
    this.sentIndex = 0;
    this.lastFull = 0;
    this.onHostChange?.(this.host);
    this.publish(now);
  }
}
