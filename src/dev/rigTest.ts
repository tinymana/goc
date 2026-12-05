// Dev-only pose sheet for the greyhound rig (open /rig.html under `npm run dev`).
import * as THREE from 'three';
import gameData from '../data';
import { createGreyhound, DEFAULT_MODEL, loadGreyhoundTemplate, poseGallop } from '../render/greyhoundModel';
const q = new URLSearchParams(location.search);
if (q.get('coats')) {
  const { coatSheet } = await import('./coatSheet');
  await coatSheet(q);
  throw new Error('coat sheet done'); // stop the pose sheet below
}
const r = new THREE.WebGLRenderer({ antialias: true });
r.setSize(innerWidth, innerHeight);
r.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#556');
scene.add(new THREE.HemisphereLight('#fff', '#553', 2.2));
const dl = new THREE.DirectionalLight('#fff', 2.5); dl.position.set(3, 5, 4); scene.add(dl);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ color: '#b08050' }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 100);
await loadGreyhoundTemplate(q.get('model') ?? DEFAULT_MODEL, './');
const phases = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
const coats = ['brindle', 'black', 'fawn', 'blue', 'white', 'red', 'black', 'brindle'] as const;
const rigs = phases.map((ph, i) => {
  const rig = createGreyhound(gameData.jackets[i], { color: coats[i], pattern: i === 4 ? 'parti' : 'solid' });
  rig.root.position.set((i % 4) * 1.6 - 2.4, 0, 0);
  rig.root.position.z = i < 4 ? 0 : -1.6;
  rig.root.rotation.y = -Math.PI / 2; // nose toward -x so we see the left side from +z
  scene.add(rig.root);
  poseGallop(rig, ph, Number(q.get('amp') ?? 1));
  return rig;
});
const view = q.get('view') ?? 'side';
if (view === 'side') { cam.position.set(0, 0.45, 5.2); cam.lookAt(0, 0.35, 0); }
else { cam.position.set(4, 3, 5); cam.lookAt(0, 0.3, -0.8); }
let t = 0;
function frame() {
  if (q.get('anim')) { t += 1 / 60; rigs.forEach((rig, i) => poseGallop(rig, t * 3.5 + phases[i], 1)); }
  r.render(scene, cam);
  (window as any).ready = true;
  requestAnimationFrame(frame);
}
frame();
