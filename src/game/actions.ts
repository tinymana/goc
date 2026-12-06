// Every change to a kennel is one of these named actions (docs/ONLINE.md). The phone applies an
// action at once and sends it to the club's server, which applies the same action, with the same
// code, to its own copy of the kennel. The server's copy is the real one: a phone that sends
// something the rules don't allow, or whose kennel no longer matches, gets the server's copy back.
//
// So an action carries only what the owner chose (which dog, which food, which pups to keep, the
// buttons pressed in a race). Anything that decides an outcome (seeds, odds, race results, purses)
// is worked out from the kennel itself, or by the server.

import gameData from '../data';
import type { RaceInput } from '../sim/types';
import { slotAt, type BetKind } from './channel';
import { advanceDay, buyDog, ensureMarket } from './career';
import { resolveEncounter, settleWager } from './encounters';
import { FACILITY_IDS, STAFF_IDS, buildFacility, hireStaff, releaseStaff, type FacilityId, type StaffId } from './facilities';
import {
  KENNEL_RULES as K, applyTraining, breed, buyExotic, chooseStarter, feed, feedExotic, findDog, finishLitter, giveTreat, giveWater,
  namingScroll, pet, placeBet, raiseToRacingAge, recordRace, retire, setDogName, settleBets, trainBlock,
  type ExerciseId, type ExoticId, type FoodId, type KennelDog, type KennelState, type OwnerProfile,
} from './kennel';
import { runKennelRace, validVenue, type Venue } from './kennelRace';
import { buyKit } from './kit';
import { cardsAfterRace, retiredTier, strikeCard } from './cards';
import { CHAMPIONSHIPS, calendarOf, enterChampionship, gradeInfo, settleKennelRace, withdraw, type ChampId } from './racing';
import { generateRaceSetup } from '../sim/generate';
import { runRace } from '../sim/race';
import { sanitizeInputs } from '../sim/multiplayer';
import { currentRecord, updateRecord } from './records';
import { settleRivals } from './rivals';
import { MAX_RACE_TICKS } from './kennelRace';

export type KennelAction =
  | { t: 'starter'; dogId: string; owner: OwnerProfile; kennelName: string }
  | { t: 'profile'; owner: OwnerProfile; kennelName: string }
  | { t: 'feed'; dogId: string; food: FoodId }
  | { t: 'buyExotic'; food: ExoticId }
  | { t: 'feedExotic'; dogId: string; food: ExoticId }
  | { t: 'water'; dogId: string }
  | { t: 'pet'; dogId: string }
  | { t: 'treat'; dogId: string }
  | { t: 'train'; dogId: string; ex: ExerciseId; score: number }
  | { t: 'endDay' }
  | { t: 'raise'; dogId: string }
  | { t: 'retire'; dogId: string; route: 'retired' | 'rehomed' }
  | { t: 'name'; dogId: string; draw: number; pick: number }
  | { t: 'breed'; sire: string; dam: string }
  | { t: 'keepPups'; keep: string[] }
  | { t: 'enterChamp'; dogId: string; champ: ChampId }
  | { t: 'withdraw'; dogId: string }
  | { t: 'build'; facility: FacilityId }
  | { t: 'hire'; staff: StaffId }
  | { t: 'release'; staff: StaffId }
  | { t: 'market' }
  | { t: 'buy'; lot: string }
  | { t: 'encounter'; choice: string }
  | { t: 'seenSeason' }
  | { t: 'seenStanding'; tier: string }
  | { t: 'bet'; slot: number; kind: BetKind; picks: number[]; stake: number }
  | { t: 'settleBets'; slots: number[] }
  | { t: 'newRivals' }
  | { t: 'race'; dogId: string; venue: Venue; simOnly: boolean; inputs: RaceInput[]; quit?: boolean }
  | { t: 'quickRace'; fieldSeed: number; raceSeed: number; trackId: string; distance: number; playerTrap: number; simOnly: boolean; inputs: RaceInput[]; quit?: boolean }
  | { t: 'onlineRace'; dogId: string; roomId: string }
  | { t: 'buyKit'; dogId: string; item: string };

export interface ActionCtx {
  /** Milliseconds since 1970: the phone's clock, or the server's when it replays. */
  now: number;
  /** The official result of an online race for this owner (the server reads its own; the phone has the room's). */
  online?: (roomId: string) => { dogId: string; position: number; time: number } | null;
  /** The Race Channel's race seed for a slot, once it is known. */
  channelSeed: (slot: number) => number | null;
  /** True when the server replays: shortcuts that only exist for offline play are refused. */
  server?: boolean;
}

/** The rules said no: the server stops there and sends its copy back. */
export class ActionError extends Error {}
const no = (why: string): never => {
  throw new ActionError(why);
};

const isStr = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

function dogOf(s: KennelState, id: unknown, o: { active?: boolean; studsToo?: boolean } = {}): KennelDog {
  if (!isStr(id)) no('Which dog?');
  const d = findDog(s, id as string);
  if (!d || (!o.studsToo && !s.dogs.includes(d))) no('That dog is not in this kennel.');
  if (o.active && d!.status !== 'active') no(`${d!.name} is retired.`);
  return d!;
}

const HEX = /^#[0-9a-f]{6}$/i;
function cleanOwner(o: unknown): OwnerProfile {
  const v = (o ?? {}) as Partial<OwnerProfile>;
  const name = typeof v.name === 'string' ? v.name.trim().slice(0, 24) : '';
  if (!name) no('Your owner needs a name.');
  const colours = Array.isArray(v.colours) && v.colours.length === 2 && v.colours.every((c) => typeof c === 'string' && HEX.test(c)) ? (v.colours as [string, string]) : (['#1d4ed8', '#facc15'] as [string, string]);
  const out: OwnerProfile = {
    name, colours,
    nation: typeof v.nation === 'string' && /^[A-Za-z]{2}$/.test(v.nation) ? v.nation.toUpperCase() : 'GB',
    crest: typeof v.crest === 'string' && /^[a-z]{2,12}$/.test(v.crest) ? v.crest : 'paw',
  };
  if (isInt(v.face, 0, 999)) out.face = v.face;
  if (typeof v.prefix === 'string' && gameData.names.prefixes.includes(v.prefix)) out.prefix = v.prefix;
  return out;
}
const cleanKennelName = (n: unknown) => (typeof n === 'string' ? n.trim().slice(0, 32) : '');

/**
 * Applies one action to the kennel. Returns what the screens show (messages, results).
 * Throws ActionError when the rules don't allow it (the kennel is left as it was by the caller).
 */
export function applyAction(s: KennelState, a: KennelAction, ctx: ActionCtx): unknown {
  switch (a.t) {
    case 'starter': {
      if (!s.starterOffer?.length) no('Your kennel is already set up.');
      const d = chooseStarter(s, String(a.dogId), cleanOwner(a.owner), cleanKennelName(a.kennelName));
      if (!d) no('That starter is not on offer.');
      return d;
    }
    case 'profile': {
      s.owner = cleanOwner(a.owner);
      s.name = cleanKennelName(a.kennelName) || s.name;
      return null;
    }
    case 'feed': {
      dogOf(s, a.dogId);
      if (!K.foods.some((f) => f.id === a.food)) no('No such food.');
      return feed(s, a.dogId, a.food);
    }
    case 'buyExotic':
      if (!K.exoticFoods.some((f) => f.id === a.food)) no('No such food.');
      return buyExotic(s, a.food);
    case 'feedExotic':
      dogOf(s, a.dogId);
      if (!K.exoticFoods.some((f) => f.id === a.food)) no('No such food.');
      return feedExotic(s, a.dogId, a.food);
    case 'water':
      dogOf(s, a.dogId);
      return giveWater(s, a.dogId);
    case 'pet':
      dogOf(s, a.dogId);
      return pet(s, a.dogId);
    case 'treat':
      dogOf(s, a.dogId);
      return giveTreat(s, a.dogId);
    case 'train': {
      const d = dogOf(s, a.dogId, { active: true });
      if (!(a.ex in K.exercises)) no('No such exercise.');
      const block = trainBlock(d, a.ex);
      if (block) no(block);
      const score = typeof a.score === 'number' && Number.isFinite(a.score) ? Math.min(1, Math.max(0, a.score)) : 0;
      return applyTraining(s, a.dogId, a.ex, score);
    }
    case 'endDay':
      return advanceDay(s);
    case 'raise': {
      // A prototype shortcut from before the career calendar: offline careers only.
      if (ctx.server) no('Pups grow up day by day in an online kennel.');
      dogOf(s, a.dogId);
      raiseToRacingAge(s, a.dogId);
      return null;
    }
    case 'retire': {
      const d = dogOf(s, a.dogId, { active: false });
      if (a.route !== 'retired' && a.route !== 'rehomed') no('Retire or rehome?');
      if (d.status === 'rehomed' || (d.status === 'retired' && a.route === 'retired')) no(`${d.name} has already retired.`);
      const wasRacing = d.status === 'active';
      const hall = retire(s, a.dogId, a.route);
      if (wasRacing) strikeCard(s, d, 'retired', 'Retirement', retiredTier(d));
      if (hall) strikeCard(s, d, 'legend');
      return hall;
    }
    case 'name': {
      dogOf(s, a.dogId);
      if (!isInt(a.draw, 0, 500) || !isInt(a.pick, 0, 9)) no('Choose a name from the scroll.');
      const name = namingScroll(s, a.dogId, a.draw)[a.pick];
      if (!name) no('Choose a name from the scroll.');
      setDogName(s, a.dogId, name!);
      return name;
    }
    case 'breed': {
      dogOf(s, a.sire, { studsToo: true });
      dogOf(s, a.dam, { studsToo: true });
      try {
        return breed(s, a.sire, a.dam);
      } catch (e) {
        return no((e as Error).message);
      }
    }
    case 'keepPups': {
      if (!s.litter) no('No litter to choose from.');
      const keep = Array.isArray(a.keep) ? a.keep.filter((x) => typeof x === 'string') : [];
      return finishLitter(s, keep);
    }
    case 'enterChamp': {
      dogOf(s, a.dogId);
      if (!CHAMPIONSHIPS.some((c) => c.id === a.champ)) no('No such championship.');
      return enterChampionship(s, a.dogId, a.champ);
    }
    case 'withdraw':
      dogOf(s, a.dogId);
      withdraw(s, a.dogId);
      return null;
    case 'build':
      if (!FACILITY_IDS.includes(a.facility)) no('No such facility.');
      return buildFacility(s, a.facility);
    case 'hire':
      if (!STAFF_IDS.includes(a.staff)) no('No such job.');
      return hireStaff(s, a.staff);
    case 'release':
      if (!STAFF_IDS.includes(a.staff)) no('No such job.');
      return releaseStaff(s, a.staff);
    case 'market':
      return ensureMarket(s);
    case 'buy':
      if (!isStr(a.lot)) no('Which dog?');
      return buyDog(s, a.lot);
    case 'encounter':
      if (!isStr(a.choice, 24)) no('Which choice?');
      return resolveEncounter(s, a.choice);
    case 'seenSeason':
      if (s.lastSeason) s.lastSeason.seen = true;
      return null;
    case 'seenStanding':
      if (!isStr(a.tier, 24)) no('Which tier?');
      s.standingSeen = a.tier;
      return null;
    case 'bet':
      return placeBet(s, { slot: a.slot, kind: a.kind, picks: a.picks, stake: a.stake }, ctx.now);
    case 'settleBets': {
      const now = slotAt(ctx.now);
      const slots = Array.isArray(a.slots) ? a.slots.filter((x) => Number.isInteger(x) && x <= now + 1).slice(0, 60) : [];
      return settleBets(s, ctx.now, slots, ctx.channelSeed);
    }
    case 'newRivals':
      s.fieldRolls = (s.fieldRolls ?? 0) + 1;
      return null;
    case 'race': {
      const d = dogOf(s, a.dogId, { active: true });
      const ran = runKennelRace(s, a.dogId, { simOnly: !!a.simOnly, venue: validVenue(a.venue), inputs: a.inputs, quit: !!a.quit });
      if (!ran) no(`${d.name} can't race today.`);
      const { setup, trap, result } = ran!;
      const winsBefore = d.record.wins;
      const rec = updateRecord(s, setup, result, trap, true, calendarOf(s.day).season);
      const mine = result.order.find((x) => x.trap === trap)!;
      const outcome = settleKennelRace(s, a.dogId, mine.position, mine.time);
      const rivals = outcome ? settleRivals(s, setup, result, trap, outcome.race, d.name) : null;
      const wager = outcome ? settleWager(s, a.dogId, mine.position) : null;
      if (outcome && wager) outcome.note = `${outcome.note} ${wager}`;
      const cards = cardsAfterRace(s, a.dogId, {
        winsBefore, record: !!rec?.mine, title: outcome?.title ?? null,
        promotedTo: outcome?.promoted ? gradeInfo(outcome.gradeAfter).name : null, topGrade: !!outcome?.promoted && outcome.gradeAfter === 'g1',
      });
      return { setup, trap, result, outcome, rivals, cards };
    }
    case 'quickRace': {
      // A race with nobody's dog: it can only set a track record in this career.
      if (!isInt(a.fieldSeed, 0, 0xffffffff) || !isInt(a.raceSeed, 0, 0xffffffff) || !isInt(a.playerTrap, 1, 8)) no('No such race.');
      if (!gameData.tracks[a.trackId]) no('No such raceway.');
      const base = generateRaceSetup(a.fieldSeed, gameData, { playerTrap: a.playerTrap, simulationOnly: !!a.simOnly, trackId: a.trackId, distance: a.distance, weather: 'auto' });
      const setup = { ...base, seed: a.raceSeed, record: currentRecord(s, base.trackId, base.distance)?.time };
      const cpu = a.simOnly || a.quit;
      const run = cpu ? { ...setup, entries: setup.entries.map((e) => ({ ...e, controller: 'cpu' as const })) } : setup;
      const result = runRace(run, gameData, cpu ? [] : sanitizeInputs(Array.isArray(a.inputs) ? a.inputs : [], run, MAX_RACE_TICKS));
      return updateRecord(s, setup, result, a.playerTrap, false, calendarOf(s.day).season);
    }
    case 'onlineRace': {
      dogOf(s, a.dogId);
      const r = ctx.online?.(String(a.roomId)) ?? null;
      if (!r || r.dogId !== a.dogId) no('No official result for that race.');
      const d = findDog(s, a.dogId)!;
      const winsBefore = d.record.wins, onlineWinsBefore = d.record.onlineWins ?? 0;
      const won = recordRace(s, a.dogId, r!.position, r!.time, String(a.roomId));
      cardsAfterRace(s, a.dogId, { winsBefore, onlineWinsBefore });
      return won;
    }
    case 'buyKit': {
      const d = dogOf(s, a.dogId, { active: false });
      if (d.status === 'rehomed') no(`${d.name} has a loving home now.`);
      if (!isStr(a.item, 24)) no('Not in the shop.');
      return buyKit(s, d, a.item);
    }
    default:
      return no(`Unknown action ${(a as { t: string }).t}`);
  }
}

/** Applies actions in order. Stops at the first the rules refuse; returns how many were applied. */
export function applyActions(s: KennelState, actions: KennelAction[], ctx: ActionCtx): { applied: number; error: string | null } {
  let applied = 0;
  for (const a of actions) {
    const before = structuredClone(s);
    try {
      applyAction(s, a, ctx);
      applied++;
    } catch (e) {
      // Put the kennel back as it was before the refused action.
      for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k];
      Object.assign(s, before);
      return { applied, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { applied, error: null };
}

/**
 * A fingerprint of a kennel that ignores key order (the server's database may reorder keys):
 * the phone and the server compare it after every batch of actions.
 */
export function kennelHash(s: KennelState): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const feed = (str: string) => {
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 15);
    }
  };
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== 'object') {
      feed(v === undefined ? 'u' : typeof v === 'number' && !Number.isFinite(v) ? 'null' : JSON.stringify(v) ?? 'u');
      return;
    }
    if (Array.isArray(v)) {
      feed('[');
      for (const x of v) {
        walk(x === undefined ? null : x);
        feed(',');
      }
      feed(']');
      return;
    }
    feed('{');
    for (const k of Object.keys(v as object).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x === undefined) continue;
      feed(JSON.stringify(k));
      feed(':');
      walk(x);
      feed(',');
    }
    feed('}');
  };
  walk(s);
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
