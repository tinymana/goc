// Rival owners (docs/RIVALS.md): six named rival kennels per career, each keeping one dog in every
// grade. Rival dogs turn up in your graded races and championship rounds, keep records against you,
// win titles you don't, and move up a grade each season. Values in src/data/rivals.json.

import RV from '../data/rivals.json';
import R from '../data/racing.json';
import gameData from '../data';
import { generateGreyhound, generateName } from '../sim/generate';
import { Rng, hashSeed } from '../sim/rng';
import type { Greyhound, PersonalityId, RaceResult, RaceSetup, RunningStyleId } from '../sim/types';
import type { KennelState } from './kennel';

type GradeId = 'maiden' | 'g4' | 'g3' | 'g2' | 'g1';
type ChampLite = { id: string; name: string; short: string; grades?: GradeId[]; quality: number[]; week: number };
const GRADES = R.grades as unknown as { id: GradeId; name: string; short: string; quality: number }[];
const CHAMPS = R.championships.list as unknown as ChampLite[];
const SEASON_DAYS = R.calendar.seasonWeeks * 7;
const seasonOf = (day: number) => Math.floor((Math.max(1, Math.floor(day)) - 1) / SEASON_DAYS) + 1;

export interface RivalDog {
  id: string; name: string; seed: number; grade: GradeId; style: RunningStyleId; personality: PersonalityId; edge: number;
  starts: number; wins: number; vsYou: { ahead: number; behind: number }; titles: string[];
}
export interface Rival {
  id: string; owner: string; kennel: string; nation: string; colours: [string, string]; crest: string; blurb: string; face?: number;
  dogs: RivalDog[]; retired: { name: string; wins: number; titles: string[] }[];
  season: number; seasonWins: number;
}
/** Who won each championship in each season: you or a rival. */
export interface Honour { season: number; champ: string; kennel: string; dog: string; mine: boolean; rivalId?: string }

const ENTRY_PREFIX = 'rival:';
const styleIds = () => Object.keys(gameData.styles) as RunningStyleId[];
const persIds = () => Object.keys(gameData.personalities) as PersonalityId[];

function usedNames(s: KennelState): Set<string> {
  const used = new Set<string>(s.dogs.map((d) => d.name));
  for (const r of s.rivals ?? []) for (const d of r.dogs) used.add(d.name);
  return used;
}

function newRivalDog(s: KennelState, rng: Rng, grade: GradeId, n: number): RivalDog {
  const [lo, hi] = RV.edge;
  return {
    id: `d${n}`, name: generateName(rng, gameData, usedNames(s)), seed: rng.int(1, 0x7fffffff), grade,
    style: rng.pick(styleIds()), personality: rng.pick(persIds()), edge: lo + rng.next() * (hi - lo),
    starts: 0, wins: 0, vsYou: { ahead: 0, behind: 0 }, titles: [],
  };
}

/** The career's rivals, created the first time they're needed (from the kennel's seed). */
export function rivalsOf(s: KennelState): Rival[] {
  if (s.rivals?.length) return s.rivals;
  const rng = new Rng(hashSeed(s.seed, 'rivals'));
  const pool = [...RV.pool];
  for (let i = pool.length - 1; i > 0; i--) { const j = rng.int(0, i); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  s.rivals = [];
  pool.slice(0, RV.count).forEach((p, i) => {
    const r: Rival = { id: `r${i}`, owner: p.owner, kennel: p.kennel, nation: p.nation, colours: p.colours as [string, string], crest: p.crest, blurb: p.blurb, face: p.face, dogs: [], retired: [], season: seasonOf(s.day), seasonWins: 0 };
    s.rivals!.push(r);
    GRADES.forEach((g, k) => r.dogs.push(newRivalDog(s, rng.fork(`${i}-${k}`), g.id, k)));
  });
  s.honours ??= [];
  return s.rivals;
}

export const rivalEntryId = (r: Rival, d: RivalDog) => `${ENTRY_PREFIX}${r.id}:${d.id}`;
/** The rival and dog behind a race entry, if it's one of theirs. */
export function rivalOfEntry(s: KennelState, dogId: string): { rival: Rival; dog: RivalDog } | null {
  if (!dogId.startsWith(ENTRY_PREFIX)) return null;
  const [rid, did] = dogId.slice(ENTRY_PREFIX.length).split(':');
  const rival = (s.rivals ?? []).find((r) => r.id === rid);
  const dog = rival?.dogs.find((d) => d.id === did);
  return rival && dog ? { rival, dog } : null;
}

/** The racing dog a rival sends out: the same dog every time (its seed), at its grade's level. */
export function rivalGreyhound(r: Rival, d: RivalDog, quality: number): Greyhound {
  const g = generateGreyhound(new Rng(d.seed), gameData, { quality: quality + d.edge, spread: 6, style: d.style, personality: d.personality });
  return { ...g, id: rivalEntryId(r, d), name: d.name };
}

/** The grade a championship round draws rival dogs from. */
function champGrade(c: ChampLite, round: number): GradeId {
  if (c.grades?.length) return c.grades[c.grades.length - 1];
  const q = c.quality[round] ?? c.quality[0];
  let best = GRADES[0];
  for (const g of GRADES) if (Math.abs(g.quality - q) < Math.abs(best.quality - q)) best = g;
  return best.id;
}

/** Put rival dogs into a kennel race (never in the player's trap). Returns the rivals now running. */
export function injectRivals(s: KennelState, setup: RaceSetup, playerTrap: number, race: { kind: string; grade: GradeId; quality: number; champ?: string; round?: number }): Rival[] {
  const rivals = rivalsOf(s);
  const rng = new Rng(hashSeed(setup.seed, 'rivals-in-field'));
  const grade = race.kind === 'champ' && race.champ ? champGrade(CHAMPS.find((c) => c.id === race.champ)!, race.round ?? 0) : race.grade;
  const order = [...rivals];
  for (let i = order.length - 1; i > 0; i--) { const j = rng.int(0, i); [order[i], order[j]] = [order[j], order[i]]; }
  const n = Array.from({ length: RV.perRace }).filter(() => rng.chance(RV.perRaceChance)).length + (race.kind === 'champ' ? 1 : 0);
  const free = setup.entries.filter((e) => e.trap !== playerTrap);
  const running: Rival[] = [];
  for (const r of order.slice(0, Math.min(n, free.length))) {
    const d = r.dogs.find((x) => x.grade === grade);
    if (!d) continue;
    const e = free.splice(rng.int(0, free.length - 1), 1)[0];
    e.dog = rivalGreyhound(r, d, race.quality);
    running.push(r);
  }
  return running;
}

export interface RivalOutcome { beat: string[]; lostTo: string[]; rivalWon: boolean }

/** After a kennel race: rival dogs' records, head-to-heads, and championship honours. */
export function settleRivals(s: KennelState, setup: RaceSetup, result: RaceResult, playerTrap: number, race: { kind: string; champ?: string; round?: number }, playerName: string): RivalOutcome {
  const out: RivalOutcome = { beat: [], lostTo: [], rivalWon: false };
  s.honours ??= [];
  const season = seasonOf(s.day);
  const mine = result.order.find((o) => o.trap === playerTrap);
  for (const o of result.order) {
    const e = setup.entries.find((x) => x.trap === o.trap);
    const hit = e && rivalOfEntry(s, e.dog.id);
    if (!hit) continue;
    const { rival, dog } = hit;
    dog.starts++;
    if (o.position === 1) { dog.wins++; rival.seasonWins++; out.rivalWon = true; }
    if (mine) {
      if (o.position < mine.position) { dog.vsYou.ahead++; out.lostTo.push(dog.name); } else { dog.vsYou.behind++; out.beat.push(dog.name); }
    }
    if (race.kind === 'champ' && race.round === 2 && o.position === 1 && race.champ) {
      dog.titles.push(`${race.champ}@S${season}`);
      s.honours.push({ season, champ: race.champ, kennel: rival.kennel, dog: dog.name, mine: false, rivalId: rival.id });
    }
  }
  if (race.kind === 'champ' && race.round === 2 && mine?.position === 1 && race.champ) {
    s.honours.push({ season, champ: race.champ, kennel: s.name, dog: playerName, mine: true });
  }
  s.honours = s.honours.slice(-300);
  return out;
}

/** A new week: rivals win races of their own elsewhere. */
export function rivalsWeek(s: KennelState): void {
  const rng = new Rng(hashSeed(s.seed, `rivals-week-${s.day}`));
  const [lo, hi] = RV.weeklyWins;
  for (const r of rivalsOf(s)) r.seasonWins += rng.int(lo, hi);
}

/** The season just ended: rivals win the titles nobody claimed in your races, and their dogs move up a grade. */
export function rivalsSeasonEnd(s: KennelState, finished: number): string[] {
  const notes: string[] = [];
  const rivals = rivalsOf(s);
  s.honours ??= [];
  const rng = new Rng(hashSeed(s.seed, `rivals-season-${finished}`));
  for (const c of CHAMPS) {
    if (s.honours.some((h) => h.season === finished && h.champ === c.id)) continue;
    if (!rng.chance(RV.unclaimedToRivals)) {
      // One of the club's other kennels (not your rivals) takes it.
      s.honours.push({ season: finished, champ: c.id, kennel: rng.pick(RV.otherKennels), dog: generateName(rng, gameData, usedNames(s)), mine: false });
      continue;
    }
    const r = rng.pick(rivals);
    const d = r.dogs.find((x) => x.grade === champGrade(c, 2)) ?? r.dogs[0];
    d.titles.push(`${c.id}@S${finished}`);
    s.honours.push({ season: finished, champ: c.id, kennel: r.kennel, dog: d.name, mine: false, rivalId: r.id });
  }
  const pharaoh = s.honours.find((h) => h.season === finished && h.champ === 'pharaohsCup');
  if (pharaoh && !pharaoh.mine) notes.push(`${pharaoh.dog} (${pharaoh.kennel}) won the Pharaoh's Cup.`);
  for (const r of rivals) {
    const top = r.dogs.find((d) => d.grade === 'g1');
    if (top) r.retired = [{ name: top.name, wins: top.wins, titles: top.titles }, ...r.retired].slice(0, 6);
    const ids = GRADES.map((g) => g.id);
    r.dogs = r.dogs.filter((d) => d.grade !== 'g1').map((d) => ({ ...d, grade: ids[ids.indexOf(d.grade) + 1] }));
    r.dogs.unshift(newRivalDog(s, rng.fork(`new-${r.id}`), 'maiden', finished * 10 + 100 + Number(r.id.slice(1))));
    r.season = finished + 1;
    r.seasonWins = 0;
  }
  s.honours = s.honours.slice(-300);
  return notes;
}

export interface Standing { name: string; kennel: string; titles: number; wins: number; points: number; mine: boolean; rival?: Rival }

/** This season's owners' table: you and your rivals. */
export function standings(s: KennelState): Standing[] {
  const season = seasonOf(s.day);
  const titlesFor = (pred: (h: Honour) => boolean) => (s.honours ?? []).filter((h) => h.season === season && pred(h)).length;
  const ss = s.seasonStats?.season === season ? s.seasonStats : null;
  const rows: Standing[] = rivalsOf(s).map((r) => {
    const titles = titlesFor((h) => h.rivalId === r.id);
    return { name: r.owner, kennel: r.kennel, titles, wins: r.seasonWins, points: titles * RV.titleValue + r.seasonWins, mine: false, rival: r };
  });
  const myTitles = ss?.titles.length ?? 0;
  rows.push({ name: s.owner?.name ?? 'You', kennel: s.name, titles: myTitles, wins: ss?.wins ?? 0, points: myTitles * RV.titleValue + (ss?.wins ?? 0), mine: true });
  return rows.sort((a, b) => b.points - a.points || b.titles - a.titles);
}

/** A rival owner's portrait (saves from before portraits look theirs up in the pool). */
export const rivalFace = (r: Rival): number => r.face ?? RV.pool.find((p) => p.owner === r.owner)?.face ?? 0;

