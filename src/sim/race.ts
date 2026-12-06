// Deterministic greyhound race simulation.
//
// Fixed timestep (data.physics.tickRate). Given the same RaceSetup, GameData
// and input log, every run produces bit-identical results: only + - * / and
// Math.sqrt (correctly rounded per IEEE-754) are used in the step, all
// randomness comes from seeded streams, and every runner reads the
// previous-tick snapshot of the others so update order cannot bias a race.

import { Rng, hashSeed } from './rng';
import {
  buildTrack, distanceToBend, progressFactor, segmentAt, startPosition, wrap, type TrackGeometry,
} from './track';
import { overallRating } from './generate';
import type {
  GameData, Greyhound, PersonalityData, RaceAction, RaceEntry, RaceEvent, RaceEventKind, RaceInput,
  RaceResult, RaceSetup, RunnerResult, StyleData,
} from './types';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export type BurstState = 'locked' | 'ready' | 'active' | 'used';

/** Per-dog constants derived once from attributes at race start. */
interface RunnerConstants {
  vmax: number;
  accelK: number;
  accelMax: number;
  grip: number;
  lateral: number;
  capacity: number;
  intel: number; // 0..1
  cornering: number; // 0..1
  bond: number;
  conf: number;
  decisionInterval: number;
  trapD: number;
}

export interface RunnerState {
  index: number;
  trap: number;
  dog: Greyhound;
  entry: RaceEntry;
  style: StyleData;
  personality: PersonalityData;
  k: RunnerConstants;
  rng: Rng;
  // kinematics
  s: number; // metres of race progress, measured along the rail
  d: number; // metres out from the rail
  v: number;
  vd: number;
  vTarget: number;
  effort: number;
  energy: number;
  // flow
  reaction: number;
  released: boolean;
  finished: boolean;
  finishTime: number;
  position: number;
  distanceRun: number;
  topSpeed: number;
  stride: number; // cumulative metres, drives the gallop cycle in the renderer
  form: number;
  // traffic
  targetD: number;
  nextDecisionTick: number;
  passingUntil: number;
  blocked: boolean;
  blockedTicks: number;
  lastCheckedTick: number;
  lastBumpTick: number;
  wideBends: number; // bitmask of bends already reported as run wide
  wideAccum: number;
  // controls
  encourageUntil: number;
  encourageReadyAt: number;
  encourageGain: number;
  encourageDrain: number;
  settleUntil: number;
  settleReadyAt: number;
  settleCap: number;
  settleDrain: number;
  heat: number;
  burst: BurstState;
  burstUntil: number;
  burstGain: number;
  aiBurstPoint: number;
  rating: number;
}

export interface ControlStatus {
  encourageActive: boolean;
  encourageCooldown: number; // 0 = ready, 1 = just used
  settleActive: boolean;
  settleCooldown: number;
  /** The dog is in its running style's rhythm window: ENCOURAGE works best now. */
  inRhythm: boolean;
  burst: BurstState;
  burstAvailable: boolean;
  energy: number; // 0..1
}

export class RaceSim {
  readonly setup: RaceSetup;
  readonly data: GameData;
  readonly track: TrackGeometry;
  readonly startS: number;
  /** Race distance at which the field reaches the first bend. */
  readonly firstBendAt: number;
  readonly dt: number;
  readonly runners: RunnerState[];
  tick = 0;
  events: RaceEvent[] = [];
  inputLog: RaceInput[] = [];
  leadChanges = 0;

  private pending: { trap: number; action: RaceAction }[] = [];
  /** CPU owner decisions: applied like player inputs but not logged (they are re-derived on replay). */
  private cpuPending: { trap: number; action: RaceAction }[] = [];
  private aiRng: Rng;
  private prevS: Float64Array;
  private prevD: Float64Array;
  private prevV: Float64Array;
  private prevFinished: Uint8Array;
  private prevReleased: Uint8Array;
  private bumps: Float64Array;
  private leaderTrap = 0;
  private lastLeaderTick = -1000;
  private firstBendDone = false;
  private homeStraightDone = false;
  private positionsAt70: number[] | null = null;
  private lateChargeDone = new Set<number>();
  private top3 = new Set<number>();
  private lastOvertakeTick: number[];
  private lastFinishTick = -1;
  private finalized = false;
  private surfaceSpeed: number;
  /** The weather's heat: multiplies the stamina every stride costs. */
  private heat = 1;

  constructor(setup: RaceSetup, data: GameData) {
    this.setup = setup;
    this.data = data;
    const trackData = data.tracks[setup.trackId];
    if (!trackData) throw new Error(`Unknown track ${setup.trackId}`);
    this.track = buildTrack(trackData);
    this.startS = startPosition(this.track, setup.distance);
    this.firstBendAt = distanceToBend(this.track, this.startS);
    this.dt = 1 / data.physics.tickRate;
    const seedRng = new Rng(setup.seed);
    this.aiRng = seedRng.fork('cpu-owners');
    const surface = data.surfaces[setup.surface] ?? data.surfaces.normal;
    this.surfaceSpeed = surface.speed;
    this.heat = (setup.weather && data.weather?.[setup.weather]?.heat) || 1;

    const P = data.physics;
    const C = data.controls;
    const sorted = [...setup.entries].sort((a, b) => a.trap - b.trap);
    this.runners = sorted.map((entry, index) => {
      const dog = entry.dog;
      const a = dog.attributes;
      const style = data.styles[dog.runningStyle];
      const personality = data.personalities[dog.personality];
      const rng = new Rng(hashSeed(setup.seed, `runner-${entry.trap}-${dog.id}`));
      const adapt = dog.hidden.trackAdaptability / 100;
      const gripSurface = 1 - (1 - surface.grip) * (1.2 - adapt * 0.6);
      const intel = a.raceIntelligence / 100;
      const k: RunnerConstants = {
        vmax: P.vmax.base + P.vmax.range * (a.topSpeed / 100),
        accelK: P.accelK.base + P.accelK.range * (a.acceleration / 100),
        accelMax: P.accelMax.base + P.accelMax.range * (a.acceleration / 100),
        grip: (P.grip.base + P.grip.range * (a.cornering / 100)) * gripSurface,
        lateral: P.lateralSpeed.base + P.lateralSpeed.range * (a.agility / 100),
        capacity: P.capacity.base + P.capacity.range * (a.stamina / 100),
        intel,
        cornering: a.cornering / 100,
        bond: C.bond.base + C.bond.range * (a.ownerBond / 100),
        conf: C.confidence.base + C.confidence.range * (a.confidence / 100),
        decisionInterval: Math.round(18 - 12 * intel),
        trapD: P.trapFirstOffset + (entry.trap - 1) * P.trapSpacing,
      };
      const consistency = a.consistency / 100;
      const form = 1 + (rng.next() - 0.5) * 2 * P.formRange * (1 - consistency * (P.formConsistencyDamp ?? 0.8));
      const jitter = rng.next() * P.reaction.jitter * personality.breakVariance * (1.2 - consistency * 0.5) * (1.2 - (a.focus / 100) * 0.4);
      const reaction = Math.max(0.02, P.reaction.base + P.reaction.range * (1 - a.trapReaction / 100) + jitter - style.reactionBonus);
      const aiBurstPoint = C.cpuOwner.burstPointMin + (C.cpuOwner.burstPointMax - C.cpuOwner.burstPointMin) * this.aiRng.next();
      return {
        index, trap: entry.trap, dog, entry, style, personality, k, rng,
        s: 0, d: k.trapD, v: 0, vd: 0, vTarget: 0, effort: 1, energy: k.capacity,
        reaction, released: false, finished: false, finishTime: 0, position: index + 1,
        distanceRun: 0, topSpeed: 0, stride: rng.next() * 3, form,
        targetD: k.trapD, nextDecisionTick: index % 6, passingUntil: -1, blocked: false, blockedTicks: 0,
        lastCheckedTick: -1000, lastBumpTick: -1000, wideBends: 0, wideAccum: 0,
        encourageUntil: -1, encourageReadyAt: 0, encourageGain: 0, encourageDrain: 1,
        settleUntil: -1, settleReadyAt: 0, settleCap: 1, settleDrain: 1, heat: 0,
        burst: 'locked', burstUntil: -1, burstGain: 0, aiBurstPoint,
        rating: overallRating(a),
      } satisfies RunnerState;
    });
    const n = this.runners.length;
    this.prevS = new Float64Array(n);
    this.prevD = new Float64Array(n);
    this.prevV = new Float64Array(n);
    this.prevFinished = new Uint8Array(n);
    this.prevReleased = new Uint8Array(n);
    this.bumps = new Float64Array(n);
    this.lastOvertakeTick = new Array(n).fill(-1000);
    this.emit('trapsOpen', 0);
  }

  get time(): number {
    return this.tick * this.dt;
  }

  runnerByTrap(trap: number): RunnerState | undefined {
    return this.runners.find((r) => r.trap === trap);
  }

  /** Queue an owner input; it takes effect at the start of the next step. */
  queueInput(trap: number, action: RaceAction): void {
    this.pending.push({ trap, action });
  }

  isComplete(): boolean {
    if (!this.runners.every((r) => r.finished)) return false;
    return this.tick >= this.lastFinishTick + Math.round(this.data.physics.finishBufferSeconds / this.dt);
  }

  allFinished(): boolean {
    return this.runners.every((r) => r.finished);
  }

  controlStatus(trap: number): ControlStatus | null {
    const r = this.runnerByTrap(trap);
    if (!r) return null;
    const C = this.data.controls;
    const T = this.tick;
    const encCd = Math.round(C.encourage.cooldown / this.dt);
    const setCd = Math.round(C.settle.cooldown / this.dt);
    return {
      encourageActive: T < r.encourageUntil,
      encourageCooldown: clamp((r.encourageReadyAt - T) / encCd, 0, 1),
      settleActive: T < r.settleUntil,
      settleCooldown: clamp((r.settleReadyAt - T) / setCd, 0, 1),
      inRhythm: this.inRhythm(r),
      burst: r.burst,
      burstAvailable: r.burst === 'ready' && r.energy / r.k.capacity >= C.burst.minEnergy,
      energy: clamp(r.energy / r.k.capacity, 0, 1),
    };
  }

  // ---------------------------------------------------------------- step

  step(): void {
    const T = this.tick;
    if (this.cpuPending.length) {
      const due = this.cpuPending;
      this.cpuPending = [];
      for (const p of due) this.applyInput(p.trap, p.action, T);
    }
    if (this.pending.length) {
      const due = this.pending;
      this.pending = [];
      for (const p of due) {
        this.inputLog.push({ tick: T, trap: p.trap, action: p.action });
        this.applyInput(p.trap, p.action, T);
      }
    }
    this.runCpuOwners(T);

    const n = this.runners.length;
    for (let i = 0; i < n; i++) {
      const r = this.runners[i];
      this.prevS[i] = r.s;
      this.prevD[i] = r.d;
      this.prevV[i] = r.v;
      this.prevFinished[i] = r.finished ? 1 : 0;
      this.prevReleased[i] = r.released ? 1 : 0;
      this.bumps[i] = 0;
    }
    for (let i = 0; i < n; i++) this.updateRunner(this.runners[i], T);
    for (let i = 0; i < n; i++) {
      if (this.bumps[i] > 0) this.runners[i].v = Math.max(0, this.runners[i].v - this.bumps[i]);
    }
    this.updateOrder(T);
    this.tick = T + 1;
  }

  // ------------------------------------------------------------- runner

  private updateRunner(r: RunnerState, T: number): void {
    const P = this.data.physics;
    const C = this.data.controls;
    const g = this.track;
    const dt = this.dt;
    const i = r.index;
    const dist = this.setup.distance;

    r.heat = Math.max(0, r.heat - C.encourage.heatDecayPerSecond * dt);

    if (!r.released) {
      if (T * dt + 1e-9 >= r.reaction) r.released = true;
      else return;
    }

    const trackS = wrap(g, this.startS + r.s);

    if (r.finished) {
      // Pull up after the line: ease down to a trot and keep off the rail.
      r.v += (5 - r.v) * P.postFinishDecel * dt;
      const pf = progressFactor(g, trackS, r.d);
      r.s += r.v * dt * pf;
      r.stride += r.v * dt;
      r.d += (Math.min(g.width - 1, r.d + 0.5) - r.d) * 0.5 * dt;
      return;
    }

    const frac = r.s / dist;
    const remaining = dist - r.s;
    const energyFrac = r.energy / r.k.capacity;
    const pers = r.personality;
    const hidden = r.dog.hidden;

    // ---- burst window
    if (r.burst === 'locked' && remaining <= C.burst.windowMetres) r.burst = 'ready';

    // ---- effort: running style profile + instincts
    let effort = profileAt(r.style.effort, frac);
    const remainingFrac = remaining / dist;
    if (energyFrac < remainingFrac) {
      // Smart dogs ease off when they are spending faster than the race allows.
      effort -= (remainingFrac - energyFrac) * 0.12 * r.k.intel;
    }
    if (frac > P.kick.from) {
      // Reserve kick: energy still in hand late in the race turns into speed.
      // This is what makes pacing, SETTLE and the closer styles pay off.
      const surplus = energyFrac - remainingFrac * P.kick.need;
      if (surplus > 0) effort += surplus * P.kick.gain * (0.75 + hidden.latePotential / 200);
    }
    if (r.position === 1 && frac > 0.1) effort += pers.leadBoost;
    if (r.blocked) effort -= pers.trafficNerves * (1.4 - hidden.trafficTolerance / 100);
    if (frac > 0.7 && this.rivalAlongside(i)) effort += pers.competitiveBoost * (0.5 + hidden.competitiveTemperament / 100);

    // ---- owner controls
    let drainMult = r.style.drainMult;
    let accelBoost = 1;
    if (T < r.encourageUntil) {
      effort += r.encourageGain * (r.blocked ? C.encourage.blockedGainMult : 1);
      drainMult *= r.encourageDrain;
      accelBoost += C.encourage.accelBoost;
    }
    if (T < r.settleUntil) {
      if (effort > r.settleCap) effort = r.settleCap;
      drainMult *= r.settleDrain;
    }
    if (r.burst === 'active') {
      if (T >= r.burstUntil || r.energy <= 0) r.burst = 'used';
      else {
        effort += r.burstGain;
        drainMult *= C.burst.drainMult;
        accelBoost += 0.4;
      }
    }
    effort = clamp(effort, 0.8, P.maxEffort);

    // ---- target speed
    const fatigue = energyFrac < P.fatigueThreshold
      ? P.fatigueFloor + (1 - P.fatigueFloor) * (energyFrac / P.fatigueThreshold)
      : 1;
    let vTarget = r.k.vmax * effort * fatigue * r.form * this.surfaceSpeed;
    const seg = segmentAt(g, trackS);
    let vc = 0;
    if (seg.kind === 'bend') {
      vc = Math.sqrt(r.k.grip * P.gravity * (g.radius + r.d));
      if (vTarget > vc) vTarget = vc;
    } else {
      const toBend = distanceToBend(g, trackS);
      if (toBend < P.bendAnticipation) {
        const vcEntry = Math.sqrt(r.k.grip * P.gravity * (g.radius + r.d));
        const allowance = vcEntry * (1 + 0.06 * (toBend / P.bendAnticipation));
        if (allowance < vTarget) vTarget += (allowance - vTarget) * r.k.intel;
      }
    }

    // ---- longitudinal speed
    let v = r.v;
    if (v < vTarget) v += Math.min((vTarget - v) * r.k.accelK * accelBoost, r.k.accelMax * accelBoost) * dt;
    else v += (vTarget - v) * P.decelK * dt;

    // ---- traffic ahead
    const ahead = this.findAhead(i, r.s, r.d, P.lookAhead);
    r.blocked = false;
    let aheadDs = 0;
    if (ahead >= 0) {
      aheadDs = this.prevS[ahead] - r.s;
      const gap = aheadDs - P.bodyLength;
      const va = this.prevV[ahead];
      if (gap < 1.2 && v > va) {
        const vLimit = va + Math.max(0, gap - 0.25) * 1.5;
        if (v > vLimit) {
          if (vTarget - vLimit > P.checkedThreshold) {
            r.blocked = true;
            if (T - r.lastCheckedTick > 120 && r.s > 10) {
              r.lastCheckedTick = T;
              this.emit('checked', r.trap, this.runners[ahead].trap);
            }
          }
          v = vLimit;
        }
      }
      if (va < vTarget - 0.15 && gap < 3) r.blocked = true;
    }
    if (r.blocked) r.blockedTicks++;
    if (v < 0) v = 0;

    // ---- lateral decision (re-evaluated at an interval set by race intelligence)
    if (T >= r.nextDecisionTick) {
      r.nextDecisionTick = T + r.k.decisionInterval;
      r.targetD = this.chooseLane(r, ahead, aheadDs, seg.kind === 'bend', T);
    }
    const want = clamp((r.targetD - r.d) * 2.5, -r.k.lateral, r.k.lateral);
    r.vd += (want - r.vd) * Math.min(1, 8 * dt);
    if (r.vd > 0.02 && this.sideBlocked(i, 1)) r.vd = 0;
    else if (r.vd < -0.02) {
      const k = this.sideBlockedBy(i, -1);
      if (k >= 0) {
        if (this.inRunUp(r) && r.s > 8) {
          // Crowding: the dog coming across leans on the one inside it.
          this.bumps[i] += P.bumpSpeedLoss * 0.5 * dt * 6;
          this.bumps[k] += P.bumpSpeedLoss * (1.2 - this.runners[k].dog.hidden.trafficTolerance / 100 * 0.6) * dt * 6;
          if (T - r.lastBumpTick > 90) {
            r.lastBumpTick = T;
            this.emit('bump', r.trap, this.runners[k].trap);
          }
        }
        r.vd = 0;
      }
    }

    // Running wide: carrying too much speed into a bend pushes a dog off its line.
    let drift = 0;
    if (seg.kind === 'bend') {
      const ratio = v / vc;
      if (ratio > P.wideDrift.threshold) drift = (ratio - P.wideDrift.threshold) * P.wideDrift.gain * (1.3 - r.k.cornering * 0.6);
    }
    let dd = (r.vd + drift) * dt;
    if (drift > 0) {
      const k = this.neighbourOutside(i, r.d + dd);
      if (k >= 0) {
        // Contact: both dogs lose momentum, the drifting dog is held up.
        const tol = r.dog.hidden.trafficTolerance / 100;
        const otherTol = this.runners[k].dog.hidden.trafficTolerance / 100;
        this.bumps[i] += P.bumpSpeedLoss * (1.2 - tol * 0.6) * dt * 6;
        this.bumps[k] += P.bumpSpeedLoss * (1.2 - otherTol * 0.6) * dt * 6;
        dd = Math.min(dd, r.vd * dt);
        if (T - r.lastBumpTick > 90) {
          r.lastBumpTick = T;
          this.emit('bump', r.trap, this.runners[k].trap);
        }
      } else {
        r.wideAccum += drift * dt;
        const bendBit = 1 << ((Math.floor((this.startS + r.s) / g.lap) * 2 + seg.index) & 15);
        if (r.wideAccum > 0.45 && !(r.wideBends & bendBit)) {
          r.wideBends |= bendBit;
          this.emit('wide', r.trap);
        }
      }
    } else if (seg.kind === 'straight') {
      r.wideAccum = 0;
    }
    r.d = clamp(r.d + dd, P.railMin, g.width - P.outerMargin);

    // ---- energy
    const sp = v / P.drainRefSpeed;
    r.energy -= P.drainBase * sp * sp * sp * drainMult * this.heat * dt;
    if (r.energy < 0) r.energy = 0;

    // ---- progress, with a hard no-overlap guarantee against the dog ahead
    let sNew = r.s + v * dt * progressFactor(g, trackS, r.d);
    if (ahead >= 0) {
      const ta = wrap(g, this.startS + this.prevS[ahead]);
      const predicted = this.prevS[ahead] + this.prevV[ahead] * dt * progressFactor(g, ta, this.prevD[ahead]);
      const limit = predicted - P.bodyLength;
      if (sNew > limit) {
        sNew = Math.max(r.s, limit);
        if (v > this.prevV[ahead]) v = this.prevV[ahead];
      }
    }

    if (sNew >= dist) {
      const f = (dist - r.s) / (sNew - r.s);
      r.finishTime = (T + f) * dt;
      r.finished = true;
      this.lastFinishTick = T + 1;
    }
    r.distanceRun += v * dt;
    r.stride += v * dt;
    if (v > r.topSpeed) r.topSpeed = v;
    r.s = sNew;
    r.v = v;
    r.vTarget = vTarget;
    r.effort = effort;
  }

  private chooseLane(r: RunnerState, ahead: number, aheadDs: number, bend: boolean, T: number): number {
    const P = this.data.physics;
    const g = this.track;
    const settleDist = 45;
    const lane = r.s < settleDist ? r.k.trapD + (r.style.preferredLane - r.k.trapD) * (r.s / settleDist) : r.style.preferredLane;
    const minD = P.railMin;
    const maxD = g.width - P.outerMargin;

    if (ahead >= 0) {
      const holdingUp = this.prevV[ahead] < r.vTarget - 0.1 || aheadDs - P.bodyLength < 1.0;
      if (holdingUp) {
        const da = this.prevD[ahead];
        const inside = da - P.laneWidth - 0.1;
        const outside = da + P.laneWidth + 0.1;
        const inOk = inside >= minD && this.laneFree(r.index, inside);
        const outOk = outside <= maxD && this.laneFree(r.index, outside);
        let choice: number | null = null;
        const side = r.style.passSide;
        if (inOk && outOk) {
          if (side === 'inside') choice = inside;
          else if (side === 'outside') choice = outside;
          else choice = bend ? inside : Math.abs(inside - lane) < Math.abs(outside - lane) ? inside : outside;
        } else if (inOk && side !== 'outside') choice = inside;
        else if (outOk && side !== 'inside') choice = outside;
        else if (inOk || outOk) {
          // Will take the less-preferred side only if smart or tolerant enough of traffic.
          const willing = r.k.intel * 0.6 + (r.dog.hidden.trafficTolerance / 100) * 0.4;
          if (r.rng.next() < willing) choice = inOk ? inside : outside;
        }
        if (choice !== null) {
          r.passingUntil = T + 75;
          return choice;
        }
        return r.d; // boxed in: hold position and wait for a gap
      }
    }
    if (T < r.passingUntil) return r.targetD;
    // On the run-up to the first bend the field funnels toward the rail and dogs
    // barge for position; after that they only move into clear lanes.
    if (this.inRunUp(r)) return lane;
    return this.laneFree(r.index, lane) ? lane : r.d;
  }

  // ------------------------------------------------------------ queries

  private findAhead(i: number, s: number, d: number, range: number): number {
    const P = this.data.physics;
    let best = -1;
    let bestDs = range;
    for (let j = 0; j < this.runners.length; j++) {
      if (j === i || this.prevFinished[j] || !this.prevReleased[j]) continue;
      const ds = this.prevS[j] - s;
      if (ds <= 0 || ds >= bestDs) continue;
      const dd = this.prevD[j] - d;
      if (dd > -P.laneWidth && dd < P.laneWidth) {
        best = j;
        bestDs = ds;
      }
    }
    return best;
  }

  /** Is the lane at lateral offset `cand` clear from just behind to a few metres ahead? */
  private laneFree(i: number, cand: number): boolean {
    const P = this.data.physics;
    const s = this.prevS[i];
    for (let j = 0; j < this.runners.length; j++) {
      if (j === i || this.prevFinished[j]) continue;
      const ds = this.prevS[j] - s;
      if (ds < -P.bodyLength - 0.5 || ds > P.lookAhead * 0.6) continue;
      const dd = this.prevD[j] - cand;
      if (dd > -P.laneWidth && dd < P.laneWidth) return false;
    }
    return true;
  }

  private inRunUp(r: RunnerState): boolean {
    return r.s < this.firstBendAt;
  }

  private sideBlockedBy(i: number, dir: 1 | -1): number {
    const P = this.data.physics;
    const s = this.prevS[i];
    const d = this.prevD[i];
    for (let j = 0; j < this.runners.length; j++) {
      if (j === i || this.prevFinished[j]) continue;
      const ds = this.prevS[j] - s;
      if (ds <= -P.bodyLength - 0.3 || ds >= P.bodyLength + 0.3) continue;
      const gap = (this.prevD[j] - d) * dir;
      if (gap >= 0 && gap < P.laneWidth + 0.02) return j;
    }
    return -1;
  }

  private sideBlocked(i: number, dir: 1 | -1): boolean {
    const P = this.data.physics;
    const s = this.prevS[i];
    const d = this.prevD[i];
    for (let j = 0; j < this.runners.length; j++) {
      if (j === i || this.prevFinished[j]) continue;
      const ds = this.prevS[j] - s;
      if (ds <= -P.bodyLength - 0.3 || ds >= P.bodyLength + 0.3) continue;
      const gap = (this.prevD[j] - d) * dir;
      if (gap >= 0 && gap < P.laneWidth + 0.02) return true;
    }
    return false;
  }

  private neighbourOutside(i: number, newD: number): number {
    const P = this.data.physics;
    const s = this.prevS[i];
    const d = this.prevD[i];
    for (let j = 0; j < this.runners.length; j++) {
      if (j === i || this.prevFinished[j]) continue;
      const ds = this.prevS[j] - s;
      if (ds <= -P.bodyLength || ds >= P.bodyLength) continue;
      const dj = this.prevD[j];
      if (dj >= d && dj - newD < P.laneWidth) return j;
    }
    return -1;
  }

  private rivalAlongside(i: number): boolean {
    const s = this.prevS[i];
    const d = this.prevD[i];
    for (let j = 0; j < this.runners.length; j++) {
      if (j === i || this.prevFinished[j]) continue;
      const ds = this.prevS[j] - s;
      const dd = this.prevD[j] - d;
      if (ds > -1.5 && ds < 1.5 && dd > -1.6 && dd < 1.6) return true;
    }
    return false;
  }

  // ------------------------------------------------------------- inputs

  private applyInput(trap: number, action: RaceAction, T: number): void {
    const r = this.runnerByTrap(trap);
    if (!r || !r.released || r.finished) return;
    const C = this.data.controls;
    const dt = this.dt;
    const pers = r.personality;
    const focus = r.dog.attributes.focus / 100;

    if (action === 'encourage') {
      if (T < r.encourageReadyAt) {
        r.heat += C.encourage.mashHeat;
        return;
      }
      r.encourageReadyAt = T + Math.round(C.encourage.cooldown / dt);
      if (r.rng.next() < pers.ignoreChance * (1.2 - focus * 0.4)) {
        this.emit('ignored', trap);
        r.heat += 0.5;
        return;
      }
      const diminishing = 1 / (1 + C.encourage.heatFalloff * r.heat);
      // In the running style's rhythm, encouragement goes further for less stamina (and the reverse).
      const rh = C.encourage.rhythm;
      const inRhythm = this.inRhythm(r);
      r.encourageGain = C.encourage.gain * pers.encourageResp * r.k.bond * r.k.conf * diminishing * (inRhythm ? rh.inGain * r.style.rhythmGain : rh.outGain);
      r.encourageDrain = C.encourage.drainMult * (inRhythm ? Math.max(0.2, 1 - (1 - rh.inDrain) * r.style.rhythmGain) : rh.outDrain);
      r.encourageUntil = T + Math.round(C.encourage.duration / dt);
      r.settleUntil = Math.min(r.settleUntil, T);
      r.heat += 1;
      this.emit('encourage', trap, undefined, r.encourageGain);
    } else if (action === 'settle') {
      if (T < r.settleReadyAt) {
        r.heat += C.encourage.mashHeat * 0.5;
        return;
      }
      r.settleReadyAt = T + Math.round(C.settle.cooldown / dt);
      if (r.rng.next() < pers.ignoreChance * (1.2 - focus * 0.4)) {
        this.emit('ignored', trap);
        return;
      }
      const resp = clamp(pers.settleResp * r.k.bond, 0.2, 1.4);
      r.settleCap = 1 - (1 - C.settle.effortCap) * resp;
      r.settleDrain = clamp(1 - (1 - C.settle.drainMult) * resp, 0.3, 1);
      r.settleUntil = T + Math.round(C.settle.duration / dt);
      r.encourageUntil = Math.min(r.encourageUntil, T);
      this.emit('settle', trap);
    } else if (action === 'burst') {
      if (r.burst !== 'ready') {
        if (r.burst === 'locked') r.heat += C.encourage.mashHeat;
        return;
      }
      if (r.energy / r.k.capacity < C.burst.minEnergy) return;
      r.burst = 'active';
      r.burstGain = C.burst.gain * pers.burstResp * r.k.bond * r.k.conf;
      r.burstUntil = T + Math.round(C.burst.maxDuration / dt);
      r.encourageUntil = Math.min(r.encourageUntil, T);
      r.settleUntil = Math.min(r.settleUntil, T);
      this.emit('burst', trap, undefined, r.burstGain);
    }
  }

  /** Is the runner inside its running style's rhythm window? */
  private inRhythm(r: RunnerState): boolean {
    const f = r.s / this.setup.distance;
    return f >= r.style.rhythm[0] && f <= r.style.rhythm[1];
  }

  /** CPU owners press the same three buttons a player has, at a configurable skill level. */
  private runCpuOwners(T: number): void {
    const C = this.data.controls;
    const interval = Math.round(C.cpuOwner.decisionInterval / this.dt);
    for (const r of this.runners) {
      if (r.entry.controller !== 'cpu' || !r.released || r.finished) continue;
      if ((T + r.trap * 3) % interval !== 0) continue;
      const dist = this.setup.distance;
      const frac = r.s / dist;
      const remaining = dist - r.s;
      const energyFrac = r.energy / r.k.capacity;
      const budget = energyFrac - remaining / dist;
      const roll = this.aiRng.next();
      const skill = C.cpuOwner.skill;
      const encReady = T >= r.encourageReadyAt;
      if (r.burst === 'ready' && remaining <= r.aiBurstPoint && energyFrac >= C.burst.minEnergy) {
        this.cpuPending.push({ trap: r.trap, action: 'burst' });
      } else if (frac < 0.08 && r.style.rhythm[0] < 0.1 && encReady && roll < skill) {
        this.cpuPending.push({ trap: r.trap, action: 'encourage' }); // early types drive out to the first bend
      } else if (this.inRhythm(r) && encReady && budget > 0 && roll < skill * 0.3) {
        this.cpuPending.push({ trap: r.trap, action: 'encourage' }); // push in the style's rhythm
      } else if (!this.inRhythm(r) && frac > 0.15 && frac < 0.65 && budget < 0.05 && T >= r.settleReadyAt && T >= r.settleUntil && roll < skill) {
        this.cpuPending.push({ trap: r.trap, action: 'settle' }); // save something for the run home
      } else if (frac > 0.8 && r.burst === 'used' && encReady && energyFrac > 0.1 && roll < skill) {
        this.cpuPending.push({ trap: r.trap, action: 'encourage' });
      }
    }
  }

  // ------------------------------------------------------ order + events

  private updateOrder(T: number): void {
    const order = this.currentOrder();
    order.forEach((r, idx) => (r.position = idx + 1));
    const leader = order[0];
    const dist = this.setup.distance;
    const g = this.track;

    if (T === Math.round(1 / this.dt)) {
      const released = [...this.runners].sort((a, b) => a.reaction - b.reaction || a.trap - b.trap);
      this.emit('fastBreak', released[0].trap, undefined, released[0].reaction);
      const slow = released[released.length - 1];
      if (slow.reaction > 0.26) this.emit('slowBreak', slow.trap, undefined, slow.reaction);
    }

    if (!leader.finished) {
      if (leader.trap !== this.leaderTrap) {
        if (leader.s > 15 && T - this.lastLeaderTick > 30) {
          this.emit('leaderChange', leader.trap, this.leaderTrap || undefined);
          this.leadChanges++;
        }
        this.leaderTrap = leader.trap;
        this.lastLeaderTick = T;
      }
      if (!this.firstBendDone && distanceToBend(g, wrap(g, this.startS + leader.s)) === 0 && leader.s > 5) {
        this.firstBendDone = true;
        this.emit('firstBend', leader.trap);
      }
      if (!this.homeStraightDone && dist - leader.s <= g.finishS) {
        this.homeStraightDone = true;
        this.emit('homeStraight', leader.trap);
      }
      if (!this.positionsAt70 && leader.s >= dist * 0.7) {
        this.positionsAt70 = this.runners.map((r) => r.position);
      }
    }

    // Overtakes into the top three, and late charges from the back half of the field.
    const nowTop3 = new Set(order.slice(0, 3).filter((r) => !r.finished || r.finishTime > 0).map((r) => r.trap));
    if (T > 90) {
      for (const r of order.slice(0, 3)) {
        if (r.finished) continue;
        if (!this.top3.has(r.trap) && T - this.lastOvertakeTick[r.index] > 60) {
          const dropped = [...this.top3].find((t) => !nowTop3.has(t));
          this.lastOvertakeTick[r.index] = T;
          this.emit('overtake', r.trap, dropped);
        }
      }
    }
    this.top3 = nowTop3;
    if (this.positionsAt70) {
      for (const r of this.runners) {
        if (r.finished || this.lateChargeDone.has(r.trap)) continue;
        if (r.position <= 2 && this.positionsAt70[r.index] >= 5) {
          this.lateChargeDone.add(r.trap);
          this.emit('lateCharge', r.trap, undefined, this.positionsAt70[r.index]);
        }
      }
    }

    for (const r of this.runners) {
      if (r.finished && r.finishTime > (T - 1) * this.dt && r.finishTime <= (T + 1) * this.dt && !this.events.some((e) => e.kind === 'finish' && e.trap === r.trap)) {
        this.emit('finish', r.trap, undefined, r.position);
      }
    }

    if (this.allFinished() && !this.finalized) {
      this.finalized = true;
      const fin = this.currentOrder();
      const margin = fin[1].finishTime - fin[0].finishTime;
      if (margin < this.data.physics.photoFinishSeconds) this.emit('photoFinish', fin[0].trap, fin[1].trap, margin);
      const ratingRank = [...this.runners].sort((a, b) => b.rating - a.rating || a.trap - b.trap).findIndex((r) => r.trap === fin[0].trap);
      if (ratingRank >= 4) this.emit('upset', fin[0].trap, undefined, ratingRank + 1);
      const rec = this.setup.record ?? this.data.tracks[this.setup.trackId].record[String(dist)];
      if (rec && fin[0].finishTime < rec) this.emit('record', fin[0].trap, undefined, fin[0].finishTime);
    }
  }

  currentOrder(): RunnerState[] {
    return [...this.runners].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime || a.trap - b.trap;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.s - a.s || a.trap - b.trap;
    });
  }

  private emit(kind: RaceEventKind, trap: number, other?: number, value?: number): void {
    this.events.push({ tick: this.tick, kind, trap, other, value });
  }

  // ------------------------------------------------------------- result

  result(): RaceResult {
    const order = this.currentOrder();
    const P = this.data.physics;
    const winner = order[0];
    const rows: RunnerResult[] = order.map((r, idx) => {
      const prev = idx > 0 ? order[idx - 1] : null;
      return {
        trap: r.trap,
        dogId: r.dog.id,
        name: r.dog.name,
        position: idx + 1,
        time: r.finishTime,
        behind: r.finishTime - winner.finishTime,
        lengths: prev ? (r.finishTime - prev.finishTime) / P.secondsPerLength : 0,
        distanceRun: r.distanceRun,
        topSpeed: r.topSpeed,
      };
    });
    let h = 0x811c9dc5;
    const mix = (x: number) => {
      h ^= x >>> 0;
      h = Math.imul(h, 0x01000193);
    };
    for (const r of rows) {
      mix(r.trap);
      mix(Math.round(r.time * 1e6));
      mix(Math.round(r.distanceRun * 1e4));
    }
    mix(this.tick);
    return {
      seed: this.setup.seed,
      trackId: this.setup.trackId,
      distance: this.setup.distance,
      order: rows,
      winningTime: winner.finishTime,
      photoFinish: rows.length > 1 && rows[1].behind < P.photoFinishSeconds,
      leadChanges: this.leadChanges,
      events: [...this.events],
      inputLog: [...this.inputLog],
      ticks: this.tick,
      hash: (h >>> 0).toString(16).padStart(8, '0'),
    };
  }
}

/** Piecewise-linear lookup in an effort profile [[fraction, effort], ...]. */
export function profileAt(points: [number, number][], f: number): number {
  if (f <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (f <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + (y1 - y0) * ((f - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

/** Run a whole race headless. `inputs` replays a recorded input log. */
export function runRace(setup: RaceSetup, data: GameData, inputs: RaceInput[] = [], maxSeconds = 120): RaceResult {
  const sim = new RaceSim(setup, data);
  const byTick = new Map<number, RaceInput[]>();
  for (const inp of inputs) {
    const list = byTick.get(inp.tick) ?? [];
    list.push(inp);
    byTick.set(inp.tick, list);
  }
  const maxTicks = Math.round(maxSeconds / sim.dt);
  while (!sim.isComplete() && sim.tick < maxTicks) {
    const due = byTick.get(sim.tick);
    if (due) for (const inp of due) sim.queueInput(inp.trap, inp.action);
    sim.step();
  }
  return sim.result();
}
