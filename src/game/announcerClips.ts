// The announcer's recordable clips: every voiced line, once per trap number where it names
// a dog. Shared by the recorder script and the game, so a clip id always means the same words.

import A from '../data/announcer.json';

export type ClipCategory = keyof typeof A.lines;
export interface Clip { id: string; text: string; category: ClipCategory | 'order'; line: number; trap: number | null }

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
  return out;
}

/** The text sent to ElevenLabs: the category's audio tag, then the line. */
export function recordingText(c: Clip): string {
  const tag = c.category === 'order' ? '[fast, excited]' : (V.tags as Record<string, string>)[c.category] ?? '';
  return `${tag} ${c.text}`.trim();
}
