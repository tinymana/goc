import { useState } from 'react';
import { kennel, useKennel, type Slot } from '../game/kennel';
import { calendarOf } from '../game/racing';
import { flag, resetOnlineKennel, useCloudKennel } from '../net/account';
import { Crest } from './Crest';

// Three career slots on this device: three separate kennels, each its own game.
// Slot 1 is the original save and the one kept online when you're signed in.

export function CareersScreen({ onBack, onPlay }: { onBack: () => void; onPlay: () => void }) {
  useKennel(); // re-render when the active kennel changes
  const cloud = useCloudKennel();
  const [, bump] = useState(0);
  const slots = kennel.slots();
  const active = kennel.activeSlot();
  return (
    <div className="screen page-screen careers-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">THREE CAREERS ON THIS DEVICE</div>
          <h1>CAREERS</h1>
        </div>
        <span />
      </header>
      <div className="careers-body">
        {slots.map((c) => {
          const cal = c.empty ? null : calendarOf(c.day);
          return (
            <div key={c.slot} className={`panel career-card ${c.slot === active ? 'active' : ''} ${c.empty ? 'empty' : ''}`}>
              <div className="career-top">
                <span className="career-n">{c.slot}</span>
                {c.owner ? <Crest owner={c.owner} size={46} /> : <span className="career-blank">{c.empty ? '＋' : '🐾'}</span>}
                <div className="career-main">
                  <b>{c.empty ? 'New career' : c.name}</b>
                  {c.empty ? (
                    <span className="fine">Start a new kennel: one dog, 1,200 guineas, a dream.</span>
                  ) : (
                    <span className="fine">
                      {c.owner ? `${flag(c.owner.nation)} ${c.owner.name} · ` : ''}Season {cal!.season} · Week {cal!.week} · {c.dogs} dog{c.dogs === 1 ? '' : 's'} · {c.credits.toLocaleString()} gns{c.titles ? ` · 🏆 ${c.titles}` : ''}
                    </span>
                  )}
                  {c.slot === 1 && <span className="fine">{cloud ? 'Your online kennel: kept by the club, on every device.' : 'Becomes your online kennel when you sign in to Multiplayer.'}</span>}
                </div>
              </div>
              <div className="row-actions">
                {c.slot === active && !c.empty ? (
                  <button className="btn-start" onClick={onPlay}>PLAYING · CONTINUE ▶</button>
                ) : (
                  <button className="btn-start" onClick={() => { kennel.switchSlot(c.slot as Slot); onPlay(); }}>{c.empty ? 'START ▶' : 'PLAY ▶'}</button>
                )}
                {!c.empty && (
                  <button className="btn-ghost small" onClick={() => {
                    if (confirm(`Delete ${c.name} for good? Its dogs, titles and guineas are gone forever.`)) {
                      // The online kennel is the club's: it starts again on the server too.
                      if (c.slot === 1 && cloud) void resetOnlineKennel().then(() => bump((x) => x + 1)).catch(() => alert('No connection. Try again when you are online.'));
                      else {
                        kennel.deleteSlot(c.slot as Slot);
                        bump((x) => x + 1);
                      }
                    }
                  }}>DELETE</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
