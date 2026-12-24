/**
 * Dev only (#152): the Warden on a bare floor. `__lab.sheet(move, times, view)`
 * draws one moment per cell; scripts/boss-sheet.ts takes the picture.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { WardenBody } from '../visuals/boss/WardenBody';
import { MOVES, type MoveName } from '../visuals/boss/moves';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3a2a2c);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight(0xffd9b8, 3.6);
sun.position.set(-12, 22, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 18, bottom: -10, far: 60 });
scene.add(sun, new THREE.HemisphereLight(0xb89aa8, 0x5a3020, 0.9));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x57494a, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor, new THREE.GridHelper(40, 20, 0x8a6a5a, 0x6a5550));
const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 4, 12), new THREE.MeshStandardMaterial({ color: 0xd8c8b8 }));
man.position.set(4.6, 0.88, 3.2);
man.castShadow = true;
scene.add(man);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const url = new URLSearchParams(location.search).get('model') ?? '/assets/models/boss/warden.glb';
const gltf = await loader.loadAsync(url);

type View = { eye: [number, number, number]; look: [number, number, number] };
const VIEWS: Record<string, View> = {
  front: { eye: [5.5, 4.2, 19], look: [0, 5, 0] },
  side: { eye: [20, 5, 3], look: [0, 5, 1.5] },
  back: { eye: [-7, 7, -18], look: [0, 5, 0] },
  bust: { eye: [2.6, 6.9, 8.5], look: [0, 6.3, 0] },
  low: { eye: [3, 1.2, 14], look: [0, 6, 0] },
  high: { eye: [9, 13, 17], look: [0, 4, 1] },
};

/** `move`: a move, `idle`, `walk` or `charge`; each cell runs from the start to its time. */
function sheet(move: string, times: number[], view = 'front', cols = 4): string {
  const rows = Math.ceil(times.length / cols);
  const [w, h] = [Math.floor(innerWidth / cols), Math.floor(innerHeight / rows)];
  const body = new WardenBody(scene, gltf);
  const speed = move === 'walk' ? 2.2 : move === 'charge' ? 7.5 : 0;
  const run = (to: number, from: number): void => {
    for (let t = from; t < to - 1e-6; t += 1 / 60) {
      body.root.position.z += speed / 60;
      body.update(1 / 60, t, { moving: speed > 0, speed, state: 'idle' });
    }
  };
  if (move in MOVES) {
    if (move === 'rise') body.present('rise', 0);
    else {
      run(1, 0);
      body.act(move as MoveName);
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
    sun.position.set(-12, 22, 14 + z);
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
(window as unknown as { __lab: unknown }).__lab = { sheet };
