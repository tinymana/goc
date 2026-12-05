import { describe, expect, it } from 'vitest';
import BL from '../src/data/bloodlines.json';
import { createKennel, litterBoost } from '../src/game/kennel';
import { bloodlines, dynastyDepth, isProven } from '../src/game/bloodlines';

describe('bloodlines', () => {
  it('ranks parents by what their offspring win, and proven parents lift a litter', () => {
    const s = createKennel(31);
    const [sire, , dam] = [s.dogs.find((d) => d.sex === 'dog')!, null, s.dogs.find((d) => d.sex === 'bitch')!];
    const other = s.dogs.find((d) => d.sex === 'dog' && d.id !== sire.id)!;
    const boostBefore = litterBoost(s, sire.id, dam.id);
    // Two pups by the sire: one a title winner.
    const kids = s.dogs.filter((d) => d.id !== sire.id && d.id !== dam.id).slice(0, 2);
    kids.forEach((k, i) => { k.sireId = sire.id; k.damId = dam.id; k.origin = 'bred'; k.record.wins = 3 + i; k.record.starts = 10; });
    kids[0].titles = ['derby@S1'];
    const { sires, dams } = bloodlines(s);
    expect(sires[0].id).toBe(sire.id);
    expect(sires[0].score).toBe(7 * BL.score.win + BL.score.title);
    expect(dams[0].id).toBe(dam.id);
    expect(isProven(s, sire.id)).toBe(true);
    expect(isProven(s, other.id)).toBe(false);
    expect(litterBoost(s, sire.id, dam.id)).toBeCloseTo(Math.min(1, boostBefore + 2 * BL.provenBonus), 5);
    expect(dynastyDepth(s)).toBe(1);
  });
});
