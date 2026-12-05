// Bloodline rankings (docs/BLOODLINES.md): sires and dams ranked by what their offspring (and
// grandchildren) have won in your kennel. Proven parents give their litters a breeding-form boost.

import BL from '../data/bloodlines.json';
import type { CoatLook } from '../sim/genetics';
import type { KennelDog, KennelState } from './kennel';

export interface Line {
  id: string; name: string; sex: 'dog' | 'bitch'; stud: boolean; mine: boolean; look?: CoatLook;
  offspring: number; runners: number; winners: number; wins: number; titles: number; hall: number; earnings: number;
  grandWins: number; grandTitles: number; score: number; best: string | null; proven: boolean;
}

const childrenOf = (s: KennelState, id: string) => s.dogs.filter((d) => d.sireId === id || d.damId === id);
const pts = (d: KennelDog) => d.record.wins * BL.score.win + (d.titles?.length ?? 0) * BL.score.title + (d.hallOfFame ? BL.score.hall : 0);

function lineFor(s: KennelState, id: string): Line | null {
  const kids = childrenOf(s, id);
  if (!kids.length) return null;
  const parent = s.dogs.find((d) => d.id === id) ?? s.studs.find((d) => d.id === id);
  const reg = s.registry[id];
  const name = parent?.name ?? reg?.name ?? 'Unknown';
  const sex = (parent?.sex ?? reg?.sex ?? 'dog') as 'dog' | 'bitch';
  const grand = kids.flatMap((k) => childrenOf(s, k.id));
  const wins = kids.reduce((t, k) => t + k.record.wins, 0);
  const titles = kids.reduce((t, k) => t + (k.titles?.length ?? 0), 0);
  const winners = kids.filter((k) => k.record.wins > 0).length;
  const best = [...kids].sort((a, b) => pts(b) - pts(a))[0];
  const score = Math.round(kids.reduce((t, k) => t + pts(k), 0) + grand.reduce((t, g) => t + pts(g), 0) * BL.grandShare);
  return {
    id, name, sex, stud: parent?.origin === 'stud', mine: !!parent && parent.origin !== 'stud', look: parent?.look ?? reg?.look,
    offspring: kids.length, runners: kids.filter((k) => k.record.starts > 0).length, winners, wins, titles,
    hall: kids.filter((k) => k.hallOfFame).length, earnings: kids.reduce((t, k) => t + (k.record.earnings ?? 0), 0),
    grandWins: grand.reduce((t, g) => t + g.record.wins, 0), grandTitles: grand.reduce((t, g) => t + (g.titles?.length ?? 0), 0),
    score, best: best && pts(best) > 0 ? best.name : null,
    proven: titles >= BL.provenTitles || winners >= BL.provenWinners,
  };
}

/** Every sire and dam with offspring in your kennel, best line first. */
export function bloodlines(s: KennelState): { sires: Line[]; dams: Line[] } {
  const ids = new Set<string>();
  for (const d of s.dogs) { if (d.sireId) ids.add(d.sireId); if (d.damId) ids.add(d.damId); }
  const lines = [...ids].map((id) => lineFor(s, id)).filter((l): l is Line => !!l).sort((a, b) => b.score - a.score || b.wins - a.wins);
  return { sires: lines.filter((l) => l.sex === 'dog'), dams: lines.filter((l) => l.sex === 'bitch') };
}

/** Is this dog a proven parent? */
export const isProven = (s: KennelState, id: string) => lineFor(s, id)?.proven ?? false;
/** Breeding-form bonus for a pairing: provenBonus for each proven parent. */
export const provenBonus = (s: KennelState, sireId: string, damId: string) => (isProven(s, sireId) ? BL.provenBonus : 0) + (isProven(s, damId) ? BL.provenBonus : 0);

/** The kennel's dynasty: how many generations it has bred itself. */
export function dynastyDepth(s: KennelState): number {
  const bred = s.dogs.filter((d) => d.origin === 'bred');
  if (!bred.length) return 0;
  const depth = (d: KennelDog, seen = 0): number => {
    if (seen > 20) return 0;
    const parents = [d.sireId, d.damId].map((id) => s.dogs.find((x) => x.id === id && x.origin === 'bred')).filter(Boolean) as KennelDog[];
    return 1 + Math.max(0, ...parents.map((p) => depth(p, seen + 1)));
  };
  return Math.max(...bred.map((d) => depth(d)));
}
