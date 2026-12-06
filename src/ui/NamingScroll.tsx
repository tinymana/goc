import { useState } from 'react';
import { act } from '../game/act';
import { namingScroll, useKennel } from '../game/kennel';

// The royal naming scroll (docs/NAMES.md): a scribe from the Pharaoh's court offers four names; pick
// one or unroll another scroll. Names come from the name lists, so Barry and the Prince can say them.

export function NamingScroll({ dogId, current, onClose }: { dogId: string; current: string; onClose: () => void }) {
  const k = useKennel();
  const [draw, setDraw] = useState(0);
  const names = namingScroll(k, dogId, draw);
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-card naming-scroll" onClick={(e) => e.stopPropagation()}>
        <div className="kicker">THE ROYAL NAMING SCROLL</div>
        <h2>A name for {current}</h2>
        <p className="fine">The Pharaoh's scribe unrolls the scroll. Choose a name worthy of the track, one Barry will be proud to shout.</p>
        <div className="scroll-names">
          {names.map((n, i) => (
            <button key={n} className="scroll-name" onClick={() => { act({ t: 'name', dogId, draw, pick: i }); onClose(); }}>{n}</button>
          ))}
        </div>
        <div className="row-actions">
          <button className="btn-ghost" onClick={() => setDraw(draw + 1)}>📜 ANOTHER SCROLL</button>
          <button className="btn-ghost" onClick={onClose}>KEEP {current.toUpperCase()}</button>
        </div>
      </div>
    </div>
  );
}
