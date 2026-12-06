import { useEffect, useState } from 'react';
import { act } from '../game/act';
import { capacityOf } from '../game/facilities';
import gameData from '../data';
import { KENNEL_RULES as K, activeDogs, rating, useKennel } from '../game/kennel';
import { absWeek } from '../game/career';
import { DISTANCE_NAMES, bestTrip } from '../game/racing';
import { CoatSwatch, DogViewer } from './DogViewer';
import { StatBars, ageLabel } from './KennelScreen';
import { scoutStars } from './LitterChooser';

// The Sales Ring: a fresh catalogue of dogs every Monday (pups, young racers, a brood bitch).

export function MarketScreen({ onBack, onKennel }: { onBack: () => void; onKennel: (id: string) => void }) {
  const k = useKennel();
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (k.market?.week !== absWeek(k.day)) act({ t: 'market' });
  }, [k.day, k.market?.week]);
  const lots = k.market?.week === absWeek(k.day) ? k.market.lots : [];
  const nextMonday = (absWeek(k.day) + 1) * 7 + 1;
  const full = activeDogs(k).length >= capacityOf(k);
  return (
    <div className="screen page-screen market-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">NEW DOGS EVERY MONDAY · NEXT ON DAY {nextMonday}</div>
          <h1>SALES RING</h1>
        </div>
        <span className="credits">{k.credits.toLocaleString()} gns</span>
      </header>
      <div className="market-body">
        <p className="fine">{activeDogs(k).length}/{capacityOf(k)} kennel places{full ? ' · the kennel is full: retire or rehome a dog to buy' : ''}. Prices follow each dog's true potential; the stars are the seller's honest guess.</p>
        {msg && <p className="fine gold">{msg}</p>}
        <div className="lot-grid">
          {lots.map((l) => {
            const d = l.dog;
            const st = gameData.styles[d.runningStyle];
            return (
              <div key={l.id} className={`lot-card ${l.sold ? 'sold' : ''}`}>
                <div className="lot-kind">{l.label.toUpperCase()}</div>
                <DogViewer looks={[d.look]} height={140} />
                <div className="starter-head">
                  <b>{d.sex === 'dog' ? '♂' : '♀'} {d.name}</b>
                  <span><CoatSwatch look={d.look} size={14} /> {d.look.name}</span>
                </div>
                <p className="fine">{ageLabel(d.ageMonths)} · {st.name} · {gameData.personalities[d.personality].name}</p>
                <p className="fine gold">{d.ageMonths >= K.aging.raceMinMonths ? `Rating ${rating(d)} · ` : 'Too young to race yet · '}{scoutStars(d)} · Best over: {DISTANCE_NAMES[bestTrip(d.runningStyle)].toLowerCase()}</p>
                <StatBars dog={d} />
                <div className="lot-buy">
                  <b className="lot-price">{l.price.toLocaleString()} gns</b>
                  {l.sold ? <span className="sold-tag">SOLD</span> : (
                    <button className="btn-start" disabled={full || k.credits < l.price} onClick={() => {
                      const r = act<{ ok: boolean; message: string }>({ t: 'buy', lot: l.id });
                      setMsg(r.message);
                      if (r.ok) setTimeout(() => onKennel(l.dog.id), 900);
                    }}>BUY</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
