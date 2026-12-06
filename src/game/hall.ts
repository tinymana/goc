// The Hall of Fame and the trophy room (docs/HALL_OF_FAME.md). Pure: reads the kennel, changes
// nothing except `induct`, which marks a retiring dog as inducted. Values in src/data/hall.json.

import H from '../data/hall.json';
import R from '../data/racing.json';
import type { KennelDog, KennelState } from './kennel';

type ChampId = 'puppyCup' | 'silverCollar' | 'veterans' | 'derby' | 'pharaohsCup' | 'suezSprint' | 'sharmDiamond' | 'aswanMarathon';
interface ChampInfo { id: ChampId; name: string; short: string; icon: string }
export const HALL_CHAMPS = R.championships.list as unknown as ChampInfo[];

const seasonOf = (t: string) => {
  const when = t.split('@')[1] ?? '';
  return when.startsWith('S') ? Number(when.slice(1)) : null;
};
const champOf = (t: string) => t.split('@')[0] as ChampId;

/** A dog's fame: wins, places, titles (the Pharaoh's Cup counts extra) and online wins. */
export function fame(d: KennelDog): number {
  const F = H.fame;
  const r = d.record;
  const titles = d.titles ?? [];
  const pharaoh = titles.filter((t) => champOf(t) === 'pharaohsCup').length;
  return Math.round(r.wins * F.win + (r.seconds + r.thirds) * F.place + titles.length * F.title + pharaoh * F.pharaohBonus + (r.onlineWins ?? 0) * F.online);
}

/** Good enough for the Hall: enough fame, or a Pharaoh's Cup winner. Stud-book dogs aren't ours to induct. */
export function hallWorthy(d: KennelDog): boolean {
  if (d.origin === 'stud') return false;
  if (H.pharaohAuto && (d.titles ?? []).some((t) => champOf(t) === 'pharaohsCup')) return true;
  return fame(d) >= H.threshold;
}

/** Mark a dog that has left racing as inducted (once). Returns true if it was inducted now. */
export function induct(d: KennelDog, day: number, season: number): boolean {
  if (d.hallOfFame || d.status === 'active' || !hallWorthy(d)) return false;
  d.hallOfFame = { day, season };
  return true;
}

export const inductees = (s: KennelState) =>
  s.dogs.filter((d) => d.hallOfFame).sort((a, b) => a.hallOfFame!.day - b.hallOfFame!.day || fame(b) - fame(a));

/** Racing dogs already good enough for the Hall when they retire. */
export const legendsInWaiting = (s: KennelState) => s.dogs.filter((d) => d.status === 'active' && hallWorthy(d)).sort((a, b) => fame(b) - fame(a));

export interface Trophy { champ: ChampInfo; wins: { dogId: string; dogName: string; season: number | null }[] }

/** Every championship your kennel has won, by championship (newest first inside each). */
export function trophyCabinet(s: KennelState): Trophy[] {
  return HALL_CHAMPS.map((champ) => ({
    champ,
    wins: s.dogs
      .flatMap((d) => (d.titles ?? []).filter((t) => champOf(t) === champ.id).map((t) => ({ dogId: d.id, dogName: d.name, season: seasonOf(t) })))
      .sort((a, b) => (b.season ?? 0) - (a.season ?? 0)),
  }));
}

export interface KennelRecord { label: string; dog: string; value: string }

/** The kennel's record book: who did the most, and the kennel's totals. */
export function kennelRecords(s: KennelState): { records: KennelRecord[]; totals: { label: string; value: string }[] } {
  const dogs = s.dogs.filter((d) => d.origin !== 'stud' && d.record.starts > 0);
  const best = (label: string, f: (d: KennelDog) => number, fmt: (v: number) => string): KennelRecord | null => {
    let top: KennelDog | null = null;
    for (const d of dogs) if (f(d) > 0 && (!top || f(d) > f(top))) top = d;
    return top ? { label, dog: top.name, value: fmt(f(top)) } : null;
  };
  const records = [
    best('Most wins', (d) => d.record.wins, (v) => `${v}`),
    best('Most titles', (d) => d.titles?.length ?? 0, (v) => `${v}`),
    best('Most fame', fame, (v) => `${v}`),
    best('Most prize money', (d) => d.record.earnings ?? 0, (v) => `${v.toLocaleString()} gns`),
    best('Most starts', (d) => d.record.starts, (v) => `${v}`),
    best('Best strike rate (10+ starts)', (d) => (d.record.starts >= 10 ? d.record.wins / d.record.starts : 0), (v) => `${Math.round(v * 100)}%`),
    best('Most online wins', (d) => d.record.onlineWins ?? 0, (v) => `${v}`),
    best('Most litters', (d) => d.litters, (v) => `${v}`),
  ].filter((x): x is KennelRecord => !!x);
  const sum = (f: (d: KennelDog) => number) => dogs.reduce((t, d) => t + f(d), 0);
  const totals = [
    { label: 'Starts', value: `${sum((d) => d.record.starts)}` },
    { label: 'Wins', value: `${sum((d) => d.record.wins)}` },
    { label: 'Titles', value: `${sum((d) => d.titles?.length ?? 0)}` },
    { label: 'Prize money', value: `${sum((d) => d.record.earnings ?? 0).toLocaleString()} gns` },
    { label: 'Hall of Famers', value: `${s.dogs.filter((d) => d.hallOfFame).length}` },
  ];
  return { records, totals };
}
