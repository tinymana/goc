// Career cards (docs/CARDS.md): a collectible card is struck at each milestone of a dog's career (first
// win, promotions, Grade 1, titles, track records, a first online win, retirement, the Hall of Fame)
// and kept in the album for good. Values in src/data/cards.json.

import C from '../data/cards.json';
import type { CoatLook } from '../sim/genetics';
import { findDog, rating, type KennelDog, type KennelState } from './kennel';
import { calendarOf, gradeInfo, gradeOf } from './racing';

export type CardTier = keyof typeof C.tiers;
export type CardKind = keyof typeof C.kinds;
export interface CareerCard {
  id: string;
  dogId: string;
  name: string;
  look: CoatLook;
  kind: CardKind;
  tier: CardTier;
  /** "Promoted to Grade 2", "Derby Champion"… */
  label: string;
  day: number;
  season: number;
  /** The dog at that moment. */
  stats: { rating: number; starts: number; wins: number; best: number | null; earnings: number; grade: string; titles: number };
}
export const CARD_TIERS = C.tiers as Record<CardTier, { label: string; order: number }>;
export const CARD_KINDS = C.kinds as Record<CardKind, { label: string; tier: CardTier }>;

/** Strikes a card for a milestone, once per dog, kind and label. Returns it, or null if it already exists. */
export function strikeCard(s: KennelState, d: KennelDog, kind: CardKind, label?: string, tier?: CardTier): CareerCard | null {
  s.cards ??= [];
  const lab = label ?? CARD_KINDS[kind].label;
  const id = `${d.id}:${kind}:${lab}`;
  if (s.cards.some((c) => c.id === id)) return null;
  const card: CareerCard = {
    id, dogId: d.id, name: d.name, look: structuredClone(d.look), kind, tier: tier ?? CARD_KINDS[kind].tier, label: lab,
    day: s.day, season: calendarOf(s.day).season,
    stats: {
      rating: rating(d), starts: d.record.starts, wins: d.record.wins, best: d.record.bestTime, earnings: d.record.earnings ?? 0,
      grade: gradeInfo(gradeOf(d)).name, titles: d.titles?.length ?? 0,
    },
  };
  s.cards.push(card);
  if (s.cards.length > C.maxCards) s.cards.splice(0, s.cards.length - C.maxCards);
  return card;
}

/** A retirement card's tier: by wins and titles over the whole career. */
export function retiredTier(d: KennelDog): CardTier {
  const pts = d.record.wins + (d.titles?.length ?? 0) * C.retiredTier.titleWorth;
  return pts >= C.retiredTier.gold ? 'gold' : pts >= C.retiredTier.silver ? 'silver' : 'bronze';
}

/** After a kennel or online race: cards for whatever the race just achieved. */
export function cardsAfterRace(s: KennelState, dogId: string, o: { winsBefore: number; onlineWinsBefore?: number; promotedTo?: string | null; topGrade?: boolean; title?: string | null; record?: boolean }): CareerCard[] {
  const d = findDog(s, dogId);
  if (!d) return [];
  const out: (CareerCard | null)[] = [];
  if (o.winsBefore === 0 && d.record.wins > 0) out.push(strikeCard(s, d, 'firstWin'));
  if (o.onlineWinsBefore === 0 && (d.record.onlineWins ?? 0) > 0) out.push(strikeCard(s, d, 'onlineWin'));
  if (o.topGrade) out.push(strikeCard(s, d, 'topGrade', 'Grade 1'));
  else if (o.promotedTo) out.push(strikeCard(s, d, 'promotion', `Promoted to ${o.promotedTo}`));
  if (o.title) out.push(strikeCard(s, d, 'title', `${o.title} Champion`));
  if (o.record) out.push(strikeCard(s, d, 'record'));
  return out.filter((c): c is CareerCard => !!c);
}

/** The album: newest first, or one dog's cards. */
export const album = (s: KennelState) => [...(s.cards ?? [])].reverse();
export const cardsOf = (s: KennelState, dogId: string) => (s.cards ?? []).filter((c) => c.dogId === dogId);
