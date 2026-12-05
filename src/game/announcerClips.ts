// The announcer's recordable clips: every voiced line, once per trap number where it names
// a dog. Shared by the recorder script and the game, so a clip id always means the same words.

import A from '../data/announcer.json';
import NAMES from '../data/names.json';

export type ClipCategory = keyof typeof A.lines;
export interface Clip { id: string; text: string; category: ClipCategory | 'order' | 'named'; line: number; trap: number | null; tag?: string }

const V = A.voice;
const voicedCount = (cat: ClipCategory) => (V.voiced as Record<string, number>)[cat] ?? 0;

/** "the three", "number three" or "the White", fixed per line and trap so the recording is stable. */
export function clipMention(line: number, trap: number): string {
  const form = V.clipMentions[(line + trap) % V.clipMentions.length];
  return form.replace('{num}', A.numbers[trap]).replace('{colour}', A.colours[trap]);
}

const sentence = (s: string) => s.replace(/^\s*the /, 'The ').replace(/^\s*number /, 'Number ');

export function clipId(cat: string, line: number, trap: number | null): string {
  return trap ? `${cat}-${line}-${trap}` : `${cat}-${line}`;
}

/** Is line `i` of a category one that gets recorded? */
export function isVoiced(cat: ClipCategory, i: number): boolean {
  return i < voicedCount(cat);
}

/** Every clip in the recording plan, with the spoken text (no audio tags). */
export function allClips(): Clip[] {
  const out: Clip[] = [];
  for (const [cat, lines] of Object.entries(A.lines) as [ClipCategory, string[]][]) {
    if (cat === 'order') continue;
    lines.forEach((tpl, i) => {
      if (!isVoiced(cat, i)) return;
      if (/\{b\}|\{gap\}|\{1\}/.test(tpl)) throw new Error(`Voiced line ${cat}[${i}] can't use {b}, {gap} or places`);
      if (tpl.includes('{a}')) {
        for (let t = 1; t <= 8; t++) out.push({ id: clipId(cat, i, t), text: sentence(tpl.replace(/\{a\}/g, clipMention(i, t))), category: cat, line: i, trap: t });
      } else {
        out.push({ id: clipId(cat, i, null), text: tpl, category: cat, line: i, trap: null });
      }
    });
  }
  // Running-order calls are pieced together: "{a} leads," + "from {a}," + "and {a} third."
  (['lead', 'from', 'third'] as const).forEach((part, i) => {
    for (let t = 1; t <= 8; t++) {
      out.push({ id: `order-${part}-${t}`, text: sentence(V.order[part].replace('{a}', `the ${A.numbers[t]}`)), category: 'order', line: i, trap: t });
    }
  });
  // Calling dogs by name (Dec 5 2026): each line that names a dog is also recorded in pieces around
  // the name, and every name word in two deliveries, so the game can say "Polka Dash takes the lead!"
  for (const [cat, lines] of Object.entries(A.lines) as [ClipCategory, string[]][]) {
    lines.forEach((tpl, i) => {
      if (!isVoiced(cat, i) || !tpl.includes('{a}')) return;
      linePieces(tpl).forEach((piece, k) => {
        if (!speakable(piece)) return;
        out.push({ id: pieceId(cat, i, k), text: piece, category: 'named', line: i, trap: null, tag: k === 0 ? (V.tags as Record<string, string>)[cat] ?? '' : '' });
      });
    });
  }
  ORDER_PIECES.forEach(([id, text]) => out.push({ id, text, category: 'named', line: 0, trap: null, tag: '[fast, excited]' }));
  const prefixes = new Set(NAMES.prefixes);
  for (const w of NAME_WORDS) {
    const run = prefixes.has(w);
    out.push({ id: nameClipId('x', w), text: run ? w : `${w}!`, category: 'named', line: 0, trap: null, tag: '' });
    out.push({ id: nameClipId('s', w), text: run ? w : `${w}!`, category: 'named', line: 0, trap: null, tag: '[shouting]' });
  }
  return out;
}

/** The text sent to ElevenLabs: the category's audio tag, then the line. */
export function recordingText(c: Clip): string {
  const tag = c.tag !== undefined ? c.tag : c.category === 'order' ? '[fast, excited]' : (V.tags as Record<string, string>)[c.category as ClipCategory] ?? '';
  return `${tag} ${c.text}`.trim();
}

// ------------------------------------------------------------------ calling dogs by name

/** Every word a generated dog's name can be made of (names.json): first words, last words, one-piece names. */
export const NAME_WORDS = [...new Set([...NAMES.prefixes, ...NAMES.words, ...NAMES.solo])];
const slug = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, '');
/** x: excited, s: shouting (home straight, late charges, the winner). */
export const nameClipId = (d: 'x' | 's', w: string) => `nm-${d}-${slug(w)}`;
export const pieceId = (cat: string, line: number, k: number) => `nl-${cat}-${line}-${k}`;
/** A line split around its dog: "Lovely break from {a}!" -> ["Lovely break from", "!"]. */
export const linePieces = (tpl: string) => tpl.split('{a}').map((x) => x.trim());
/** Pieces that are only punctuation aren't recorded: the name's own delivery ends the sentence. */
export const speakable = (piece: string) => /[a-z0-9]/i.test(piece);
/** Running order by name: "{name} leads, from {name}, and {name} third." */
export const ORDER_PIECES: [string, string][] = [['on-1', 'leads, from'], ['on-2', 'and'], ['on-3', 'third.']];
const SHOUTED = new Set(['homeStraight', 'lateCharge', 'lateCharge_pharaohsOval', 'winner', 'winnerPhoto', 'photoFinish', 'playerBurst', 'trapsOpen']);
export const nameDelivery = (cat: string): 'x' | 's' => (SHOUTED.has(cat) ? 's' : 'x');

/** How Barry says a dog's name, as clip ids: the whole name if it's from the word list; just the last
 *  word for pups named after your kennel ("Moonrise Dash" -> "Dash"); null for names he can't say. */
export function nameWords(name: string): string[] | null {
  const words = new Set(NAME_WORDS.map(slug));
  if (words.has(slug(name))) return [name];
  const parts = name.trim().split(/\s+/);
  if (parts.every((p) => words.has(slug(p)))) return parts;
  const last = parts[parts.length - 1];
  return parts.length > 1 && NAMES.words.some((w) => slug(w) === slug(last)) ? [last] : null;
}

