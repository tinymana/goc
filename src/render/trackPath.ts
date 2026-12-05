// Converts sim rail coordinates (s along the rail, d out from it) into world
// space. World: y up, home straight runs along +x at z = +(radius + d), the
// grandstand sits on the +z side. Rendering only; the sim never calls this.

import type { TrackGeometry } from '../sim/track';
import { wrap } from '../sim/track';

export interface WorldPoint {
  x: number;
  z: number;
  /** Unit direction of travel. */
  dx: number;
  dz: number;
}

export function toWorld(g: TrackGeometry, trackS: number, d: number, out: WorldPoint = { x: 0, z: 0, dx: 1, dz: 0 }): WorldPoint {
  const L = g.straight, R = g.radius, Bn = g.bendLength;
  const s = wrap(g, trackS);
  const r = R + d;
  if (s < L) {
    out.x = -L / 2 + s; out.z = r; out.dx = 1; out.dz = 0;
  } else if (s < L + Bn) {
    const th = (s - L) / R;
    out.x = L / 2 + r * Math.sin(th); out.z = r * Math.cos(th);
    out.dx = Math.cos(th); out.dz = -Math.sin(th);
  } else if (s < 2 * L + Bn) {
    const u = s - L - Bn;
    out.x = L / 2 - u; out.z = -r; out.dx = -1; out.dz = 0;
  } else {
    const th = (s - 2 * L - Bn) / R;
    out.x = -L / 2 - r * Math.sin(th); out.z = -r * Math.cos(th);
    out.dx = -Math.cos(th); out.dz = Math.sin(th);
  }
  return out;
}

/** Yaw (rotation about +y) that turns a +z-facing model to face direction (dx, dz). */
export function headingYaw(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}
