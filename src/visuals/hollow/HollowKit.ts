/**
 * Hollow roster assets (#14): the KayKit Character Pack Skeletons (CC0),
 * prepared once after the boot preload.
 *
 * - The meshes of each character are merged per material into one skinned
 *   body plus one glowing-eye mesh (9 draws → 2).
 * - The skeleton atlas is drawn with the game's toon ramp and the Hollow
 *   palette: dusk-ink bone, ember eyes.
 * - Weapons ride the `handslot` bones (GLTFLoader names them `handslotl`/`handslotr`).
 * - Every gait clip is calibrated: its planted-foot speed is measured once, so
 *   playback can be matched to ground speed (no foot sliding).
 *
 * Without `public/assets/` nothing here loads and the procedural Hollows are used.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetLoader } from '../../assets/AssetLoader';
import { createToonGradient } from '../characters/ProceduralKit';

export type HollowVariant = 'husk' | 'vanguard' | 'archer';

export interface HollowTemplate {
  variant: HollowVariant;
  scene: THREE.Object3D;
  /** Uniform scale that makes the character `height` metres tall. */
  scale: number;
  height: number;
  /** Raw (unscaled) model height, for the dissolve sweep. */
  rawHeight: number;
  body: THREE.MeshToonMaterial;
  glow: THREE.MeshBasicMaterial;
}

export interface HollowKitData {
  templates: Record<HollowVariant, HollowTemplate>;
  clips: Map<string, THREE.AnimationClip>;
  /** Planted-foot ground speed of each gait clip at timeScale 1 (m/s, scaled to the husk). */
  gaitSpeed: Map<string, number>;
  gradient: THREE.DataTexture;
}

const SOURCES: Record<HollowVariant, { id: string; height: number; weapons: Array<{ id: string; bone: string }> }> = {
  husk: { id: 'hollow-husk', height: 1.78, weapons: [{ id: 'hollow-blade', bone: 'handslotr' }] },
  vanguard: {
    id: 'hollow-warden',
    height: 2.12,
    weapons: [
      { id: 'hollow-axe', bone: 'handslotr' },
      { id: 'hollow-shield', bone: 'handslotl' },
    ],
  },
  archer: { id: 'hollow-archer', height: 1.8, weapons: [{ id: 'hollow-crossbow', bone: 'handslotl' }] },
};

/** Hollow palette: dusk-ink bone (multiplied over the atlas) and ember eyes. */
export const HOLLOW_TINT: Record<HollowVariant, number> = {
  husk: 0x9e96aa,
  vanguard: 0x8f8094,
  archer: 0x9aa0a8,
};
export const HOLLOW_EMBER = 0xff8a4a;

export const GAIT_CLIPS = ['Walking_D_Skeletons', 'Walking_A', 'Running_A', 'Running_B', 'Walking_Backwards'];

let kit: HollowKitData | null = null;
let preparing: Promise<HollowKitData | null> | null = null;

export function hollowKit(): HollowKitData | null {
  return kit;
}

/** Load and prepare the roster (idempotent). Resolves to null without assets. */
export function prepareHollowKit(assets: AssetLoader): Promise<HollowKitData | null> {
  if (kit) return Promise.resolve(kit);
  if (preparing) return preparing;
  preparing = (async () => {
    const ids = ['hollow-anims', 'hollow-husk', 'hollow-archer', 'hollow-warden', 'hollow-blade', 'hollow-axe', 'hollow-crossbow', 'hollow-shield'];
    const loaded = await Promise.all(ids.map((id) => assets.load<GLTF>(id)));
    const byId = new Map(ids.map((id, i) => [id, loaded[i]]));
    const anims = byId.get('hollow-anims');
    if (!anims || !byId.get('hollow-husk')) return null;
    const gradient = createToonGradient([70, 150, 236]);
    const clips = new Map<string, THREE.AnimationClip>();
    for (const clip of anims.animations) clips.set(clip.name, clip);
    const templates = {} as Record<HollowVariant, HollowTemplate>;
    for (const variant of Object.keys(SOURCES) as HollowVariant[]) {
      const source = SOURCES[variant];
      const gltf = byId.get(source.id) ?? byId.get('hollow-husk')!;
      templates[variant] = buildTemplate(variant, gltf, source.height, source.weapons.map((w) => ({ bone: w.bone, gltf: byId.get(w.id) ?? null })), gradient);
    }
    const gaitSpeed = new Map<string, number>();
    for (const name of GAIT_CLIPS) {
      const clip = clips.get(name);
      if (clip) gaitSpeed.set(name, measureGait(templates.husk, clip));
    }
    kit = { templates, clips, gaitSpeed, gradient };
    return kit;
  })();
  return preparing;
}

function buildTemplate(
  variant: HollowVariant,
  gltf: GLTF,
  height: number,
  weapons: Array<{ bone: string; gltf: GLTF | null }>,
  gradient: THREE.DataTexture,
): HollowTemplate {
  const scene = cloneSkinned(gltf.scene);
  scene.updateMatrixWorld(true);
  const skinned: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });
  let atlas: THREE.Texture | null = null;
  for (const mesh of skinned) {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.map && !atlas) atlas = mat.map;
  }
  const body = new THREE.MeshToonMaterial({ color: HOLLOW_TINT[variant], map: atlas, gradientMap: gradient });
  body.name = `hollow-${variant}-body`;
  const glow = new THREE.MeshBasicMaterial({ color: HOLLOW_EMBER, toneMapped: false });
  glow.name = `hollow-${variant}-glow`;

  // Merge per material: one body, one set of eyes.
  const merges: THREE.SkinnedMesh[] = [];
  const groups = new Map<string, THREE.SkinnedMesh[]>();
  for (const mesh of skinned) {
    const isGlow = /glow|eye/i.test((mesh.material as THREE.Material).name) || /Eyes/.test(mesh.name);
    const key = isGlow ? 'glow' : 'body';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(mesh);
  }
  // Quantization (#4) folds each part's dequantize transform Mₖ into its
  // inverse bind matrices (boneInverseₖ = IBM·Mₖ), so before sharing one
  // skeleton every part is re-expressed in the reference part's space:
  // v' = M₀⁻¹·Mₖ·v = boneInverse₀⁻¹·boneInverseₖ·v.
  const reference = skinned[0];
  const holder = reference.parent!;
  const toReference = (mesh: THREE.SkinnedMesh): THREE.BufferGeometry => {
    const g = stripTo(mesh.geometry);
    const k = mesh.skeleton.boneInverses[0];
    const r = reference.skeleton.boneInverses[0];
    if (k && r) g.applyMatrix4(new THREE.Matrix4().copy(r).invert().multiply(k));
    return g;
  };
  for (const [key, list] of groups) {
    let merged: THREE.BufferGeometry | null = null;
    try {
      merged = mergeGeometries(list.map(toReference));
    } catch {
      merged = null;
    }
    const material = key === 'glow' ? glow : body;
    if (!merged) {
      for (const m of list) m.material = material;
      continue;
    }
    const mesh = new THREE.SkinnedMesh(merged, material);
    mesh.name = `hollow-${key}`;
    mesh.bind(reference.skeleton, reference.bindMatrix);
    mesh.castShadow = key === 'body';
    mesh.receiveShadow = key === 'body';
    holder.add(mesh);
    merges.push(mesh);
    for (const m of list) m.removeFromParent();
  }

  // Weapons on the hand slots, in the Hollow palette.
  for (const weapon of weapons) {
    if (!weapon.gltf) continue;
    const bone = scene.getObjectByName(weapon.bone);
    if (!bone) continue;
    const prop = weapon.gltf.scene.clone(true);
    prop.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      mesh.material = new THREE.MeshToonMaterial({ color: 0x8a7d86, map: src.map ?? atlas, gradientMap: gradient });
      mesh.castShadow = true;
    });
    bone.add(prop);
  }

  // Height from the skinned rest pose (bone-transformed, so quantization is undone).
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const mesh of merges.length > 0 ? merges : skinned) {
    mesh.skeleton.update();
    mesh.computeBoundingBox();
    box.union(mesh.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
  }
  const rawHeight = Math.max(0.1, box.max.y - Math.min(0, box.min.y));
  // Cull with a rest-pose sphere grown to cover any swing, lunge or fall
  // (clones copy it), so off-screen Hollows cost no draw or shadow pass.
  for (const mesh of merges) {
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius *= 1.8;
    mesh.frustumCulled = true;
  }
  return { variant, scene, scale: height / rawHeight, height, rawHeight, body, glow };
}

/** Keep only the attributes every part shares, as float arrays (merge-safe). */
function stripTo(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
    const attr = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!attr) continue;
    const size = attr.itemSize;
    const array = name === 'skinIndex' ? new Uint16Array(attr.count * size) : new Float32Array(attr.count * size);
    for (let i = 0; i < attr.count; i++) {
      for (let k = 0; k < size; k++) array[i * size + k] = attr.getComponent(i, k);
    }
    out.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  if (geometry.index) out.setIndex(Array.from(geometry.index.array));
  else {
    const count = (geometry.getAttribute('position') as THREE.BufferAttribute).count;
    out.setIndex(Array.from({ length: count }, (_, i) => i));
  }
  return out;
}

/**
 * Ground speed of a gait clip at timeScale 1: the median horizontal speed of
 * a foot while it is in ground contact (within 2.5 cm of its lowest point in
 * the clip), in metres for the husk's scale. A running clip's flight phase
 * has no contact and doesn't count.
 */
function measureGait(template: HollowTemplate, clip: THREE.AnimationClip): number {
  const root = cloneSkinned(template.scene);
  root.scale.setScalar(template.scale);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  // The toe-ball is the planted contact (#11); GLTFLoader sanitises 'toes.l' → 'toesl'.
  const feet = [root.getObjectByName('toesl'), root.getObjectByName('toesr')];
  if (!feet[0] || !feet[1]) return 1;
  const steps = 96;
  const dt = clip.duration / steps;
  const track: THREE.Vector3[][] = [[], []];
  for (let i = 0; i <= steps; i++) {
    mixer.setTime(i * dt);
    root.updateMatrixWorld(true);
    for (let f = 0; f < 2; f++) track[f].push(feet[f]!.getWorldPosition(new THREE.Vector3()));
  }
  mixer.stopAllAction();
  const speeds: number[] = [];
  for (let f = 0; f < 2; f++) {
    const low = Math.min(...track[f].map((v) => v.y));
    for (let i = 1; i <= steps; i++) {
      const a = track[f][i - 1];
      const b = track[f][i];
      if (a.y > low + 0.025 || b.y > low + 0.025) continue;
      speeds.push(Math.hypot(b.x - a.x, b.z - a.z) / dt);
    }
  }
  if (speeds.length === 0) return 1;
  speeds.sort((x, y) => x - y);
  return Math.max(0.2, speeds[Math.floor(speeds.length / 2)]);
}
