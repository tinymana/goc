// Shared types for the deterministic race simulation. Nothing in src/sim may
// import from React, Three.js or the DOM: the same code must run in the
// browser, in tests and (Phase 5) on the authoritative server.

export const ATTRIBUTE_KEYS = [
  'topSpeed', 'acceleration', 'trapReaction', 'stamina', 'cornering', 'agility',
  'raceIntelligence', 'consistency', 'confidence', 'focus', 'recovery', 'ownerBond',
] as const;
export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number];
export type Attributes = Record<AttributeKey, number>;

export interface HiddenAttributes {
  geneticPotential: number;
  developmentCeiling: number;
  competitiveTemperament: number;
  trafficTolerance: number;
  latePotential: number;
  trackAdaptability: number;
  maturityRate: number;
}

export type RunningStyleId =
  | 'explosiveStarter' | 'frontRunner' | 'earlyPace' | 'balanced'
  | 'railSpecialist' | 'wideRunner' | 'lateCloser' | 'enduranceSpecialist';

export type PersonalityId =
  | 'loyal' | 'stubborn' | 'playful' | 'nervous' | 'confident' | 'independent'
  | 'competitive' | 'lazy' | 'focused' | 'excitable' | 'curious' | 'gentle';

export type CoatColor = 'black' | 'brindle' | 'fawn' | 'blue' | 'red' | 'white';
export type CoatPattern = 'solid' | 'brindle' | 'parti' | 'ticked';
export type SurfaceId = 'fast' | 'normal' | 'slow' | 'heavy';

export interface Greyhound {
  id: string;
  name: string;
  sex: 'dog' | 'bitch';
  ageMonths: number;
  coat: { color: CoatColor; pattern: CoatPattern };
  physique: { weightKg: number; build: 'lean' | 'standard' | 'powerful' };
  personality: PersonalityId;
  runningStyle: RunningStyleId;
  preferredDistance: number;
  preferredSurface: SurfaceId;
  attributes: Attributes;
  hidden: HiddenAttributes;
  /** Coat as expressed from genes (render uses this when present). */
  look?: import('./genetics').CoatLook;
  genome?: import('./genetics').Genome;
}

export type Controller = 'player' | 'cpu' | 'none';

export interface RaceEntry {
  trap: number; // 1..8
  dog: Greyhound;
  controller: Controller;
}

export interface RaceSetup {
  seed: number;
  trackId: string;
  distance: number;
  surface: SurfaceId;
  entries: RaceEntry[];
  /** The track record to beat in this race (a career's current record); missing = the track's own. */
  record?: number;
  /** The day's weather (data weather.json): it set the going, and its heat changes the stamina each stride costs. */
  weather?: string;
}

export type RaceAction = 'encourage' | 'settle' | 'burst';

export interface RaceInput {
  tick: number;
  trap: number;
  action: RaceAction;
}

export type RaceEventKind =
  | 'trapsOpen' | 'fastBreak' | 'slowBreak' | 'leaderChange' | 'firstBend'
  | 'checked' | 'bump' | 'wide' | 'overtake' | 'homeStraight' | 'lateCharge'
  | 'encourage' | 'settle' | 'burst' | 'ignored' | 'finish' | 'photoFinish' | 'upset' | 'record';

export interface RaceEvent {
  tick: number;
  kind: RaceEventKind;
  trap: number;
  other?: number;
  value?: number;
}

export interface RunnerResult {
  trap: number;
  dogId: string;
  name: string;
  position: number;
  time: number;
  behind: number; // seconds behind the winner
  lengths: number; // distance behind the runner in front, in lengths
  distanceRun: number;
  topSpeed: number;
}

export interface RaceResult {
  seed: number;
  trackId: string;
  distance: number;
  order: RunnerResult[];
  winningTime: number;
  photoFinish: boolean;
  leadChanges: number;
  events: RaceEvent[];
  inputLog: RaceInput[];
  ticks: number;
  hash: string;
}

// ---- data tables -------------------------------------------------------

export interface Range { base: number; range: number }

export interface PhysicsData {
  tickRate: number; gravity: number;
  vmax: Range; accelK: Range; accelMax: Range; decelK: number; grip: Range;
  capacity: Range; drainBase: number; drainRefSpeed: number;
  fatigueThreshold: number; fatigueFloor: number;
  reaction: { base: number; range: number; jitter: number };
  bodyLength: number; laneWidth: number; lookAhead: number;
  lateralSpeed: Range; railMin: number; outerMargin: number;
  wideDrift: { threshold: number; gain: number };
  bendAnticipation: number; formRange: number; formConsistencyDamp?: number; kick: { from: number; need: number; gain: number }; bumpSpeedLoss: number; checkedThreshold: number;
  postFinishDecel: number; maxEffort: number; finishBufferSeconds: number;
  secondsPerLength: number; photoFinishSeconds: number; trapSpacing: number; trapFirstOffset: number;
}

export interface StyleData {
  name: string; short: string; blurb: string;
  effort: [number, number][];
  preferredLane: number;
  passSide: 'inside' | 'outside' | 'either';
  drainMult: number;
  reactionBonus: number;
  attributeBias: Partial<Attributes>;
  /** Fraction of the race where ENCOURAGE suits this style (controls.encourage.rhythm). */
  rhythm: [number, number];
  rhythmTip: string;
  /** Scales the in-rhythm boost for this style (evens early and late styles). */
  rhythmGain: number;
}

export interface PersonalityData {
  name: string;
  encourageResp: number; settleResp: number; burstResp: number; ignoreChance: number;
  breakVariance: number; trafficNerves: number; competitiveBoost: number; leadBoost: number;
  trainingMult: number; bondMult: number;
}

export interface ControlsData {
  encourage: { duration: number; cooldown: number; gain: number; accelBoost: number; drainMult: number; blockedGainMult: number; heatFalloff: number; mashHeat: number; heatDecayPerSecond: number; rhythm: { inGain: number; inDrain: number; outGain: number; outDrain: number } };
  settle: { duration: number; cooldown: number; effortCap: number; drainMult: number; lateWastePoint: number };
  burst: { windowMetres: number; minEnergy: number; maxDuration: number; gain: number; drainMult: number };
  bond: Range;
  confidence: Range;
  cpuOwner: { decisionInterval: number; skill: number; burstPointMin: number; burstPointMax: number };
}

export interface TrackData {
  name: string; location: string;
  straight: number; radius: number; width: number; finishOffset: number;
  surface: SurfaceId; lighting: string; distances: number[];
  record: Record<string, number>;
}

export interface JacketData { trap: number; name: string; color: string; number: string; stripe: string | null }

export interface GameData {
  physics: PhysicsData;
  styles: Record<RunningStyleId, StyleData>;
  personalities: Record<PersonalityId, PersonalityData>;
  controls: ControlsData;
  tracks: Record<string, TrackData>;
  surfaces: Record<SurfaceId, { name: string; speed: number; grip: number }>;
  weather?: Record<string, { name: string; icon: string; weight: number; going: number; heat: number; blurb: string }>;
  jackets: JacketData[];
  names: { prefixes: string[]; words: string[]; solo: string[] };
  coats: { colors: Record<CoatColor, { name: string; base: string; accent: string }>; patterns: CoatPattern[] };
}
