import gameData from '../data';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RaceResult } from '../sim/types';

// Full-screen story moments painted by the CD (public/cutscenes): a slow camera drift over
// the art, a caption, and tap anywhere to carry on. Phones get the 800px version.

export type CutsceneId =
  | 'winner' | 'pack' | 'trainer' | 'breeding' | 'traps' | 'retirement'
  | 'bend' | 'off' | 'duel' | 'photo' | 'skyline' | 'turn'
  | 'vista' | 'intraps' | 'sunset' | 'crowd' | 'palms' | 'finish' | 'pharaoh' | 'pharaoh2';

/** Race loading art, picked from the race's seed so every race opens on its own shot. */
export function loadingArt(seed: number, online: boolean): CutsceneId {
  const pool: CutsceneId[] = online
    ? ['pack', 'crowd', 'skyline', 'intraps', 'sunset', 'off']
    : ['intraps', 'traps', 'off', 'bend', 'turn', 'sunset', 'palms', 'skyline', 'duel'];
  return pool[(seed >>> 0) % pool.length];
}

export const cutsceneSrc = (id: CutsceneId) => `${import.meta.env.BASE_URL}cutscenes/${id}`;

/** One of the CD's paintings of a raceway (public/raceways/<id>-<n>.webp), picked by seed; null if it has none yet. */
export function racewayArt(trackId: string | undefined, seed = 0): string | null {
  const t = gameData.tracks[trackId ?? 'palmValley'] as { art?: number } | undefined;
  const n = t?.art ?? 0;
  return n ? `${import.meta.env.BASE_URL}raceways/${trackId}-${((seed >>> 0) % n) + 1}` : null;
}

export function CutsceneArt({ id, src, drift = 'in' }: { id?: CutsceneId; src?: string | null; drift?: 'in' | 'left' | 'right' | 'none' }) {
  const base = src ?? cutsceneSrc(id ?? 'traps');
  return (
    <img
      className={`cutscene-art drift-${drift}`}
      src={`${base}.webp`}
      srcSet={`${base}-sm.webp 800w, ${base}.webp 1600w`}
      sizes="100vw"
      alt=""
      draggable={false}
    />
  );
}

/** Preload a cutscene so it's ready the moment it's needed. */
export function preloadCutscene(id: CutsceneId): void {
  const img = new Image();
  img.srcset = `${cutsceneSrc(id)}-sm.webp 800w, ${cutsceneSrc(id)}.webp 1600w`;
  img.sizes = '100vw';
}

interface Props {
  id: CutsceneId;
  kicker?: string;
  title: ReactNode;
  lines?: ReactNode[];
  /** Auto-continue after this many ms (0 = wait for a tap). */
  duration?: number;
  drift?: 'in' | 'left' | 'right' | 'none';
  onDone: () => void;
}

export function Cutscene({ id, kicker, title, lines = [], duration = 4500, drift = 'in', onDone }: Props) {
  const [canSkip, setCanSkip] = useState(false);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  useEffect(() => {
    const a = setTimeout(() => setCanSkip(true), 600);
    const b = duration > 0 ? setTimeout(finish, duration) : null;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', key);
    return () => {
      clearTimeout(a);
      if (b) clearTimeout(b);
      window.removeEventListener('keydown', key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="cutscene" role="dialog" aria-label={typeof title === 'string' ? title : 'Cutscene'} onClick={() => canSkip && finish()}>
      <CutsceneArt id={id} drift={drift} />
      <div className="cutscene-shade" />
      <div className="cutscene-caption">
        {kicker && <div className="kicker">{kicker}</div>}
        <h2>{title}</h2>
        {lines.map((l, i) => (
          <p key={i} style={{ animationDelay: `${0.5 + i * 0.35}s` }}>{l}</p>
        ))}
      </div>
      <div className={`cutscene-skip ${canSkip ? 'on' : ''}`}>TAP TO CONTINUE ▶</div>
    </div>
  );
}

/** The story beat after a race for this owner's dog, if there is one: a photo finish it was in,
 *  a close win, or a win. */
export function raceCutscene(result: RaceResult, trap: number | null, opts: { purse?: number; online?: boolean; title?: string; trackId?: string } = {}): Omit<Props, 'onDone'> | null {
  if (!trap) return null;
  const me = result.order.find((o) => o.trap === trap);
  if (!me) return null;
  const winner = result.order[0];
  const second = result.order[1];
  const purse = opts.purse ? `+${opts.purse} guineas` : null;
  const t = gameData.tracks[opts.trackId ?? 'palmValley'] as { name: string; short?: string } | undefined;
  const track = t?.name ?? 'Giza Royal Raceway';
  const short = t?.short ?? 'Giza Royal';
  if (opts.title && me.position === 1) {
    return { id: /Pharaoh/.test(opts.title) ? (result.seed % 2 ? 'pharaoh2' : 'pharaoh') : 'winner', kicker: /Pharaoh/.test(opts.title) ? 'CHAMPION OF CHAMPIONS' : 'CHAMPION', title: `${me.name.toUpperCase()} WINS ${opts.title.replace(/^(?!The )/, 'THE ').toUpperCase()}!`, duration: 5600,
      lines: [`${winner.time.toFixed(2)}s in the final. A title for the record books.`, ...(purse ? [purse] : [])] };
  }
  if (result.photoFinish && me.position <= 2) {
    return {
      id: 'photo', kicker: track.toUpperCase(), title: 'PHOTO FINISH!', drift: 'right', duration: 4200,
      lines: [me.position === 1 ? `The camera gives it to ${me.name}!` : `${winner.name} by a whisker. ${me.name} runs a gallant second.`, ...(me.position === 1 && purse ? [purse] : [])],
    };
  }
  if (me.position !== 1) return null;
  const margin = second ? second.time - winner.time : 1;
  if (margin < 0.12) {
    return { id: 'duel', kicker: opts.online ? 'ONLINE RACE' : track.toUpperCase(), title: `${me.name.toUpperCase()} HOLDS ON!`, drift: 'left', duration: 4200,
      lines: [`A head-to-head to the line, and ${me.name} has it.`, ...(purse ? [purse] : [])] };
  }
  return { id: margin >= 0.3 ? 'finish' : 'winner', kicker: opts.online ? 'ONLINE RACE WINNER' : 'WINNER', title: `${me.name.toUpperCase()} WINS!`, duration: 4500,
    lines: [`${winner.time.toFixed(2)}s at ${short}${margin >= 0.3 ? ', and won going away' : ''}.`, ...(purse ? [purse] : [])] };
}
