// Three.js race view. Pure presentation: it is handed interpolated runner
// snapshots and never influences the simulation.

import { themeFor, type StadiumTheme } from './themes';
import * as THREE from 'three';
import type { TrackGeometry } from '../sim/track';
import { wrap } from '../sim/track';
import type { GameData, RaceSetup } from '../sim/types';
import { createGreyhound, loadGreyhoundTemplate, poseGallop, type GreyhoundRig } from './greyhoundModel';
import { buildStadium, type Stadium } from './stadium';

// The finish-line camera stands between the outer fence (W + 0.75) and the grandstand (its first
// row of crowd starts at W + 6), high enough to see over the fence. At W + 7 it sat inside the
// front row and a spectator could fill the whole shot (CD report, Dec 5 2026).
const FINISH_CAM_OUT = 3.2;
const FINISH_CAM_Y = 3;
import { headingYaw, toWorld, type WorldPoint } from './trackPath';

export const SNAP_STRIDE = 5; // floats per runner in a snapshot: s, d, v, stride, finished
export type CameraMode = 'broadcast' | 'side' | 'elevated' | 'player' | 'leader' | 'trackside';
export const CAMERA_LABELS: Record<CameraMode, string> = {
  broadcast: 'BROADCAST', side: 'SIDE-ON', elevated: 'ELEVATED', player: 'MY DOG', leader: 'LEADER', trackside: 'TRACKSIDE',
};

const STRIDE_LENGTH = 4.4; // metres per gallop cycle

interface DogView {
  rig: GreyhoundRig;
  shadow: THREE.Mesh;
  trap: number;
}

export interface RenderFrame {
  snap: Float32Array; // interpolated
  time: number; // race seconds (negative before the off)
  trapsOpen: number; // 0..1
  slowMo?: boolean;
  forceShot?: 'finish' | 'photo' | 'title' | null;
}

export class RaceRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private dogs: DogView[] = [];
  private stadium: Stadium | null = null;
  private track: TrackGeometry;
  private startS: number;
  private distance: number;
  private playerTrap: number | null;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private shot = '';
  private marker: THREE.Sprite | null = null;
  private tmp: WorldPoint = { x: 0, z: 0, dx: 1, dz: 0 };
  private lastTime = 0;
  private aspect = 16 / 9;
  mode: CameraMode = 'broadcast';
  onShotChange: ((label: string) => void) | null = null;

  private theme: StadiumTheme;
  constructor(canvas: HTMLCanvasElement, track: TrackGeometry, startS: number, distance: number, playerTrap: number | null, themeId?: string) {
    this.theme = themeFor(themeId);
    const T = this.theme;
    this.track = track;
    this.startS = startS;
    this.distance = distance;
    this.playerTrap = playerTrap;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = T.exposure;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
    this.scene.fog = new THREE.Fog(T.fog[0], T.fog[1], T.fog[2]);
    this.scene.add(new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2]));
    const sun = new THREE.DirectionalLight(T.sun[0], T.sun[1]);
    sun.position.set(T.sky.sunDir[0] * 250, 60, T.sky.sunDir[2] * 250);
    this.scene.add(sun);
    const flood = new THREE.DirectionalLight('#ffffff', T.flood);
    flood.position.set(30, 120, 80);
    this.scene.add(flood);
  }

  async load(setup: RaceSetup, data: GameData, baseUrl: string, modelId: string): Promise<void> {
    await loadGreyhoundTemplate(modelId, baseUrl);
    this.stadium = buildStadium(this.track, this.startS, data.jackets, this.theme);
    this.scene.add(this.stadium.group);
    const shadowTex = makeShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.55 });
    const shadowGeo = new THREE.PlaneGeometry(0.7, 1.5);
    shadowGeo.rotateX(-Math.PI / 2);
    for (const e of [...setup.entries].sort((a, b) => a.trap - b.trap)) {
      const jacket = data.jackets[e.trap - 1];
      const rig = createGreyhound(jacket, e.dog.coat, e.dog.look);
      this.scene.add(rig.root);
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = 1;
      this.scene.add(shadow);
      this.dogs.push({ rig, shadow, trap: e.trap });
    }
    if (this.playerTrap) {
      const j = data.jackets[this.playerTrap - 1];
      this.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeMarkerTexture(j.color, j.number, this.playerTrap), depthTest: false, transparent: true }));
      this.marker.scale.set(0.9, 0.9, 1);
      this.marker.renderOrder = 10;
      this.scene.add(this.marker);
    }
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.aspect = w / h;
    // Keep the pack framed in portrait: widen the vertical FOV on narrow screens.
    this.camera.fov = w / h < 1 ? 52 : 38;
    this.camera.updateProjectionMatrix();
  }

  render(frame: RenderFrame, dt: number): void {
    const { snap, time } = frame;
    const g = this.track;
    const p = this.tmp;
    this.stadium?.setTrapsOpen(frame.trapsOpen);
    let leaderS = -1, leaderIdx = 0, sumS = 0, n = 0, maxS = -1e9, minS = 1e9;
    for (let i = 0; i < this.dogs.length; i++) {
      const o = i * SNAP_STRIDE;
      const s = snap[o], d = snap[o + 1], v = snap[o + 2], stride = snap[o + 3];
      const dog = this.dogs[i];
      toWorld(g, this.startS + s, d, p);
      dog.rig.root.position.set(p.x, 0, p.z);
      dog.rig.root.rotation.y = headingYaw(p.dx, p.dz);
      const amp = Math.min(1, v / 7);
      poseGallop(dog.rig, stride / STRIDE_LENGTH + i * 0.17, amp, time + i);
      // Shadow sits under the body centre (half a body behind the nose).
      dog.shadow.position.set(p.x - p.dx * 0.55, 0.04, p.z - p.dz * 0.55);
      dog.shadow.rotation.y = dog.rig.root.rotation.y;
      if (s > leaderS && snap[o + 4] < 0.5) {
        leaderS = s;
        leaderIdx = i;
      }
      if (snap[o + 4] < 0.5) {
        sumS += s;
        n++;
        maxS = Math.max(maxS, s);
        minS = Math.min(minS, s);
      }
    }
    if (n === 0) {
      // Everyone finished: follow the winner pulling up.
      for (let i = 0; i < this.dogs.length; i++) {
        const s = snap[i * SNAP_STRIDE];
        if (s > leaderS) {
          leaderS = s;
          leaderIdx = i;
        }
      }
      sumS = leaderS;
      n = 1;
      maxS = minS = leaderS;
    }
    const packS = sumS / n;
    this.stadium?.setTrapsVisible(minS < 150 || frame.forceShot === 'title');

    // Lure stays a few lengths ahead of the leader on the inside rail.
    if (this.stadium) {
      const lureS = Math.max(leaderS + 9, time < 0 ? -15 + (time + 6) * 4 : 10);
      toWorld(g, this.startS + lureS, -0.8, p);
      this.stadium.lure.position.set(p.x, 0.32, p.z);
      this.stadium.lure.rotation.y = headingYaw(p.dx, p.dz) + Math.PI / 2;
    }
    if (this.marker && this.playerTrap) {
      const pi = this.dogs.findIndex((d) => d.trap === this.playerTrap);
      const pos = this.dogs[pi].rig.root.position;
      const yaw = this.dogs[pi].rig.root.rotation.y;
      this.marker.position.set(pos.x - Math.sin(yaw) * 0.5, 1.45 + Math.sin(time * 6) * 0.05, pos.z - Math.cos(yaw) * 0.5);
    }

    this.updateCamera(frame, dt, leaderIdx, packS, maxS, minS);
    this.renderer.render(this.scene, this.camera);
    this.lastTime = time;
  }

  private dogPos(i: number): THREE.Vector3 {
    return this.dogs[i].rig.root.position;
  }

  private setShot(label: string, _time: number) {
    if (label !== this.shot) {
      this.shot = label;
      this.onShotChange?.(label);
    }
  }

  private updateCamera(frame: RenderFrame, dt: number, leaderIdx: number, packS: number, maxS: number, minS: number): void {
    const g = this.track;
    const p = this.tmp;
    const time = frame.time;
    const want = new THREE.Vector3();
    const look = new THREE.Vector3();
    let snapCut = false;
    let damp = 4;
    const remaining = this.distance - maxS;
    const packTrackS = wrap(g, this.startS + packS);
    const spread = Math.max(4, maxS - minS);
    const playerIdx = this.playerTrap ? this.dogs.findIndex((d) => d.trap === this.playerTrap) : -1;

    let mode = this.mode;
    if (frame.forceShot === 'title') mode = 'broadcast';
    if (mode === 'player' && playerIdx < 0) mode = 'leader';

    const sideOn = (s: number, spreadM: number) => {
      // Broadcast gantry along the front of the grandstand: rises with the seating as the pack spreads out.
      toWorld(g, this.startS + s, 3, p);
      const ox = -p.dz, oz = p.dx; // outward normal for counter-clockwise running
      const back = Math.min(10, Math.max(0, spreadM - 8) * 0.5);
      const d = g.width + 4.5 + back;
      want.set(p.x + ox * (d - 3) + p.dx * 1.5, 5 + back * 0.56, p.z + oz * (d - 3) + p.dz * 1.5);
      look.set(p.x + p.dx * 1.5, 0.4, p.z + p.dz * 1.5);
    };

    if (frame.forceShot === 'title') {
      // Attract mode: low, head-on, dogs charging at the camera.
      const s = maxS + 9 + Math.sin(time * 0.3) * 1.5;
      toWorld(g, this.startS + s, 4.2, p);
      want.set(p.x, 0.75, p.z);
      toWorld(g, this.startS + packS - 4, 3, p);
      look.set(p.x, 0.75, p.z);
      damp = 6;
      this.setShot('TITLE', time);
    } else if (frame.forceShot === 'photo' || frame.forceShot === 'finish') {
      toWorld(g, g.finishS, g.width + FINISH_CAM_OUT, p);
      want.set(p.x + 0.2, FINISH_CAM_Y, p.z);
      toWorld(g, g.finishS, 2.5, p);
      look.set(p.x, 0.55, p.z);
      snapCut = true;
      this.setShot(frame.forceShot === 'photo' ? 'PHOTO FINISH' : 'FINISH LINE', time);
    } else if (mode === 'broadcast') {
      if (time < 0.6) {
        // Starting trap camera: in front of the boxes, slightly to the outside.
        toWorld(g, this.startS + 7, 7.5, p);
        want.set(p.x, 1.6, p.z);
        toWorld(g, this.startS - 0.5, 3.2, p);
        look.set(p.x, 0.6, p.z);
        snapCut = this.shot !== 'TRAPS';
        this.setShot('TRAPS', time);
      } else if (time < 3.2 && maxS < this.distance - 300) {
        // Low trackside as they break: the pack charges at the lens.
        toWorld(g, this.startS + Math.max(14, packS + 12), g.width - 0.3, p);
        want.set(p.x, 1.1, p.z);
        toWorld(g, this.startS + packS - 1, 3, p);
        look.set(p.x, 0.5, p.z);
        damp = 3;
        snapCut = this.shot !== 'BREAK' && this.shot !== '';
        if (this.shot === 'TRAPS') snapCut = true;
        this.setShot('BREAK', time);
      } else if (remaining < 4 && remaining > -3) {
        toWorld(g, g.finishS, g.width + FINISH_CAM_OUT, p);
        want.set(p.x + 0.2, FINISH_CAM_Y, p.z);
        toWorld(g, g.finishS, 2.5, p);
        look.set(p.x, 0.55, p.z);
        snapCut = this.shot !== 'FINISH';
        this.setShot('FINISH', time);
      } else if (remaining < 60 && remaining >= 4) {
        // Home stretch: low tracking camera running just ahead of the leaders.
        const lead = maxS;
        toWorld(g, this.startS + Math.min(lead + 7, this.distance + 2), g.width + 1.6, p);
        want.set(p.x, 2.3, p.z);
        toWorld(g, this.startS + lead - 3.5 - spread * 0.25, 2.2, p);
        look.set(p.x, 0.5, p.z);
        snapCut = this.shot !== 'HOME';
        damp = 5;
        this.setShot('HOME', time);
      } else if (remaining < -3) {
        const lp = this.dogPos(leaderIdx);
        want.set(lp.x, 3.5, lp.z + 9);
        look.copy(lp).setY(0.6);
        this.setShot('PULL UP', time);
      } else {
        const seg = packTrackS < g.straight ? 'home' : packTrackS < g.straight + g.bendLength ? 'bend' : packTrackS < 2 * g.straight + g.bendLength ? 'back' : 'bend';
        if (seg === 'bend') {
          // Elevated tracking camera from the infield.
          toWorld(g, this.startS + packS - 4, -9 - spread * 0.25, p);
          want.set(p.x, 7 + spread * 0.25, p.z);
          toWorld(g, this.startS + packS, 3, p);
          look.set(p.x, 0.5, p.z);
          this.setShot('ELEVATED', time);
        } else {
          sideOn(packS, spread);
          if (seg === 'back') {
            // Across the infield, as a broadcast camera on the far side would see it.
            toWorld(g, this.startS + packS, -8 - spread * 0.3, p);
            want.set(p.x, 3.5 + spread * 0.15, p.z);
            toWorld(g, this.startS + packS, 3, p);
            look.set(p.x, 0.6, p.z);
          }
          this.setShot(seg === 'home' ? 'SIDE-ON' : 'BACK STRAIGHT', time);
        }
        damp = 2.6;
      }
    } else if (mode === 'side') {
      sideOn(packS, spread);
      this.setShot('SIDE-ON', time);
    } else if (mode === 'elevated') {
      toWorld(g, this.startS + packS - 18, g.width + 14, p);
      want.set(p.x, 16, p.z);
      toWorld(g, this.startS + packS + 4, 3, p);
      look.set(p.x, 0.4, p.z);
      this.setShot('ELEVATED', time);
    } else if (mode === 'trackside') {
      toWorld(g, this.startS + packS + 12, g.width + 0.1, p);
      want.set(p.x, 0.9, p.z);
      toWorld(g, this.startS + packS, 3, p);
      look.set(p.x, 0.5, p.z);
      this.setShot('TRACKSIDE', time);
    } else {
      // Chase camera on the player's dog (or the leader).
      const idx = mode === 'player' ? playerIdx : leaderIdx;
      const dp = this.dogPos(idx);
      const yaw = this.dogs[idx].rig.root.rotation.y;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      want.set(dp.x - fx * 5 - fz * 1.5, 2.2, dp.z - fz * 5 + fx * 1.5);
      look.set(dp.x + fx * 3, 0.5, dp.z + fz * 3);
      damp = 5;
      this.setShot(mode === 'player' ? 'MY DOG' : 'LEADER', time);
    }

    if (this.aspect < 1 && frame.forceShot !== 'title') {
      // Portrait screens: pull every shot back so the pack stays in frame.
      const pull = Math.min(1.9, 0.75 / this.aspect);
      want.sub(look).multiplyScalar(pull).add(look);
    }
    if (!this.camInit || snapCut || Math.abs(time - this.lastTime) > 1) {
      this.camPos.copy(want);
      this.camLook.copy(look);
      this.camInit = true;
    } else {
      const k = 1 - Math.exp(-damp * dt);
      this.camPos.lerp(want, k);
      this.camLook.lerp(look, Math.min(1, k * 1.6));
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  dispose(): void {
    this.renderer.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 64, 4, 32, 64, 60);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.save();
  g.scale(1, 2);
  g.beginPath();
  g.arc(32, 32, 30, 0, Math.PI * 2);
  g.restore();
  g.fillRect(0, 0, 64, 128);
  return new THREE.CanvasTexture(c);
}

function makeMarkerTexture(color: string, numColor: string, trap: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffcc22';
  g.beginPath();
  g.moveTo(64, 124); g.lineTo(40, 92); g.lineTo(88, 92);
  g.fill();
  g.beginPath();
  g.arc(64, 54, 44, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(64, 54, 36, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = numColor;
  g.font = 'italic 900 52px "Arial Black", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(trap), 64, 57);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
