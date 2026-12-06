import { useEffect, useRef, useState } from 'react';
import { Announcer, type Call } from '../game/announcer';
import { hush, recordings, sayInTurn } from '../audio/voice';
import A from '../data/announcer.json';
import { TrapChip } from './format';

// Barry Barker away from the race itself: a speech bubble that also speaks the line
// (recorded clip or device voice). Used on the race card, results, the Race Channel, the kennel,
// the litter and the pup auction.

let shared: Announcer | null = null;
/** One announcer for the screens around the races (keeps his story order and his recordings). */
export function barry(): Announcer {
  if (!shared) shared = new Announcer(null, null, recordings());
  return shared;
}

/** `hideAfter`: tuck the bubble away after this many ms (for screens where it floats over the page). */
export function BarryBubble({ call, className = '', hideAfter }: { call: Call | null; className?: string; hideAfter?: number }) {
  const [shown, setShown] = useState<Call | null>(null);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!call || call.id === last.current) return;
    last.current = call.id;
    setShown(call);
    sayInTurn(call.say, call.excite, call.clips);
    if (!hideAfter) return;
    const t = setTimeout(() => setShown((s) => (s?.id === call.id ? null : s)), hideAfter);
    return () => clearTimeout(t);
  }, [call]);
  useEffect(() => () => hush(), []);
  if (!shown) return null;
  return (
    <div key={shown.id} className={`barry-bubble ${className}`} role="status">
      <img className="barry-avatar" src={`${import.meta.env.BASE_URL}barry/avatar.webp`} alt="" aria-hidden draggable={false} />
      <span className="barry-who">{A.name.toUpperCase()}</span>
      <span className="barry-line">
        {shown.segments.map((seg, i) => (typeof seg === 'string' ? <span key={i}>{seg}</span> : <TrapChip key={i} trap={seg.trap} size="sm" />))}
      </span>
      {/sasquatch/i.test(shown.say) && <img className="barry-polaroid" src={`${import.meta.env.BASE_URL}barry/sasquatch.webp`} alt="Barry with a lantern; a sasquatch slips into a door at the base of the Sphinx" draggable={false} />}
    </div>
  );
}
