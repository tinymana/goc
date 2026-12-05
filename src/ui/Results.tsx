import gameData from '../data';
import type { RaceResult, RaceSetup } from '../sim/types';
import { TrapChip, marginLabel, ordinal } from './format';

interface Props {
  setup: RaceSetup;
  result: RaceResult;
  playerTrap: number;
  onRematch: () => void;
  onReplay: () => void;
  /** Watch this race again (same race, same inputs). */
  onWatch?: () => void;
  onNewField: () => void;
  onCard: () => void;
  onMenu: () => void;
  cardLabel: string;
  canRematch: boolean;
  kennelNote: string | null;
  /** Something Barry should say instead of a story (a title, a promotion, a round won). */
  barryMoment?: Moment | null;
  /** Show RERUN SAME SEED (quick races only: kennel races count). */
  canRerun?: boolean;
  /** Online race: owners by trap, and whether the stewards' replay matched this phone (null = checking). */
  online?: boolean;
  owners?: { ownerId: string; ownerName: string; trap: number }[];
  verified?: boolean | null;
}

import { useEffect, useState } from 'react';
import type { Call, Moment } from '../game/announcer';
import { BarryBubble, barry } from './BarryBubble';

export function Results({ setup, result, playerTrap, onRematch, onReplay, onWatch, onNewField, onCard, onMenu, cardLabel, canRematch, kennelNote, online, owners, verified, barryMoment, canRerun = true }: Props) {
  const ownerOf = (trap: number) => owners?.find((o) => o.trap === trap)?.ownerName;
  const mine = result.order.find((o) => o.trap === playerTrap) ?? result.order[0];
  const winner = result.order[0];
  const winnerEntry = setup.entries.find((e) => e.trap === winner.trap)!;
  const record = result.events.some((e) => e.kind === 'record');
  const upset = result.events.some((e) => e.kind === 'upset');
  const watching = online && !owners?.some((o) => o.trap === playerTrap);
  // After the race, Barry tells a story (they carry on in order from race to race).
  const [story, setStory] = useState<Call | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setStory(barryMoment ? barry().line(barryMoment, performance.now() / 1000) : barry().story(performance.now() / 1000)), barryMoment ? 900 : 2500);
    return () => clearTimeout(t);
  }, [result.hash]);
  const headline = watching ? `${ownerOf(result.order[0].trap) ?? 'CPU'} WINS` : mine.position === 1 ? 'YOU WIN!' : mine.position <= 3 ? `${ordinal(mine.position)} PLACE` : `${ordinal(mine.position)}`;
  return (
    <div className="screen results-screen">
      <div className={`results-hero ${mine.position === 1 ? 'win' : ''}`}>
        <div className="kicker">{gameData.tracks[setup.trackId].name.toUpperCase()} · {setup.distance}M · RACE {result.seed.toString(16).toUpperCase()}</div>
        <h1>{headline}</h1>
        <div className="winner-line">
          <TrapChip trap={winner.trap} size="lg" />
          <span>{winner.name} <small>{gameData.styles[winnerEntry.dog.runningStyle].name}</small></span>
          <b>{winner.time.toFixed(2)}s</b>
        </div>
        <div className="badges">
          {result.photoFinish && <span className="badge">PHOTO FINISH</span>}
          {upset && <span className="badge">UPSET</span>}
          {record && <span className="badge gold">TRACK RECORD</span>}
          {result.leadChanges > 1 && <span className="badge">{result.leadChanges} LEAD CHANGES</span>}
          {online && verified === true && <span className="badge ok">✓ VERIFIED BY THE STEWARDS</span>}
          {online && verified === null && <span className="badge pending">CHECKING WITH THE STEWARDS…</span>}
          {online && verified === false && <span className="badge gold">OFFICIAL RESULT FROM THE STEWARDS</span>}
        </div>
      </div>
      <table className="results-table">
        <thead>
          <tr><th>POS</th><th>TRAP</th><th>GREYHOUND</th><th>TIME</th><th>BTN</th><th className="hide-sm">TOP SPEED</th></tr>
        </thead>
        <tbody>
          {result.order.map((r) => (
            <tr key={r.trap} className={r.trap === playerTrap ? 'me' : ''}>
              <td>{ordinal(r.position)}</td>
              <td><TrapChip trap={r.trap} /></td>
              <td>{r.name}{ownerOf(r.trap) && <small className="owner-tag"> · {ownerOf(r.trap)}</small>}</td>
              <td>{r.time.toFixed(2)}</td>
              <td>{r.position === 1 ? '—' : marginLabel(r.lengths)}</td>
              <td className="hide-sm">{(r.topSpeed * 3.6).toFixed(1)} km/h</td>
            </tr>
          ))}
        </tbody>
      </table>
      {kennelNote && <p className="fine kennel-note">{kennelNote}</p>}
      <BarryBubble call={story} className="in-results" />
      <div className="results-actions">
        {canRematch && <button className="btn-start" onClick={onRematch}>{online ? 'QUICK RACE AGAIN ▶' : 'RACE AGAIN ▶'}</button>}
        {canRematch && !online && canRerun && <button className="btn-ghost" onClick={onReplay} title="Same seed, same dogs: a rerun shows how your inputs changed the result">RERUN SAME SEED</button>}
        {onWatch && !online && <button className="btn-ghost" onClick={onWatch} title="Watch this race again, exactly as it was run">▶ WATCH REPLAY</button>}
        <button className={canRematch ? 'btn-ghost' : 'btn-start'} onClick={onCard}>{cardLabel}</button>
        {canRematch && !online && <button className="btn-ghost" onClick={onNewField}>NEW FIELD</button>}
        <button className="btn-ghost" onClick={onMenu}>MENU</button>
      </div>
    </div>
  );
}
