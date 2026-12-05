import { describe, expect, it } from 'vitest';
import N from '../src/data/npcVoices.json';
import NAMES from '../src/data/names.json';
import E from '../src/data/encounters.json';
import { nameClips, numberClips } from '../src/audio/npcVoice';

describe('paddock character voices', () => {
  it('say any offer the Prince can make, British style', () => {
    expect(numberClips(5410)).toEqual(['num-5', 'num-1000', 'num-4', 'num-100', 'num-and', 'num-10']);
    expect(numberClips(4160)).toEqual(['num-4', 'num-1000', 'num-1', 'num-100', 'num-and', 'num-60']);
    expect(numberClips(23050)).toEqual(['num-20', 'num-3', 'num-1000', 'num-and', 'num-50']);
    expect(numberClips(150)).toEqual(['num-1', 'num-100', 'num-and', 'num-50']);
    for (let n = 10; n < 60000; n += 10) for (const id of numberClips(n)) expect(id in N.numbers, `${n}: ${id}`).toBe(true);
  });

  it('say every generated dog name, and fall back for names outside the list', () => {
    for (const p of NAMES.prefixes) for (const w of NAMES.words) expect(nameClips(`${p} ${w}`)).not.toBeNull();
    for (const s of NAMES.solo) expect(nameClips(s)).not.toBeNull();
    expect(nameClips('Moonrise Bandit')).toBeNull();
  });

  it('every visitor line has a voice, and wager lines exist for every stake', () => {
    for (const [, [who]] of Object.entries(N.lines)) expect((N.voices as Record<string, string>)[who]).toBeTruthy();
    for (const side of ['with', 'against']) for (const st of E.encounters.wager.stakes) expect(`wager-${side}-${st}` in N.lines).toBe(true);
    for (let i = 0; i < E.encounters.scammer.products.length; i++) expect(`zizi-product-${i}` in N.lines).toBe(true);
  });
});
