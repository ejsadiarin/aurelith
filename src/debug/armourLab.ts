/**
 * Armour lab (#295, dev only; not in the production build): one suit as the reference sheets show theirs, front, three quarters, side
 * and back at the sheet's own scale, with the game's renderer, tone mapping and material. Driven by scripts/armour-sheet.ts.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { armourMaterial, armourTexture } from '../visuals/armour/armourLook';

/** Metres to a pixel of the sheet (`PX` in forge.py), and where its figures stand. */
const PX = 0.00233;
const GROUND = 830;

/** A part of the picture: which way the suit is turned, and the window of the sheet (pixels) that fills `box` of the canvas. */
export interface Pane {
  turn: number;
  /** The column of the sheet the suit's axis stands in. */
  axis: number;
  from: [x: number, y: number, w: number, h: number];
  box: [x: number, y: number, w: number, h: number];
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// The game's: NEUTRAL in PostFx.
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
const params = new URLSearchParams(location.search);
const stem = params.get('suit') ?? '/assets/models/armour/grey';
const kind = params.get('pictures') ?? 'webp';
const images = new THREE.TextureLoader();
const [gltf, color, normal, orm] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${stem}.glb`), ...['color', 'normal', 'orm'].map((n) => images.loadAsync(`${stem}-${n}.${kind}`))] as const);
const material = armourMaterial({ color: armourTexture(color, true), normal: armourTexture(normal, false), orm: armourTexture(orm, false) });
const suit = new THREE.Group();
let triangles = 0;
gltf.scene.traverse((o) => {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh) return;
  // `?facing`: red where one looks at the inside of a plate.
  mesh.material = params.has('facing') ? new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 n; void main() { n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 n; void main() { gl_FragColor = vec4(gl_FrontFacing ? vec3(0.35 + 0.6 * abs(normalize(n).z)) : vec3(1.0, 0.0, 0.0), 1.0); }' }) : material;
  triangles += (mesh.geometry.index?.count ?? 0) / 3;
});
suit.add(gltf.scene);
scene.add(suit);

const backdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: { foot: { value: 0 }, plain: { value: params.has('plain') ? 1 : 0 } },
    vertexShader: 'varying vec2 at; void main() { at = (inverse(projectionMatrix) * vec4(position.xy, 0.0, 1.0)).xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: `varying vec2 at; uniform float foot; uniform float plain;
      void main() {
        vec3 c = mix(vec3(0.66, 0.67, 0.752), vec3(0.69, 0.7, 0.78), smoothstep(-0.9, 1.0, at.y - foot));
        float shade = exp(-pow(at.x / 0.34, 2.0)) * exp(-pow((at.y - foot - 0.01) / 0.035, 2.0));
        gl_FragColor = vec4(plain > 0.5 ? vec3(1.0, 0.0, 1.0) : c * (1.0 - 0.5 * shade), 1.0);
      }`,
  }),
);
backdrop.renderOrder = -1;
backdrop.frustumCulled = false;
scene.add(backdrop);

function draw(panes: Pane[], w: number, h: number): number {
  renderer.setSize(w, h);
  renderer.setScissorTest(true);
  for (const { turn, axis, from: [fx, fy, fw, fh], box: [bx, by, bw, bh] } of panes) {
    suit.rotation.y = turn;
    Object.assign(camera, { left: (fx - axis) * PX, right: (fx + fw - axis) * PX, top: (GROUND - fy) * PX, bottom: (GROUND - fy - fh) * PX });
    camera.position.set(0, 0, 5);
    camera.updateProjectionMatrix();
    (backdrop.material as THREE.ShaderMaterial).uniforms.foot.value = 0;
    renderer.setViewport(bx, h - by - bh, bw, bh);
    renderer.setScissor(bx, h - by - bh, bw, bh);
    renderer.render(scene, camera);
  }
  return triangles;
}

const lab = { ready: true, draw };
(window as unknown as { __armour: typeof lab }).__armour = lab;
