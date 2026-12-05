/**
 * Career balance check (docs/BALANCE.md): plays whole careers headlessly with a simple owner who
 * looks after the dogs, races every fit dog every day, enters championships it qualifies for, buys
 * upgrades, staff and Sales Ring dogs when it can afford them, and answers visitors as an
 * 'honest' or a 'rogue' owner. Prints credits, income and progress season by season.
 *
 *   npx tsx scripts/careerSoak.ts [careers=8] [seasons=4] [policy=honest|rogue|both]
 */
import { activeDogs, applyTraining, chooseStarter, createStarterKennel, feed, giveWater, raceBlock, retire, trainBlock, effAge, type KennelState } from '../src/game/kennel';
import K from '../src/data/kennel.json';
import { advanceDay, buyDog, ensureMarket } from '../src/game/career';
import { calendarOf, championships, enterChampionship, gradeOf, kennelField, settleKennelRace } from '../src/game/racing';
import { settleRivals, standings } from '../src/game/rivals';
import { encountersOf, resolveEncounter, settleWager } from '../src/game/encounters';
import { updateRecord } from '../src/game/records';
import { FACILITY_IDS, STAFF_IDS, buildFacility, hasStaff, hireStaff, nextLevel, weeklyWages } from '../src/game/facilities';
import { standingOf, tierOf } from '../src/game/standing';
import { runRace } from '../src/sim/race';
import gameData from '../src/data';

const careers = Number(process.argv[2] ?? 8);
const seasons = Number(process.argv[3] ?? 4);
const which = process.argv[4] ?? 'both';
const SEASON_DAYS = 35;
const EX = Object.keys(K.exercises) as (keyof typeof K.exercises)[];

type Policy = 'honest' | 'rogue';
const answer: Record<Policy, Record<string, string>> = {
  honest: { prince: 'decline', friend: 'tea', scammer: 'stewards', thief: 'police', admirer: 'dinner', mentor: 'lesson', wager: 'decline' },
  rogue: { prince: 'counter', friend: 'decline', scammer: 'buy', thief: 'pay', admirer: 'dinner', mentor: 'lesson', wager: 'accept' },
};

interface Row { season: number; credits: number; purses: number; dogs: number; topGrade: string; titles: number; facilities: number; staff: number; standing: number; tier: string; place: number; sold: number }

function play(seed: number, policy: Policy) {
  const s: KennelState = createStarterKennel(seed);
  chooseStarter(s, s.starterOffer![0].id, { name: 'Sim', nation: 'GB', colours: ['#e53935', '#151515'], crest: 'star' }, 'Soak Kennel');
  const rows: Row[] = [];
  let purses = 0, raceSeed = seed * 7919, sold = 0;
  const stat = { races: 0, wins: 0, top3: 0, champs: 0, finals: 0, fees: 0 };
  const gradeRank = ['maiden', 'g4', 'g3', 'g2', 'g1'];
  while (calendarOf(s.day).season <= seasons) {
    // Visitors first.
    const p = encountersOf(s).pending;
    if (p) {
      const pick = answer[policy][p.kind];
      const choice = p.choices.find((c) => c.id === pick) ?? p.choices[p.choices.length - 1];
      if (p.kind === 'prince' && choice.id !== 'decline') sold++;
      resolveEncounter(s, choice.id);
    }
    for (const d of activeDogs(s)) {
      feed(s, d.id, 'kennelMix');
      giveWater(s, d.id);
      // Enter a championship when it fits.
      for (const c of championships(s, d)) if (c.ok && s.credits > c.c.fee * 3) { enterChampionship(s, d.id, c.c.id); stat.champs++; stat.fees += c.c.fee; break; }
      // Train on odd days (two sessions, rotating exercises), race on even days.
      if (s.day % 2 === 1 && d.ageMonths >= 12) {
        for (let k = 0; k < 2; k++) {
          const ex = EX[(s.day + k) % EX.length];
          if (!trainBlock(d, ex)) applyTraining(s, d.id, ex, 0.75);
        }
      } else if (!raceBlock(d)) {
        const f = kennelField(raceSeed++, s, d.id, true);
        if (!f) continue;
        const r = runRace(f.setup, gameData, []);
        const mine = r.order.find((o) => o.trap === f.trap)!;
        const cr = s.credits;
        const o = settleKennelRace(s, d.id, mine.position, mine.time);
        stat.races++; if (mine.position === 1) stat.wins++; if (mine.position <= 3) stat.top3++; if (o?.race.round === 2) stat.finals++;
        if (o) stat.fees += Math.max(0, cr + o.purse - s.credits);
        if (o) { purses += o.purse; settleRivals(s, f.setup, r, f.trap, o.race, d.name); }
        settleWager(s, d.id, mine.position);
        updateRecord(s, f.setup, r, f.trap, true, calendarOf(s.day).season);
      }
      if (effAge(d) >= K.aging.retireAdviceMonths + 6) retire(s, d.id, 'retired');
    }
    // Spend: staff first when income allows, then upgrades, then a dog from the Sales Ring.
    for (const id of STAFF_IDS) if (!hasStaff(s, id) && s.credits > 2000) hireStaff(s, id);
    for (const f of FACILITY_IDS) { const n = nextLevel(s, f); if (n && s.credits > (n.cost ?? 0) * 1.6) buildFacility(s, f); }
    if (activeDogs(s).length < 6) {
      const lot = ensureMarket(s).filter((l) => !l.sold && l.kind === 'racer').sort((a, b) => a.price - b.price)[0];
      if (lot && s.credits > lot.price * 2) buyDog(s, lot.id);
    }
    const before = calendarOf(s.day).season;
    // The owners' table as it stands on the season's last day (it resets when the new season starts).
    let lastTable: ReturnType<typeof standings> | null = null;
    if (calendarOf(s.day + 1).season !== before) lastTable = standings(s);
    advanceDay(s);
    if (calendarOf(s.day).season !== before) {
      const dogs = activeDogs(s);
      const titles = s.dogs.reduce((t, d) => t + (d.titles?.length ?? 0), 0);
      const table = lastTable ?? standings(s);
      const place = table.findIndex((x) => x.mine) + 1;
      if (process.env.TABLE && seed === 1000) console.log(`S${before}`, table.map((x) => `${x.mine ? 'YOU' : x.kennel.split(' ')[0]} ${x.points}(${x.titles}t ${x.wins}w)`).join(' | '));
      rows.push({ season: before, credits: s.credits, purses, dogs: dogs.length, topGrade: dogs.map((d) => gradeOf(d)).sort((a, b) => gradeRank.indexOf(b) - gradeRank.indexOf(a))[0] ?? '-',
        titles, facilities: FACILITY_IDS.reduce((t, f) => t + (s.facilities?.[f] ?? 0), 0), staff: (s.staff ?? []).length, standing: Math.round(standingOf(s)), tier: tierOf(s).label, place, sold });
      purses = 0;
    }
    if (s.day > seasons * SEASON_DAYS + 2) break;
  }
  return { rows, wages: weeklyWages(s), log: encountersOf(s).log.length, stat };
}

const policies: Policy[] = which === 'both' ? ['honest', 'rogue'] : [which as Policy];
for (const policy of policies) {
  const all = Array.from({ length: careers }, (_, i) => play(1000 + i * 37, policy));
  console.log(`\n=== ${policy.toUpperCase()} owner, ${careers} careers ===`);
  const tot = all.reduce((t, a) => { for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += a.stat[k]; return t; }, { races: 0, wins: 0, top3: 0, champs: 0, finals: 0, fees: 0 });
  console.log(`per career: ${(tot.races / careers).toFixed(0)} races, win ${(100 * tot.wins / tot.races).toFixed(1)}%, top 3 ${(100 * tot.top3 / tot.races).toFixed(1)}%, ${(tot.champs / careers).toFixed(1)} championship entries, ${(tot.finals / careers).toFixed(1)} finals, fees ${(tot.fees / careers).toFixed(0)} cr`);
  const last = all.map((a) => a.rows[a.rows.length - 1]).filter(Boolean);
  console.log(`after ${seasons} seasons: titles per career ${(last.reduce((t, r) => t + r.titles, 0) / last.length).toFixed(2)} (careers with a title: ${last.filter((r) => r.titles > 0).length}/${last.length}); owners' table mean place ${(last.reduce((t, r) => t + r.place, 0) / last.length).toFixed(1)}; sold to the Prince ${last.reduce((t, r) => t + r.sold, 0)}`);
  console.log('season | credits (median) | purses/season | dogs | top grade | titles | facility levels /12 | staff | standing | owners\' table place | sold to Prince');
  for (let sIdx = 0; sIdx < seasons; sIdx++) {
    const rs = all.map((a) => a.rows[sIdx]).filter(Boolean);
    const med = (f: (r: Row) => number) => { const v = rs.map(f).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    const grades = rs.map((r) => r.topGrade).join(' ');
    console.log(`S${sIdx + 1} | ${med((r) => r.credits)} | ${med((r) => r.purses)} | ${med((r) => r.dogs)} | ${grades} | ${med((r) => r.titles)} | ${med((r) => r.facilities)} | ${med((r) => r.staff)} | ${med((r) => r.standing)} (${rs[0]?.tier}) | ${med((r) => r.place)} | ${med((r) => r.sold)}`);
  }
}
