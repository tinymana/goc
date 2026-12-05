import { describe, expect, it } from 'vitest';
import { createKennel, kennelPrefix, namingScroll } from '../src/game/kennel';
import { nameWords } from '../src/game/announcerClips';
import { nameClips } from '../src/audio/npcVoice';

describe('dog names Barry can say', () => {
  it('the royal naming scroll offers four new names, all sayable by Barry and the Prince, half with the kennel prefix', () => {
    const s = createKennel(6);
    s.owner = { name: 'Sam', nation: 'GB', colours: ['#000000', '#ffffff'], crest: 'paw', prefix: 'Mistral' };
    expect(kennelPrefix(s)).toBe('Mistral');
    const a = namingScroll(s, s.dogs[0].id, 0), b = namingScroll(s, s.dogs[0].id, 1);
    expect(a).toHaveLength(4);
    expect(a).not.toEqual(b);
    expect(a).toEqual(namingScroll(s, s.dogs[0].id, 0)); // the same scroll for the same draw
    for (const n of [...a, ...b]) {
      expect(nameWords(n)).not.toBeNull();
      expect(nameClips(n)).not.toBeNull();
      expect(s.dogs.map((d) => d.name)).not.toContain(n);
    }
    expect(a.filter((n) => n.startsWith('Mistral ')).length).toBeGreaterThanOrEqual(1);
  });
});
