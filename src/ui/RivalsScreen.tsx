import { useState } from 'react';
import { useKennel } from '../game/kennel';
import { rivalFace, rivalsOf, standings } from '../game/rivals';
import { Face } from './Face';
import { CHAMPIONSHIPS, calendarOf, gradeInfo } from '../game/racing';
import { flag } from '../net/account';
import { Crest } from './Crest';

// Rival owners (docs/RIVALS.md): this season's owners' table, the rival kennels and their dogs
// (with your head-to-head record against each), and the honours board.

type Tab = 'table' | 'rivals' | 'honours';

export function RivalsScreen({ onBack }: { onBack: () => void }) {
  const k = useKennel();
  const [tab, setTab] = useState<Tab>('table');
  const season = calendarOf(k.day).season;
  const table = standings(k);
  const rivals = rivalsOf(k);
  const honours = k.honours ?? [];
  const seasons = [...new Set(honours.map((h) => h.season))].sort((a, b) => b - a).slice(0, 4);
  return (
    <div className="screen page-screen hall-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">SEASON {season}</div>
          <h1>RIVALS</h1>
        </div>
        <span />
      </header>
      <div className="hall-tabs" role="tablist">
        {([['table', '📊 OWNERS’ TABLE'], ['rivals', '🥊 RIVAL KENNELS'], ['honours', '🏆 HONOURS BOARD']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`venue-chip ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div className="hall-body">
        {tab === 'table' && (
          <div className="panel record-book">
            <p className="fine">Season {season}: 10 points a championship title, 1 a win. Rivals win races of their own every week too.</p>
            {table.map((r, i) => (
              <div key={r.kennel} className={`standing-row ${r.mine ? 'mine' : ''}`}>
                <span className="standing-pos">{i + 1}</span>
                {r.rival ? <Face id={rivalFace(r.rival)} size={34} round /> : k.owner?.face !== undefined ? <Face id={k.owner.face} size={34} round /> : k.owner ? <Crest owner={k.owner} size={22} /> : <span>🐾</span>}
                <div className="standing-who"><b>{r.kennel}</b><span>{r.mine ? 'You' : r.name}</span></div>
                <span className="standing-stat">🏆 {r.titles}</span>
                <span className="standing-stat">{r.wins} W</span>
                <em>{r.points}</em>
              </div>
            ))}
          </div>
        )}
        {tab === 'rivals' && (
          <div className="facility-grid">
            {rivals.map((r) => {
              const h2h = r.dogs.reduce((t, d) => ({ you: t.you + d.vsYou.behind, them: t.them + d.vsYou.ahead }), { you: 0, them: 0 });
              const titles = honours.filter((h) => h.rivalId === r.id).length;
              return (
                <div key={r.id} className="panel facility rival-card">
                  <div className="facility-top">
                    <Face id={rivalFace(r)} size={58} title={r.owner} />
                    <div>
                      <b>{r.kennel}</b>
                      <span className="fine"><Crest owner={r} size={14} /> {flag(r.nation)} {r.owner} · {titles} title{titles === 1 ? '' : 's'}</span>
                    </div>
                  </div>
                  <p className="fine rival-blurb">“{r.blurb}”</p>
                  <div className="rival-h2h">Head to head: <b>you {h2h.you}</b> – <b>{h2h.them} them</b></div>
                  <ul className="rival-dogs">
                    {[...r.dogs].reverse().map((d) => (
                      <li key={d.id}>
                        <span className="grade-chip">{gradeInfo(d.grade).short}</span>
                        <b>{d.name}</b>
                        <span className="fine">{d.wins}/{d.starts}{d.vsYou.ahead + d.vsYou.behind ? ` · vs you ${d.vsYou.behind}-${d.vsYou.ahead}` : ''}{d.titles.length ? ` · 🏆${d.titles.length}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                  {r.retired.length > 0 && <p className="fine">Retired: {r.retired.slice(0, 3).map((x) => `${x.name}${x.titles.length ? ` (🏆${x.titles.length})` : ''}`).join(', ')}</p>}
                </div>
              );
            })}
          </div>
        )}
        {tab === 'honours' && (
          seasons.length === 0
            ? <div className="panel"><p className="fine">No titles decided yet. Every championship winner goes up on this board: you, or one of your rivals.</p></div>
            : seasons.map((sn) => (
              <div key={sn} className="panel record-book">
                <h3 className="hall-sub">SEASON {sn}</h3>
                {CHAMPIONSHIPS.map((c) => {
                  const h = honours.find((x) => x.season === sn && x.champ === c.id);
                  return (
                    <div key={c.id} className={`record-row ${h?.mine ? 'mine' : ''}`}>
                      <span>{c.icon} {c.short}</span>
                      <b>{h ? h.dog : '—'}</b>
                      <em>{h ? (h.mine ? 'YOU' : h.kennel) : sn === season ? 'to come' : ''}</em>
                    </div>
                  );
                })}
              </div>
            ))
        )}
      </div>
    </div>
  );
}
