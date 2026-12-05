// Track geometry in "rail coordinates": s = metres along the inside rail,
// d = metres out from the rail. The simulation never converts to x/y, so it
// needs no trigonometry (keeps results bit-identical across JS engines).
// Rendering converts with render/trackPath.ts.

import type { TrackData } from './types';

export const PI = 3.141592653589793;

export interface TrackGeometry {
  straight: number;
  radius: number;
  width: number;
  bendLength: number;
  lap: number;
  finishS: number; // track position of the finish line
}

export function buildTrack(t: TrackData): TrackGeometry {
  const bendLength = PI * t.radius;
  return {
    straight: t.straight,
    radius: t.radius,
    width: t.width,
    bendLength,
    lap: 2 * t.straight + 2 * bendLength,
    finishS: t.finishOffset,
  };
}

/** Wrap any track position into [0, lap). Layout: home straight, bend 1, back straight, bend 2. */
export function wrap(g: TrackGeometry, s: number): number {
  let x = s % g.lap;
  if (x < 0) x += g.lap;
  return x;
}

/** Track position where a race of `distance` metres must start so it ends on the finish line. */
export function startPosition(g: TrackGeometry, distance: number): number {
  return wrap(g, g.finishS - distance);
}

export type Segment = { kind: 'straight' | 'bend'; index: 0 | 1; along: number; remaining: number };

export function segmentAt(g: TrackGeometry, trackS: number): Segment {
  const s = wrap(g, trackS);
  const L = g.straight, B = g.bendLength;
  if (s < L) return { kind: 'straight', index: 0, along: s, remaining: L - s };
  if (s < L + B) return { kind: 'bend', index: 0, along: s - L, remaining: L + B - s };
  if (s < 2 * L + B) return { kind: 'straight', index: 1, along: s - L - B, remaining: 2 * L + B - s };
  return { kind: 'bend', index: 1, along: s - 2 * L - B, remaining: g.lap - s };
}

export function onBend(g: TrackGeometry, trackS: number): boolean {
  return segmentAt(g, trackS).kind === 'bend';
}

/**
 * Converts distance actually run at lateral offset d into rail-equivalent
 * progress. On a bend, running 1 m at offset d advances R/(R+d) metres along the rail.
 */
export function progressFactor(g: TrackGeometry, trackS: number, d: number): number {
  return onBend(g, trackS) ? g.radius / (g.radius + d) : 1;
}

/** Metres until the next bend begins (0 if already on a bend). */
export function distanceToBend(g: TrackGeometry, trackS: number): number {
  const seg = segmentAt(g, trackS);
  return seg.kind === 'bend' ? 0 : seg.remaining;
}
