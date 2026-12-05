// Paints genetic coats onto the greyhound: brindle stripes, white spotting
// (flashes -> Irish -> parti -> extreme white), black masks and ticking.
// Patterns are computed in the model's bind-pose space, so they stay put as
// the skeleton animates, and every dog's seed places its patches differently.

import * as THREE from 'three';
import { rareCoat, type CoatLook } from '../sim/genetics';

export interface CoatRegions {
  headY: number; headZ: number; noseZ: number; feetY: number; chestZ: number; chestY: number; tailZ: number;
}

const GLSL = /* glsl */ `
uniform vec3 uBase; uniform vec3 uStripe; uniform vec3 uPig;
uniform float uBrindle; uniform float uWhite; uniform float uMask; uniform float uTick; uniform vec3 uSeed;
uniform vec4 uRegA; // headY, headZ, noseZ, feetY
uniform vec4 uRegB; // chestZ, chestY, tailZ, unused
uniform float uRare; // 0 = ordinary coat, else the rare pattern (genetics.json rare.coats[].shader)
uniform float uTime;
varying vec3 vCoatPos;
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.03) + 0.15 * vnoise(p * 4.11); }
// Distance to the nearest random point (spots and rosettes).
float cells(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); float d = 8.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + vec3(h31(i + o), h31(i + o + 11.3), h31(i + o + 27.1)) - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}
vec3 hsv(float h, float s, float v) { vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
const vec3 WHITE = vec3(0.95, 0.94, 0.91);
float legs(vec3 p, float h) { return 1.0 - smoothstep(uRegA.w + h - 0.05, uRegA.w + h + 0.05, p.y); }
float headArea(vec3 p) { return smoothstep(uRegA.y - 0.12, uRegA.y + 0.02, p.z); }
vec3 rareColor(vec3 p, vec3 sp) {
  int r = int(uRare + 0.5);
  float belly = 1.0 - smoothstep(-0.14, 0.02, p.y);
  if (r == 1) { // blue merle: torn dark patches on blue-grey
    float n = fbm(sp * vec3(7.0, 7.0, 6.0)) + vnoise(sp * 24.0) * 0.14;
    vec3 c = mix(uBase, uStripe, smoothstep(0.6, 0.64, n));
    return mix(c, WHITE, max(legs(p, 0.05), belly * 0.5));
  }
  if (r == 2) { // tricolour: black saddle, tan face and legs, white chest and feet
    float saddle = smoothstep(uRegB.y - 0.02, uRegB.y + 0.08, p.y + fbm(sp * 4.0) * 0.08) * (1.0 - headArea(p));
    vec3 c = mix(uPig, uStripe, saddle);
    c = mix(c, WHITE, max(legs(p, 0.12), belly * 0.8));
    return c;
  }
  if (r == 3) { // dalmatian
    float c = cells(sp * vec3(16.0, 16.0, 13.0));
    return mix(uStripe, uBase, smoothstep(0.24, 0.29, c + vnoise(sp * 40.0) * 0.05));
  }
  if (r == 4 || r == 10) { // silver, golden (the material adds the sheen)
    return uBase * (0.85 + 0.25 * fbm(sp * 3.0));
  }
  if (r == 5) { // tiger
    float wob = fbm(sp * vec3(2.0, 4.0, 2.0)) * 5.0;
    float band = sin(p.z * 48.0 + p.y * 14.0 + wob);
    float st = smoothstep(0.55, 0.75, band) * smoothstep(-0.1, 0.25, p.y + vnoise(sp * 6.0) * 0.2);
    vec3 c = mix(uBase, WHITE, belly * 0.9);
    return mix(c, uStripe, st);
  }
  if (r == 6) { // panda: black legs, shoulder band, ears and eye patches on white
    vec3 c = uBase;
    float wz = p.z + (fbm(sp * 5.0) - 0.5) * 0.28;
    float band = smoothstep(uRegB.x - 0.4, uRegB.x - 0.28, wz) * (1.0 - smoothstep(uRegB.x - 0.12, uRegB.x + 0.02, wz)) * smoothstep(-0.04, 0.1, p.y);
    float eye = 1.0 - smoothstep(0.04, 0.055, length((vec3(abs(p.x), p.y, p.z) - vec3(0.04, uRegA.x + 0.04, uRegA.z - 0.17)) * vec3(1.0, 1.4, 0.8)));
    float ears = smoothstep(uRegA.x + 0.15, uRegA.x + 0.17, p.y) * headArea(p);
    float b = max(max(legs(p, 0.3), band), max(eye, ears));
    return mix(c, uStripe, b);
  }
  if (r == 7) { // zebra
    float wob = fbm(sp * vec3(2.0, 3.0, 2.0)) * 4.0;
    float band = sin(p.z * 40.0 + p.y * 10.0 + wob);
    float legBand = sin(p.y * 70.0 + wob);
    float s = mix(smoothstep(0.0, 0.25, band), smoothstep(0.0, 0.25, legBand), legs(p, 0.3));
    return mix(uBase, uStripe, s);
  }
  if (r == 8 || r == 9) { // leopard, snow leopard: rosettes
    float c = cells(sp * vec3(12.0, 12.0, 10.0));
    float ring = smoothstep(0.2, 0.24, c) * (1.0 - smoothstep(0.31, 0.35, c));
    float centre = 1.0 - smoothstep(0.18, 0.22, c);
    vec3 base = mix(uBase, WHITE, belly * 0.7);
    vec3 mid = mix(base, uStripe, 0.35);
    return mix(mix(base, mid, centre), uStripe, ring * 0.95);
  }
  if (r == 11) { // ghost
    return mix(uBase, vec3(0.8, 0.88, 1.0), fbm(sp * 2.0) * 0.4);
  }
  if (r == 12) { // galaxy: nebula and stars
    float n = fbm(sp * 2.2);
    vec3 c = mix(uBase, uStripe, smoothstep(0.45, 0.85, n));
    c = mix(c, vec3(0.2, 0.55, 1.0), smoothstep(0.62, 0.9, fbm(sp * 3.7 + 5.0)) * 0.7);
    float star = step(0.993, h31(floor(p * 140.0)));
    return c + vec3(star);
  }
  if (r == 13) { // tie-dye: rainbow spiral swirls
    vec3 q = sp * 2.2;
    float swirl = fbm(q) * 3.0 + length(p.yz - vec2(0.2, 0.0)) * 6.0 + fbm(q * 2.0 + 3.0);
    return hsv(fract(swirl * 0.45), 0.78, 1.0);
  }
  if (r == 14) { // mini horse: racehorse bay, black points and mane, white blaze and socks
    vec3 c = uBase * (0.85 + 0.25 * fbm(sp * 2.0));
    float mane = smoothstep(uRegB.y + 0.06, uRegB.y + 0.1, p.y) * step(0.0, uRegA.y - p.z + 0.4) * (1.0 - step(0.02, abs(p.x)));
    float tail = 1.0 - smoothstep(uRegB.z + 0.12, uRegB.z + 0.2, p.z);
    c = mix(c, uStripe, max(max(legs(p, 0.3), tail), mane));
    float blaze = headArea(p) * (1.0 - smoothstep(0.012, 0.02, abs(p.x))) * step(uRegA.x - 0.02, p.y);
    float socks = legs(p, 0.07);
    return mix(c, WHITE, max(blaze, socks));
  }
  if (r == 15) { // Nubis, the golden hound: burnished gold engraved like a pharaoh's collar, with
    // gold-and-lapis nemes stripes over the head and neck (think Tutankhamun's mask) and a moving sheen.
    float c = cells(sp * vec3(9.0, 9.0, 7.0));
    float engrave = 1.0 - smoothstep(0.0, 0.06, abs(c - 0.3));
    float sheen = 0.5 + 0.5 * sin(p.z * 14.0 - uTime * 2.2 + fbm(sp * 3.0) * 4.0);
    vec3 g = mix(uBase, uStripe, sheen * 0.45);
    g = mix(g, uPig, engrave * 0.8);
    float neck = smoothstep(uRegB.x - 0.02, uRegB.x + 0.06, p.z) * smoothstep(uRegB.y - 0.06, uRegB.y + 0.02, p.y);
    float nemes = max(neck, headArea(p)) * step(0.0, sin(p.y * 95.0));
    g = mix(g, vec3(0.1, 0.25, 0.68), nemes * 0.9);
    return g + vec3(step(0.99, h31(floor(p * 120.0 + floor(uTime * 3.0))))) * 0.7;
  }
  if (r == 16) { // Sphinx: polished onyx, faint banding, a single thread of gold
    float bands = sin(p.z * 30.0 + p.y * 12.0 + fbm(sp * 2.5) * 6.0);
    vec3 c = mix(uBase, uStripe, smoothstep(0.7, 1.0, bands) * 0.5);
    float vein = 1.0 - smoothstep(0.0, 0.012, abs(fbm(sp * 3.0) - 0.5));
    return mix(c, uPig, vein * 0.35);
  }
  if (r == 17) { // Ra: glowing white, sun-gold at the head, legs and tail
    float tips = max(max(legs(p, 0.28), headArea(p) * smoothstep(uRegA.x + 0.08, uRegA.x + 0.14, p.y)), 1.0 - smoothstep(uRegB.z - 0.05, uRegB.z + 0.12, p.z));
    float rim = smoothstep(0.45, 0.8, fbm(sp * 2.0 + uTime * 0.2));
    return mix(mix(uBase, uStripe, rim * 0.5), uPig, tips);
  }
  return uBase;
}
vec3 rareGlow(vec3 p) {
  int r = int(uRare + 0.5);
  if (r == 11) return vec3(0.35, 0.42, 0.55) * (0.6 + 0.4 * sin(uTime * 2.0));
  if (r == 12) return vec3(step(0.993, h31(floor(p * 140.0)))) * 1.5 + vec3(0.03, 0.02, 0.08);
  if (r == 13) return rareColor(p, p + uSeed) * 0.12;
  if (r == 15) return vec3(1.0, 0.72, 0.18) * (0.06 + 0.05 * sin(uTime * 1.6 + p.z * 14.0));
  if (r == 16) { float vein = 1.0 - smoothstep(0.0, 0.012, abs(fbm((p + uSeed) * 3.0) - 0.5)); return vec3(0.9, 0.65, 0.2) * vein * (0.45 + 0.25 * sin(uTime * 1.2)); }
  if (r == 17) return vec3(1.0, 0.8, 0.45) * (0.7 + 0.25 * sin(uTime * 2.0));
  return vec3(0.0);
}
vec3 coatColor(vec3 p) {
  vec3 sp = p + uSeed;
  if (uRare > 0.5) return rareColor(p, sp);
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

// One clock for animated coats (Ghost, Nubis, Sphinx, Ra). Presentation only.
const COAT_TIME = { value: 0 };
let coatClock = false;
function startCoatClock(): void {
  if (coatClock || typeof requestAnimationFrame === 'undefined') return;
  coatClock = true;
  const t0 = performance.now();
  const tick = () => {
    COAT_TIME.value = (performance.now() - t0) / 1000;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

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
    uRare: { value: rareCoat(look.rare?.id)?.shader ?? 0 },
    uTime: COAT_TIME,
  };
  startCoatClock();
  // Silver, Golden and Nubis shine; Sphinx is polished stone; everything else keeps the model's own finish.
  const rare = look.rare?.id;
  if (rare === 'silver' || rare === 'golden') {
    material.metalness = 0.8;
    material.roughness = 0.32;
  }
  if (rare === 'nubis') {
    material.metalness = 0.7;
    material.roughness = 0.22;
  }
  if (rare === 'sphinx') {
    material.metalness = 0.35;
    material.roughness = 0.14;
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vCoatPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCoatPos = position;');
    shader.fragmentShader = GLSL + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= coatColor(vCoatPos);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  if (uRare > 0.5) totalEmissiveRadiance += rareGlow(vCoatPos);');
  };
  material.customProgramCacheKey = () => 'goc-coat-v3';
  material.needsUpdate = true;
}
