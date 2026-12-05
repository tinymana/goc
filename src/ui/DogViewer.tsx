import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createGreyhound, DEFAULT_MODEL, loadGreyhoundTemplate, poseGallop, type GreyhoundRig } from '../render/greyhoundModel';
import { RARE_TIERS, rareCoat, type CoatLook } from '../sim/genetics';

interface Props {
  looks: CoatLook[];
  /** Highlight one dog (index) in a row. */
  focus?: number;
  height?: number | string;
  className?: string;
}

/** Small 3D stage: one dog on a turntable, or a row of pups. */
export function DogViewer({ looks, focus, height = 260, className }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const key = looks.map((l) => `${l.name}-${l.seed}`).join('|');
  const focusRef = useRef(focus);
  focusRef.current = focus;

  useEffect(() => {
    const host = wrap.current!;
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#cfe0ff', '#5a4630', 1.7));
    const key1 = new THREE.DirectionalLight('#fff2dd', 2.2);
    key1.position.set(3, 5, 4);
    scene.add(key1);
    const rim = new THREE.DirectionalLight('#7fb6ff', 1.2);
    rim.position.set(-4, 3, -4);
    scene.add(rim);
    const n = looks.length;
    const spacing = 1.25;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(Math.max(1.1, n * spacing * 0.62), 48), new THREE.MeshBasicMaterial({ color: '#0b1440', transparent: true, opacity: 0.55 }));
    disc.rotation.x = -Math.PI / 2;
    scene.add(disc);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    let raf = 0;
    let alive = true;
    const rigs: GreyhoundRig[] = [];
    const resize = () => {
      const r = host.getBoundingClientRect();
      renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
      camera.aspect = r.width / Math.max(1, r.height);
      const span = n === 1 ? 1.6 : n * spacing + 0.6;
      const dist = Math.max(2.6, (span / 2) / Math.tan(((camera.fov * camera.aspect) / 2) * (Math.PI / 180)) * 1.05);
      camera.position.set(0, n === 1 ? 0.85 : 1.3, dist);
      camera.lookAt(0, 0.38, 0);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    loadGreyhoundTemplate(new URLSearchParams(location.search).get('model') ?? DEFAULT_MODEL, import.meta.env.BASE_URL).then(() => {
      if (!alive) return;
      looks.forEach((look, i) => {
        const rig = createGreyhound(null, { color: look.color, pattern: look.pattern }, look);
        rig.root.position.set((i - (n - 1) / 2) * spacing, 0, 0.45);
        rig.root.rotation.y = n === 1 ? -Math.PI / 2 : -Math.PI / 2 + 0.35;
        scene.add(rig.root);
        rigs.push(rig);
      });
      resize();
      const t0 = performance.now();
      const loop = (now: number) => {
        if (!alive) return;
        const t = (now - t0) / 1000;
        rigs.forEach((rig, i) => {
          poseGallop(rig, 0, 0, t + i * 1.3);
          if (n === 1) rig.root.rotation.y = -Math.PI / 2 + Math.sin(t * 0.45) * 0.9;
          else {
            const f = focusRef.current === i;
            rig.root.position.y += ((f ? 0.06 : 0) - rig.root.position.y) * 0.15;
          }
        });
        renderer.render(scene, camera);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={wrap} className={`dog-viewer ${className ?? ''}`} style={{ height }} />;
}

/** Flat CSS swatch of a coat, for lists. */
/** A rarity badge for rare coats. */
export function RareBadge({ look }: { look: CoatLook }) {
  if (!look.rare) return null;
  return <span className={`rare-badge tier-${look.rare.tier}`}>✦ {RARE_TIERS[look.rare.tier].label.toUpperCase()}</span>;
}

export function CoatSwatch({ look, size = 28 }: { look: CoatLook; size?: number }) {
  const rare = look.rare ? rareCoat(look.rare.id) : null;
  if (rare) {
    return <span className={`coat-swatch rare tier-${rare.tier}`} title={`${look.name} (${RARE_TIERS[rare.tier].label})`} style={{ width: size, height: size, background: rare.swatch }} />;
  }
  const layers: string[] = [];
  if (look.white >= 0.18) layers.push(`radial-gradient(circle at 30% 70%, #f2f0ea ${Math.round(look.white * 55)}%, transparent ${Math.round(look.white * 55) + 4}%)`);
  if (look.stripe) layers.push(`repeating-linear-gradient(100deg, ${look.stripe} 0 ${Math.max(1, Math.round(look.brindle * 4))}px, transparent ${Math.max(1, Math.round(look.brindle * 4))}px 6px)`);
  if (look.mask) layers.push(`radial-gradient(circle at 92% 30%, ${look.pigment} 18%, transparent 20%)`);
  return (
    <span
      className="coat-swatch"
      title={look.name}
      style={{ width: size, height: size, background: [...layers, look.base].join(', ') }}
    />
  );
}
