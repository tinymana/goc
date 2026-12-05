// Paints genetic coats onto the greyhound: brindle stripes, white spotting
// (flashes -> Irish -> parti -> extreme white), black masks and ticking.
// Patterns are computed in the model's bind-pose space, so they stay put as
// the skeleton animates, and every dog's seed places its patches differently.

import * as THREE from 'three';
import type { CoatLook } from '../sim/genetics';

export interface CoatRegions {
  headY: number; headZ: number; noseZ: number; feetY: number; chestZ: number; chestY: number; tailZ: number;
}

const GLSL = /* glsl */ `
uniform vec3 uBase; uniform vec3 uStripe; uniform vec3 uPig;
uniform float uBrindle; uniform float uWhite; uniform float uMask; uniform float uTick; uniform vec3 uSeed;
uniform vec4 uRegA; // headY, headZ, noseZ, feetY
uniform vec4 uRegB; // chestZ, chestY, tailZ, unused
varying vec3 vCoatPos;
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.03) + 0.15 * vnoise(p * 4.11); }
vec3 coatColor(vec3 p) {
  vec3 sp = p + uSeed;
  vec3 col = uBase;
  if (uBrindle > 0.0) {
    // Fine, broken, slightly diagonal stripes like real brindling.
    float wob = fbm(sp * vec3(3.0, 5.0, 2.5)) * 9.0 + vnoise(sp * vec3(10.0, 30.0, 6.0)) * 2.5;
    float band = sin(p.z * 95.0 + p.y * 38.0 + wob);
    float thr = 1.0 - 2.0 * uBrindle;
    float breakup = smoothstep(0.25, 0.6, vnoise(sp * vec3(14.0, 4.0, 22.0)));
    float s = smoothstep(thr - 0.22, thr + 0.22, band) * mix(0.55, 1.0, breakup);
    col = mix(col, uStripe, s * 0.92);
  }
  if (uMask > 0.5) {
    float m = smoothstep(uRegA.z - 0.34, uRegA.z - 0.16, p.z) * smoothstep(uRegA.x - 0.02, uRegA.x + 0.06, p.y);
    col = mix(col, uPig, m * 0.85);
  }
  if (uWhite > 0.0) {
    float n = fbm(sp * 2.4);
    // Warp the marking boundaries so edges are organic, not straight cuts.
    p += (vec3(vnoise(sp * 7.0), vnoise(sp * 7.0 + 13.1), vnoise(sp * 7.0 + 27.3)) - 0.5) * 0.16;
    float chest = smoothstep(uRegB.x - 0.05, uRegB.x + 0.12, p.z) * (1.0 - smoothstep(uRegB.y - 0.05, uRegB.y + 0.12, p.y));
    float feet = 1.0 - smoothstep(uRegA.w + 0.06, uRegA.w + 0.24, p.y);
    float belly = 1.0 - smoothstep(-0.12, 0.04, p.y);
    float tailTip = 1.0 - smoothstep(uRegB.z - 0.18, uRegB.z, p.z);
    float prior = max(max(chest, feet), max(belly * 0.55, tailTip * 0.8));
    float head = smoothstep(uRegA.y - 0.06, uRegA.y + 0.06, p.y) * smoothstep(uRegA.y - 0.2, uRegA.y, p.z + 0.0) * step(uRegA.y, 1.0);
    head *= smoothstep(uRegA.y - 0.1, uRegA.y + 0.02, p.y);
    float score = n * 0.9 + prior * 0.8 - head * 0.7 * step(0.6, uWhite);
    float thr = 1.25 - uWhite * 1.3;
    float w = smoothstep(thr, thr + 0.05, score);
    if (uTick > 0.5) w *= 1.0 - step(0.8, vnoise(sp * 60.0)) * 0.9;
    col = mix(col, vec3(0.93, 0.92, 0.89), w);
  }
  return col;
}
`;

export function applyCoat(material: THREE.MeshStandardMaterial, look: CoatLook, regions: CoatRegions): void {
  material.color.set('#ffffff');
  const s = look.seed;
  const uniforms = {
    uBase: { value: new THREE.Color(look.base) },
    uStripe: { value: new THREE.Color(look.stripe ?? look.base) },
    uPig: { value: new THREE.Color(look.pigment) },
    uBrindle: { value: look.stripe ? look.brindle : 0 },
    uWhite: { value: look.white },
    uMask: { value: look.mask ? 1 : 0 },
    uTick: { value: look.ticking ? 1 : 0 },
    uSeed: { value: new THREE.Vector3((s % 997) * 0.37, ((s >> 10) % 991) * 0.29, ((s >> 20) % 983) * 0.31) },
    uRegA: { value: new THREE.Vector4(regions.headY, regions.headZ, regions.noseZ, regions.feetY) },
    uRegB: { value: new THREE.Vector4(regions.chestZ, regions.chestY, regions.tailZ, 0) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vCoatPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCoatPos = position;');
    shader.fragmentShader = GLSL + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= coatColor(vCoatPos);');
  };
  material.customProgramCacheKey = () => 'goc-coat-v1';
  material.needsUpdate = true;
}
