// Egyptian raceway backdrops (Dec 5 2026): Luxor's temples, Alexandria's citadel on the bay, Aswan's
// Nile with feluccas, Suez's cranes and container ship, Sharm's resort hotels and the Sinai mountains.
// Low-poly placeholders matching the CD's raceway paintings (public/raceways); everything sits behind
// the back straight (-z), away from the grandstand (+z). Replaceable by authored assets (ASSET_MANIFEST).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StadiumTheme } from './themes';

function tint(geo: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => {
  const b = new THREE.BoxGeometry(w, h, d);
  b.translate(x, y, z);
  return tint(b, c);
};
/** A four-sided frustum (temple pylon, obelisk shaft): footprint w×d at the bottom, scaled by `top` at the top. */
const frustum = (w: number, h: number, d: number, top: number, x: number, y: number, z: number, c: string) => {
  const f = new THREE.CylinderGeometry(Math.SQRT1_2 * top, Math.SQRT1_2, h, 4, 1);
  f.rotateY(Math.PI / 4);
  f.scale(w, 1, d);
  f.translate(x, y + h / 2, z);
  return tint(f, c);
};
const tri = (a: number[], b: number[], c: number[], col: string) => {
  const t = new THREE.BufferGeometry();
  t.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  t.computeVertexNormals();
  return tint(t, col);
};
const dune = (r: number, h: number, x: number, z: number, c: string, sx = 1.8) => {
  const s = new THREE.SphereGeometry(r, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  s.scale(sx, h / r, 1);
  s.translate(x, -3, z);
  return tint(s, c);
};
const cone = (r: number, h: number, x: number, z: number, c: string, seg = 5) => {
  const k = new THREE.ConeGeometry(r, h, seg);
  k.translate(x, h / 2 - 2, z);
  return tint(k, c);
};

/** A sailing boat: felucca (lateen sail) or yacht. */
function boat(x: number, z: number, s: number, hullC: string, sailC: string, yacht = false): THREE.BufferGeometry[] {
  const parts = [box(10 * s, 2 * s, 3 * s, x, 0.6 * s, z, hullC), box(0.3 * s, 14 * s, 0.3 * s, x, 8 * s, z, '#5a4030')];
  if (yacht) {
    parts.push(tri([x, 15 * s, z], [x, 2 * s, z], [x + 6 * s, 2 * s, z], sailC), tri([x, 13 * s, z], [x, 2 * s, z], [x - 4 * s, 2 * s, z], sailC));
  } else {
    parts.push(tri([x - 6 * s, 4 * s, z], [x + 7 * s, 17 * s, z], [x + 3 * s, 2.5 * s, z], sailC));
  }
  return parts;
}

/** Luxor: pylons, seated colossi, obelisks, columns and the Theban hills, all in warm sandstone. */
function temples(T: StadiumTheme): THREE.BufferGeometry[] {
  const [a, b] = T.backdropColors;
  const p: THREE.BufferGeometry[] = [];
  // The great temple behind the back straight: two pylon towers with the gateway between.
  for (const [cx, cz, s] of [[-40, -300, 1], [220, -380, 0.75]] as const) {
    p.push(frustum(70 * s, 48 * s, 18 * s, 0.82, cx - 48 * s, 0, cz, a), frustum(70 * s, 48 * s, 18 * s, 0.82, cx + 48 * s, 0, cz, a));
    p.push(box(26 * s, 34 * s, 14 * s, cx, 17 * s, cz + 2, b));
    p.push(box(36 * s, 4 * s, 16 * s, cx, 36 * s, cz + 2, a));
    // Seated colossi either side of the gate.
    for (const side of [-1, 1]) {
      const x = cx + side * 20 * s, z = cz + 22 * s;
      p.push(box(9 * s, 6 * s, 12 * s, x, 3 * s, z, b), box(8 * s, 10 * s, 6 * s, x, 11 * s, z - 2 * s, a));
      p.push(box(7 * s, 4 * s, 7 * s, x, 8 * s, z + 2 * s, a), box(5 * s, 6 * s, 5 * s, x, 19 * s, z - 2 * s, a));
      p.push(frustum(7 * s, 4 * s, 5 * s, 0.5, x, 21.5 * s, z - 2 * s, b));
    }
  }
  // Obelisks.
  for (const [x, z, h] of [[-150, -330, 42], [120, -320, 36], [330, -440, 30]] as const) {
    p.push(frustum(4.5, h, 4.5, 0.62, x, 0, z, b));
    p.push(frustum(2.8, 4, 2.8, 0.01, x, h, z, '#e8c06a'));
  }
  // Colonnades.
  for (let i = 0; i < 12; i++) {
    const x = -340 + i * 18;
    const col = new THREE.CylinderGeometry(3.2, 3.6, 26, 8);
    col.translate(x, 13, -360 - (i % 2) * 14);
    p.push(tint(col, i % 2 ? a : b), box(10, 3, 10, x, 27.5, -360 - (i % 2) * 14, b));
  }
  p.push(box(220, 4, 24, -240, 30.5, -367, a));
  // The Theban hills and the desert around.
  for (let i = 0; i < 14; i++) {
    const ang = Math.PI * (1.05 + (i / 13) * 0.9);
    const r = 600 + (i % 3) * 50;
    p.push(dune(120 + ((i * 37) % 60), 55 + ((i * 13) % 40), Math.cos(ang) * r, Math.sin(ang) * r, i % 2 ? '#b98a5a' : '#a77a4c', 1.4));
  }
  return p;
}

/** Alexandria: the bay, the citadel on its headland, the Corniche and yachts. */
function citadel(T: StadiumTheme): THREE.BufferGeometry[] {
  const [a, b] = T.backdropColors;
  const p: THREE.BufferGeometry[] = [];
  const hx = 260, hz = -520;
  p.push(dune(120, 26, hx, hz, '#b8a070', 1.6));
  p.push(box(70, 34, 60, hx, 40, hz, a));
  for (const [dx, dz] of [[-38, -32], [38, -32], [-38, 32], [38, 32]]) {
    const t = new THREE.CylinderGeometry(8, 9, 46, 8);
    t.translate(hx + dx, 46, hz + dz);
    p.push(tint(t, b));
  }
  for (let i = -3; i <= 3; i++) p.push(box(5, 5, 5, hx + i * 10, 59, hz - 30, a), box(5, 5, 5, hx + i * 10, 59, hz + 30, a));
  const keep = new THREE.CylinderGeometry(6, 6, 22, 8);
  keep.translate(hx, 68, hz);
  p.push(tint(keep, b));
  // The curving seafront of old Alexandria to the left.
  for (let i = 0; i < 26; i++) {
    const x = -560 + i * 26, z = -470 - Math.sin(i / 25 * Math.PI) * 60;
    const h = 14 + ((i * 29) % 18);
    p.push(box(22, h, 18, x, h / 2, z, ['#efe6d2', '#e6d4b0', '#f4ead8', '#d8c8a8'][i % 4]));
  }
  for (const [x, z, s] of [[-80, -330, 1.3], [60, -380, 1], [150, -320, 1.5], [-220, -400, 1.1], [380, -360, 1.2]] as const) p.push(...boat(x, z, s, '#f4f4f4', '#ffffff', true));
  return p;
}

/** Aswan: the Nile across the back, feluccas, a small temple on the far bank and big dunes. */
function nile(T: StadiumTheme): THREE.BufferGeometry[] {
  const [a, b] = T.backdropColors;
  const p: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 18; i++) {
    const x = -700 + i * 85, z = -470 - ((i * 53) % 90);
    p.push(dune(90 + ((i * 31) % 50), 40 + ((i * 17) % 45), x, z, i % 2 ? a : b, 1.5));
  }
  // Rocky outcrops and palms on the far bank.
  for (let i = 0; i < 9; i++) p.push(cone(18 + (i % 3) * 6, 14 + (i % 4) * 5, -420 + i * 95, -392, i % 2 ? '#8a5a3a' : '#7a4e32', 6));
  // A small temple (Philae style) on the far bank, right.
  const tx = 230, tz = -410;
  p.push(frustum(34, 26, 10, 0.85, tx - 24, 0, tz, '#d8b078'), frustum(34, 26, 10, 0.85, tx + 24, 0, tz, '#d8b078'));
  for (let i = 0; i < 6; i++) {
    const c = new THREE.CylinderGeometry(2.2, 2.5, 18, 8);
    c.translate(tx + 50 + i * 9, 9, tz + 4);
    p.push(tint(c, '#cfa46c'));
  }
  p.push(box(60, 3, 10, tx + 72, 19.5, tz + 4, '#d8b078'));
  for (const [x, z, s] of [[-180, -330, 1.4], [-40, -350, 1.1], [90, -335, 1.6], [330, -345, 1.2], [-330, -352, 1]] as const) p.push(...boat(x, z, s, '#6a4a30', '#f6efe0'));
  return p;
}

/** Suez: the quay, gantry cranes and a container ship passing on the canal. */
function port(T: StadiumTheme): THREE.BufferGeometry[] {
  const [a, b] = T.backdropColors;
  const p: THREE.BufferGeometry[] = [box(1100, 4, 30, 0, 1, -312, '#8a8a84')];
  for (let i = 0; i < 6; i++) {
    const x = -300 + i * 120, z = -315, c = i % 2 ? '#e8742a' : '#d8452a';
    for (const [dx, dz] of [[-9, -7], [9, -7], [-9, 7], [9, 7]]) p.push(box(2.5, 44, 2.5, x + dx, 22, z + dz, c));
    p.push(box(22, 5, 18, x, 45, z, c), box(5, 4, 110, x, 50, z - 30, c), box(8, 8, 10, x, 47, z + 14, '#3a3a3a'));
  }
  // The container ship.
  const sx = 40, sz = -440;
  p.push(box(300, 20, 40, sx, 8, sz, '#7a1f1f'), box(300, 3, 40.5, sx, 0.5, sz, '#1a1a1a'));
  p.push(box(30, 32, 34, sx + 130, 34, sz, '#f0f0ec'), box(10, 14, 8, sx + 128, 56, sz, '#2a3a5a'));
  const cols = ['#2a6ab8', '#d84a2a', '#e8b02a', '#2a8a4a', '#8a8a8a', '#c8c8c8'];
  for (let i = 0; i < 18; i++) for (let j = 0; j < 3; j++) p.push(box(13, 6, 36, sx - 125 + i * 14, 21 + j * 6, sz, cols[(i * 3 + j * 5) % cols.length]));
  // Hills across the canal.
  for (let i = 0; i < 12; i++) p.push(dune(110 + (i % 3) * 30, 40 + (i % 4) * 14, -650 + i * 120, -640, i % 2 ? a : b, 1.4));
  // A tug.
  p.push(box(18, 5, 8, -160, 2, -400, '#2a5a3a'), box(7, 7, 6, -164, 7, -400, '#f0f0ec'));
  return p;
}

/** Sharm El Sheikh: white resort hotels along the shore, the Sinai mountains behind, yachts on the Red Sea. */
function resort(T: StadiumTheme): THREE.BufferGeometry[] {
  const [a, b] = T.backdropColors;
  const p: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const ang = Math.PI * (1.04 + (i / 15) * 0.92);
    const r = 680 + (i % 3) * 40;
    // Jagged, wide Sinai ridges (lumpy, not pyramid-shaped).
    const ridge = new THREE.IcosahedronGeometry(1, 0);
    ridge.scale(130 + ((i * 23) % 60), 70 + ((i * 41) % 60), 70);
    ridge.rotateY(ang + 0.6);
    ridge.translate(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    p.push(tint(ridge, i % 2 ? '#a0583a' : '#8a4a32'));
  }
  for (let i = 0; i < 18; i++) {
    const x = -620 + i * 72, z = -560 - (i % 3) * 14;
    const h = 12 + ((i * 37) % 22);
    p.push(box(48, h, 22, x, h / 2, z, i % 2 ? a : b), box(50, 2, 24, x, h + 1, z, '#d8c8a0'));
  }
  p.push(box(1300, 2, 30, 0, 0, -535, '#f0dcb0'));
  for (const [x, z, s] of [[-150, -340, 1.4], [40, -420, 1.2], [210, -360, 1.6], [-320, -450, 1.1], [360, -470, 1]] as const) p.push(...boat(x, z, s, '#ffffff', '#ffffff', true));
  return p;
}

/** The Egyptian backdrops, or null for the others. Includes the sea or river when the theme has water. */
export function egyptBackdrop(T: StadiumTheme, trackRadius: number): THREE.Group | null {
  const build = { temples, citadel, nile, port, resort }[T.backdrop as 'temples' | 'citadel' | 'nile' | 'port' | 'resort'];
  if (!build) return null;
  const group = new THREE.Group();
  if (T.water) {
    // Sea or river behind the back straight. A river is a band; the sea runs to the horizon (or to Sharm's shore).
    const near = trackRadius + 200;
    const far = T.backdrop === 'nile' ? near + 110 : T.backdrop === 'resort' ? 530 : 900;
    const geo = new THREE.PlaneGeometry(2400, far - near, 1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.05, -(near + far) / 2);
    const mat = new THREE.MeshPhongMaterial({ color: T.water, shininess: 90, specular: '#ffffff', emissive: T.water, emissiveIntensity: 0.18 });
    group.add(new THREE.Mesh(geo, mat));
  }
  group.add(new THREE.Mesh(mergeGeometries(build(T))!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  return group;
}
