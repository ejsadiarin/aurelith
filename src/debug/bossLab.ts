/**
 * Dev only (#152): the Warden on a bare floor. `__lab.sheet(move, times, view)`
 * draws one moment per cell; scripts/boss-sheet.ts takes the picture.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { WardenBody } from '../visuals/boss/WardenBody';
import { BladeBody } from '../visuals/boss/BladeBody';
import { BLADE_MOVES } from '../visuals/boss/bladeMoves';
import type { BossBody } from '../visuals/boss/BossBody';
import { MOVES as WARDEN_MOVES } from '../visuals/boss/moves';
import { trackAt, type Move } from '../visuals/boss/pose';

/** `?boss=blade`: the Faceless Blade by moonlight; the Warden without. */
const BLADE = new URLSearchParams(location.search).get('boss') === 'blade';
const MOVES: Record<string, Move> = BLADE ? BLADE_MOVES : WARDEN_MOVES;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(BLADE ? 0x33505a : 0x3a2a2c);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight(BLADE ? 0xd8ecff : 0xffd9b8, 3.6);
sun.position.set(-12, 22, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 18, bottom: -10, far: 60 });
scene.add(sun, new THREE.HemisphereLight(0xb89aa8, 0x5a3020, 0.9));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x57494a, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor, BLADE ? new THREE.GridHelper(40, 40, 0x6a8088, 0x55686f) : new THREE.GridHelper(40, 20, 0x8a6a5a, 0x6a5550));
if (BLADE) Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 4, 12), new THREE.MeshStandardMaterial({ color: 0xd8c8b8 }));
man.position.set(4.6, 0.88, 3.2);
man.castShadow = true;
if (BLADE) man.position.set(1.7, 0.88, -0.6);
scene.add(man);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const url = new URLSearchParams(location.search).get('model') ?? `/assets/models/boss/${BLADE ? 'blade' : 'warden'}.glb`;
const gltf = await loader.loadAsync(url);
const images = new THREE.TextureLoader();
const [color, normal, orm] = BLADE ? await Promise.all(['color', 'normal', 'orm'].map((n) => images.loadAsync(`/assets/models/boss/blade-${n}.webp`))) : [];

type View = { eye: [number, number, number]; look: [number, number, number] };
const VIEWS: Record<string, View> = {
  front: { eye: [5.5, 4.2, 19], look: [0, 5, 0] },
  side: { eye: [20, 5, 3], look: [0, 5, 1.5] },
  back: { eye: [-7, 7, -18], look: [0, 5, 0] },
  bust: { eye: [2.6, 6.9, 8.5], look: [0, 6.3, 0] },
  low: { eye: [3, 1.2, 14], look: [0, 6, 0] },
  high: { eye: [9, 13, 17], look: [0, 4, 1] },
};

if (BLADE) Object.assign(VIEWS, {
  front: { eye: [0.9, 1.5, 4.9], look: [0, 1.0, 0] },
  side: { eye: [4.9, 1.4, 0.6], look: [0, 1.0, 0.2] },
  right: { eye: [-4.9, 1.4, 0.6], look: [0, 1.0, 0.2] },
  back: { eye: [-1.6, 1.9, -4.6], look: [0, 1.0, 0] },
  bust: { eye: [0.35, 1.5, 1.9], look: [0, 1.45, 0] },
  low: { eye: [0.7, 0.35, 3.6], look: [0, 1.1, 0] },
  high: { eye: [2.2, 3.4, 4.2], look: [0, 0.9, 0.2] },
  feet: { eye: [1.2, 0.8, 2.2], look: [0, 0.45, 0] },
  hands: { eye: [-0.9, 1.2, 1.4], look: [-0.2, 0.95, 0.1] },
} satisfies Record<string, View>);

/** `move`: a move, `idle`, `walk` or `charge`; each cell runs from the start to its time. */
function sheet(move: string, times: number[], view = 'front', cols = 4): string {
  const rows = Math.ceil(times.length / cols);
  const [w, h] = [Math.floor(innerWidth / cols), Math.floor(innerHeight / rows)];
  const body: BossBody<string> = BLADE ? (new BladeBody(scene, gltf, { color, normal, orm }) as unknown as BossBody<string>) : (new WardenBody(scene, gltf) as unknown as BossBody<string>);
  let gone = 0;
  const speed = move === 'walk' ? (BLADE ? 1.3 : 2.2) : move === 'charge' ? 7.5 : 0;
  const run = (to: number, from: number): void => {
    for (let t = from; t < to - 1e-6; t += 1 / 60) {
      body.root.position.z += speed / 60;
      if (body.acting) {
        const now = trackAt(MOVES[body.acting].travel, t + 1 / 60);
        body.root.position.z += now - gone;
        gone = now;
      }
      body.update(1 / 60, t, { moving: speed > 0, speed, state: 'idle' });
    }
  };
  if (move in MOVES) {
    if (move === 'rise') body.present('rise', 0);
    else {
      run(1, 0);
      body.act(move);
    }
  }
  renderer.setScissorTest(true);
  const { eye, look } = VIEWS[view];
  let at = 0;
  times.forEach((t, i) => {
    if (move === 'rise') {
      for (let s = at; s < t - 1e-6; s += 1 / 60) {
        body.present('rise', s);
        body.update(1 / 60, s, { moving: false, speed: 0 });
      }
    } else run(t, at);
    at = t;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const z = body.root.position.z;
    camera.position.set(eye[0], eye[1], eye[2] + z);
    camera.lookAt(look[0], look[1], look[2] + z);
    sun.position.set(-12, 22, (BLADE ? 9 : 14) + z);
    sun.target.position.set(0, 0, z);
    sun.target.updateMatrixWorld();
    const x = (i % cols) * w;
    const y = innerHeight - (Math.floor(i / cols) + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, camera);
  });
  body.dispose();
  return `${move} ${times.length}`;
}

/** A run of moves for a film: [second, move | 'stand' | 'circle' | 'come' | 'run' | 'turn'], then one frame at a time. */
type Beat = [number, string];
type Shot = { from: number; eye: [number, number, number]; look: [number, number, number]; fov?: number; drift?: [number, number, number] };
let film: { body: BossBody<string>; beats: Beat[]; shots: Shot[]; t: number; i: number; gone: number; go: string; yaw: number; focus: THREE.Vector3 } | null = null;

function night(): void {
  scene.background = new THREE.Color(0x12262f);
  scene.fog = new THREE.FogExp2(0x1d3b46, 0.045);
  scene.environmentIntensity = 0.28;
  sun.color.set(0xcfe6f2);
  sun.intensity = 3.2;
  floor.material.color.set(0x16242a);
  floor.material.roughness = 0.22;
  floor.material.metalness = 0.35;
  man.visible = false;
  for (const o of scene.children) if (o instanceof THREE.GridHelper) o.visible = false;
  const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshBasicMaterial({ color: 0xdcebe6, fog: false }));
  moon.position.set(-9, 13, -60);
  scene.add(moon);
  const back = new THREE.DirectionalLight(0xbfe0ee, 3.4);
  back.position.set(-6, 9, -20);
  scene.add(back);
}

function roll(beats: Beat[], shots: Shot[]): void {
  if (!film) night();
  else film.body.dispose();
  film = { body: new BladeBody(scene, gltf, { color, normal, orm }) as unknown as BossBody<string>, beats, shots, t: 0, i: 0, gone: 0, go: 'stand', yaw: 0, focus: new THREE.Vector3() };
  // The cloth comes to rest before anybody looks.
  const first = beats[0]?.[0] === 0 && beats[0][1] in MOVES ? beats[0][1] : null;
  if (first) film.body.present(first, 0);
  for (let k = 0; k < 300; k++) film.body.update(1 / 60, k / 60 - 5, { moving: false, speed: 0 });
}

function frame(dt = 1 / 30): void {
  if (!film) return;
  const f = film;
  const { body } = f;
  const n = 2;
  for (let k = 0; k < n; k++) {
    const h = dt / n;
    while (f.i < f.beats.length && f.t >= f.beats[f.i][0]) {
      const name = f.beats[f.i++][1];
      if (name in MOVES) {
        body.act(name);
        f.gone = 0;
        f.go = 'stand';
      } else f.go = name;
    }
    const r = body.root;
    let speed = 0;
    if (body.acting) {
      const track = MOVES[body.acting].travel;
      const now = trackAt(track, (body as unknown as { moveTime: number }).moveTime + h);
      r.position.x += Math.sin(r.rotation.y) * (now - f.gone);
      r.position.z += Math.cos(r.rotation.y) * (now - f.gone);
      f.gone = now;
    } else if (f.go === 'circle' || f.go === 'come' || f.go === 'run') {
      speed = f.go === 'run' ? 7.5 : f.go === 'come' ? 1.5 : 1.25;
      const a = r.rotation.y + (f.go === 'circle' ? Math.PI / 2 : 0);
      if (f.go === 'circle') r.rotation.y -= 0.28 * h;
      r.position.x += Math.sin(a) * speed * h;
      r.position.z += Math.cos(a) * speed * h;
    } else if (f.go === 'turn') r.rotation.y += 2.4 * h;
    body.update(h, f.t, { moving: speed > 0, speed, state: 'idle' });
    f.t += h;
  }
  let s = f.shots[0];
  for (const q of f.shots) if (f.t >= q.from) s = q;
  const cut = f.t - s.from < dt * 1.5;
  f.focus.lerp(body.root.position, cut ? 1 : 1 - Math.exp(-9 * dt));
  const u = f.t - s.from;
  const [dx, dy, dz] = s.drift ?? [0, 0, 0];
  camera.fov = s.fov ?? 34;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  camera.position.set(s.eye[0] + dx * u, s.eye[1] + dy * u, s.eye[2] + dz * u).add(f.focus);
  camera.lookAt(s.look[0] + f.focus.x, s.look[1], s.look[2] + f.focus.z);
  sun.position.set(5, 9, 7).add(f.focus);
  sun.target.position.copy(f.focus);
  sun.target.updateMatrixWorld();
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
  renderer.render(scene, camera);
}
(window as unknown as { __lab: unknown }).__lab = { sheet, roll, frame };
