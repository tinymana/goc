import { useEffect, useState } from 'react';
import { act } from '../game/act';
import { useKennel } from '../game/kennel';
import { TIERS, standingOf, tierOf } from '../game/standing';
import S from '../data/standing.json';
import { barry } from './BarryBubble';
import type { Call } from '../game/announcer';

// Club Standing (docs/STANDING.md): a badge with the tier and a meter; tap for what it means.
// When the tier changes, Barry has something to say about it.

export function StandingBadge({ onBarry }: { onBarry?: (c: Call) => void }) {
  const k = useKennel();
  const [open, setOpen] = useState(false);
  const t = tierOf(k);
  const v = standingOf(k);
  useEffect(() => {
    if (!k.standingSeen) { act({ t: 'seenStanding', tier: t.id }); return; }
    if (k.standingSeen === t.id) return;
    const up = TIERS.findIndex((x) => x.id === t.id) > TIERS.findIndex((x) => x.id === k.standingSeen);
    act({ t: 'seenStanding', tier: t.id });
    onBarry?.(barry().line(up ? 'standingUp' : 'standingDown', performance.now() / 1000));
  }, [t.id]);
  const pct = (v + 100) / 2;
  const weekly = (S.weekly as Record<string, { patrons?: number; underworld?: number; inquiryChance?: number; fine?: number }>)[t.id];
  return (
    <>
      <button className={`standing-badge tier-${t.id}`} onClick={() => setOpen(true)} title="Club Standing">
        <span aria-hidden>{t.icon}</span>
        <span className="standing-label">{t.label}</span>
        <span className="standing-meter" aria-hidden><i style={{ left: `${pct}%` }} /></span>
      </button>
      {open && (
        <div className="modal" onClick={() => setOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="kicker">CLUB STANDING</div>
            <h2>{t.icon} {t.label}</h2>
            <p>{t.blurb}</p>
            <div className="standing-scale" aria-hidden><i style={{ left: `${pct}%` }} /></div>
            <div className="standing-ends"><span>🕶️ Notorious</span><span>🏛️ Pillar of the Club</span></div>
            <p className="fine">
              What you do moves it: calling the stewards on Zizi, waiting for the police, kindness to retiring dogs and titles raise it;
              side wagers, buying from Zizi, paying thieves and neglected dogs lower it. It fades slowly back towards the middle.
            </p>
            <ul className="standing-perks">
              {t.id === 'pillar' || t.id === 'honourable' ? <>
                <li>Club patrons pay you {weekly?.patrons} credits every Monday.</li>
                <li>Pups sell for more at auction; friends, the Professor and the Prince call more often.</li>
                <li>Zizi Zaki and Lucky Lenny mostly leave you alone.</li>
              </> : t.id === 'notorious' || t.id === 'shady' ? <>
                <li>"Friends" slip you {weekly?.underworld} credits every Monday.</li>
                <li>Zizi trusts you: her treasures are real more often. Lenny wants your wagers.</li>
                {weekly?.inquiryChance ? <li>The stewards may fine you ({weekly.fine} credits) after an inquiry.</li> : <li>Friends and the Professor are wary of you.</li>}
              </> : <li>Neither side's perks yet: lean one way and see who comes calling.</li>}
            </ul>
            <button className="btn-start" onClick={() => setOpen(false)}>OK</button>
          </div>
        </div>
      )}
    </>
  );
}
