import { useEffect, useRef, useState } from 'react';
import { Announcer, type Call } from '../game/announcer';
import { hush, recordings, say } from '../audio/voice';
import A from '../data/announcer.json';
import { TrapChip } from './format';

// Barry Barker away from the race itself: a speech bubble that also speaks the line
// (recorded clip or device voice). Used on the race card, results and the Race Channel.

let shared: Announcer | null = null;
/** One announcer for the screens around the races (keeps his story order and his recordings). */
export function barry(): Announcer {
  if (!shared) shared = new Announcer(null, null, recordings());
  return shared;
}

export function BarryBubble({ call, className = '' }: { call: Call | null; className?: string }) {
  const [shown, setShown] = useState<Call | null>(null);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!call || call.id === last.current) return;
    last.current = call.id;
    setShown(call);
    void say(call.say, call.excite, call.clips);
  }, [call]);
  useEffect(() => () => hush(), []);
  if (!shown) return null;
  return (
    <div key={shown.id} className={`barry-bubble ${className}`} role="status">
      <span className="barry-mic" aria-hidden>🎙</span>
      <span className="barry-who">{A.name.toUpperCase()}</span>
      <span className="barry-line">
        {shown.segments.map((seg, i) => (typeof seg === 'string' ? <span key={i}>{seg}</span> : <TrapChip key={i} trap={seg.trap} size="sm" />))}
      </span>
    </div>
  );
}
