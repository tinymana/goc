// Barry, the track announcer. Turns race events and the running order into calls:
// one at a time, the important ones first, and stale chatter dropped. Dogs are called by
// trap number or jacket colour (so recorded voice lines stay a finite set), and each call
// also carries display segments so the caption shows the dog's jacket chip.
// Presentation only: it reads the sim, never changes it (Math.random is fine here).

import A from '../data/announcer.json';
import type { RaceEvent, RaceSetup } from '../sim/types';
import { clipId, clipMention, isVoiced, linePieces, nameClipId, nameDelivery, nameWords, pieceId, speakable, ORDER_PIECES } from './announcerClips';

export type Segment = string | { trap: number };
export interface Call {
  id: number;
  segments: Segment[];
  say: string;
  priority: 0 | 1 | 2 | 3;
  at: number;
  tone: 'info' | 'hot' | 'player';
  excite: number;
  /** Recorded clips to play, in order (absent when there's no recording for this line). */
  clips?: string[];
}
type Category = keyof typeof A.lines;
/** One-off moments away from the race call itself (no dog named, one recording each). */
export type Moment =
  | 'paradeOpen' | 'channelOpen' | 'channelClosing'
  | 'litterBorn' | 'rarePup' | 'auctionOpen' | 'auctionDone' | 'exoticLoved' | 'exoticMeh' | 'retired' | 'rehomed'
  | 'pickWon' | 'pickLost' | 'pickOutsider'
  | 'champThrough' | 'titleWon' | 'promoted'
  | 'hallInduct' | 'hallOpen' | 'upgradeBuilt' | 'staffHired'
  | 'rivalInField' | 'rivalBeaten' | 'rivalWon'
  | 'standingUp' | 'standingDown';

const STALE: Record<number, number> = { 0: 1.6, 1: 2.2, 2: 3.2, 3: 99 };
let nextId = 1;

export interface BarryContext { firstRace?: boolean; streak?: boolean; veteran?: boolean; lostLast?: boolean; /** championship round: 0 heat, 1 semi, 2 final */ champRound?: number }

// Stories carry on from race to race (Palm Valley's history and Barry's life are told in order).
const STORY_KEY = 'goc.barry.v1';
type Pools = 'greyhoundLore' | 'palmLore' | 'barryLife' | 'egyptLore';
// egyptLore: Barry the amateur Egyptologist (pyramids, the Old Kingdom, and Harold's Anunnaki theories).
const POOLS: Pools[] = ['greyhoundLore', 'palmLore', 'barryLife', 'egyptLore'];
function storyState(): { turn: number; at: Record<Pools, number> } {
  try {
    const v = JSON.parse(localStorage.getItem(STORY_KEY) ?? 'null');
    if (v?.at) return v;
  } catch {
    /* fresh */
  }
  return { turn: 0, at: { greyhoundLore: 0, palmLore: 0, barryLife: 0, egyptLore: 0 } };
}
function saveStory(v: ReturnType<typeof storyState>) {
  try {
    localStorage.setItem(STORY_KEY, JSON.stringify(v));
  } catch {
    /* fine */
  }
}

export class Announcer {
  private queue: Call[] = [];
  private used = new Map<Category, number[]>();
  private lastCat = new Map<string, number>();
  private lastSpoke = -99;
  private lastOrder = -99;
  private lulls = 0;
  private introDone = false;
  private trapsCalled = false;
  private backCalled = false;
  private clearCalled = false;
  private finished = false;

  /** `recorded`: the clip ids that exist. With recordings, the announcer only says lines he's recorded.
   *  `context`: what Barry knows about your dog before the off (first race, a streak, a veteran, lost last time). */
  constructor(private setup: RaceSetup | null, private playerTrap: number | null, private recorded: Set<string> | null = null, private context: BarryContext = {}) {}

  private clipFor(cat: Category, i: number, trap: number | null): string | null {
    if (!this.recorded || !isVoiced(cat, i)) return null;
    const id = clipId(cat, i, (A.lines[cat] as string[])[i].includes('{a}') ? trap : null);
    return this.recorded.has(id) ? id : null;
  }

  /** A dog's name as Barry can say it (recorded name clips), or null (he uses its number and colour). */
  private nameOf(trap: number): string | null {
    return this.setup?.entries.find((e) => e.trap === trap)?.dog.name ?? null;
  }
  private nameIds(trap: number, delivery: 'x' | 's'): string[] | null {
    const name = this.nameOf(trap);
    const words = name ? nameWords(name) : null;
    if (!words || !this.recorded) return null;
    const ids = words.map((w) => nameClipId(delivery, w));
    if (ids.every((id) => this.recorded!.has(id))) return ids;
    // A shouted name not recorded yet: the excited one will do.
    const calm = words.map((w) => nameClipId('x', w));
    return delivery === 's' && calm.every((id) => this.recorded!.has(id)) ? calm : null;
  }
  /** The line with the dog's name in it, as recorded pieces, if everything is recorded. */
  private namedClips(cat: Category, line: number, trap: number): string[] | null {
    if (!this.recorded || !isVoiced(cat, line)) return null;
    const names = this.nameIds(trap, nameDelivery(cat));
    if (!names) return null;
    const out: string[] = [];
    const pieces = linePieces((A.lines[cat] as string[])[line]);
    for (let k = 0; k < pieces.length; k++) {
      if (k > 0) out.push(...names);
      if (!speakable(pieces[k])) continue;
      const id = pieceId(cat, line, k);
      if (!this.recorded.has(id)) return null;
      out.push(id);
    }
    return out;
  }
  /** How the spoken text names a dog: its name when Barry can say it, else its number or colour. */
  private spoken(trap: number, recordedClip: boolean, line: number): string {
    const name = this.nameOf(trap);
    const words = name ? nameWords(name) : null;
    if (words) return words.join(' ');
    return recordedClip ? clipMention(line, trap) : this.mention(trap).say;
  }

  /** The raceway's own version of a category (intro_neonSands…), if it has one Barry can say. */
  private localSometimes(base: 'slowBreak' | 'lateCharge', chance: number): Category | null {
    const c = this.local(base);
    return c && Math.random() < chance ? c : null;
  }
  private local(base: 'intro' | 'lull' | 'slowBreak' | 'lateCharge'): Category | null {
    const id = this.setup?.trackId;
    if (!id || id === 'palmValley') return null;
    const cat = `${base}_${id}` as Category;
    const lines = A.lines[cat] as string[] | undefined;
    if (!lines?.length) return null;
    if (this.recorded && !lines.some((l, i) => this.clipFor(cat, i, l.includes('{a}') ? 1 : null))) return null;
    return cat;
  }

  private pick(cat: Category, trap: number | null): number {
    const lines = A.lines[cat] as string[];
    const recent = this.used.get(cat) ?? [];
    let pool = lines.map((_, i) => i);
    // Away from Palm Valley, skip race calls that name it (his Palm Valley stories are still stories).
    if (this.setup && this.setup.trackId !== 'palmValley' && cat !== 'palmLore' && cat !== 'barryLife' && cat !== 'egyptLore') {
      const away = pool.filter((i) => !lines[i].includes('Palm Valley'));
      if (away.length) pool = away;
    }
    if (this.recorded) {
      const voiced = pool.filter((i) => this.clipFor(cat, i, trap));
      if (voiced.length) pool = voiced;
    }
    const fresh = pool.filter((i) => !recent.includes(i));
    const from = fresh.length ? fresh : pool;
    const i = from[Math.floor(Math.random() * from.length)] ?? 0;
    this.used.set(cat, [...recent, i].slice(-Math.max(1, Math.floor(pool.length / 2))));
    return i;
  }

  private mention(trap: number): { say: string } {
    const form = A.mentions[Math.floor(Math.random() * A.mentions.length)];
    return { say: form.replace('{num}', A.numbers[trap]).replace('{colour}', A.colours[trap]) };
  }

  /** Builds a call from a template: {a} {b} {1} {2} {3} {last} are dogs, {gap} lengths. */
  private make(cat: Category, priority: Call['priority'], at: number, dogs: Record<string, number> = {}, extra: Record<string, string> = {}, tone: Call['tone'] = 'info', fixedLine?: number): Call {
    if (cat === 'order' && this.recorded && dogs[1] && dogs[2] && dogs[3]) {
      const n1 = this.nameIds(dogs[1], 'x'), n2 = this.nameIds(dogs[2], 'x'), n3 = this.nameIds(dogs[3], 'x');
      if (n1 && n2 && n3 && ORDER_PIECES.every(([id]) => this.recorded!.has(id))) {
        const nm = (t: number) => nameWords(this.nameOf(t)!)!.join(' ');
        return {
          id: nextId++, priority, at, tone, excite: 0.35, clips: [...n1, 'on-1', ...n2, 'on-2', ...n3, 'on-3'],
          segments: [{ trap: dogs[1] }, ' leads, from ', { trap: dogs[2] }, ', and ', { trap: dogs[3] }, ' third.'],
          say: `${nm(dogs[1])} leads, from ${nm(dogs[2])}, and ${nm(dogs[3])} third.`,
        };
      }
      const ids = [`order-lead-${dogs[1]}`, `order-from-${dogs[2]}`, `order-third-${dogs[3]}`];
      if (ids.every((x) => this.recorded!.has(x))) {
        const n = (t: number) => `the ${A.numbers[t]}`;
        return {
          id: nextId++, priority, at, tone, excite: 0.35, clips: ids,
          segments: [{ trap: dogs[1] }, ' leads, from ', { trap: dogs[2] }, ', and ', { trap: dogs[3] }, ' third.'],
          say: `The ${A.numbers[dogs[1]]} leads, from ${n(dogs[2])}, and ${n(dogs[3])} third.`,
        };
      }
    }
    const lineIdx = fixedLine ?? this.pick(cat, dogs.a ?? null);
    const tpl = (A.lines[cat] as string[])[lineIdx];
    // By name when the pieces are recorded ("Polka Dash takes the lead!"); otherwise by trap number.
    const named = dogs.a ? this.namedClips(cat, lineIdx, dogs.a) : null;
    const clip = this.clipFor(cat, lineIdx, dogs.a ?? null);
    const segments: Segment[] = [];
    let say = '';
    const re = /\{(a|b|1|2|3|last|gap|coat)\}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(tpl))) {
      const text = tpl.slice(last, m.index);
      segments.push(text);
      say += text;
      const key = m[1];
      if (key === 'gap' || key === 'coat') {
        segments.push(extra[key] ?? '');
        say += extra[key] ?? '';
      } else if (dogs[key]) {
        const t = dogs[key];
        segments.push({ trap: t });
        // A recorded line says the dog the way it was recorded.
        say += named || !this.recorded ? this.spoken(t, false, lineIdx) : clip ? clipMention(lineIdx, t) : this.mention(t).say;
      }
      last = m.index + m[0].length;
    }
    segments.push(tpl.slice(last));
    say += tpl.slice(last);
    // A capital at the start of the spoken line ("the three" -> "The three").
    say = say.replace(/^\s*the /, 'The ').replace(/^\s*number /, 'Number ').replace(/,\s*([!?.])/g, '$1').replace(/\s+,/g, ',');
    const mine = Object.values(dogs).includes(this.playerTrap ?? -1);
    return {
      id: nextId++, segments, say, priority, at,
      tone: tone === 'info' && mine ? 'player' : tone,
      excite: priority >= 3 ? 0.9 : priority === 2 ? 0.65 : priority === 1 ? 0.45 : 0.3,
      clips: named ?? (clip ? [clip] : undefined),
    };
  }

  private push(c: Call, key?: string, gap = 4) {
    if (key) {
      const t = this.lastCat.get(key);
      if (t !== undefined && c.at - t < gap) return;
      this.lastCat.set(key, c.at);
    }
    this.queue.push(c);
    // Keep the queue short: routine chatter gives way to news.
    if (this.queue.length > 3) {
      const lowest = this.queue.reduce((lo, x) => (x.priority < lo.priority ? x : lo), this.queue[0]);
      this.queue.splice(this.queue.indexOf(lowest), 1);
    }
  }

  /** A race event happened (sim time `t`). */
  event(e: RaceEvent, t: number): void {
    const mine = e.trap === this.playerTrap;
    // Once the winner's called, only the closing news matters.
    if (this.finished && !['finish', 'record', 'upset'].includes(e.kind)) return;
    switch (e.kind) {
      case 'trapsOpen':
        this.queue = [];
        this.push(this.make('trapsOpen', 3, t, {}, {}, 'hot'));
        break;
      case 'fastBreak': this.push(this.make('fastBreak', 2, t, { a: e.trap }), `break-${e.trap}`); break;
      case 'slowBreak': this.push(this.make(this.localSometimes('slowBreak', 0.6) ?? 'slowBreak', mine ? 2 : 1, t, { a: e.trap }), `break-${e.trap}`); break;
      case 'firstBend': this.push(this.make('firstBend', 1, t, { a: e.trap }), 'bend1'); break;
      case 'leaderChange': this.push(this.make('leaderChange', 2, t, { a: e.trap }, {}, 'hot'), 'lead', 2.5); break;
      case 'bump': this.push(this.make('bump', 1, t, { a: e.trap, b: e.other ?? e.trap }), 'bump', 6); break;
      case 'checked': if (mine) this.push(this.make('checked', 1, t, { a: e.trap }), `checked-${e.trap}`, 6); break;
      case 'wide':
        // Everyone runs a bit wide; only call it for your dog, or now and then for the rest.
        if (mine) this.push(this.make('wide', 2, t, { a: e.trap }), `wide-${e.trap}`, 8);
        else if (Math.random() < 0.25) this.push(this.make('wide', 1, t, { a: e.trap }), 'wide', 12);
        break;
      case 'overtake': this.push(this.make('overtake', 1, t, { a: e.trap }), 'over', 4); break;
      case 'homeStraight': this.push(this.make('homeStraight', 3, t, { a: e.trap }, {}, 'hot'), 'home', 30); break;
      case 'lateCharge': this.push(this.make(this.localSometimes('lateCharge', 0.4) ?? 'lateCharge', 2, t, { a: e.trap }, {}, 'hot'), `late-${e.trap}`, 6); break;
      case 'burst': if (mine) this.push(this.make('playerBurst', 2, t, { a: e.trap }, {}, 'player'), 'burst', 10); break;
      case 'ignored': if (mine) this.push(this.make('ignored', 1, t, { a: e.trap }), 'ignored', 8); break;
      case 'photoFinish':
        break; // called at the line by winnerDecided(), as it happens
      case 'upset': this.push(this.make('upset', 2, t, {}, {}, 'hot'), 'upset', 99); break;
      case 'record': this.push(this.make('record', 2, t, {}, {}, 'hot'), 'record', 99); break;
      case 'finish':
        if (e.value !== undefined && e.value > 1 && e.value <= 3 && e.trap === this.playerTrap) {
          this.push(this.make('playerPlace', 1, t, {}, {}, 'player'), 'place', 99);
        }
        break;
      default:
        break;
    }
  }

  /** The first two are home: call the winner (a photo when it's too close to see, a romp when it isn't). */
  winnerDecided(trap: number, marginSeconds: number, photoSeconds: number, secondsPerLength: number, t: number): void {
    if (this.finished) return;
    this.finished = true;
    this.queue = [];
    const photo = marginSeconds < photoSeconds;
    if (photo) this.push(this.make('photoFinish', 3, t, {}, {}, 'hot'));
    const cat: Category = photo ? 'winnerPhoto' : marginSeconds / secondsPerLength >= 4 ? 'winnerEasy' : 'winner';
    this.push(this.make(cat, 3, t + 0.01, { a: trap }, {}, 'hot'));
    if (trap === this.playerTrap) this.push(this.make(this.context.lostLast ? 'comeback' : 'playerWin', 3, t + 0.02, {}, {}, 'player'));
  }

  /** Every frame: pre-race patter, running-order calls and lulls. `gapLengths` is the leader's lead. */
  update(t: number, phase: string, countdownLeft: number, order: { trap: number }[], where: { backStraight: boolean; homeStraight: boolean }, gapLengths: number): void {
    if (phase === 'countdown') {
      if (!this.introDone) {
        this.introDone = true;
        this.push(this.make(this.local('intro') ?? 'intro', 0, t));
        this.queue[this.queue.length - 1].priority = 2; // let him finish his hello
        // A rare coat in the field gets a mention (text and device voice; not in the recorded set).
        const rare = this.setup?.entries.find((e) => e.dog.look?.rare);
        const idx = rare?.dog.look?.rare ? A.rareCoatOrder.indexOf(rare.dog.look.rare.id) : -1;
        if (idx >= 0) {
          this.push(this.make('rareCoats', 2, t + 0.01, {}, {}, 'hot', idx));
        }
        // The weather (captioned until Barry's weather lines are recorded).
        const wx = this.setup?.weather ? (`weather_${this.setup.weather}` as Category) : null;
        if (wx && (A.lines as Record<string, string[]>)[wx]?.length) this.push(this.make(wx, 1, t + 0.015));
        // What Barry knows about your dog.
        const c = this.context;
        const champ: Category[] = ['champHeat', 'champSemi', 'champFinal'];
        const sit: Category | null = c.champRound !== undefined ? champ[c.champRound] : c.firstRace ? 'firstRace' : c.streak ? 'streak' : c.veteran ? 'veteran' : null;
        if (sit) this.push(this.make(sit, 2, t + 0.02, {}, {}, 'player'));
      }
      if (!this.trapsCalled && countdownLeft <= 2.2) {
        this.trapsCalled = true;
        this.push(this.make('traps', 2, t));
      }
      return;
    }
    if (phase !== 'racing' || this.finished || order.length < 3) return;
    if (!this.backCalled && where.backStraight) {
      this.backCalled = true;
      this.push(this.make('backStraight', 0, t), 'back', 99);
    }
    if (!this.clearCalled && gapLengths >= 4 && !where.homeStraight) {
      this.clearCalled = true;
      this.push(this.make('clear', 1, t, { a: order[0].trap }, { gap: String(Math.round(gapLengths)) }), 'clear', 99);
    }
    const quiet = t - this.lastSpoke;
    if (quiet > 3.2 && t - this.lastOrder > 6 && !where.homeStraight && !this.queue.length) {
      this.lastOrder = t;
      if (this.lulls < 1 && quiet > 3.5 && Math.random() < 0.3) {
        this.lulls++;
        const local = this.local('lull');
        this.push(Math.random() < 0.4 ? this.story(t) : this.make(local && Math.random() < 0.4 ? local : 'lull', 0, t));
      } else {
        this.push(this.make('order', 0, t, { 1: order[0].trap, 2: order[1].trap, 3: order[2].trap, last: order[order.length - 1].trap }));
      }
    }
  }

  /** After the result is in (and any photo has been read): a closing quip. */
  signOff(t: number): void {
    this.push(this.make('after', 0, t), 'after', 99);
  }

  /** A story: real greyhound lore, Palm Valley's history or Barry's life, taking turns and told in order. */
  story(t: number): Call {
    const st = storyState();
    // With recordings, skip to the next recorded line in each pool.
    const pool = POOLS[st.turn % POOLS.length];
    const lines = A.lines[pool] as string[];
    let i = (st.at[pool] ?? 0) % lines.length;
    if (this.recorded) for (let n = 0; n < lines.length && !this.clipFor(pool, i, null); n++) i = (i + 1) % lines.length;
    st.at[pool] = i + 1;
    st.turn++;
    saveStory(st);
    const c = this.make(pool, 0, t, {}, {}, 'info', i);
    c.excite = 0.25;
    return c;
  }

  /** Introduces a runner by trap and running style (the parade). */
  parade(trap: number, style: string, t: number): Call {
    const cat = `style_${style}` as Category;
    const styleLines = (A.lines[cat] as string[] | undefined) ?? ['a fine-looking dog.'];
    const si = Math.floor(Math.random() * styleLines.length);
    const trapLine = (A.lines.paradeTrap as string[])[trap - 1];
    const ids = [`paradeTrap-${trap - 1}`, `${cat}-${si}`];
    const clips = this.recorded && ids.every((x) => this.recorded!.has(x)) ? ids : undefined;
    return { id: nextId++, priority: 1, at: t, tone: trap === this.playerTrap ? 'player' : 'info', excite: 0.45, clips,
      segments: [{ trap }, ` ${trapLine.replace(/^In trap \w+, /, '')} ${styleLines[si]}`], say: `${trapLine} ${styleLines[si]}` };
  }

  /** Single lines for the screens around the races: the parade, the Race Channel, the kennel and the auction. */
  line(cat: Moment, t: number): Call {
    const c = this.make(cat, 1, t);
    if (cat === 'retired' || cat === 'rehomed' || cat === 'hallOpen') c.excite = 0.25;
    if (cat === 'hallInduct') c.excite = 0.8;
    return c;
  }
  favourite(trap: number, t: number): Call {
    return this.make('channelFav', 1, t, { a: trap });
  }

  /** The next call to make now, if any (drops anything that's gone stale). */
  next(t: number): Call | null {
    this.queue = this.queue.filter((c) => t - c.at <= STALE[c.priority]);
    if (!this.queue.length) return null;
    let best = 0;
    for (let i = 1; i < this.queue.length; i++) if (this.queue[i].priority > this.queue[best].priority) best = i;
    const [c] = this.queue.splice(best, 1);
    this.lastSpoke = t;
    return c;
  }

  /** Is something urgent waiting (worth cutting the current line short)? */
  urgent(): boolean {
    return this.queue.some((c) => c.priority >= 3);
  }
  markSpoke(t: number): void {
    this.lastSpoke = t;
  }
}
