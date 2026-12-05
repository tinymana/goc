// Dev-only coat sheet: /rig.html?coats=1&seed=N shows 16 random genomes, side-on, with their coat names
// (&rare=1: the rare coats; &offset=N starts N coats in).
import * as THREE from 'three';
import { createGreyhound, DEFAULT_MODEL, loadGreyhoundTemplate, poseGallop } from '../render/greyhoundModel';
import { applyRare, expressCoat, randomGenome, genotypeString, RARE_COATS } from '../sim/genetics';
import { Rng } from '../sim/rng';

export async function coatSheet(q: URLSearchParams) {
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setSize(innerWidth, innerHeight);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.appendChild(r.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3a4060');
  scene.add(new THREE.HemisphereLight('#ffffff', '#665544', 2.0));
  const dl = new THREE.DirectionalLight('#fff', 2.2); dl.position.set(2, 4, 6); scene.add(dl);
  await loadGreyhoundTemplate(q.get('model') ?? DEFAULT_MODEL, './');
  const rng = new Rng(Number(q.get('seed') ?? 1));
  const cam = new THREE.OrthographicCamera(-6.4, 6.4, 3.6, -3.6, 0.1, 50);
  cam.position.set(0, 0, 20);
  const labels: HTMLDivElement[] = [];
  for (let i = 0; i < 16; i++) {
    const g = randomGenome(rng);
    // ?rare=1: the rare coats instead of random genomes.
    const plain = expressCoat(g, rng.int(0, 1e9));
    const off = Number(q.get('offset') ?? 0);
    const look = q.get('rare') && RARE_COATS[i + off] ? applyRare(plain, RARE_COATS[i + off]) : plain;
    const rig = createGreyhound(null, { color: look.color, pattern: look.pattern }, look);
    const col = i % 4, row = Math.floor(i / 4);
    rig.root.position.set(-4.8 + col * 3.2, 2.2 - row * 1.8, 0);
    rig.root.rotation.y = -Math.PI / 2;
    poseGallop(rig, 0, q.get('run') ? 1 : 0);
    scene.add(rig.root);
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:${((col * 3.2 + 1.6) / 12.8) * 100}%;top:${((row * 1.8 + 1.62) / 7.2) * 100}%;transform:translateX(-50%);font:600 12px sans-serif;color:#fff;text-align:center;text-shadow:0 1px 2px #000;width:24%`;
    d.innerHTML = `${look.name}<br><span style="opacity:.6;font-size:10px">${genotypeString(g)}</span>`;
    document.body.appendChild(d);
    labels.push(d);
  }
  r.render(scene, cam);
  (window as unknown as { ready: boolean }).ready = true;
}
