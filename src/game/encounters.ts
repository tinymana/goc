// Paddock encounters (docs/ENCOUNTERS.md), after Vegas Stakes: people who turn up at the kennel.
// A prince who wants your star dog, friends, scammers, thieves, a charming admirer (who may be a
// rival's spy), a mentor, and owners who want a side wager. Deterministic (the kennel's seed and the
// day); values and names in src/data/encounters.json.

import E from '../data/encounters.json';
import FACES from '../data/faces.json';
import { Rng, hashSeed } from '../sim/rng';
import { activeDogs, findDog, type KennelDog, type KennelState } from './kennel';
import { hasStaff, levelOf } from './facilities';
import { rivalsOf } from './rivals';
import { adjustStanding, encounterMult, ziziRealChance } from './standing';

export type EncounterKind = keyof typeof E.encounters;
export interface Choice { id: string; label: string }
export interface Encounter { kind: EncounterKind; day: number; face: number; name: string; text: string; choices: Choice[]; dogId?: string; amount?: number; stake?: number; side?: 'with' | 'against'; rivalId?: string; product?: number; voice?: string }
export interface Wager { dogId: string; stake: number; side: 'with' | 'against'; by: string; face: number; day: number }
export interface Person { name: string; face: number; since: number }
export interface EncounterState {
  pending: Encounter | null; lastDay: number; log: { day: number; kind: EncounterKind; name: string; outcome: string }[];
  friends: Person[]; sweetheart: Person | null; wager: Wager | null; coaching: { sessions: number; mult: number } | null;
}

const X = E.encounters;
export const encountersOf = (s: KennelState): EncounterState => (s.encounters ??= { pending: null, lastDay: 0, log: [], friends: [], sweetheart: null, wager: null, coaching: null });

const valueOf = (d: KennelDog) => 400 + d.record.wins * 100 + (d.titles?.length ?? 0) * 1000;
const round10 = (v: number) => Math.round(v / 10) * 10;
function star(s: KennelState): KennelDog | null {
  return [...activeDogs(s)].filter((d) => !d.away).sort((a, b) => valueOf(b) - valueOf(a))[0] ?? null;
}
function pickFace(rng: Rng, spec: number | string): number {
  if (typeof spec === 'number') return spec;
  if (spec === 'rough') return rng.pick(FACES.rough);
  const avoid = new Set([...FACES.rough, ...FACES.officers]);
  let f = rng.int(0, FACES.count - 1);
  for (let i = 0; i < 20 && avoid.has(f); i++) f = rng.int(0, FACES.count - 1);
  return f;
}

/** A new day: maybe someone turns up. Returns a note for the day summary (the card shows in the kennel). */
export function maybeEncounter(s: KennelState): string | null {
  const st = encountersOf(s);
  if (st.pending || s.day - st.lastDay < E.minDaysBetween || !activeDogs(s).length) return null;
  const rng = new Rng(hashSeed(s.seed, `encounter-${s.day}`));
  if (!rng.chance(E.dailyChance)) return null;
  const best = star(s);
  if (!best) return null; // every dog is away: nobody to visit about
  const kinds = (Object.keys(X) as EncounterKind[]).filter((k) => {
    if (k === 'prince') return !!best && best.record.wins >= X.prince.starWins;
    if (k === 'wager') return !st.wager && !!best && s.credits >= X.wager.stakes[0];
    if (k === 'admirer') return !st.sweetheart;
    if (k === 'scammer') return s.credits >= X.scammer.cost;
    return !!best;
  });
  if (!kinds.length) return null;
  // Club Standing changes who comes calling.
  const weight = (k: EncounterKind) => X[k].weight * encounterMult(s, k);
  const total = kinds.reduce((t, k) => t + weight(k), 0);
  let r = rng.next() * total, kind = kinds[0];
  for (const k of kinds) { r -= weight(k); if (r < 0) { kind = k; break; } }
  const e = build(s, kind, rng, best!);
  st.pending = e;
  st.lastDay = s.day;
  return kind === 'thief' ? 'Trouble at the kennel last night!' : `${e.name} is at the kennel gate, asking for you.`;
}

function build(s: KennelState, kind: EncounterKind, rng: Rng, best: KennelDog): Encounter {
  const base = { kind, day: s.day, dogId: best.id };
  switch (kind) {
    case 'prince': {
      const amount = round10(valueOf(best) * X.prince.offerMult);
      return { ...base, face: X.prince.face, name: X.prince.name, amount,
        text: `"Your ${best.name} runs like the desert wind. I collect only the finest. ${amount.toLocaleString()} guineas, today, and the dog lives like royalty in my palace kennels."`,
        choices: [{ id: 'sell', label: `Sell ${best.name} · ${amount.toLocaleString()} gns` }, { id: 'counter', label: 'Ask for more' }, { id: 'decline', label: 'Not for sale' }] };
    }
    case 'friend':
      return { ...base, face: X.friend.face, name: X.friend.name,
        text: `"Bonjour! I'm Colette. I've watched your dogs from the rail all season, they are magnifique. Do you have time for a mint tea? I know a thing or two about greyhounds."`,
        choices: [{ id: 'tea', label: `Share a mint tea · ${X.friend.cost} gns` }, { id: 'decline', label: 'Too busy today' }] };
    case 'scammer': {
      const S = X.scammer;
      const product = rng.int(0, S.products.length - 1);
      const pr = S.products[product];
      return { ...base, face: S.face, name: S.name, amount: S.cost, product,
        text: `"${pr.pitch.replace('{dog}', best.name)} For you? ${S.cost} guineas."`,
        choices: [{ id: 'buy', label: `Buy ${pr.item} · ${S.cost} gns` }, { id: 'stewards', label: 'Call the stewards' }, { id: 'decline', label: 'No thanks, Zizi' }] };
    }
    case 'thief': {
      const guarded = hasStaff(s, 'hand') || levelOf(s, 'kennelBlock') >= 2;
      const name = rng.pick(E.names.rough);
      if (guarded) {
        return { ...base, face: pickFace(rng, X.thief.face), name,
          text: `${name} tried to sneak into the kennel last night after ${best.name}. ${hasStaff(s, 'hand') ? 'Your kennel hand' : 'The new kennel block\'s locks'} saw him off. Everyone's safe and sound.`,
          choices: [{ id: 'ok', label: 'Phew!' }] };
      }
      return { ...base, face: pickFace(rng, X.thief.face), name, amount: X.thief.ransom,
        text: `${best.name} is missing! A note under the door says "${name}" found a dog "wandering", and will return it for a ${X.thief.ransom}-guinea finder's fee. The police say they'll have the dog back, safe, in ${X.thief.awayDays} days.`,
        choices: [{ id: 'pay', label: `Pay the fee · ${X.thief.ransom} gns` }, { id: 'police', label: `Wait for the police (${X.thief.awayDays} days)` }] };
    }
    case 'admirer': {
      const who = rng.pick(X.admirer.people);
      const rival = rng.pick(rivalsOf(s));
      return { ...base, face: who.face, name: who.name, amount: X.admirer.cost, rivalId: rival.id, voice: who.voice,
        text: `"Forgive me, I don't usually do this. I saw you at the track and thought you had a kind face. Would you join me for dinner on the Nile terrace tonight?"`,
        choices: [{ id: 'dinner', label: `Dinner on the terrace · ${X.admirer.cost} gns` }, { id: 'decline', label: 'Not tonight' }] };
    }
    case 'mentor':
      return { ...base, face: X.mentor.face, name: X.mentor.name, amount: X.mentor.cost,
        text: `"Ah, a young owner! I trained greyhounds for forty years before I took up Egyptology. Barry and I argue about pyramids every Thursday. Let me show you a few old tricks, for ${X.mentor.cost} guineas."`,
        choices: [{ id: 'lesson', label: `Take a lesson · ${X.mentor.cost} gns` }, { id: 'decline', label: 'Another time' }] };
    case 'wager': {
      const name = X.wager.name;
      const side: 'with' | 'against' = rng.chance(0.6) ? 'against' : 'with';
      const stake = [...X.wager.stakes].reverse().find((v) => v <= s.credits / 3) ?? X.wager.stakes[0];
      return { ...base, face: X.wager.face, name, stake, side,
        text: side === 'against'
          ? `"That ${best.name} of yours? Overrated. I'll put ${stake} guineas on it NOT winning its next race. You back your dog, I back the field. Unless you're scared?"`
          : `"I'm backing your ${best.name} in its next race. Tell you what: if it finishes in the first three, I'll share my winnings with you, ${stake} guineas. If it doesn't, no hard feelings."`,
        choices: side === 'against'
          ? [{ id: 'accept', label: `You're on · ${stake} gns` }, { id: 'decline', label: 'No wager' }]
          : [{ id: 'accept', label: 'Shake on it' }, { id: 'decline', label: 'No thanks' }] };
    }
  }
}

/** The player's choice. Returns what happened (shown on the card). */
export function resolveEncounter(s: KennelState, choice: string): string {
  const st = encountersOf(s);
  const e = st.pending;
  if (!e) return '';
  st.pending = null;
  const rng = new Rng(hashSeed(s.seed, `encounter-out-${e.day}-${choice}`));
  const d = e.dogId ? findDog(s, e.dogId) ?? null : null;
  const pay = (n: number) => { s.credits = Math.max(0, s.credits - n); };
  let out = '';
  switch (`${e.kind}:${choice}`) {
    case 'prince:sell': case 'prince:counter': {
      let amount = e.amount!;
      if (choice === 'counter') {
        if (!rng.chance(X.prince.counterChance)) { out = `The Prince's smile freezes. "I do not haggle." He sweeps away in a cloud of expensive cologne.`; break; }
        amount = round10(amount * X.prince.counterUp);
      }
      if (d) { d.status = 'rehomed'; d.soldTo = X.prince.name; }
      s.credits += amount;
      out = `Done! ${amount.toLocaleString()} guineas, and ${d?.name ?? 'your dog'} rides away to the palace in a gold-trimmed limousine. Barry will never let you forget this.`;
      break;
    }
    case 'prince:decline': out = `"A pity. Perhaps another season." He bows, and his bodyguards look disappointed.`; break;
    case 'friend:tea': {
      pay(X.friend.cost);
      st.friends = [{ name: e.name, face: e.face, since: s.day }, ...st.friends].slice(0, 12);
      if (rng.chance(X.friend.tipChance)) {
        for (const x of activeDogs(s)) { x.bond = Math.min(100, x.bond + 4); x.mood = Math.min(100, x.mood + 10); }
        out = `${e.name} spends the afternoon at the kennel, full of stories. The dogs adore them: every dog's mood and bond go up. A friend for life.`;
      } else out = `A lovely chat over mint tea. ${e.name} promises to cheer for your dogs from the rail. A new friend!`;
      break;
    }
    case 'scammer:buy': {
      pay(e.amount!);
      const pr = X.scammer.products[e.product ?? 0];
      if (rng.chance(ziziRealChance(s, X.scammer.realChance)) && d) {
        d.condition = Math.min(100, d.condition + 20); d.mood = Math.min(100, d.mood + 20);
        out = `${pr.real} ${d.name} is bright-eyed and full of beans. Zizi looks as surprised as you are.`;
      } else out = `${pr.fake} Zizi Zaki is long gone. She'll be back. She's always back.`;
      break;
    }
    case 'scammer:stewards':
      if (rng.chance(0.5)) { s.credits += 50; out = `The stewards catch Zizi Zaki at the gate with a suitcase of "royal treasures". The club gives you a 50-guinea thank-you. She waves as they lead her away.`; }
      else out = `By the time the stewards arrive, Zizi Zaki has vanished into the crowd, leaving only a whiff of perfume.`;
      break;
    case 'thief:pay': pay(e.amount!); out = `You pay up, and ${d?.name ?? 'your dog'} is back within the hour: hungry, cheerful, and none the worse. Maybe hire a kennel hand.`; break;
    case 'thief:police':
      if (d) d.away = { until: s.day + X.thief.awayDays, why: 'with the police, on the way home' };
      out = `The police are on it. ${d?.name ?? 'Your dog'} will be home safe in ${X.thief.awayDays} days. A kennel hand, or a bigger kennel block, keeps thieves out.`;
      break;
    case 'thief:ok': out = 'The kennel is safe. Good work, team.'; break;
    case 'admirer:dinner': {
      pay(e.amount!);
      const r = rng.next();
      if (r < X.admirer.loveChance) {
        st.sweetheart = { name: e.name, face: e.face, since: s.day };
        out = `A wonderful evening under the stars, by the Nile. ${e.name} is your sweetheart now, and loves the dogs as much as you do: they'll be happier every day.`;
      } else if (r < X.admirer.loveChance + X.admirer.spyChance) {
        const rival = (s.rivals ?? []).find((x) => x.id === e.rivalId);
        if (rival) for (const x of rival.dogs) x.edge += 1;
        out = `Charming company, lots of questions about your training... Next morning you see ${e.name} laughing with ${rival?.owner ?? 'a rival'} of ${rival?.kennel ?? 'a rival kennel'}. A spy! Their dogs will be a little sharper against yours.`;
      } else {
        pay(100);
        out = `A lovely dinner, until ${e.name} slips away "to powder their nose" and never comes back. You're left with the bill: another 100 guineas. Heartbroken, and lighter in the wallet.`;
      }
      break;
    }
    case 'mentor:lesson':
      pay(e.amount!);
      st.coaching = { sessions: X.mentor.sessions, mult: X.mentor.mult };
      out = `Professor Hassan shows you the old tricks. Your next ${X.mentor.sessions} training sessions count for more (+${Math.round((X.mentor.mult - 1) * 100)}%).`;
      break;
    case 'wager:accept':
      if (e.side === 'against') pay(e.stake!);
      st.wager = { dogId: e.dogId!, stake: e.stake!, side: e.side!, by: e.name, face: e.face, day: s.day };
      out = e.side === 'against' ? `Wager on: ${e.stake} guineas says ${d?.name} wins its next race. Win, and you collect ${e.stake! * 2}.` : `Deal! If ${d?.name} finishes in the first three next time out, ${e.name} shares ${e.stake} guineas.`;
      break;
    default: out = 'You wish them well and get back to the dogs.';
  }
  const key = e.kind === 'wager' && choice === 'accept' ? `wager:accept:${e.side}` : `${e.kind}:${choice}`;
  const moved = adjustStanding(s, key);
  if (moved) out = `${out} (Club standing ${moved > 0 ? '+' : ''}${moved})`;
  st.log = [{ day: s.day, kind: e.kind, name: e.name, outcome: out }, ...st.log].slice(0, 30);
  return out;
}

/** After a kennel race: settle a side wager on this dog. Returns a line for the results, if any. */
export function settleWager(s: KennelState, dogId: string, position: number): string | null {
  const st = encountersOf(s);
  const w = st.wager;
  if (!w || w.dogId !== dogId) return null;
  st.wager = null;
  if (w.side === 'against') {
    if (position === 1) { s.credits += w.stake * 2; return `${w.by} pays up: +${w.stake * 2} guineas from your side wager!`; }
    return `${w.by} pockets your ${w.stake}-guinea stake, grinning.`;
  }
  if (position <= 3) { s.credits += w.stake; return `${w.by} shares the winnings: +${w.stake} guineas!`; }
  return `${w.by} shrugs: no share this time.`;
}
