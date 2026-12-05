// Graded racing and championships (src/data/racing.json, docs/RACING.md).
// A kennel dog races in its grade (fixed field quality), earns grading points to move up,
// drops down after a run of poor finishes, and can enter championships: heat, semi-final,
// final, with a title for the winner. Kennel races only; online rooms and the Race Channel
// leave grades alone.

import R from '../data/racing.json';
import K from '../data/kennel.json';
import gameData from '../data';
import { generateRaceSetup } from '../sim/generate';
import type { RaceSetup } from '../sim/types';
import { effAge, findDog, rating, recordRace, toGreyhound, type KennelDog, type KennelState } from './kennel';

export type GradeId = 'maiden' | 'g4' | 'g3' | 'g2' | 'g1';
export type ChampId = 'puppyCup' | 'silverCollar' | 'veterans' | 'derby';
export interface GradeInfo { id: GradeId; name: string; short: string; quality: number; purseMult: number; blurb: string }
export interface Championship {
  id: ChampId; name: string; short: string; icon: string; blurb: string;
  grades?: GradeId[]; maxAgeMonths?: number; minEffAgeMonths?: number;
  fee: number; quality: number[]; roundPurseMult: number[]; prize: Record<string, number>;
}

export const GRADES = R.grades as GradeInfo[];
export const CHAMPIONSHIPS = R.championships.list as Championship[];
export const ROUND_NAMES = R.roundNames;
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

/** "Puppy Cup 2026"-style titles are stored as `${champId}@${day}`. */
export function titleName(t: string): string {
  const [id, day] = t.split('@');
  const c = CHAMPIONSHIPS.find((x) => x.id === id);
  return c ? `${c.name}${day ? ` (day ${day})` : ''}` : t;
}

/** What the dog's next kennel race is: its grade, or the next round of its championship. */
export interface NextRace { kind: 'graded' | 'champ'; label: string; short: string; quality: number; grade: GradeId; champ?: ChampId; round?: number }
export function nextRace(d: KennelDog): NextRace {
  const grade = gradeOf(d);
  if (d.champ) {
    const c = champInfo(d.champ.id);
    const round = d.champ.round;
    return { kind: 'champ', label: `${c.name} · ${ROUND_NAMES[round]}`, short: `${c.short} ${ROUND_NAMES[round].toLowerCase()}`, quality: c.quality[round], grade, champ: c.id, round };
  }
  const g = gradeInfo(grade);
  return { kind: 'graded', label: `${g.name} race`, short: g.name, quality: g.quality, grade };
}

/** A field of CPU dogs for the dog's next race, with the dog drawn into the trap its style would be seeded to. */
export function kennelField(seed: number, s: KennelState, dogId: string, simOnly: boolean): { setup: RaceSetup; trap: number; race: NextRace } | null {
  const d = findDog(s, dogId);
  if (!d) return null;
  const race = nextRace(d);
  const dog = toGreyhound(d);
  const setup = generateRaceSetup(seed, gameData, { quality: race.quality, qualitySpread: R.qualitySpread });
  const lane = gameData.styles[dog.runningStyle].preferredLane;
  let best = setup.entries[0];
  for (const e of setup.entries) {
    if (Math.abs(gameData.styles[e.dog.runningStyle].preferredLane - lane) < Math.abs(gameData.styles[best.dog.runningStyle].preferredLane - lane)) best = e;
  }
  best.dog = dog;
  best.controller = simOnly ? 'cpu' : 'player';
  return { setup, trap: best.trap, race };
}

// ------------------------------------------------------------------ championships

export interface ChampStatus { c: Championship; ok: boolean; reason: string | null; entered: boolean; nextDay: number | null }
export function championships(s: KennelState, d: KennelDog): ChampStatus[] {
  return CHAMPIONSHIPS.map((c) => {
    const entered = d.champ?.id === c.id;
    const last = d.champLast?.[c.id];
    const nextDay = last !== undefined && last + R.championships.cooldownDays > s.day ? last + R.championships.cooldownDays : null;
    let reason: string | null = null;
    if (d.status !== 'active' || d.origin === 'stud') reason = 'Racing dogs only.';
    else if (d.ageMonths < K.aging.raceMinMonths) reason = `Too young to race.`;
    else if (c.maxAgeMonths !== undefined && d.ageMonths >= c.maxAgeMonths) reason = `Under ${c.maxAgeMonths} months only.`;
    else if (c.minEffAgeMonths !== undefined && effAge(d) < c.minEffAgeMonths) reason = `Veterans only (${c.minEffAgeMonths}+ months).`;
    else if (c.grades && !c.grades.includes(gradeOf(d))) reason = `${c.grades.map((g) => gradeInfo(g).name).join(' and ')} only.`;
    else if (d.champ && !entered) reason = `Already in the ${champInfo(d.champ.id).short}.`;
    else if (nextDay !== null) reason = `Next entry on day ${nextDay}.`;
    else if (!entered && s.credits < c.fee) reason = `Entry fee ${c.fee} credits.`;
    return { c, ok: !reason && !entered, reason: entered ? null : reason, entered, nextDay };
  });
}

export function enterChampionship(s: KennelState, dogId: string, id: ChampId): { ok: boolean; message: string } {
  const d = findDog(s, dogId);
  if (!d) return { ok: false, message: 'No such dog.' };
  const st = championships(s, d).find((x) => x.c.id === id)!;
  if (!st.ok) return { ok: false, message: st.reason ?? `${d.name} is already entered.` };
  s.credits -= st.c.fee;
  d.champ = { id, round: 0, day: s.day };
  return { ok: true, message: `${d.name} is entered in ${theName(st.c)}. First up: the heat.` };
}

/** Pulls out of a championship (no refund; counts as a run for the cooldown). */
export function withdraw(s: KennelState, dogId: string): void {
  const d = findDog(s, dogId);
  if (!d?.champ) return;
  d.champLast = { ...d.champLast, [d.champ.id]: s.day };
  d.champ = null;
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
  const race = nextRace(d);
  const before = gradeOf(d);
  const base = (K.economy.purse as Record<string, number>)[String(position)] ?? K.economy.purse.starter;
  let purse: number;
  if (race.kind === 'champ') {
    const c = champInfo(race.champ!);
    purse = race.round === 2 ? c.prize[String(position)] ?? K.economy.purse.starter : Math.round(base * c.roundPurseMult[race.round!]);
  } else purse = Math.round(base * gradeInfo(before).purseMult);
  recordRace(s, dogId, position, time, undefined, purse);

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
    d.champLast = { ...d.champLast, [c.id]: s.day };
    if (round === 2) {
      d.champ = null;
      if (position === 1) {
        d.titles = [...(d.titles ?? []), `${c.id}@${s.day}`];
        out.title = c.name;
        out.note = `${d.name} wins ${theName(c)}! A title for the record books.`;
      } else out.note = `${ordinal(position)} in the final of ${theName(c)}.`;
    } else if (position <= R.championships.advance) {
      d.champ = { id: c.id, round: round + 1, day: d.champ?.day ?? s.day };
      out.advanced = ROUND_NAMES[round + 1];
      out.note = `${ordinal(position)} in the ${ROUND_NAMES[round].toLowerCase()}: through to the ${ROUND_NAMES[round + 1].toLowerCase()}!`;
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
