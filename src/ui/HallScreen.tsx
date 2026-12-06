import { useEffect, useState } from 'react';
import { useKennel, type KennelDog } from '../game/kennel';
import { bloodlines, dynastyDepth, type Line } from '../game/bloodlines';
import BL from '../data/bloodlines.json';
import { fame, inductees, kennelRecords, legendsInWaiting, trophyCabinet } from '../game/hall';
import { gradeOf, gradeInfo, titleName } from '../game/racing';
import H from '../data/hall.json';
import gameData from '../data';
import { currentRecord } from '../game/records';
import { CoatSwatch, RareBadge } from './DogViewer';
import { CardAlbum } from './CareerCard';
import { album } from '../game/cards';
import { BarryBubble, barry } from './BarryBubble';
import type { Call } from '../game/announcer';

// The Hall of Fame (docs/HALL_OF_FAME.md): your kennel's legends on brass plaques, the trophy room
// with every championship you've won, and the kennel record book. One per career save.

type Tab = 'hall' | 'trophies' | 'records' | 'lines' | 'cards';

export function HallScreen({ onBack }: { onBack: () => void }) {
  const k = useKennel();
  const [tab, setTab] = useState<Tab>('hall');
  const [call, setCall] = useState<Call | null>(null);
  useEffect(() => setCall(barry().line('hallOpen', performance.now() / 1000)), []);
  const hall = inductees(k);
  const waiting = legendsInWaiting(k);
  const cabinet = trophyCabinet(k);
  const { records, totals } = kennelRecords(k);
  const titles = cabinet.reduce((t, c) => t + c.wins.length, 0);
  return (
    <div className="screen page-screen hall-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()}</div>
          <h1>HALL OF FAME</h1>
        </div>
        <span />
      </header>
      <div className="hall-hero">
        <img src={`${import.meta.env.BASE_URL}title/art-champion.webp`} alt="" draggable={false} />
        <div className="hall-hero-text">
          <b>{hall.length} legend{hall.length === 1 ? '' : 's'} · {titles} title{titles === 1 ? '' : 's'}</b>
          <span>Retire a great dog and its plaque goes up here.</span>
        </div>
      </div>
      <div className="hall-tabs" role="tablist">
        {([['hall', '⭐ LEGENDS'], ['cards', '🃏 CARDS'], ['trophies', '🏆 TROPHY ROOM'], ['records', '📜 RECORDS'], ['lines', '🧬 BLOODLINES']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`venue-chip ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div className="hall-body">
        {tab === 'hall' && (
          <>
            {hall.length === 0 && (
              <div className="panel hall-empty">
                <b>The walls are bare… for now.</b>
                <p className="fine">
                  A dog goes into the Hall of Fame when it retires (or is rehomed) with {H.threshold} fame or more, or straight away once it has won the Pharaoh's Cup.
                  Fame: {H.fame.win} a win, {H.fame.place} a second or third, {H.fame.title} a championship title.
                </p>
              </div>
            )}
            <div className="plaque-grid">
              {hall.map((d) => <Plaque key={d.id} dog={d} />)}
            </div>
            {waiting.length > 0 && (
              <>
                <h3 className="hall-sub">LEGENDS IN WAITING</h3>
                <p className="fine hall-sub-note">Still racing, and already good enough for the Hall when they retire.</p>
                <div className="plaque-grid">
                  {waiting.map((d) => <Plaque key={d.id} dog={d} waiting />)}
                </div>
              </>
            )}
          </>
        )}
        {tab === 'trophies' && (
          <div className="trophy-shelf">
            {cabinet.map(({ champ, wins }) => (
              <div key={champ.id} className={`panel trophy ${wins.length ? 'won' : 'empty'} ${champ.id === 'pharaohsCup' ? 'pharaoh' : ''}`}>
                <div className="trophy-cup" aria-hidden>{wins.length ? champ.icon : '🔒'}</div>
                <b>{champ.name}</b>
                <span className="trophy-count">{wins.length ? `× ${wins.length}` : 'Not won yet'}</span>
                {wins.length > 0 && (
                  <ul>
                    {wins.slice(0, 6).map((w, i) => <li key={i}>{w.season ? `Season ${w.season}` : 'Early days'} · {w.dogName}</li>)}
                    {wins.length > 6 && <li className="fine">and {wins.length - 6} more</li>}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
        {tab === 'lines' && <Bloodlines />}
        {tab === 'cards' && (
          <>
            <p className="fine hall-sub-note">A card is struck at every milestone: a first win, each promotion, Grade 1, a title, a track record, a first online win, retirement and the Hall of Fame. {(k.cards ?? []).length} collected. Rare coats come up holographic.</p>
            <CardAlbum cards={album(k)} empty="No cards yet. Win a race to strike your first." />
          </>
        )}
        {tab === 'records' && (
          <>
            <div className="panel record-totals">
              {totals.map((t) => <div key={t.label}><b>{t.value}</b><span>{t.label}</span></div>)}
            </div>
            <TrackRecords />
            <div className="panel record-book">
              {records.length === 0 ? <p className="fine">No races yet. The record book starts with your first run.</p> : records.map((r) => (
                <div key={r.label} className="record-row"><span>{r.label}</span><b>{r.dog}</b><em>{r.value}</em></div>
              ))}
            </div>
          </>
        )}
      </div>
      <BarryBubble call={call} className="floating" hideAfter={8000} />
    </div>
  );
}

function Plaque({ dog, waiting }: { dog: KennelDog; waiting?: boolean }) {
  const r = dog.record;
  return (
    <div className={`plaque ${waiting ? 'waiting' : ''}`}>
      <div className="plaque-top">
        {dog.look && <CoatSwatch look={dog.look} size={34} />}
        <div>
          <b>{dog.name.toUpperCase()}</b>
          <span>
            {dog.sex === 'bitch' ? 'Bitch' : 'Dog'} · {waiting ? `${gradeInfo(gradeOf(dog)).short} · racing` : `Inducted Season ${dog.hallOfFame!.season}`}
            {dog.status === 'rehomed' ? ' · rehomed' : ''}
          </span>
        </div>
        {dog.look && <RareBadge look={dog.look} />}
      </div>
      <div className="plaque-stats">
        <span><b>{r.starts}</b> starts</span>
        <span><b>{r.wins}</b> wins</span>
        <span><b>{r.seconds + r.thirds}</b> places</span>
        <span><b>{fame(dog)}</b> fame</span>
      </div>
      {(dog.titles?.length ?? 0) > 0 && <div className="plaque-titles">{dog.titles!.map((t) => <span key={t}>🏆 {titleName(t)}</span>)}</div>}
      {(r.earnings ?? 0) > 0 && <div className="fine">{r.earnings!.toLocaleString()} guineas in prize money</div>}
    </div>
  );
}

function Bloodlines() {
  const k = useKennel();
  const { sires, dams } = bloodlines(k);
  const depth = dynastyDepth(k);
  const table = (title: string, lines: Line[]) => (
    <div className="panel record-book">
      <h3 className="hall-sub">{title}</h3>
      {lines.length === 0 ? <p className="fine">No offspring racing yet.</p> : lines.slice(0, 12).map((l, i) => (
        <div key={l.id} className="line-row">
          <span className="standing-pos">{i + 1}</span>
          {l.look ? <CoatSwatch look={l.look} size={24} /> : <span />}
          <div className="standing-who">
            <b>{l.name}{l.proven && <span className="proven-badge">⭐ PROVEN</span>}</b>
            <span>{l.stud ? 'Stud book' : l.mine ? 'Your kennel' : 'Registry'} · {l.offspring} pup{l.offspring === 1 ? '' : 's'} · {l.winners} winner{l.winners === 1 ? '' : 's'}{l.best ? ` · best: ${l.best}` : ''}</span>
          </div>
          <span className="standing-stat">{l.wins} W{l.titles ? ` · 🏆${l.titles}` : ''}{l.hall ? ` · ⭐${l.hall}` : ''}</span>
          <em>{l.score}</em>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <div className="panel record-totals">
        <div><b>{depth}</b><span>Generations bred</span></div>
        <div><b>{sires.filter((l) => l.proven).length + dams.filter((l) => l.proven).length}</b><span>Proven parents</span></div>
        <div><b>+{Math.round(BL.provenBonus * 100)}%</b><span>Form per proven parent</span></div>
      </div>
      <p className="fine">Line score: {BL.score.win} a win, {BL.score.title} a title, {BL.score.hall} a Hall of Famer, and grandchildren count too. A parent is Proven once its pups have won a title, or {BL.provenWinners} of them have won races; proven parents give their litters better breeding form (better pups, and better odds of a rare coat).</p>
      {table('TOP SIRES', sires)}
      {table('TOP DAMS', dams)}
    </>
  );
}

function TrackRecords() {
  const k = useKennel();
  return (
    <div className="panel record-book">
      <h3 className="hall-sub">TRACK RECORDS</h3>
      <p className="fine">Every raceway's record at every distance. Beat one and it's yours, with your dog's name on the board.</p>
      {Object.entries(gameData.tracks).map(([id, t]) => (
        <div key={id} className="track-record-block">
          <b className="track-record-name">{t.name}</b>
          {t.distances.map((m) => {
            const r = currentRecord(k, id, m);
            return r && (
              <div key={m} className={`record-row ${r.mine ? 'mine' : ''}`}>
                <span>{m}m</span>
                <b>{r.dog}</b>
                <em>{r.time.toFixed(2)}s · {r.mine ? 'YOURS' : r.when}</em>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

