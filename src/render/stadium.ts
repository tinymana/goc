// The raceways (Giza Royal, Cairo, Luxor, Alexandria, Aswan, Suez, Sharm, the Pharaoh's Crown): procedural low-poly stadium with original placeholder
// art. Everything here is replaceable by authored assets later (see
// docs/ASSET_MANIFEST.md); positions come from the same track geometry the sim uses.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrackGeometry } from '../sim/track';
import type { JacketData } from '../sim/types';
import { toWorld, headingYaw, type WorldPoint } from './trackPath';
import { THEMES, type StadiumTheme } from './themes';
import { egyptBackdrop } from './scenery';

export interface Stadium {
  group: THREE.Group;
  setTrapsOpen: (open: number) => void; // 0 closed .. 1 fully open
  /** The boxes are wheeled away once the field is round the first bend (they sit on the run-in). */
  setTrapsVisible: (v: boolean) => void;
  lure: THREE.Object3D;
  update: (time: number) => void;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, base: string, specks: string[], count: number, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    g.fillStyle = specks[Math.floor(rnd() * specks.length)];
    g.globalAlpha = 0.25 + rnd() * 0.4;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  g.globalAlpha = 1;
}

/** A flat ribbon following the track between two lateral offsets. */
function ribbon(g: TrackGeometry, d0: number, d1: number, y: number, step = 1, uScale = 0.25): THREE.BufferGeometry {
  const n = Math.ceil(g.lap / step);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p: WorldPoint = { x: 0, z: 0, dx: 1, dz: 0 };
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * g.lap;
    toWorld(g, s, d0, p);
    pos.push(p.x, y, p.z);
    toWorld(g, s, d1, p);
    pos.push(p.x, y, p.z);
    uv.push(s * uScale, 0, s * uScale, (d1 - d0) * uScale);
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (geo.getAttribute('normal').getY(0) < 0) {
    // Make sure the ribbon faces up.
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  return geo;
}

/** A vertical wall following the track at offset d. */
function wall(g: TrackGeometry, d: number, y0: number, y1: number, step = 1, uLen = 40, s0 = 0, s1 = g.lap): THREE.BufferGeometry {
  const n = Math.ceil((s1 - s0) / step);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p: WorldPoint = { x: 0, z: 0, dx: 1, dz: 0 };
  for (let i = 0; i <= n; i++) {
    const s = s0 + (i / n) * (s1 - s0);
    toWorld(g, s, d, p);
    pos.push(p.x, y0, p.z, p.x, y1, p.z);
    uv.push(-s / uLen, 0, -s / uLen, 1);
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function tubeAlong(g: TrackGeometry, d: number, y: number, radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const p: WorldPoint = { x: 0, z: 0, dx: 1, dz: 0 };
  for (let s = 0; s < g.lap; s += 2) {
    toWorld(g, s, d, p);
    pts.push(new THREE.Vector3(p.x, y, p.z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  return new THREE.TubeGeometry(curve, Math.ceil(g.lap / 2), radius, 6, true);
}

function colored(geo: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  const g2 = geo.index ? geo.toNonIndexed() : geo;
  if (g2 !== geo) return colored(g2, color);
  g2.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g2.deleteAttribute('uv');
  return g2;
}

function palmGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let x = 0, y = 0;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.CylinderGeometry(0.22 - i * 0.025, 0.26 - i * 0.025, 2.2, 6);
    seg.translate(x, y + 1.1, 0);
    parts.push(colored(seg, i % 2 ? '#7a5a3a' : '#8a6a44'));
    x += 0.18;
    y += 2.1;
  }
  for (let f = 0; f < 8; f++) {
    const frond = new THREE.ConeGeometry(0.55, 4.2, 4, 1);
    frond.scale(1, 1, 0.18);
    frond.translate(0, 2.1, 0);
    frond.rotateZ(-1.15 - (f % 2) * 0.25);
    frond.rotateY((f / 8) * Math.PI * 2);
    frond.translate(x, y, 0);
    parts.push(colored(frond, f % 2 ? '#2f8a3f' : '#3fa34c'));
  }
  return mergeGeometries(parts)!;
}

/** A broadleaf tree (no raceway uses it since the move to Egypt; kept for later). */
function oakGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.35, 0.5, 4, 6);
  trunk.translate(0, 2, 0);
  const parts = [colored(trunk, '#5a4030')];
  [[0, 6.2, 0, 3.2], [1.6, 5.2, 0.6, 2.4], [-1.5, 5.4, -0.4, 2.5], [0.3, 7.6, -0.8, 2.2]].forEach(([x, y, z, r], i) => {
    const blob = new THREE.IcosahedronGeometry(r, 0);
    blob.translate(x, y, z);
    parts.push(colored(blob, i % 2 ? '#2f7a34' : '#3a8c3c'));
  });
  return mergeGeometries(parts)!;
}
/** A tall neon pylon for Cairo Metropolitan (drawn unlit, so it glows). */
function neonGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pole = new THREE.BoxGeometry(0.5, 12, 0.5);
  pole.translate(0, 6, 0);
  parts.push(colored(pole, '#1a1a2a'));
  ['#ff4fbf', '#20f0ff', '#ffe14f'].forEach((c, i) => {
    const ring = new THREE.TorusGeometry(1.4 - i * 0.25, 0.12, 6, 18);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, 8 + i * 1.6, 0);
    parts.push(colored(ring, c));
  });
  const cap = new THREE.OctahedronGeometry(0.9, 0);
  cap.translate(0, 13.2, 0);
  parts.push(colored(cap, '#ff4fbf'));
  return mergeGeometries(parts)!;
}
/** A clock-tower spire (unused since the move to Egypt; kept for later). */
function spireGeometry(): THREE.BufferGeometry {
  const base = new THREE.BoxGeometry(3, 9, 3);
  base.translate(0, 4.5, 0);
  const band = new THREE.BoxGeometry(3.3, 0.5, 3.3);
  band.translate(0, 9.2, 0);
  const roof = new THREE.ConeGeometry(2.4, 6, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 12.4, 0);
  const face = new THREE.CylinderGeometry(0.9, 0.9, 3.05, 16);
  face.rotateX(Math.PI / 2);
  face.translate(0, 7, 0);
  return mergeGeometries([colored(base, '#9a5a44'), colored(band, '#e8e2d0'), colored(roof, '#2f3a4a'), colored(face, '#f4efe0')])!;
}

export function buildStadium(g: TrackGeometry, startS: number, jackets: JacketData[], theme: StadiumTheme = THEMES.desert): Stadium {
  const group = new THREE.Group();
  const W = g.width;
  const T = theme;
  const v3 = (c: number[]) => `vec3(${c.map((x) => x.toFixed(3)).join(',')})`;

  // ---- sky
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(...T.sky.sunDir).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
      void main(){
        float h = vDir.y;
        vec3 top = ${v3(T.sky.top)};
        vec3 mid = ${v3(T.sky.mid)};
        vec3 low = ${v3(T.sky.low)};
        vec3 col = mix(low, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, top, smoothstep(0.2, 0.75, h));
        float sun = max(dot(vDir, sunDir), 0.0);
        col += ${v3(T.sky.sun)} * pow(sun, 18.0) * 0.8 + vec3(1.0,0.8,0.5) * pow(sun, 400.0);
        float st = fract(sin(dot(floor(vDir * 420.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453);
        col += vec3(1.0) * step(0.9975, st) * smoothstep(0.15, 0.5, h) * ${T.sky.stars.toFixed(2)};
        col = mix(col, ${v3(T.sky.horizon)}, smoothstep(0.02, -0.08, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.renderOrder = -10;
  group.add(sky);

  // ---- ground and infield
  const sandTex = canvasTexture(256, 256, (c) => noise(c, 256, 256, T.ground.base, T.ground.specks, 2500, 7), true);
  sandTex.repeat.set(60, 60);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(800, 48), new THREE.MeshLambertMaterial({ map: sandTex, color: T.ground.tint }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  group.add(ground);

  const grassTex = canvasTexture(64, 64, (c) => {
    noise(c, 64, 64, T.grass.base, T.grass.specks, 300, 3);
    c.fillStyle = 'rgba(255,255,255,0.06)';
    c.fillRect(0, 0, 32, 64);
  }, true);
  const infieldShape = new THREE.Shape();
  const p: WorldPoint = { x: 0, z: 0, dx: 1, dz: 0 };
  for (let s = 0; s <= g.lap; s += 2) {
    toWorld(g, s, -1.3, p);
    if (s === 0) infieldShape.moveTo(p.x, -p.z);
    else infieldShape.lineTo(p.x, -p.z);
  }
  const infieldGeo = new THREE.ShapeGeometry(infieldShape);
  infieldGeo.rotateX(-Math.PI / 2);
  const uvA = infieldGeo.getAttribute('position');
  const uvs = new Float32Array(uvA.count * 2);
  for (let i = 0; i < uvA.count; i++) {
    uvs[i * 2] = uvA.getX(i) / 6;
    uvs[i * 2 + 1] = uvA.getZ(i) / 6;
  }
  infieldGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const infield = new THREE.Mesh(infieldGeo, new THREE.MeshLambertMaterial({ map: grassTex }));
  infield.position.y = 0.01;
  group.add(infield);

  // ---- racing surface
  const trackTex = canvasTexture(256, 256, (c) => noise(c, 256, 256, T.track.base, T.track.specks, 5000, 11), true);
  const surface = new THREE.Mesh(ribbon(g, -0.95, W + 0.7, 0.02, 1, 0.2), new THREE.MeshLambertMaterial({ map: trackTex }));
  group.add(surface);
  // Harrowed lines just off the rail.
  const lineMat = new THREE.MeshBasicMaterial({ color: T.track.lines, transparent: true, opacity: 0.25 });
  for (const d of [1.5, 3.2, 5.0]) group.add(new THREE.Mesh(ribbon(g, d, d + 0.06, 0.025, 2), lineMat));

  // ---- rails
  const white = new THREE.MeshLambertMaterial({ color: '#f4f2ec' });
  group.add(new THREE.Mesh(tubeAlong(g, -0.4, 0.92, 0.06), white));
  group.add(new THREE.Mesh(tubeAlong(g, -0.75, 0.3, 0.05), new THREE.MeshLambertMaterial({ color: '#555c66' })));
  const postGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.92, 5);
  postGeo.translate(0, 0.46, 0);
  const postCount = Math.floor(g.lap / 3);
  const posts = new THREE.InstancedMesh(postGeo, white, postCount * 2);
  const m = new THREE.Matrix4();
  for (let i = 0; i < postCount; i++) {
    toWorld(g, i * 3, -0.4, p);
    posts.setMatrixAt(i, m.makeTranslation(p.x, 0, p.z));
    toWorld(g, i * 3, W + 0.75, p);
    posts.setMatrixAt(postCount + i, m.makeTranslation(p.x, 0, p.z));
  }
  group.add(posts);

  // Outer fence with original sponsor boards.
  const boards = canvasTexture(2048, 128, (c) => {
    const ads = T.boards;
    ads.forEach(([text, fg, bg], i) => {
      c.fillStyle = bg;
      c.fillRect(i * 512, 0, 512, 128);
      c.fillStyle = 'rgba(255,255,255,0.15)';
      c.fillRect(i * 512, 0, 512, 10);
      c.fillStyle = fg;
      c.font = 'italic 900 50px "Arial Black", Impact, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, i * 512 + 256, 68);
    });
  }, true);
  // Boards face the track; the grandstand side sees plain backing. The sponsor art (ARENA 50's
  // fictional boards plus Palm Valley's own, built by scripts/adStrips.py) hangs in two strips,
  // one per half of the lap; the drawn boards above show until it loads.
  const FENCE_H = 1.15;
  const BOARD = { px: [372, 122], perStrip: 11 };
  const stripLen = BOARD.perStrip * FENCE_H * (BOARD.px[0] / BOARD.px[1]);
  const loader = new THREE.TextureLoader();
  ['a', 'b'].forEach((id, half) => {
    const s0 = (half * g.lap) / 2, s1 = ((half + 1) * g.lap) / 2;
    const mat = new THREE.MeshLambertMaterial({ map: boards, side: THREE.BackSide });
    const geo = wall(g, W + 0.75, 0, FENCE_H, 1, half ? stripLen : 32, s0, s1);
    group.add(new THREE.Mesh(geo, mat));
    group.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#d9dbe3', side: THREE.FrontSide })));
    loader.load(`${import.meta.env.BASE_URL}ads/strip-${id === 'a' ? T.stripA : id}.webp`, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      // Re-map this half's UVs to the strip's real length so boards keep their shape.
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const pos = geo.getAttribute('position');
      let run = 0;
      for (let i = 0; i < uv.count; i += 2) {
        if (i > 0) run += Math.hypot(pos.getX(i) - pos.getX(i - 2), pos.getZ(i) - pos.getZ(i - 2));
        uv.setX(i, -run / stripLen);
        uv.setX(i + 1, -run / stripLen);
      }
      uv.needsUpdate = true;
      mat.map = tex;
      mat.needsUpdate = true;
    });
  });

  // ---- finish line
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(0.25, W + 1.6), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  finish.rotation.x = -Math.PI / 2;
  toWorld(g, g.finishS, W / 2, p);
  finish.position.set(p.x, 0.035, p.z);
  group.add(finish);
  const postMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const fpost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.5, 8), postMat);
  // The winning post stands on the inside, so the finish camera (outside the fence) sees it across the track.
  toWorld(g, g.finishS, -1.2, p);
  fpost.position.set(p.x, 2.25, p.z);
  group.add(fpost);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 20), new THREE.MeshBasicMaterial({ color: '#e5262b' }));
  disc.rotation.x = Math.PI / 2;
  disc.position.set(p.x, 4.4, p.z);
  group.add(disc);
  // Judges' box on the infield, set back from the rail: white walls, window band, red roof, on legs.
  const judge = new THREE.Group();
  const jWall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.8), new THREE.MeshLambertMaterial({ color: '#eef0f6' }));
  jWall.position.y = 2.6;
  const jWin = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.6, 1.84), new THREE.MeshBasicMaterial({ color: '#1b2a4a' }));
  jWin.position.y = 2.85;
  const jRoof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 2.2), new THREE.MeshLambertMaterial({ color: '#d42a3a' }));
  jRoof.position.y = 3.5;
  judge.add(jWall, jWin, jRoof);
  for (const [lx, lz] of [[-0.9, -0.7], [0.9, -0.7], [-0.9, 0.7], [0.9, 0.7]]) {
    const legM = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6), new THREE.MeshLambertMaterial({ color: '#9aa0b0' }));
    legM.position.set(lx, 0.9, lz);
    judge.add(legM);
  }
  toWorld(g, g.finishS, -9, p);
  judge.position.set(p.x, 0, p.z);
  group.add(judge);

  // ---- grandstand along the home straight
  const standZ = g.radius + W + 6;
  const standLen = 120;
  const standParts: THREE.BufferGeometry[] = [];
  for (let t = 0; t < 9; t++) {
    const tier = new THREE.BoxGeometry(standLen, 0.9, 1.6);
    tier.translate(0, 0.45 + t * 0.9, standZ + t * 1.6);
    standParts.push(colored(tier, t % 2 ? T.stand.a : T.stand.b));
  }
  const backWall = new THREE.BoxGeometry(standLen + 2, 14, 1);
  backWall.translate(0, 7, standZ + 9 * 1.6 + 0.5);
  standParts.push(colored(backWall, T.stand.back));
  const roof = new THREE.BoxGeometry(standLen + 6, 0.6, 18);
  roof.rotateX(-0.12);
  roof.translate(0, 15.5, standZ + 7);
  standParts.push(colored(roof, T.stand.roof));
  for (let i = -3; i <= 3; i++) {
    const col = new THREE.CylinderGeometry(0.3, 0.3, 15, 8);
    col.translate(i * 19, 7.5, standZ + 14);
    standParts.push(colored(col, '#c6c9d6'));
  }
  const stand = new THREE.Mesh(mergeGeometries(standParts)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  group.add(stand);
  // Roof light strip.
  const strip = new THREE.Mesh(new THREE.BoxGeometry(standLen, 0.25, 0.5), new THREE.MeshBasicMaterial({ color: '#fff6d8' }));
  strip.position.set(0, 14.6, standZ - 1.2);
  group.add(strip);
  // Crowd.
  const crowdGeo = new THREE.BoxGeometry(0.42, 0.75, 0.3);
  crowdGeo.translate(0, 0.38, 0);
  const crowdColors = ['#e5262b', '#1f5fd6', '#f6d21c', '#ffffff', '#f06bb4', '#1f9a4a', '#f2801f', '#222222', '#7fd3ff', '#c79a6c'];
  const crowdN = 1700;
  const crowd = new THREE.InstancedMesh(crowdGeo, new THREE.MeshLambertMaterial(), crowdN);
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const col = new THREE.Color();
  for (let i = 0; i < crowdN; i++) {
    const t = Math.floor(rnd() * 9);
    const x = (rnd() - 0.5) * (standLen - 2);
    m.makeTranslation(x, 0.9 + t * 0.9, standZ + t * 1.6 + 0.2);
    crowd.setMatrixAt(i, m);
    crowd.setColorAt(i, col.set(crowdColors[Math.floor(rnd() * crowdColors.length)]));
  }
  group.add(crowd);

  // ---- big screen in the infield
  const screenTex = canvasTexture(1024, 512, (c) => {
    const grd = c.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, '#0b1a5a');
    grd.addColorStop(1, '#2b0d4a');
    c.fillStyle = grd;
    c.fillRect(0, 0, 1024, 512);
    c.fillStyle = '#ffcc22';
    c.font = 'italic 900 120px "Arial Black", Impact, sans-serif';
    c.textAlign = 'center';
    c.fillText('GREYHOUND', 512, 210);
    c.fillStyle = '#ffffff';
    c.font = 'italic 900 84px "Arial Black", Impact, sans-serif';
    c.fillText('OWNERS CLUB', 512, 320);
    c.fillStyle = '#7fd3ff';
    c.font = 'bold 44px Arial, sans-serif';
    c.fillText(T.screenSub, 512, 420);
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), new THREE.MeshBasicMaterial({ map: screenTex }));
  screen.position.set(0, 8, -g.radius * 0.35);
  group.add(screen);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(17, 9, 0.6), new THREE.MeshLambertMaterial({ color: '#1a1a22' }));
  frame.position.set(0, 8, -g.radius * 0.35 - 0.35);
  group.add(frame);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 1), frame.material);
  leg.position.set(0, 2, -g.radius * 0.35 - 0.4);
  group.add(leg);

  // ---- floodlights
  const lightPositions: [number, number][] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lightPositions.push([sx * (g.straight / 2 + 10), sz * (g.radius + W + 14)]);
  lightPositions.push([g.straight / 2 + g.radius + W + 16, 0], [-(g.straight / 2 + g.radius + W + 16), 0]);
  const glowTex = canvasTexture(128, 128, (c) => {
    const grd = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,240,1)');
    grd.addColorStop(0.25, 'rgba(255,240,200,0.6)');
    grd.addColorStop(1, 'rgba(255,220,160,0)');
    c.fillStyle = grd;
    c.fillRect(0, 0, 128, 128);
  });
  const poleParts: THREE.BufferGeometry[] = [];
  const panelParts: THREE.BufferGeometry[] = [];
  for (const [x, z] of lightPositions) {
    const pole = new THREE.CylinderGeometry(0.35, 0.6, 32, 6);
    pole.translate(x, 16, z);
    poleParts.push(colored(pole, '#6a6f80'));
    const head = new THREE.BoxGeometry(6, 3, 0.6);
    head.lookAt(new THREE.Vector3(-x, -40, -z));
    head.translate(x, 33, z);
    panelParts.push(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#fff3d6', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    glow.position.set(x * 0.97, 33, z * 0.97);
    glow.scale.set(22 * T.glow, 22 * T.glow, 1);
    group.add(glow);
  }
  group.add(new THREE.Mesh(mergeGeometries(poleParts)!, new THREE.MeshLambertMaterial({ vertexColors: true })));
  group.add(new THREE.Mesh(mergeGeometries(panelParts)!, new THREE.MeshBasicMaterial({ color: '#fffbe8' })));

  // ---- scenery (palms, oaks, neon pylons or clock towers) and the backdrop
  const propGeo = T.props === 'oak' ? oakGeometry() : T.props === 'neon' ? neonGeometry() : T.props === 'spire' ? spireGeometry() : palmGeometry();
  const palmSpots: [number, number, number][] = [];
  const nProps = T.props === 'spire' ? 6 : 14;
  for (let i = 0; i < nProps; i++) {
    const a = (i / nProps) * Math.PI * 2;
    palmSpots.push([Math.cos(a) * (g.straight / 2 + g.radius + 34) * 1.05, Math.sin(a) * (g.radius + 36), 0.8 + (i % 3) * 0.15]);
  }
  if (T.props !== 'spire') for (const x of [-30, -12, 12, 30]) palmSpots.push([x, -g.radius * 0.7, 0.8]);
  const propMat = T.props === 'neon' ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  const palms = new THREE.InstancedMesh(propGeo, propMat, palmSpots.length);
  palmSpots.forEach(([x, z, sc], i) => {
    if (z > g.radius + W && Math.abs(x) < 70) z = -Math.abs(z); // keep the grandstand clear
    m.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(sc, sc, sc));
    palms.setMatrixAt(i, m);
  });
  group.add(palms);
  const backParts: THREE.BufferGeometry[] = [];
  const [bc1, bc2] = T.backdropColors;
  if (T.backdrop === 'mountains') {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.05;
      const r = 420 + (i % 4) * 60;
      const h = 40 + ((i * 37) % 70);
      const cone = new THREE.ConeGeometry(70 + ((i * 13) % 50), h, 5);
      cone.translate(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r);
      backParts.push(colored(cone, i % 2 ? bc1 : bc2));
    }
  } else if (T.backdrop === 'pyramids') {
    // The pyramids of Giza behind the back straight: sunlit sandstone at Giza Royal, lit gold at night for the Pharaoh's Cup (drawn unlit so they glow).
    const pyr: THREE.BufferGeometry[] = [];
    [[-160, -380, 150], [40, -430, 175], [210, -400, 120], [330, -470, 70], [-330, -450, 60]].forEach(([x, z, h], i) => {
      const p4 = new THREE.ConeGeometry(h * 0.95, h, 4);
      p4.rotateY(Math.PI / 4 + i * 0.07);
      p4.translate(x, h / 2 - 2, z);
      pyr.push(colored(p4, i % 2 ? bc1 : bc2));
    });
    group.add(new THREE.Mesh(mergeGeometries(pyr)!, T.backdropLit ? new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }) : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = 520 + (i % 3) * 60;
      const dune = new THREE.SphereGeometry(90 + ((i * 29) % 50), 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      dune.scale(1.8, 0.18, 1);
      dune.translate(Math.cos(a) * r, -3, Math.sin(a) * r);
      backParts.push(colored(dune, T.backdropLit ? (i % 2 ? '#3a2c26' : '#46342a') : (i % 2 ? '#b98a5a' : '#a77a4c')));
    }
  } else if (T.backdrop === 'hills') {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (i % 2) * 0.1;
      const r = 430 + (i % 3) * 70;
      const hill = new THREE.SphereGeometry(110 + ((i * 29) % 60), 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      hill.scale(1.6, 0.32 + ((i * 7) % 5) * 0.05, 1);
      hill.translate(Math.cos(a) * r, -4, Math.sin(a) * r);
      backParts.push(colored(hill, i % 2 ? bc1 : bc2));
    }
  } else if (T.backdrop === 'skyline') {
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2;
      const r = 380 + ((i * 53) % 140);
      const h = 30 + ((i * 41) % 120);
      const w = 18 + ((i * 17) % 22);
      const tower = new THREE.BoxGeometry(w, h, w);
      tower.translate(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r);
      backParts.push(colored(tower, i % 2 ? bc1 : bc2));
    }
  } else if (T.backdrop === 'woods') {
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2 + (i % 3) * 0.02;
      const r = 300 + ((i * 37) % 120);
      const h = 26 + ((i * 23) % 22);
      const tree = new THREE.ConeGeometry(9 + ((i * 11) % 6), h, 6);
      tree.translate(Math.cos(a) * r, h / 2 - 1, Math.sin(a) * r);
      backParts.push(colored(tree, i % 2 ? bc1 : bc2));
    }
  }
  if (backParts.length) group.add(new THREE.Mesh(mergeGeometries(backParts)!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  const egypt = egyptBackdrop(T, g.radius);
  if (egypt) group.add(egypt);
  // City lights on the Cairo skyline: lit window bands.
  if (T.backdrop === 'skyline') {
    const winParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 70; i += 2) {
      const a = (i / 70) * Math.PI * 2;
      const r = 380 + ((i * 53) % 140);
      const h = 30 + ((i * 41) % 120);
      const w = 18 + ((i * 17) % 22);
      for (let y = 8; y < h - 4; y += 9) {
        const band = new THREE.BoxGeometry(w * 1.01, 1.6, w * 1.01);
        band.translate(Math.cos(a) * r, y, Math.sin(a) * r);
        winParts.push(colored(band, ['#ffd36b', '#20f0ff', '#ff4fbf'][(i + y) % 3]));
      }
    }
    group.add(new THREE.Mesh(mergeGeometries(winParts)!, new THREE.MeshBasicMaterial({ vertexColors: true })));
  }

  // ---- starting traps
  const traps = new THREE.Group();
  toWorld(g, startS, 0, p);
  const yaw = headingYaw(p.dx, p.dz);
  const boxWidth = 0.78;
  const trapBody = new THREE.Mesh(new THREE.BoxGeometry(8 * boxWidth + 0.3, 1.25, 1.6), new THREE.MeshLambertMaterial({ color: '#30353f' }));
  trapBody.position.set(0, 0.62, -0.95);
  traps.add(trapBody);
  const roofT = new THREE.Mesh(new THREE.BoxGeometry(8 * boxWidth + 0.5, 0.15, 1.9), new THREE.MeshLambertMaterial({ color: '#e5e7ee' }));
  roofT.position.set(0, 1.32, -0.95);
  traps.add(roofT);
  const doors: THREE.Object3D[] = [];
  jackets.forEach((j, i) => {
    const doorTex = canvasTexture(128, 160, (c) => {
      c.fillStyle = j.color;
      c.fillRect(0, 0, 128, 160);
      c.strokeStyle = 'rgba(0,0,0,0.5)';
      c.lineWidth = 5;
      for (let x = 16; x < 128; x += 22) {
        c.beginPath();
        c.moveTo(x, 50); c.lineTo(x, 160);
        c.stroke();
      }
      c.fillStyle = j.number;
      c.font = 'italic 900 56px "Arial Black", Impact, sans-serif';
      c.textAlign = 'center';
      c.fillText(String(j.trap), 64, 46);
    });
    const hinge = new THREE.Group();
    // Trap 1 is nearest the rail (d small): local +x is the outside of the track.
    const dCenter = 0.55 + i * 0.8;
    hinge.position.set(-dCenter, 1.15, 0.02);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(boxWidth - 0.06, 1.0), new THREE.MeshLambertMaterial({ map: doorTex, side: THREE.DoubleSide }));
    door.position.y = -0.5;
    hinge.add(door);
    traps.add(hinge);
    doors.push(hinge);
  });
  trapBody.position.x = -(0.55 + 3.5 * 0.8);
  roofT.position.x = trapBody.position.x;
  // Local frame: +z = direction of running, -x = outward. Place at the start line.
  traps.position.set(p.x, 0, p.z);
  traps.rotation.y = yaw;
  // Local -x points toward larger d (outside) for this orientation.
  group.add(traps);

  // ---- lure
  const lure = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.05), new THREE.MeshLambertMaterial({ color: '#888' }));
  arm.position.set(0.45, 0, 0);
  const fluff = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshLambertMaterial({ color: '#efe6d2' }));
  fluff.scale.set(1.6, 0.8, 0.8);
  fluff.position.set(0.9, -0.05, 0);
  lure.add(arm, fluff);
  group.add(lure);

  return {
    group,
    lure,
    setTrapsOpen: (open: number) => {
      for (const d of doors) d.rotation.x = -open * 1.9;
    },
    setTrapsVisible: (v: boolean) => {
      traps.visible = v;
    },
    update: () => {},
  };
}
