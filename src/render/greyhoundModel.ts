// Greyhound model: loads the Meshy-sourced GLB (static mesh), fits a skeleton
// to it at runtime, skins it with region-based weights and drives a
// double-suspension rotary gallop procedurally. The racing jacket is cut from
// the dog's own torso triangles so it hugs the body and bends with the spine.
//
// Model space: +z forward (nose), +y up, +x = dog's left. Units are model
// units; MODEL_SCALE converts to metres.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CoatColor, CoatPattern, JacketData } from '../sim/types';

export const MODEL_SCALE = 0.62;
const FEET_Y = -0.745;
const NOSE_Z = 0.95;
/** Metres from the model origin down to the ground. */
export const GROUND_OFFSET = -FEET_Y * MODEL_SCALE;
/** Metres from the model origin forward to the nose (sim positions are nose positions). */
export const NOSE_OFFSET = NOSE_Z * MODEL_SCALE;

type V3 = [number, number, number];
// Joint positions measured from the mesh (see docs/ASSET_MANIFEST.md).
const JOINTS: Record<string, V3> = {
  root: [0, 0.12, -0.2],
  pelvis: [0, 0.15, -0.6],
  chest: [0, 0.15, 0.18],
  neck: [0, 0.3, 0.4],
  head: [0, 0.52, 0.56],
  tail: [0, 0.26, -0.8],
  shoulderL: [0.095, 0.1, 0.24], elbowL: [0.095, -0.12, 0.25], wristL: [0.095, -0.56, 0.27],
  shoulderR: [-0.095, 0.1, 0.24], elbowR: [-0.095, -0.12, 0.25], wristR: [-0.095, -0.56, 0.27],
  hipL: [0.095, 0.12, -0.62], stifleL: [0.095, -0.12, -0.67], hockL: [0.095, -0.45, -0.86],
  hipR: [-0.095, 0.12, -0.62], stifleR: [-0.095, -0.12, -0.67], hockR: [-0.095, -0.45, -0.86],
};
const PARENT: Record<string, string | null> = {
  root: null, pelvis: 'root', chest: 'root', neck: 'chest', head: 'neck', tail: 'pelvis',
  shoulderL: 'chest', elbowL: 'shoulderL', wristL: 'elbowL',
  shoulderR: 'chest', elbowR: 'shoulderR', wristR: 'elbowR',
  hipL: 'pelvis', stifleL: 'hipL', hockL: 'stifleL',
  hipR: 'pelvis', stifleR: 'hipR', hockR: 'stifleR',
};
const BONE_NAMES = Object.keys(JOINTS);
const B = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i])) as Record<string, number>;

const ss = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Skin weights for one vertex, as a bone-index -> weight map. */
function weightsFor(x: number, y: number, z: number): Map<number, number> {
  const w = new Map<number, number>();
  const add = (bone: string, v: number) => {
    if (v > 1e-4) w.set(B[bone], (w.get(B[bone]) ?? 0) + v);
  };
  const ax = Math.abs(x);
  const side = x >= 0 ? 'L' : 'R';

  // Tail: a thin column behind the rump.
  const isTail = ax < 0.045 && ((y > 0.18 && z < -0.74) || (z < -0.865 && y > -0.5));
  if (isTail) {
    const t = y > 0.18 && z > -0.82 ? ss(-0.74, -0.8, z) : 1;
    add('tail', t);
    add('pelvis', 1 - t);
    return w;
  }
  // Head and neck.
  if (z > 0.26 && y > 0.16) {
    const head = ss(0.4, 0.54, y) * ss(0.3, 0.44, z);
    const neck = (1 - head) * ss(0.18, 0.32, y);
    add('head', head);
    add('neck', neck);
    add('chest', 1 - head - neck);
    return w;
  }
  // Body: blend pelvis -> chest along the spine.
  const front = ss(-0.55, 0.12, z);
  // Front legs.
  if (z > 0.04 && z < 0.5 && y < 0.06) {
    const legT = ss(0.02, -0.14, y) * ss(0.035, 0.065, ax);
    const e = ss(-0.07, -0.17, y);
    const wr = ss(-0.5, -0.6, y);
    add('chest', 1 - legT);
    add(`shoulder${side}`, legT * (1 - e));
    add(`elbow${side}`, legT * e * (1 - wr));
    add(`wrist${side}`, legT * e * wr);
    return w;
  }
  // Hind legs (thigh muscle moves with the hip).
  if (z < -0.4 && y < 0.16) {
    const legT = ss(0.13, -0.03, y) * ss(0.02, 0.05, ax) * ss(-0.4, -0.5, z);
    const k = ss(-0.07, -0.17, y);
    const h = ss(-0.4, -0.5, y);
    add('pelvis', 1 - legT);
    add(`hip${side}`, legT * (1 - k));
    add(`stifle${side}`, legT * k * (1 - h));
    add(`hock${side}`, legT * k * h);
    return w;
  }
  add('pelvis', 1 - front);
  add('chest', front);
  return w;
}

function top4(w: Map<number, number>): [number[], number[]] {
  const entries = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
  const idx = [0, 0, 0, 0], wt = [0, 0, 0, 0];
  entries.forEach(([b, v], i) => {
    idx[i] = b;
    wt[i] = v / total;
  });
  if (entries.length === 0) wt[0] = 1;
  return [idx, wt];
}

function buildBones(): THREE.Bone[] {
  const bones = BONE_NAMES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  BONE_NAMES.forEach((name, i) => {
    const p = PARENT[name];
    const [x, y, z] = JOINTS[name];
    if (p) {
      const [px, py, pz] = JOINTS[p];
      bones[i].position.set(x - px, y - py, z - pz);
      bones[B[p]].add(bones[i]);
    } else {
      bones[i].position.set(x, y, z);
    }
  });
  return bones;
}

function skinGeometry(geom: THREE.BufferGeometry): void {
  const pos = geom.getAttribute('position');
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [idx, wt] = top4(weightsFor(pos.getX(i), pos.getY(i), pos.getZ(i)));
    si.set(idx, i * 4);
    sw.set(wt, i * 4);
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
}

/** Torso triangles, pushed out along their normals, with side-projected UVs for the jacket print. */
function buildJacketGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const si = g.getAttribute('skinIndex');
  const sw = g.getAttribute('skinWeight');
  const Z0 = -0.5, Z1 = 0.21, Y0 = -0.08, Y1 = 0.38;
  const inJacket = (x: number, y: number, z: number) => {
    if (z < Z0 || z > Z1 || y < Y0) return false;
    if (z > 0.04 && y < 0.06 && Math.abs(x) > 0.035 && y < 0.0) return false; // front legs
    return true;
  };
  const P: number[] = [], N: number[] = [], UV: number[] = [], SI: number[] = [], SW: number[] = [];
  for (let t = 0; t < pos.count; t += 3) {
    let ok = true, cx = 0;
    for (let k = 0; k < 3; k++) {
      const i = t + k;
      if (!inJacket(pos.getX(i), pos.getY(i), pos.getZ(i))) ok = false;
      cx += pos.getX(i);
    }
    if (!ok) continue;
    const left = cx >= 0;
    for (let k = 0; k < 3; k++) {
      const i = t + k;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
      const off = 0.011;
      P.push(x + nx * off, y + ny * off, z + nz * off);
      N.push(nx, ny, nz);
      const u = left ? (Z1 - z) / (Z1 - Z0) : (z - Z0) / (Z1 - Z0);
      UV.push(u, (y - Y0) / (Y1 - Y0));
      for (let c = 0; c < 4; c++) {
        SI.push(si.getComponent(i, c));
        SW.push(sw.getComponent(i, c));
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
}

let template: { group: THREE.Group; body: THREE.SkinnedMesh; jacket: THREE.SkinnedMesh } | null = null;

export async function loadGreyhoundTemplate(url: string): Promise<void> {
  if (template) return;
  const gltf = await new GLTFLoader().loadAsync(url);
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
  skinGeometry(geom);
  const jacketGeom = buildJacketGeometry(geom);

  const bones = buildBones();
  const skeleton = new THREE.Skeleton(bones);
  const material = (mesh.material as THREE.MeshStandardMaterial).clone();
  material.side = THREE.FrontSide;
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
  template = { group, body, jacket };
}

export function createGreyhound(jacket: JacketData, coat: { color: CoatColor; pattern: CoatPattern }): GreyhoundRig {
  if (!template) throw new Error('Greyhound template not loaded');
  const group = SkeletonUtils.clone(template.group) as THREE.Group;
  const meshes: THREE.SkinnedMesh[] = [];
  group.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  const [body, jacketMesh] = meshes;
  const bodyMat = (body.material as THREE.MeshStandardMaterial).clone();
  bodyMat.color.set(coat.pattern === 'parti' ? '#ffffff' : COAT_TINT[coat.color]);
  body.material = bodyMat;
  const jm = (jacketMesh.material as THREE.MeshStandardMaterial).clone();
  jm.map = jacketTexture(jacket);
  jacketMesh.material = jm;
  body.castShadow = false;
  const bones: Record<string, THREE.Bone> = {};
  group.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
  });
  const root = new THREE.Group();
  group.scale.setScalar(MODEL_SCALE);
  group.position.set(0, GROUND_OFFSET, -NOSE_OFFSET);
  root.add(group);
  return { root, bones, rootRest: bones.root.position.clone() };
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
  b.neck.rotation.x = -0.12 * gather + 0.18 * amp - 0.02 * Math.sin(idleTime * 1.3) * (1 - amp);
  b.head.rotation.x = 0.06 * gather - 0.08 * amp;
  b.tail.rotation.x = 0.35 + 0.75 * amp + 0.12 * Math.sin(TAU * p * 2) * amp + 0.05 * Math.sin(idleTime * 2.1) * (1 - amp);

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
