// Graded racing and championships (src/data/racing.json, docs/RACING.md).
// A kennel dog races in its grade (fixed field quality), earns grading points to move up,
// drops down after a run of poor finishes, and can enter championships: heat, semi-final,
// final, with a title for the winner. Kennel races only; online rooms and the Race Channel
// leave grades alone.

import R from '../data/racing.json';
import K from '../data/kennel.json';
import gameData from '../data';
import { generateRaceSetup, weatherFor } from '../sim/generate';
import { hashSeed } from '../sim/rng';
import type { RaceSetup } from '../sim/types';
import { injectRivals } from './rivals';
import { adjustStanding } from './standing';
import { effAge, findDog, rating, recordRace, toGreyhound, type KennelDog, type KennelState } from './kennel';

export type GradeId = 'maiden' | 'g4' | 'g3' | 'g2' | 'g1';
export type ChampId = 'puppyCup' | 'silverCollar' | 'veterans' | 'derby' | 'pharaohsCup' | 'suezSprint' | 'sharmDiamond' | 'aswanMarathon';
export interface GradeInfo { id: GradeId; name: string; short: string; quality: number; purseMult: number; blurb: string }
export interface Championship {
  id: ChampId; track: string; distanceIndex: number; week: number; name: string; short: string; icon: string; blurb: string;
  grades?: GradeId[]; titleHolders?: boolean; maxAgeMonths?: number; minEffAgeMonths?: number; roundDays?: number[];
  fee: number; quality: number[]; roundPurseMult: number[]; prize: Record<string, number>;
}

export const GRADES = R.grades as GradeInfo[];
export const CHAMPIONSHIPS = R.championships.list as Championship[];
export const ROUND_NAMES = R.roundNames;
export const DISTANCE_NAMES = R.distanceNames;
/** A raceway's distances (sprint, standard, stayers, marathon). */
export const trackDistances = (trackId: string): number[] => (gameData.tracks[trackId]?.distances as number[] | undefined) ?? [480];
/** "Stayers · 690m" */
export const distanceLabel = (trackId: string, distance: number) => {
  const i = trackDistances(trackId).indexOf(distance);
  return `${i >= 0 ? `${DISTANCE_NAMES[i]} · ` : ''}${distance}m`;
};
/** The race length a running style wins most often: 0 sprint .. 3 marathon. */
export const bestTrip = (style: string): number => (R.bestTrip as unknown as Record<string, number>)[style] ?? 1;
export const champVenue = (c: Championship) => ({ trackId: c.track, distance: trackDistances(c.track)[c.distanceIndex] ?? 480 });
const gradeIndex = (g: GradeId) => GRADES.findIndex((x) => x.id === g);
export const gradeInfo = (g: GradeId) => GRADES[gradeIndex(g)];
export const champInfo = (id: ChampId) => CHAMPIONSHIPS.find((c) => c.id === id)!;
/** "the Palm Valley Puppy Cup", "the Silver Collar" (names that already start with The keep it, lower-cased). */
export const theName = (c: Championship) => (c.name.startsWith('The ') ? `the ${c.name.slice(4)}` : `the ${c.name}`);

/** A dog's grade. Dogs that have never run a graded race start as maidens, or (if they've
 *  already won) in the highest grade whose field is below their rating. */
export function gradeOf(d: KennelDog): GradeId {
  if (d.raceGrade) return d.raceGrade;
  if (!d.record.wins) return 'maiden';
  const r = rating(d);
  let g: GradeId = 'g4';
  for (const x of GRADES.slice(1)) if (x.quality <= r - 1) g = x.id;
  return g;
}

/** Titles are stored as `${champId}@S${season}` (early saves: `@${day}`). */
export function titleName(t: string): string {
  const [id, when] = t.split('@');
  const c = CHAMPIONSHIPS.find((x) => x.id === id);
  if (!c) return t;
  return `${c.name}${when ? (when.startsWith('S') ? ` (Season ${when.slice(1)})` : ` (day ${when})`) : ''}`;
}

// ------------------------------------------------------------------ calendar

const CAL = R.calendar;
const SEASON_DAYS = CAL.seasonWeeks * 7;
/** Day 1 is Monday of week 1, season 1. */
export function calendarOf(day: number) {
  const d = Math.max(1, Math.floor(day)) - 1;
  const season = Math.floor(d / SEASON_DAYS) + 1;
  const inSeason = d % SEASON_DAYS;
  const week = Math.floor(inSeason / 7) + 1;
  const dow = inSeason % 7;
  return { season, week, dow, dayName: CAL.dayNames[dow], seasonStart: (season - 1) * SEASON_DAYS + 1, label: `Season ${season} · Week ${week} · ${CAL.dayNames[dow]}` };
}
export const dayName = (day: number) => calendarOf(day).dayName;
export const SEASON_LENGTH = SEASON_DAYS;
/** The days a championship's heat, semi-final and final are run in a season. */
export function champDays(id: ChampId, season: number): number[] {
  const c = champInfo(id);
  const weekStart = (season - 1) * SEASON_DAYS + 1 + (c.week - 1) * 7;
  return (c.roundDays ?? R.championships.roundDays).map((dow) => weekStart + dow - 1);
}
/** The edition you can still enter: this season's if its heat hasn't passed, else next season's. */
export function nextEdition(id: ChampId, day: number): { season: number; days: number[] } {
  const { season } = calendarOf(day);
  const days = champDays(id, season);
  return day <= days[0] ? { season, days } : { season: season + 1, days: champDays(id, season + 1) };
}
/** The day of the dog's next championship round (if it's entered in one). */
export function roundDay(d: KennelDog): number | null {
  return d.champ ? champDays(d.champ.id, d.champ.season ?? calendarOf(d.champ.day).season)[d.champ.round] : null;
}
/** Graded-race entry fee for a grade. */
export const entryFee = (g: GradeId) => (R.entryFees as unknown as Record<string, number>)[g] ?? 0;

/** What the dog's kennel race today is: the championship round if today is its day, otherwise a race in its grade. */
export interface NextRace { kind: 'graded' | 'champ'; label: string; short: string; quality: number; grade: GradeId; fee: number; champ?: ChampId; round?: number; trackId?: string; distance?: number }
export function nextRace(d: KennelDog, day: number): NextRace {
  const grade = gradeOf(d);
  if (d.champ && roundDay(d) === day) {
    const c = champInfo(d.champ.id);
    const round = d.champ.round;
    return { kind: 'champ', label: `${c.name} · ${ROUND_NAMES[round]}`, short: `${c.short} ${ROUND_NAMES[round].toLowerCase()}`, quality: c.quality[round], grade, fee: 0, champ: c.id, round, ...champVenue(c) };
  }
  const g = gradeInfo(grade);
  return { kind: 'graded', label: `${g.name} race`, short: g.name, quality: g.quality, grade, fee: entryFee(grade) };
}

/** Why the dog can't take its race today for money reasons (null if it can). */
export function feeBlock(s: KennelState, d: KennelDog): string | null {
  const r = nextRace(d, s.day);
  return r.fee > s.credits ? `${gradeInfo(r.grade).name} entry is ${r.fee} guineas.` : null;
}

/** A field of CPU dogs for the dog's next race, with the dog drawn into the trap its style would be seeded to. */
export function kennelField(seed: number, s: KennelState, dogId: string, simOnly: boolean, venue: { trackId?: string; distance?: number } = {}): { setup: RaceSetup; trap: number; race: NextRace } | null {
  const d = findDog(s, dogId);
  if (!d) return null;
  const race = nextRace(d, s.day);
  const dog = toGreyhound(d);
  // Graded races run wherever you choose; championship rounds at their own venue and distance.
  const trackId = race.trackId ?? venue.trackId ?? 'palmValley';
  const distance = race.distance ?? (venue.distance && trackDistances(trackId).includes(venue.distance) ? venue.distance : trackDistances(trackId)[1] ?? 480);
  // The day's weather at the raceway (the same for every race there that day; new rivals don't change it).
  const wx = weatherFor(hashSeed(s.seed, `weather-${s.day}-${trackId}`), gameData, trackId);
  const setup = generateRaceSetup(seed, gameData, { quality: race.quality, qualitySpread: R.qualitySpread, trackId, distance, weather: wx?.weather });
  const lane = gameData.styles[dog.runningStyle].preferredLane;
  let best = setup.entries[0];
  for (const e of setup.entries) {
    if (Math.abs(gameData.styles[e.dog.runningStyle].preferredLane - lane) < Math.abs(gameData.styles[best.dog.runningStyle].preferredLane - lane)) best = e;
  }
  best.dog = dog;
  best.controller = simOnly ? 'cpu' : 'player';
  injectRivals(s, setup, best.trap, race);
  return { setup, trap: best.trap, race };
}

// ------------------------------------------------------------------ championships

export interface ChampStatus { c: Championship; ok: boolean; reason: string | null; entered: boolean; days: number[]; season: number }
export function championships(s: KennelState, d: KennelDog): ChampStatus[] {
  return CHAMPIONSHIPS.map((c) => {
    const entered = d.champ?.id === c.id;
    const ed = nextEdition(c.id, s.day);
    const ranThis = d.champLast?.[c.id] === ed.season;
    let reason: string | null = null;
    if (d.status !== 'active' || d.origin === 'stud') reason = 'Racing dogs only.';
    else if (d.ageMonths < K.aging.raceMinMonths) reason = `Too young to race.`;
    else if (c.maxAgeMonths !== undefined && d.ageMonths >= c.maxAgeMonths) reason = `Under ${c.maxAgeMonths} months only.`;
    else if (c.minEffAgeMonths !== undefined && effAge(d) < c.minEffAgeMonths) reason = `Veterans only (${c.minEffAgeMonths}+ months).`;
    else if (c.grades && !c.grades.includes(gradeOf(d)) && !(c.titleHolders && d.titles?.length)) reason = `${c.grades.map((g) => gradeInfo(g).name).join(' and ')}${c.titleHolders ? ' dogs and title holders' : ''} only.`;
    else if (d.champ && !entered) reason = `Already in the ${champInfo(d.champ.id).short}.`;
    else if (ranThis) reason = `Run this season. Back in season ${ed.season + 1}.`;
    else if (!entered && s.credits < c.fee) reason = `Entry fee ${c.fee} guineas.`;
    return { c, ok: !reason && !entered, reason: entered ? null : reason, entered, days: ed.days, season: ed.season };
  });
}

export function enterChampionship(s: KennelState, dogId: string, id: ChampId): { ok: boolean; message: string } {
  const d = findDog(s, dogId);
  if (!d) return { ok: false, message: 'No such dog.' };
  const st = championships(s, d).find((x) => x.c.id === id)!;
  if (!st.ok) return { ok: false, message: st.reason ?? `${d.name} is already entered.` };
  s.credits -= st.c.fee;
  d.champ = { id, round: 0, day: s.day, season: st.season };
  const heat = st.days[0];
  return { ok: true, message: `${d.name} is entered in ${theName(st.c)}. The heat is ${heat === s.day ? 'today' : `on ${dayName(heat)} (day ${heat})`}.` };
}

/** Pulls out of a championship (no refund; counts as a run for the cooldown). */
export function withdraw(s: KennelState, dogId: string): void {
  const d = findDog(s, dogId);
  if (!d?.champ) return;
  d.champLast = { ...d.champLast, [d.champ.id]: d.champ.season ?? calendarOf(s.day).season };
  d.champ = null;
}

/** End of day: dogs that missed today's championship round are scratched. Returns notes for the day summary. */
export function scratchMissed(s: KennelState): string[] {
  const notes: string[] = [];
  for (const d of s.dogs) {
    const rd = roundDay(d);
    if (d.champ && rd !== null && rd <= s.day) {
      const c = champInfo(d.champ.id);
      notes.push(`${d.name} missed the ${ROUND_NAMES[d.champ.round].toLowerCase()} and is out of ${theName(c)}.`);
      withdraw(s, d.id);
    }
  }
  return notes;
}

// ------------------------------------------------------------------ after a race

export interface RaceOutcome {
  purse: number;
  race: NextRace;
  position: number;
  gradeBefore: GradeId;
  gradeAfter: GradeId;
  promoted: boolean;
  relegated: boolean;
  points: number;
  /** Championship: went through to the next round, went out, or won the title. */
  advanced?: string;
  out?: boolean;
  title?: string;
  /** One line for the results screen. */
  note: string;
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** Records a kennel race: purse, grading points, promotion or relegation, championship rounds and titles. */
export function settleKennelRace(s: KennelState, dogId: string, position: number, time: number): RaceOutcome | null {
  const d = findDog(s, dogId);
  if (!d) return null;
  const race = nextRace(d, s.day);
  const before = gradeOf(d);
  const base = (K.economy.purse as Record<string, number>)[String(position)] ?? K.economy.purse.starter;
  let purse: number;
  if (race.kind === 'champ') {
    const c = champInfo(race.champ!);
    purse = race.round === 2 ? c.prize[String(position)] ?? K.economy.purse.starter : Math.round(base * c.roundPurseMult[race.round!]);
  } else purse = Math.round(base * gradeInfo(before).purseMult);
  recordRace(s, dogId, position, time, undefined, purse);
  s.credits = Math.max(0, s.credits - race.fee);
  // The season so far (calendar screen and the end-of-season review).
  const season = calendarOf(s.day).season;
  if (!s.seasonStats || s.seasonStats.season !== season) s.seasonStats = { season, starts: 0, wins: 0, places: 0, earned: 0, titles: [], promotions: 0 };
  const ss = s.seasonStats;
  ss.starts++;
  if (position === 1) ss.wins++;
  if (position <= 3) ss.places++;
  ss.earned += purse - race.fee;

  const out: RaceOutcome = { purse, race, position, gradeBefore: before, gradeAfter: before, promoted: false, relegated: false, points: d.gradePoints ?? 0, note: '' };
  d.raceGrade = before;

  // A maiden is a dog that has never won: any win ends that.
  if (before === 'maiden' && position === 1) {
    d.raceGrade = 'g4';
    d.gradePoints = 0;
    d.poorRuns = 0;
  }

  if (race.kind === 'champ') {
    const c = champInfo(race.champ!);
    const round = race.round!;
    const edition = d.champ?.season ?? season;
    d.champLast = { ...d.champLast, [c.id]: edition };
    if (round === 2) {
      d.champ = null;
      if (position === 1) {
        d.titles = [...(d.titles ?? []), `${c.id}@S${edition}`];
        ss.titles.push(`${d.name}: ${c.name}`);
        out.title = c.name;
        adjustStanding(s, 'title');
        out.note = `${d.name} wins ${theName(c)}! A title for the record books.`;
      } else out.note = `${ordinal(position)} in the final of ${theName(c)}.`;
    } else if (position <= R.championships.advance) {
      d.champ = { id: c.id, round: round + 1, day: d.champ?.day ?? s.day, season: edition };
      out.advanced = ROUND_NAMES[round + 1];
      const next = champDays(c.id, edition)[round + 1];
      out.note = `${ordinal(position)} in the ${ROUND_NAMES[round].toLowerCase()}: through to the ${ROUND_NAMES[round + 1].toLowerCase()} on ${dayName(next)} (day ${next})!`;
    } else {
      d.champ = null;
      out.out = true;
      out.note = `${ordinal(position)} in the ${ROUND_NAMES[round].toLowerCase()}. Out of the ${c.short} this time (top ${R.championships.advance} go through).`;
    }
  } else if (d.raceGrade === before) {
    // Graded race: points toward promotion, or a run of poor finishes toward relegation.
    const i = gradeIndex(before);
    const pts = (R.points as Record<string, number>)[String(position)] ?? 0;
    d.gradePoints = (d.gradePoints ?? 0) + pts;
    d.poorRuns = position >= R.relegate.poorFrom ? (d.poorRuns ?? 0) + 1 : 0;
    if (before !== 'maiden' && i < GRADES.length - 1 && d.gradePoints >= R.promoteAt) {
      d.raceGrade = GRADES[i + 1].id;
      d.gradePoints = 0;
      d.poorRuns = 0;
    } else if (i > 1 && d.poorRuns >= R.relegate.runs) {
      d.raceGrade = GRADES[i - 1].id;
      d.gradePoints = 0;
      d.poorRuns = 0;
    }
  }

  out.gradeAfter = d.raceGrade;
  out.points = d.gradePoints ?? 0;
  out.promoted = gradeIndex(out.gradeAfter) > gradeIndex(before);
  if (out.promoted) ss.promotions++;
  out.relegated = gradeIndex(out.gradeAfter) < gradeIndex(before);
  const gName = gradeInfo(out.gradeAfter).name;
  const gradeNote = out.promoted
    ? before === 'maiden' ? `First win! ${d.name} is no longer a maiden: up to ${gName}.` : `Promoted to ${gName}!`
    : out.relegated ? `Dropped to ${gName} after ${R.relegate.runs} tough runs. A chance to rebuild.`
    : race.kind === 'graded' && out.gradeAfter !== 'maiden' && out.gradeAfter !== 'g1' ? `${out.points}/${R.promoteAt} points toward ${GRADES[gradeIndex(out.gradeAfter) + 1].name}.` : '';
  out.note = [out.note, gradeNote].filter(Boolean).join(' ');
  return out;
}

/** Progress toward the next grade, for the kennel screen. */
export function gradeProgress(d: KennelDog): { grade: GradeInfo; next: GradeInfo | null; points: number; need: number; poorRuns: number } {
  const g = gradeOf(d);
  const i = gradeIndex(g);
  return { grade: GRADES[i], next: GRADES[i + 1] ?? null, points: d.gradePoints ?? 0, need: g === 'maiden' ? 1 : R.promoteAt, poorRuns: d.poorRuns ?? 0 };
}
