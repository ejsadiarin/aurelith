/**
 *
 * Regenerate the gitignored spike files first (CC0, see docs/ASSET_SOURCES.md):
 *   npm run assets:fetch -- quaternius-outfits-fantasy (and quaternius-base-characters, quaternius-ual),
 *   unzip each into .cache/assets-src/<id>/extracted/, then optimize Female_Ranger.gltf,
 *   Hair_Long.gltf and UAL1_Standard.glb into public/assets/spike/ (q-female-ranger.glb,
 *   q-hair-long.glb, ual.glb) with scripts/assets/optimize.ts.
 * #10 spike (dev only, not in the production build): the current procedural
 * hero, the KayKit Adventurers Mage and a Quaternius base + outfit + hair on
 * the UAL rig, side by side under the game's light, playing matched clips.
 *   /spike-hero.html?pose=run|idle|cast
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Mage } from '../visuals/Mage';

const pose = new URLSearchParams(location.search).get('pose') ?? 'run';
const clipFor: Record<string, { kaykit: string; ual: string; mageSpeed: number; cast: 'bolt' | null }> = {
  run: { kaykit: 'Running_A', ual: 'Jog_Fwd_Loop', mageSpeed: 5.2, cast: null },
  idle: { kaykit: 'Idle', ual: 'Idle_Loop', mageSpeed: 0, cast: null },
  cast: { kaykit: 'Spellcast_Shoot', ual: 'Spell_Simple_Shoot', mageSpeed: 0, cast: 'bolt' },
};
const spec = clipFor[pose] ?? clipFor.run;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc6d6);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 1.45, 9.2);
camera.lookAt(0, 0.95, 0);
scene.add(new THREE.HemisphereLight(0xffd7a6, 0x245c63, 1.05));
const sun = new THREE.DirectionalLight(0xffd8a8, 3);
sun.position.set(-4, 7, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -6;
sun.shadow.camera.right = 6;
sun.shadow.camera.top = 6;
sun.shadow.camera.bottom = -2;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.MeshStandardMaterial({ color: 0xcdb58a, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// A: the current procedural hero.
const mage = new Mage(scene);
mage.root.position.set(-2.6, 0, 0);
mage.setFacing(Math.PI / 2 - 0.35, true);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = (url: string): Promise<GLTF> => loader.loadAsync(url);
const mixers: THREE.AnimationMixer[] = [];

function fit(root: THREE.Object3D, height: number): number {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = height / Math.max(0.01, size.y);
  root.scale.setScalar(scale);
  return scale;
}

function shadows(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.frustumCulled = false;
    }
  });
}

function playOn(root: THREE.Object3D, clips: THREE.AnimationClip[], name: string): void {
  const clip = clips.find((c) => c.name === name) ?? clips[0];
  if (!clip) return;
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  mixers.push(mixer);
}

async function main(): Promise<void> {
  const [kaykit, body, hair, ual] = await Promise.all([
    load('/assets/models/kaykit-mage.glb'),
    load('/assets/spike/q-female-ranger.glb'),
    load('/assets/spike/q-hair-long.glb'),
    load('/assets/spike/ual.glb'),
  ]);
  // B: KayKit.
  fit(kaykit.scene, 1.75);
  kaykit.scene.position.set(0, 0, 0);
  kaykit.scene.rotation.y = Math.PI / 2 - 0.35;
  shadows(kaykit.scene);
  scene.add(kaykit.scene);
  playOn(kaykit.scene, kaykit.animations, spec.kaykit);

  // C: Quaternius body + outfit + hair, UAL clips by bone name.
  const s = fit(body.scene, 1.75);
  for (const part of [body.scene, hair.scene]) {
    part.scale.setScalar(s);
    part.position.set(2.6, 0, 0);
    part.rotation.y = Math.PI / 2 - 0.35;
    shadows(part);
    scene.add(part);
    playOn(part, ual.animations, spec.ual);
  }
  const stats = { kaykit: 0, quaternius: 0 };
  kaykit.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) stats.kaykit += (m.geometry.index?.count ?? 0) / 3;
  });
  for (const part of [body.scene, hair.scene]) {
    part.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) stats.quaternius += (m.geometry.index?.count ?? 0) / 3;
    });
  }
  (window as unknown as Record<string, unknown>).__spikeStats = {
    ...stats,
    mage: mage.triangleCount?.() ?? null,
    ualClips: ual.animations.length,
  };
  (window as unknown as Record<string, unknown>).__spikeReady = true;
}

let elapsed = 0;
function advance(dt: number): void {
  elapsed += dt;
  for (const mixer of mixers) mixer.update(dt);
  mage.update(dt, elapsed, { speed: spec.mageSpeed, casting: spec.cast, hurt: false });
  renderer.render(scene, camera);
}
(window as unknown as Record<string, unknown>).__spikeStep = (seconds: number): void => {
  const steps = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < steps; i++) advance(1 / 60);
};
void main();
