// Kennel upgrades and staff (docs/FACILITIES.md): facilities bought level by level, staff paid
// weekly. Values in src/data/facilities.json. The bonuses are read by kennel.ts (capacity, training,
// recovery, litters, the kennel hand) and wages are paid each Monday by career.ts.

import F from '../data/facilities.json';
import type { KennelState } from './kennel';

export type FacilityId = keyof typeof F.facilities;
export type StaffId = keyof typeof F.staff;
export const FACILITIES = F.facilities as Record<FacilityId, { name: string; icon: string; blurb: string; levels: { cost?: number; value: number; label: string }[] }>;
export const STAFF = F.staff as Record<StaffId, { name: string; icon: string; face: number; wage: number; blurb: string; training?: number; recovery?: number; condition?: number }>;
export const FACILITY_IDS = Object.keys(FACILITIES) as FacilityId[];
export const STAFF_IDS = Object.keys(STAFF) as StaffId[];

export const levelOf = (s: KennelState, f: FacilityId) => Math.min(s.facilities?.[f] ?? 0, FACILITIES[f].levels.length - 1);
const valueOf = (s: KennelState, f: FacilityId) => FACILITIES[f].levels[levelOf(s, f)].value;
export const hasStaff = (s: KennelState, id: StaffId) => (s.staff ?? []).includes(id);

/** Places in the kennel for racing dogs. */
export const capacityOf = (s: KennelState) => valueOf(s, 'kennelBlock');
/** Pups you can keep from a litter. */
export const keepMaxOf = (s: KennelState) => valueOf(s, 'whelping');
/** Training gains multiplier: the gallops and the head trainer. */
export const trainingMultOf = (s: KennelState) => valueOf(s, 'gallops') * (hasStaff(s, 'trainer') ? STAFF.trainer.training ?? 1 : 1);
/** Overnight recovery multiplier: the rest barn and the vet. */
export const recoveryMultOf = (s: KennelState) => valueOf(s, 'recoveryBarn') * (hasStaff(s, 'vet') ? STAFF.vet.recovery ?? 1 : 1);
/** Extra condition each night from the vet. */
export const conditionBonusOf = (s: KennelState) => (hasStaff(s, 'vet') ? STAFF.vet.condition ?? 0 : 0);
export const weeklyWages = (s: KennelState) => (s.staff ?? []).reduce((t, id) => t + (STAFF[id]?.wage ?? 0), 0);

export interface FacilityResult { ok: boolean; message: string }

/** The next level of a facility, if there is one. */
export function nextLevel(s: KennelState, f: FacilityId) {
  return FACILITIES[f].levels[levelOf(s, f) + 1] ?? null;
}

export function buildFacility(s: KennelState, f: FacilityId): FacilityResult {
  const next = nextLevel(s, f);
  if (!next) return { ok: false, message: `The ${FACILITIES[f].name} is fully built.` };
  const cost = next.cost ?? 0;
  if (s.credits < cost) return { ok: false, message: `You need ${cost.toLocaleString()} guineas to upgrade the ${FACILITIES[f].name}.` };
  s.credits -= cost;
  s.facilities = { ...(s.facilities ?? {}), [f]: levelOf(s, f) + 1 };
  return { ok: true, message: `${FACILITIES[f].name} upgraded: ${next.label}.` };
}

/** Hire a member of staff: their first week's wage is paid now. */
export function hireStaff(s: KennelState, id: StaffId): FacilityResult {
  const st = STAFF[id];
  if (hasStaff(s, id)) return { ok: false, message: `Your ${st.name} is already on the team.` };
  if (s.credits < st.wage) return { ok: false, message: `You need ${st.wage} guineas for the ${st.name}'s first week.` };
  s.credits -= st.wage;
  s.staff = [...(s.staff ?? []), id];
  return { ok: true, message: `Welcome aboard: your new ${st.name} starts today.` };
}

export function releaseStaff(s: KennelState, id: StaffId): FacilityResult {
  if (!hasStaff(s, id)) return { ok: false, message: 'Not on the team.' };
  s.staff = (s.staff ?? []).filter((x) => x !== id);
  return { ok: true, message: `Your ${STAFF[id].name} has moved on, with your thanks.` };
}

/** Monday: pay the staff. Anyone you can't pay leaves. Returns notes for the day summary. */
export function payWages(s: KennelState): string[] {
  const notes: string[] = [];
  const kept: StaffId[] = [];
  let paid = 0;
  for (const id of s.staff ?? []) {
    const wage = STAFF[id]?.wage ?? 0;
    if (s.credits >= wage) {
      s.credits -= wage;
      paid += wage;
      kept.push(id);
    } else notes.push(`You couldn't pay your ${STAFF[id].name}, so they've left.`);
  }
  s.staff = kept;
  if (paid) notes.unshift(`Staff wages paid: ${paid} guineas.`);
  return notes;
}
