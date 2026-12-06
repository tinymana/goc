import gameData from '../data';
import { useKennel } from '../game/kennel';
import { CHAMPIONSHIPS, ROUND_NAMES, SEASON_LENGTH, calendarOf, champDays, champVenue, distanceLabel, gradeInfo } from '../game/racing';

// The season at a glance: four weeks, each with its championship (heat Tue, semi Thu, final Sat),
// your dogs' entries, this season's record and last season's review.

const ROUND_LETTER = ['H', 'S', 'F'];

export function SeasonRecord({ s, title }: { s: { starts: number; wins: number; places: number; earned: number; titles: string[]; promotions: number }; title: string }) {
  return (
    <div className="panel season-panel">
      <h3>{title}</h3>
      <div className="season-stats">
        <div><b>{s.starts}</b><span>races</span></div>
        <div><b>{s.wins}</b><span>wins</span></div>
        <div><b>{s.places}</b><span>top 3</span></div>
        <div><b>{s.promotions}</b><span>promotions</span></div>
        <div><b className={s.earned >= 0 ? 'gold' : 'warn'}>{s.earned >= 0 ? '+' : ''}{s.earned.toLocaleString()}</b><span>guineas from racing</span></div>
      </div>
      {s.titles.length > 0 ? <p className="fine gold">🏆 {s.titles.join(' · ')}</p> : <p className="fine">No titles yet. The championships are on the calendar above.</p>}
    </div>
  );
}

export function CalendarScreen({ onBack, onKennel }: { onBack: () => void; onKennel: () => void }) {
  const k = useKennel();
  const cal = calendarOf(k.day);
  const start = cal.seasonStart;
  const champOn = new Map<number, { icon: string; round: number; id: string }>();
  for (const c of CHAMPIONSHIPS) champDays(c.id, cal.season).forEach((d, i) => champOn.set(d, { icon: c.icon, round: i, id: c.id }));
  const mine = new Map<number, string[]>();
  for (const d of k.dogs) {
    if (!d.champ) continue;
    champDays(d.champ.id, d.champ.season ?? cal.season).forEach((day, i) => { if (i >= d.champ!.round) mine.set(day, [...(mine.get(day) ?? []), d.name]); });
  }
  const ss = k.seasonStats?.season === cal.season ? k.seasonStats : { season: cal.season, starts: 0, wins: 0, places: 0, earned: 0, titles: [], promotions: 0 };
  return (
    <div className="screen page-screen calendar-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()} · DAY {k.day}</div>
          <h1>SEASON {cal.season}</h1>
        </div>
        <span className="credits">{k.credits.toLocaleString()} gns</span>
      </header>
      <div className="calendar-body">
        <div className="cal-grid" role="grid" aria-label={`Season ${cal.season}`}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="cal-head">{d}</div>)}
          {Array.from({ length: SEASON_LENGTH }, (_, i) => {
            const day = start + i;
            const ch = champOn.get(day);
            const who = mine.get(day);
            return (
              <div key={day} className={`cal-day ${day === k.day ? 'today' : ''} ${day < k.day ? 'past' : ''} ${ch ? 'champ' : ''} ${who ? 'mine' : ''}`} title={ch ? `${CHAMPIONSHIPS.find((c) => c.id === ch.id)!.name}: ${ROUND_NAMES[ch.round]}` : undefined}>
                <span className="cal-num">{day}</span>
                {ch && <span className="cal-champ">{ch.icon}<small>{ROUND_LETTER[ch.round]}</small></span>}
                {who && <span className="cal-mine">{who.length > 1 ? `${who.length} dogs` : who[0]}</span>}
              </div>
            );
          })}
        </div>
        <p className="fine">Today is {cal.dayName}, week {cal.week}. H heat · S semi-final · F final. Run your dog on its round day or it's scratched at the end of the day.</p>

        <div className="champ-cal-list">
          {CHAMPIONSHIPS.map((c) => {
            const days = champDays(c.id, cal.season);
            const v = champVenue(c);
            const done = k.day > days[2];
            const entered = k.dogs.filter((d) => d.champ?.id === c.id);
            return (
              <div key={c.id} className={`panel champ-cal ${done ? 'done' : ''}`}>
                <div className="champ-cal-top">
                  <span className="champ-icon">{c.icon}</span>
                  <div>
                    <b>{c.name}</b>
                    <span className="fine">Week {c.week} · {gameData.tracks[v.trackId].name} · {distanceLabel(v.trackId, v.distance)}</span>
                  </div>
                </div>
                <p className="fine">{c.blurb} {c.grades ? `(${c.grades.map((g) => gradeInfo(g).short).join('/')})` : ''} Entry {c.fee} gns · winner {c.prize['1'].toLocaleString()} gns.</p>
                <p className="fine">Heat day {days[0]} · semi day {days[1]} · final day {days[2]}{done ? ' · finished this season' : ''}</p>
                {entered.length > 0 && <p className="fine gold">Entered: {entered.map((d) => `${d.name} (next: ${ROUND_NAMES[d.champ!.round].toLowerCase()})`).join(', ')}</p>}
              </div>
            );
          })}
        </div>
        <SeasonRecord s={ss} title={`SEASON ${cal.season} SO FAR`} />
        {k.lastSeason && <SeasonRecord s={k.lastSeason} title={`SEASON ${k.lastSeason.season} REVIEW`} />}
        <div className="row-actions"><button className="btn-start" onClick={onKennel}>ENTER DOGS FROM THE KENNEL ▶</button></div>
      </div>
    </div>
  );
}
