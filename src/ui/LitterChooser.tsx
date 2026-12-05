import { useEffect, useState } from 'react';
import gameData from '../data';
import { finishLitter, kennel, type KennelDog, type PendingLitter, type SaleRecord } from '../game/kennel';
import { overallPotential } from '../sim/genetics';
import { flag } from '../net/account';
import { CoatSwatch, DogViewer } from './DogViewer';

// Pick of the litter: keep up to keepMax pups, the rest go to auction (CPU kennels bid).

export function scoutStars(p: KennelDog) {
  // The breeder's eye isn't perfect: a pup's read can be a little off either way.
  const v = overallPotential(p.potentials) + ((p.look.seed % 7) - 3);
  const n = Math.max(1, Math.min(5, Math.round((v - 35) / 9)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

export function LitterChooser({ litter, onDone }: { litter: PendingLitter; onDone: (keptId?: string) => void }) {
  const [focus, setFocus] = useState(0);
  const [keep, setKeep] = useState<string[]>([]);
  const [sales, setSales] = useState<SaleRecord[] | null>(null);
  const [kept, setKept] = useState<KennelDog[]>([]);
  const pups = litter.pups;
  const toggle = (id: string) =>
    setKeep((k) => (k.includes(id) ? k.filter((x) => x !== id) : k.length < litter.keepMax ? [...k, id] : [...k.slice(1), id]));
  const toAuction = pups.length - keep.length;

  if (sales) return <Auction sales={sales} kept={kept} onDone={() => onDone(kept[0]?.id)} />;

  return (
    <div className="modal">
      <div className="modal-card litter-card">
        <div className="kicker">A LITTER OF {pups.length}{litter.boost >= 0.5 ? ' · BRED IN FINE FORM' : ''}</div>
        <h2>PICK OF THE LITTER</h2>
        <DogViewer looks={pups.map((p) => p.look)} focus={focus} height={200} />
        <div className="pups">
          {pups.map((p, i) => {
            const on = keep.includes(p.id);
            return (
              <button key={p.id} className={`pup ${focus === i ? 'selected' : ''} ${on ? 'keep' : ''}`} onClick={() => { setFocus(i); toggle(p.id); }}>
                <span className="pup-tag">{on ? '✓ KEEP' : 'AUCTION'}</span>
                <b>{p.sex === 'dog' ? '♂' : '♀'} {p.name}</b>
                <span><CoatSwatch look={p.look} size={14} /> {p.look.name}</span>
                <span>{gameData.styles[p.runningStyle].name} · {gameData.personalities[p.personality].name}</span>
                <span className="gold">{scoutStars(p)} <small>breeder's eye</small></span>
              </button>
            );
          })}
        </div>
        <p className="fine">
          {litter.keepMax === 0
            ? 'The kennel is full, so the whole litter goes to auction.'
            : `Keep up to ${litter.keepMax}. Tap pups to choose. The others go to auction, where kennels bid on them: well-bred pups and rare coats fetch the most.`}
        </p>
        <div className="row-actions">
          <button className="btn-start" onClick={() => {
            const r = kennel.update((s) => finishLitter(s, keep));
            setKept(r.kept);
            setSales(r.sales);
          }}>
            {keep.length ? `KEEP ${keep.length}` : 'KEEP NONE'}{toAuction ? ` · AUCTION ${toAuction} ▶` : ' ▶'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Auction({ sales, kept, onDone }: { sales: SaleRecord[]; kept: KennelDog[]; onDone: () => void }) {
  const [lot, setLot] = useState(0);
  const [shown, setShown] = useState(0); // bids revealed in the current lot
  const sale = sales[lot];
  const sold = sale && shown >= sale.bids.length;
  useEffect(() => {
    if (!sale || sold) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 500 : 380);
    return () => clearTimeout(t);
  }, [sale, shown, sold]);
  const total = sales.reduce((t, s) => t + s.price, 0);

  if (!sales.length) {
    return (
      <div className="modal">
        <div className="modal-card litter-card">
          <h2>WELCOME HOME</h2>
          <p className="fine">{kept.map((k) => k.name).join(' and ')} {kept.length === 1 ? 'joins' : 'join'} the kennel.</p>
          <div className="row-actions"><button className="btn-start" onClick={onDone}>SEE THEM IN THE KENNEL ▶</button></div>
        </div>
      </div>
    );
  }

  const last = sale ? sale.bids[Math.min(shown, sale.bids.length) - 1] : null;
  return (
    <div className="modal">
      <div className="modal-card litter-card auction-card">
        <div className="kicker">PUP AUCTION · LOT {Math.min(lot + 1, sales.length)} OF {sales.length}</div>
        {sale && (
          <>
            <h2><CoatSwatch look={sale.look} size={22} /> {sale.sex === 'dog' ? '♂' : '♀'} {sale.pupName}</h2>
            <div className={`auction-price ${sold ? 'sold' : ''}`}>
              {last ? `${last.amount} cr` : 'Opening…'}
              {last && <small>{flag(last.nation)} {last.house}</small>}
            </div>
            <ul className="bids">
              {sale.bids.slice(0, shown).reverse().slice(0, 5).map((b, i) => (
                <li key={`${b.house}-${b.amount}`} className={i === 0 ? 'top' : ''}>{flag(b.nation)} {b.house} <b>{b.amount}</b></li>
              ))}
            </ul>
            {sold && <div className="sold-stamp">SOLD!</div>}
          </>
        )}
        <div className="row-actions">
          {sold && lot < sales.length - 1 && <button className="btn-start" onClick={() => { setLot(lot + 1); setShown(0); }}>NEXT LOT ▶</button>}
          {sold && lot === sales.length - 1 && (
            <>
              <p className="fine">Auction total: <b className="gold">{total} credits</b>.{kept.length ? ` ${kept.map((k) => k.name).join(' and ')} ${kept.length === 1 ? 'stays' : 'stay'} with you.` : ''}</p>
              <button className="btn-start" onClick={onDone}>{kept.length ? 'TO THE KENNEL ▶' : 'DONE ▶'}</button>
            </>
          )}
          {!sold && <button className="btn-ghost" onClick={() => setShown(sale.bids.length)}>SKIP TO HAMMER</button>}
        </div>
      </div>
    </div>
  );
}
