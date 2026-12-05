import { useEffect, useRef } from 'react';
import gameData from '../data';
import { RaceRenderer, type CameraMode } from '../render/RaceRenderer';
import { DEFAULT_MODEL } from '../render/greyhoundModel';
import type { RaceSession } from '../game/RaceSession';

export interface RaceViewHandle {
  renderer: RaceRenderer | null;
}

interface Props {
  session: RaceSession;
  /** The canvas and models are rebuilt only when this changes (i.e. a new field of dogs). */
  fieldKey: string;
  attract?: boolean;
  camera: CameraMode;
  forceShot?: 'finish' | 'photo' | 'title' | null;
  paused?: boolean;
  onTick?: (session: RaceSession, realDt: number) => void;
  onReady?: () => void;
  onShot?: (label: string) => void;
  handle?: React.MutableRefObject<RaceViewHandle>;
}

/** Owns the WebGL canvas and the requestAnimationFrame loop for one race session. */
export function RaceView({ session, fieldKey, attract, camera, forceShot, paused, onTick, onReady, onShot, handle }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<RaceRenderer | null>(null);
  const props = useRef({ session, camera, forceShot, paused, onTick, onShot });
  props.current = { session, camera, forceShot, paused, onTick, onShot };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const sim = session.sim;
    const r = new RaceRenderer(canvas, sim.track, sim.startS, session.setup.distance, attract ? null : session.playerTrap, (gameData.tracks[session.setup.trackId] as { theme?: string } | undefined)?.theme);
    rendererRef.current = r;
    if (handle) handle.current.renderer = r;
    r.onShotChange = (l) => props.current.onShot?.(l);
    let raf = 0;
    let last = performance.now();
    let alive = true;
    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      r.resize(Math.max(1, rect.width), Math.max(1, rect.height));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement!);
    resize();
    r.load(session.setup, gameData, import.meta.env.BASE_URL, new URLSearchParams(location.search).get('model') ?? DEFAULT_MODEL).then(() => {
      if (!alive) return;
      onReady?.();
      const loop = (now: number) => {
        if (!alive) return;
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const p = props.current;
        if (!p.paused) p.session.advance(dt);
        p.onTick?.(p.session, dt);
        r.mode = p.camera;
        r.render(
          {
            snap: p.session.frame(),
            time: p.session.raceTime,
            trapsOpen: p.session.trapsOpen,
            forceShot: attract ? 'title' : p.forceShot ?? null,
          },
          p.paused ? 0 : dt,
        );
        const w = window as unknown as { __gocFrame?: number; __gocRender?: { calls: number; triangles: number } };
        w.__gocFrame = (w.__gocFrame ?? 0) + 1;
        w.__gocRender = { calls: r.renderer.info.render.calls, triangles: r.renderer.info.render.triangles };
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      r.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldKey]);

  return <canvas ref={canvasRef} className="race-canvas" />;
}
