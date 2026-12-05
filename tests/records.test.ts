import { describe, expect, it } from 'vitest';
import gameData from '../src/data';
import { createKennel } from '../src/game/kennel';
import { currentRecord, historicRecord, updateRecord } from '../src/game/records';
import { generateRaceSetup } from '../src/sim/generate';
import { runRace } from '../src/sim/race';

describe('track records', () => {
  it('every raceway has a record at every distance, held by the same legend in every career', () => {
    for (const [id, t] of Object.entries(gameData.tracks)) for (const m of t.distances) {
      const r = historicRecord(id, m)!;
      expect(r.time).toBe(t.record[String(m)]);
      expect(r.dog.length).toBeGreaterThan(2);
      expect(historicRecord(id, m)).toEqual(r);
    }
  });

  it('a faster winner takes the record in this career, and the race calls it against the current record', () => {
    const s = createKennel(3);
    const setup = generateRaceSetup(9, gameData, { playerTrap: 2, trackId: 'suez', distance: 460 });
    const fast = runRace({ ...setup, record: 99 }, gameData);
    expect(fast.events.some((e) => e.kind === 'record')).toBe(true); // any winning time beats 99s
    const rec = updateRecord(s, { ...setup, record: 99 }, { ...fast, order: fast.order.map((o, i) => (i ? o : { ...o, time: 20 })) }, 2, true, 1)!;
    expect(rec.time).toBe(20);
    expect(currentRecord(s, 'suez', 460)!.time).toBe(20);
    expect(currentRecord(createKennel(4), 'suez', 460)!.time).toBe(gameData.tracks.suez.record['460']);
  });
});
