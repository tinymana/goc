// Greyhound model: loads the Meshy-sourced GLB (static mesh), fits a skeleton
// to it at runtime, skins it with region-based weights and drives a
// double-suspension rotary gallop procedurally. The racing jacket is cut from
// the dog's own torso triangles so it hugs the body and bends with the spine.
//
// Model space: +z forward (nose), +y up, +x = dog's left. Units are model
// units; each model's `scale` (src/data/greyhoundModels.json) converts to metres.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CoatColor, CoatPattern, JacketData } from '../sim/types';

import modelData from '../data/greyhoundModels.json';
import type { CoatLook } from '../sim/genetics';
import { applyCoat, type CoatRegions } from './coatShader';

type V3 = [number, number, number];

export interface ModelSpec {
  name: string;
  url: string;
  scale: number;
  feetY: number;
  noseZ: number;
  tint: 'multiply' | 'desaturate';
  tailRun: number;
  joints: Record<string, V3>;
  restRotation: Partial<Record<string, V3>>;
  regions: {
    tail: { centerX: number; halfWidth: number; boxes: { zMax: number; yMin: number; yMax: number }[]; blend: [number, number] };
    head: { minZ: number; minY: number; headY: [number, number]; headZ: [number, number]; neckY: [number, number] };
    front: { zMin: number; zMax: number; yTop: number; yLeg: number; splitX: number; midHalf: [number, number] };
    hind: { zMax: number; yTop: number; yLeg: number; zBlend: [number, number]; splitX: number; midHalf: [number, number] };
    body: [number, number];
  };
  jacket: { z: [number, number]; y: [number, number] };
  coatRegions: CoatRegions;
}

export const MODELS = modelData.models as unknown as Record<string, ModelSpec>;
export const DEFAULT_MODEL = modelData.default;

const PARENT: Record<string, string | null> = {
  root: null, pelvis: 'root', chest: 'root', neck: 'chest', head: 'neck', tail: 'pelvis',
  shoulderL: 'chest', elbowL: 'shoulderL', wristL: 'elbowL',
  shoulderR: 'chest', elbowR: 'shoulderR', wristR: 'elbowR',
  hipL: 'pelvis', stifleL: 'hipL', hockL: 'stifleL',
  hipR: 'pelvis', stifleR: 'hipR', hockR: 'stifleR',
};
const BONE_NAMES = Object.keys(PARENT);
const B = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i])) as Record<string, number>;
const LEG_BONES = new Set(['shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'stifleL', 'hockL', 'hipR', 'stifleR', 'hockR']);

const ss = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Skin weights for one vertex, as a bone-name -> weight map, from the model's region table. */
function weightsFor(spec: ModelSpec, x: number, y: number, z: number): Map<string, number> {
  const w = new Map<string, number>();
  const add = (bone: string, v: number) => {
    if (v > 1e-4) w.set(bone, (w.get(bone) ?? 0) + v);
  };
  const R = spec.regions;
  const J = spec.joints;

  // Tail.
  const tr = R.tail;
  if (Math.abs(x - tr.centerX) < tr.halfWidth && tr.boxes.some((b) => z < b.zMax && y > b.yMin && y < b.yMax)) {
    const t = ss(tr.blend[0], tr.blend[1], z);
    add('tail', t);
    add('pelvis', 1 - t);
    return w;
  }
  // Head and neck.
  const hr = R.head;
  if (z > hr.minZ && y > hr.minY) {
    const head = ss(hr.headY[0], hr.headY[1], y) * ss(hr.headZ[0], hr.headZ[1], z);
    const neck = (1 - head) * ss(hr.neckY[0], hr.neckY[1], y);
    add('head', head);
    add('neck', neck);
    add('chest', 1 - head - neck);
    return w;
  }
  // Front legs.
  const fr = R.front;
  if (z > fr.zMin && z < fr.zMax && y < fr.yTop + 0.04) {
    const side = x >= fr.splitX ? 'L' : 'R';
    const legT = ss(fr.yTop, fr.yLeg, y) * ss(fr.midHalf[0], fr.midHalf[1], Math.abs(x - fr.splitX));
    const elbowY = J[`elbow${side}`][1], wristY = J[`wrist${side}`][1];
    const e = ss(elbowY + 0.05, elbowY - 0.05, y);
    const wr = ss(wristY + 0.05, wristY - 0.05, y);
    add('chest', 1 - legT);
    add(`shoulder${side}`, legT * (1 - e));
    add(`elbow${side}`, legT * e * (1 - wr));
    add(`wrist${side}`, legT * e * wr);
    return w;
  }
  // Hind legs (thigh muscle moves with the hip).
  const hd = R.hind;
  if (z < hd.zMax && y < hd.yTop + 0.03) {
    const side = x >= hd.splitX ? 'L' : 'R';
    const legT = ss(hd.yTop, hd.yLeg, y) * ss(hd.midHalf[0], hd.midHalf[1], Math.abs(x - hd.splitX)) * ss(hd.zBlend[0], hd.zBlend[1], z);
    const stifleY = J[`stifle${side}`][1], hockY = J[`hock${side}`][1];
    const k = ss(stifleY + 0.05, stifleY - 0.05, y);
    const h = ss(hockY + 0.05, hockY - 0.05, y);
    add('pelvis', 1 - legT);
    add(`hip${side}`, legT * (1 - k));
    add(`stifle${side}`, legT * k * (1 - h));
    add(`hock${side}`, legT * k * h);
    return w;
  }
  const front = ss(R.body[0], R.body[1], z);
  add('pelvis', 1 - front);
  add('chest', front);
  return w;
}

function top4(w: Map<string, number>): [number[], number[]] {
  const entries = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
  const idx = [0, 0, 0, 0], wt = [0, 0, 0, 0];
  entries.forEach(([b, v], i) => {
    idx[i] = B[b];
    wt[i] = v / total;
  });
  if (entries.length === 0) wt[0] = 1;
  return [idx, wt];
}

function buildBones(spec: ModelSpec): THREE.Bone[] {
  const bones = BONE_NAMES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  BONE_NAMES.forEach((name, i) => {
    const p = PARENT[name];
    const [x, y, z] = spec.joints[name];
    if (p) {
      const [px, py, pz] = spec.joints[p];
      bones[i].position.set(x - px, y - py, z - pz);
      bones[B[p]].add(bones[i]);
    } else {
      bones[i].position.set(x, y, z);
    }
  });
  return bones;
}

/** Writes skin attributes; returns per-vertex "is torso" flags for the jacket cut. */
function skinGeometry(spec: ModelSpec, geom: THREE.BufferGeometry): Uint8Array {
  const pos = geom.getAttribute('position');
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const torso = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const wm = weightsFor(spec, pos.getX(i), pos.getY(i), pos.getZ(i));
    let other = 0;
    for (const [bone, v] of wm) if (LEG_BONES.has(bone) || bone === 'head' || bone === 'neck' || bone === 'tail') other += v;
    torso[i] = other < 0.2 ? 1 : 0;
    const [idx, wt] = top4(wm);
    si.set(idx, i * 4);
    sw.set(wt, i * 4);
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return torso;
}

/** Torso triangles, pushed out along their normals, with side-projected UVs for the jacket print. */
function buildJacketGeometry(spec: ModelSpec, source: THREE.BufferGeometry, torso: Uint8Array): THREE.BufferGeometry {
  const index = source.index;
  const pos = source.getAttribute('position');
  const nrm = source.getAttribute('normal');
  const si = source.getAttribute('skinIndex');
  const sw = source.getAttribute('skinWeight');
  const [Z0, Z1] = spec.jacket.z;
  const [Y0, Y1] = spec.jacket.y;
  const inJacket = (i: number) => {
    const y = pos.getY(i), z = pos.getZ(i);
    return torso[i] === 1 && z >= Z0 && z <= Z1 && y >= Y0;
  };
  const P: number[] = [], N: number[] = [], UV: number[] = [], SI: number[] = [], SW: number[] = [];
  const triCount = index ? index.count / 3 : pos.count / 3;
  const vi = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
  for (let t = 0; t < triCount; t++) {
    const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
    if (!inJacket(a) || !inJacket(b) || !inJacket(c)) continue;
    const cx = pos.getX(a) + pos.getX(b) + pos.getX(c);
    // Split sides about the spine line rather than x = 0 (sculpts are not always centred).
    const left = cx / 3 >= (spec.joints.pelvis[0] + spec.joints.chest[0]) / 2;
    for (const i of [a, b, c]) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
      const off = 0.011;
      P.push(x + nx * off, y + ny * off, z + nz * off);
      N.push(nx, ny, nz);
      const u = left ? (Z1 - z) / (Z1 - Z0) : (z - Z0) / (Z1 - Z0);
      UV.push(u, Math.min(1, (y - Y0) / (Y1 - Y0)));
      for (let c2 = 0; c2 < 4; c2++) {
        SI.push(si.getComponent(i, c2));
        SW.push(sw.getComponent(i, c2));
      }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  return out;
}

/** Normalise a coloured coat texture to neutral grey (mean coat = white) so any coat tint can be applied. */
function desaturate(tex: THREE.Texture): THREE.Texture {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  let sum = 0, cnt = 0;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (l > 40) {
      sum += l;
      cnt++;
    }
  }
  const ref = cnt ? sum / cnt : 128;
  const k = 235 / ref;
  for (let i = 0; i < d.length; i += 4) {
    const l = Math.min(255, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * k);
    d[i] = d[i + 1] = d[i + 2] = l;
  }
  g.putImageData(data, 0, 0);
  const out = new THREE.CanvasTexture(c);
  out.flipY = tex.flipY;
  out.colorSpace = THREE.SRGBColorSpace;
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  out.anisotropy = 4;
  return out;
}

const jacketTextures = new Map<number, THREE.CanvasTexture>();
export function jacketTexture(j: JacketData): THREE.CanvasTexture {
  const cached = jacketTextures.get(j.trap);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = j.color;
  g.fillRect(0, 0, 512, 256);
  if (j.stripe) {
    g.fillStyle = j.stripe;
    for (let x = -256; x < 512; x += 64) {
      g.beginPath();
      g.moveTo(x, 256); g.lineTo(x + 28, 256); g.lineTo(x + 284, 0); g.lineTo(x + 256, 0);
      g.fill();
    }
  }
  // Piping on the edges.
  const pipe = j.color === '#f4f4f2' ? '#1f2a44' : '#ffffff';
  g.fillStyle = pipe;
  g.fillRect(0, 0, 18, 256);
  g.fillRect(494, 0, 18, 256);
  g.fillRect(0, 0, 512, 14);
  // Number disc.
  g.fillStyle = j.stripe ? j.color : 'rgba(0,0,0,0)';
  if (j.stripe) {
    g.beginPath();
    g.arc(256, 128, 86, 0, Math.PI * 2);
    g.fill();
  }
  g.font = 'italic 900 170px "Arial Black", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 12;
  g.strokeStyle = j.number === '#ffffff' ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.6)';
  g.strokeText(String(j.trap), 256, 138);
  g.fillStyle = j.number;
  g.fillText(String(j.trap), 256, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  jacketTextures.set(j.trap, tex);
  return tex;
}

const COAT_TINT: Record<CoatColor, string> = {
  black: '#3b3b42', brindle: '#a07048', fawn: '#e6c08e', blue: '#98a2b0', red: '#c9794a', white: '#ffffff',
};

export interface GreyhoundRig {
  root: THREE.Group;
  bones: Record<string, THREE.Bone>;
  rootRest: THREE.Vector3;
  restX: Record<string, number>;
  tailRun: number;
}

interface Template {
  spec: ModelSpec;
  group: THREE.Group;
}
const templates = new Map<string, Template>();
let active: Template | null = null;

export async function loadGreyhoundTemplate(modelId: string, baseUrl: string): Promise<void> {
  const id = MODELS[modelId] ? modelId : DEFAULT_MODEL;
  const cached = templates.get(id);
  if (cached) {
    active = cached;
    return;
  }
  const spec = MODELS[id];
  const gltf = await new GLTFLoader().loadAsync(baseUrl + spec.url);
  let src: THREE.Mesh | null = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh;
  });
  if (!src) throw new Error('No mesh in greyhound model');
  const mesh = src as THREE.Mesh;
  const geom = mesh.geometry.clone();
  geom.applyMatrix4(mesh.matrixWorld);
  geom.deleteAttribute('tangent');
  const torso = skinGeometry(spec, geom);
  const jacketGeom = buildJacketGeometry(spec, geom, torso);

  const bones = buildBones(spec);
  const skeleton = new THREE.Skeleton(bones);
  const material = (mesh.material as THREE.MeshStandardMaterial).clone();
  material.side = THREE.FrontSide;
  if (spec.tint === 'desaturate' && material.map) material.map = desaturate(material.map);
  const body = new THREE.SkinnedMesh(geom, material);
  body.add(bones[0]);
  body.bind(skeleton);
  body.frustumCulled = false;
  const jacketMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
  const jacket = new THREE.SkinnedMesh(jacketGeom, jacketMat);
  jacket.bind(skeleton, body.bindMatrix);
  jacket.frustumCulled = false;
  const group = new THREE.Group();
  group.add(body, jacket);
  active = { spec, group };
  templates.set(id, active);
}

export function createGreyhound(jacket: JacketData | null, coat: { color: CoatColor; pattern: CoatPattern }, look?: CoatLook): GreyhoundRig {
  if (!active) throw new Error('Greyhound template not loaded');
  const { spec } = active;
  const group = SkeletonUtils.clone(active.group) as THREE.Group;
  const meshes: THREE.SkinnedMesh[] = [];
  group.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  const [body, jacketMesh] = meshes;
  const bodyMat = (body.material as THREE.MeshStandardMaterial).clone();
  if (look && spec.tint === 'desaturate') applyCoat(bodyMat, look, spec.coatRegions);
  else bodyMat.color.set(coat.pattern === 'parti' ? '#ffffff' : COAT_TINT[coat.color]);
  body.material = bodyMat;
  if (jacket) {
    const jm = (jacketMesh.material as THREE.MeshStandardMaterial).clone();
    jm.map = jacketTexture(jacket);
    jacketMesh.material = jm;
  } else {
    jacketMesh.visible = false; // kennel and breeding views show the bare coat
  }
  const bones: Record<string, THREE.Bone> = {};
  group.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
  });
  // Pose corrections applied after binding (e.g. straighten a sculpted head turn).
  const restX: Record<string, number> = {};
  for (const [name, r] of Object.entries(spec.restRotation)) {
    if (!r || !bones[name]) continue;
    bones[name].rotation.set(r[0], r[1], r[2]);
    restX[name] = r[0];
  }
  const root = new THREE.Group();
  group.scale.setScalar(spec.scale);
  group.position.set(0, -spec.feetY * spec.scale, -spec.noseZ * spec.scale);
  root.add(group);
  return { root, bones, rootRest: bones.root.position.clone(), restX, tailRun: spec.tailRun };
}

const TAU = Math.PI * 2;

/**
 * Pose the skeleton for gallop phase `phase` (cycles per stride, any real
 * number) at intensity `amp` (0 = standing, 1 = full gallop).
 */
export function poseGallop(rig: GreyhoundRig, phase: number, amp: number, idleTime = 0): void {
  const b = rig.bones;
  const p = phase - Math.floor(phase);
  const gather = Math.sin(TAU * p) * amp; // +1 gathered (legs under body), -1 fully extended
  b.pelvis.rotation.x = -0.24 * gather;
  b.chest.rotation.x = 0.14 * gather;
  b.root.position.copy(rig.rootRest);
  b.root.position.y += amp * 0.045 * Math.abs(Math.cos(TAU * p)) - amp * 0.03;
  b.root.position.z += 0.02 * gather;
  b.root.rotation.x = 0.04 * amp * Math.cos(TAU * p);
  // Neck counters the spine so the head stays steady and locked on the lure.
  const rx = (n: string) => rig.restX[n] ?? 0;
  b.neck.rotation.x = rx('neck') - 0.12 * gather + 0.18 * amp - 0.02 * Math.sin(idleTime * 1.3) * (1 - amp);
  b.head.rotation.x = rx('head') + 0.06 * gather - 0.08 * amp;
  b.tail.rotation.x = rx('tail') + rig.tailRun * amp + 0.12 * Math.sin(TAU * p * 2) * amp + 0.05 * Math.sin(idleTime * 2.1) * (1 - amp);

  const leg = (prefix: 'L' | 'R', front: boolean, off: number) => {
    const u = TAU * (p + off);
    const reach = Math.sin(u);
    const fold = Math.max(0, Math.cos(u));
    if (front) {
      b[`shoulder${prefix}`].rotation.x = -(0.95 * reach + 0.05) * amp;
      b[`elbow${prefix}`].rotation.x = 0.55 * fold * amp;
      b[`wrist${prefix}`].rotation.x = (1.25 * fold + 0.1 * Math.max(0, -reach)) * amp;
    } else {
      b[`hip${prefix}`].rotation.x = -(0.8 * reach + 0.05) * amp;
      b[`stifle${prefix}`].rotation.x = 0.6 * fold * amp - 0.1 * amp;
      b[`hock${prefix}`].rotation.x = -(0.85 * fold) * amp + 0.15 * Math.max(0, -reach) * amp;
    }
  };
  // Rotary gallop footfall: hind left, hind right, front right, front left.
  leg('L', false, 0.0);
  leg('R', false, 0.07);
  leg('R', true, 0.5);
  leg('L', true, 0.57);
}
