/**
 * The Hollow as anime characters (#124): the bodies `scripts/assets/lib/enemies.ts`
 * builds, prepared once for cloning. Loaded after the boot preload (three-vrm is
 * a lazy chunk); without the files the older stand-ins take over.
 *
 * Per body: the meshes welded into one skinned mesh on one sheet, UAL bone
 * names, the heroes' clip library baked onto its proportions (only the clips it
 * uses, bent by its own posture), one MToon surface and its outline.
 */
import * as THREE from 'three';
import { MToonMaterial, VRMUtils } from '@pixiv/three-vrm';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetLoader, VrmSource } from '../../assets/AssetLoader';
import { createHeroMaterials, disposeHeroMaterials, type HeroMaterials } from '../hero/heroMaterials';
import { attach, buildBow, buildGreataxe, buildSword, handGrip, type KitContext } from '../hero/procedural/Gear';
import { CelKit } from '../vrm/celKit';
import { mapHumanoid } from '../vrm/humanoid';
import { DrawnFace, drawFace, faceUniforms, measureLocks, paintScalp } from '../vrm/drawnFace';
import { LIFTED_SHADOWS, sinkOutline } from '../vrm/materials';
import { PEEK_CUT, PEEK_PARS, sharePeek } from '../peek';
import { TOWNSWOMAN } from '../vrm/manner';
import { retargetClips } from '../vrm/retarget';
import { guardClips, MARCH, WATCH } from './guardClips';
import { HOLLOW_EMBER } from './HollowKit';

export type AnimeVariant = 'husk' | 'huskf' | 'vanguard' | 'archer' | 'golem' | 'warden' | 'wisp' | 'flyer' | FolkVariant;
/** The people of Emberwick, and those of Caldrath, on the same rig. */
export type FolkVariant = 'man' | 'man2' | 'woman' | 'woman2' | CaldrathVariant;
/** #264: a city guard, an officer, two pupils of the academy, two wealthy citizens, (#277) a knight of rank and two adventurers: loaded by `prepareFolk` when somebody comes there. */
export type CaldrathVariant = 'guard' | 'knight' | 'pupil' | 'pupilf' | 'noble' | 'noblef' | 'ranked' | 'rover' | 'roverf';
export const CALDRATH_FOLK: readonly CaldrathVariant[] = ['guard', 'knight', 'pupil', 'pupilf', 'noble', 'noblef', 'ranked', 'rover', 'roverf'];

/** Turns (radians) added to bones in every clip: + pitches forward. `[pitch, yaw, roll]`, the right side mirrored. */
type Posture = Partial<Record<string, readonly [number, number, number]>>;

export interface Moves {
  idle: string;
  walk: string;
  run: string;
  /** Windup → strike, and the hand whose fastest moment is the blow. */
  attack: string;
  /** Held while aiming; the attack clip then only looses. */
  aim?: string;
  /** #264: a practice stroke that loops, for the drill in the yard. */
  drill?: string;
  /** #283: keeps watch and marches in clips of its own (`guardClips.ts`). */
  watch?: true;
}

interface Spec {
  height: number;
  moves: Moves;
  posture: Posture;
  weapon?: 'greataxe' | 'bow' | 'greatsword';
  glow: number;
  /** Weight in the step: slower idles for heavier bodies. */
  pace: number;
  /** Width between the feet against the clips' own (default 0.95). */
  stance?: number;
}

const HUNCH: Posture = {
  spine_01: [0.16, 0, 0], spine_02: [0.16, 0, 0], spine_03: [0.14, 0, 0.05], neck_01: [-0.12, 0, 0.1], Head: [-0.22, 0, 0.12],
  upperarm: [-0.42, 0, 0], lowerarm: [-0.5, 0, 0], thigh: [-0.1, 0, 0], calf: [0.16, 0, 0], foot: [-0.06, 0, 0],
};
const LOOM: Posture = { spine_01: [0.05, 0, 0], spine_03: [0.08, 0, 0], neck_01: [0.02, 0, 0], Head: [0.02, 0, 0] };

/** Drilled: the chest up, the chin level. */
const UPRIGHT: Posture = { spine_01: [-0.03, 0, 0], spine_03: [-0.05, 0, 0], neck_01: [0.03, 0, 0], Head: [0.04, 0, 0] };

const FOLK: Omit<Spec, 'height'> = { moves: { idle: 'Idle_Talking_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', attack: 'Interact' }, posture: {}, glow: 0, pace: 0.8 };

export const SPECS: Record<AnimeVariant, Spec> = {
  husk: { height: 1.86, moves: { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', attack: 'Melee_Hook' }, posture: HUNCH, glow: HOLLOW_EMBER, pace: 0.8 },
  huskf: { height: 1.8, moves: { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', attack: 'Melee_Hook' }, posture: HUNCH, glow: HOLLOW_EMBER, pace: 0.85 },
  vanguard: { height: 2.25, moves: { idle: 'Sword_Idle', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', attack: 'Sword_Attack' }, posture: LOOM, weapon: 'greataxe', glow: HOLLOW_EMBER, pace: 0.8 },
  archer: { height: 1.9, moves: { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', attack: 'Pistol_Shoot', aim: 'Pistol_Aim_Neutral' }, posture: LOOM, weapon: 'bow', glow: HOLLOW_EMBER, pace: 0.95 },
  golem: { height: 2.7, moves: { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Walk_Loop', attack: 'OverhandThrow' }, posture: { ...LOOM, upperarm: [-0.1, 0, 0.3] }, glow: HOLLOW_EMBER, pace: 0.6, stance: 1.25 },
  warden: { height: 5.8, moves: { idle: 'Sword_Idle', walk: 'Walk_Loop', run: 'Walk_Loop', attack: 'Sword_Attack' }, posture: LOOM, weapon: 'greatsword', glow: HOLLOW_EMBER, pace: 0.5 },
  wisp: { height: 1.62, moves: { idle: 'Spell_Simple_Idle_Loop', walk: 'Spell_Simple_Idle_Loop', run: 'Spell_Simple_Idle_Loop', attack: 'Spell_Simple_Shoot' }, posture: { spine_01: [0.05, 0, 0] }, glow: 0x5ff0dc, pace: 0.5 },
  flyer: { height: 1.85, moves: { idle: 'Jump_Loop', walk: 'Jump_Loop', run: 'Jump_Loop', attack: 'Shield_Dash' }, posture: { spine_01: [0.12, 0, 0], thigh: [0.25, 0, 0], calf: [0.35, 0, 0], Head: [-0.15, 0, 0] }, glow: HOLLOW_EMBER, pace: 0.8 },
  man: { ...FOLK, height: 1.86 },
  man2: { ...FOLK, height: 1.8, moves: { ...FOLK.moves, idle: 'Idle_FoldArms_Loop' } },
  woman: { ...FOLK, height: 1.7 },
  woman2: { ...FOLK, height: 1.66, moves: { ...FOLK.moves, idle: 'Idle_Loop' } },
  guard: { ...FOLK, height: 1.88, moves: { ...FOLK.moves, idle: 'Idle_Loop', drill: 'Punch_Cross' }, posture: UPRIGHT, pace: 0.55, stance: 0.7 },
  knight: { ...FOLK, height: 1.74, moves: { ...FOLK.moves, idle: 'Idle_Loop' }, posture: UPRIGHT, pace: 0.65, stance: 0.7 },
  // A practice sword in the right hand: no gestures while they stand.
  pupil: { ...FOLK, height: 1.76, moves: { ...FOLK.moves, idle: 'Idle_Loop', drill: 'Sword_Attack' }, stance: 0.75 },
  pupilf: { ...FOLK, height: 1.63, moves: { ...FOLK.moves, idle: 'Idle_Loop', drill: 'Sword_Attack' }, stance: 0.7 },
  noble: { ...FOLK, height: 1.82, moves: { ...FOLK.moves, idle: 'Idle_FoldArms_Loop' }, pace: 0.7, stance: 0.8 },
  noblef: { ...FOLK, height: 1.69, stance: 0.75 },
  ranked: { ...FOLK, height: 1.98, moves: { ...FOLK.moves, idle: 'Idle_Loop', watch: true }, posture: UPRIGHT, pace: 1, stance: 0.75 },
  rover: { ...FOLK, height: 1.8, stance: 0.8 },
  roverf: { ...FOLK, height: 1.68, moves: { ...FOLK.moves, idle: 'Idle_Loop' }, stance: 0.75 },
};

/** Bodies of women: they walk softly, their covered skin draws back, their scalp is painted. */
const WOMEN: ReadonlySet<AnimeVariant> = new Set(['woman', 'woman2', 'knight', 'pupilf', 'noblef', 'roverf']);

/** The hair's two places on every sheet (`scripts/assets/lib/enemies.ts`), in its 1024 px. */
/** The skin's place on the sheet (texels). */
const onSkin = (u: number, v: number): boolean => u < 384 && v < 384;
/** Bones whose skin the long dress covers; hands, neck, head and feet stay. */
const DRESSED = /^(pelvis|spine_0|clavicle|upperarm|lowerarm|thigh|calf)|Bust/;
/** How far (m) covered skin draws back under the cloth: seen eye to eye (#235) it came through at the shoulders and waist. */
const TUCK = 0.014;

function tuckSkin(mesh: THREE.SkinnedMesh): void {
  const g = mesh.geometry;
  const [at, normal, uv, index, weight] = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].map((name) => g.getAttribute(name));
  for (let v = 0; v < at.count; v++) {
    if (!onSkin(uv.getX(v) * 1024, uv.getY(v) * 1024)) continue;
    let covered = 0;
    for (let k = 0; k < 4; k++) if (DRESSED.test(mesh.skeleton.bones[index.getComponent(v, k)]?.name ?? '')) covered += weight.getComponent(v, k);
    const d = TUCK * covered * covered;
    at.setXYZ(v, at.getX(v) - normal.getX(v) * d, at.getY(v) - normal.getY(v) * d, at.getZ(v) - normal.getZ(v) * d);
  }
  at.needsUpdate = true;
}

const onHair = (u: number, v: number): boolean => (u > 768 && v > 128 && v < 384) || (u > 640 && u < 768 && v > 192 && v < 384);

const COMMON = ['Hit_Chest', 'Hit_Head', 'Jump_Loop', 'LayToIdle', 'Death01', 'Walk_B_Loop'];

export interface AnimeTemplate {
  variant: AnimeVariant;
  spec: Spec;
  scene: THREE.Object3D;
  scale: number;
  clips: Map<string, THREE.AnimationClip>;
  /** Planted-foot ground speed of each gait clip at this body's size, m/s. */
  gait: Map<string, number>;
  /** When the attack clip's blow lands, s. */
  hitAt: number;
  surface: MToonMaterial;
  outline: MToonMaterial;
  /** Height in the mesh's own space, for the dissolve sweep. */
  rawHeight: number;
}

export interface AnimeKitData {
  templates: Partial<Record<AnimeVariant, AnimeTemplate>>;
}

/** Uniforms each clone has of its own. */
export interface HollowUniforms {
  dissolve: { value: number };
  flash: { value: number };
}

/** The glowing eyes' place on every sheet (0..1): `640..768 × 0..128` of 1024. */
const DISSOLVE_GLSL = /* glsl */ `
varying vec3 vDissolvePos;
uniform float uDissolve;
uniform float uFlash;
uniform float uTall;
uniform vec3 uEdge;
uniform vec3 uGlow;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float dissolveField() {
  float top = clamp(vDissolvePos.y / uTall, 0.0, 1.0);
  return dNoise(vDissolvePos * 7.0) * 0.42 + dNoise(vDissolvePos * 19.0) * 0.18 + dNoise(vDissolvePos * 45.0) * 0.05 + (1.0 - top) * 0.35;
}
`;

function patch(material: MToonMaterial, tall: number, glow: number): void {
  material.vertexShader = material.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vDissolvePos;')
    .replace('#include <skinning_vertex>', 'vDissolvePos = transformed;\n#include <skinning_vertex>')
    .replace('#include <shadowmap_vertex>', LIFTED_SHADOWS);
  const outline = material.isOutline;
  material.fragmentShader = material.fragmentShader
    .replace('void main() {', `${DISSOLVE_GLSL}\nvoid main() {\n  float dField = uDissolve > 0.0 ? dissolveField() : 1.0;\n  if (uDissolve > 0.0 && dField < uDissolve) discard;`)
    .replace('#include <dithering_pars_fragment>', `#include <dithering_pars_fragment>\n${PEEK_PARS}`)
    .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${PEEK_CUT}`)
    .replace(
      '#include <alphatest_fragment>',
      outline
        ? '#include <alphatest_fragment>'
        : `#include <alphatest_fragment>
  if (uDissolve > 0.0) {
    // #133: it chars ahead of a thin glowing edge, and cools behind it.
    float ahead = dField - uDissolve;
    diffuseColor.rgb *= mix(0.07, 1.0, smoothstep(0.02, 0.3, ahead));
    totalEmissiveRadiance += uEdge * (1.0 - smoothstep(0.0, 0.034, ahead)) * vec3(0.42, 0.26, 0.2);
  }
  totalEmissiveRadiance += vec3(0.55, 0.42, 0.34) * uFlash;
  if (vUv.x > 0.625 && vUv.x < 0.75 && vUv.y < 0.125) totalEmissiveRadiance += diffuseColor.rgb * uGlow;`,
    );
  sharePeek(material.uniforms as unknown as Uniforms);
  Object.assign(material.uniforms, {
    uDissolve: { value: 0 },
    uFlash: { value: 0 },
    uTall: { value: tall },
    uEdge: { value: new THREE.Color(glow).multiplyScalar(3.2) },
    uGlow: { value: new THREE.Color(1, 1, 1).multiplyScalar(glow === 0 ? 0 : 2.4) },
  });
}

type Uniforms = Record<string, THREE.IUniform>;

/** A clone of a template material with uniforms of its own. */
export function ownMaterial(source: MToonMaterial, uniforms: HollowUniforms): MToonMaterial {
  const copy = source.clone() as MToonMaterial;
  const own = copy.uniforms as unknown as Uniforms;
  own.uDissolve = uniforms.dissolve;
  own.uFlash = uniforms.flash;
  sharePeek(own);
  for (const name of ['uTall', 'uEdge', 'uGlow']) own[name] = (source.uniforms as unknown as Uniforms)[name];
  return copy;
}

let kit: AnimeKitData | null = null;

export function animeKit(): AnimeKitData | null {
  return kit;
}

let booting: Promise<AnimeKitData | null> | null = null;

/** The Hollow and Emberwick's people, at boot. Caldrath's come later (`prepareFolk`). */
export function prepareAnimeKit(assets: AssetLoader): Promise<AnimeKitData | null> {
  booting ??= (async () => {
    const variants = (Object.keys(SPECS) as AnimeVariant[]).filter((v) => !(CALDRATH_FOLK as readonly AnimeVariant[]).includes(v));
    const templates: AnimeKitData['templates'] = {};
    await fill(assets, variants, templates);
    if (Object.keys(templates).length > 0) kit = { templates };
    // Without a kit the next call tries again.
    else booting = null;
    return kit;
  })();
  return booting;
}

const asked = new Map<AnimeVariant, Promise<void>>();

/**
 * #264: load and prepare more people into the same kit, one step per task, so that no frame hangs; asking twice is free.
 * Null without the anime kit (`?rig=classic`, no files). A body whose file is missing stays out of `templates`.
 */
export async function prepareFolk(assets: AssetLoader, variants: readonly FolkVariant[]): Promise<AnimeKitData | null> {
  await booting;
  if (!kit) return null;
  const { templates } = kit;
  const fresh = variants.filter((v) => !templates[v] && !asked.has(v));
  if (fresh.length > 0) {
    const work = fill(assets, fresh, templates);
    for (const v of fresh) asked.set(v, work);
  }
  await Promise.all(variants.map((v) => asked.get(v)));
  // One that failed may be asked for again.
  for (const v of variants) if (!templates[v]) asked.delete(v);
  return kit;
}

/** Lets a frame pass: the screen keeps moving. */
const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

async function fill(assets: AssetLoader, variants: AnimeVariant[], templates: AnimeKitData['templates']): Promise<void> {
  const [anims, ...sources] = await Promise.all([assets.load<GLTF>('hero-anims'), ...variants.map((v) => assets.load<VrmSource>(`enemy-${v}`))]);
  if (!anims) return;
  const mats = createHeroMaterials();
  const cel = new CelKit();
  for (const [i, variant] of variants.entries()) {
    const source = sources[i];
    if (!source) continue;
    try {
      templates[variant] = await prepare(variant, source, anims, mats, cel);
    } catch (error) {
      console.warn(`AURELITH assets: the ${variant} body can't be used; keeping its stand-in`, error);
    }
    // One body per task, so the boot screen keeps moving.
    await breathe();
  }
  disposeHeroMaterials(mats);
}

async function prepare(variant: AnimeVariant, source: VrmSource, anims: GLTF, mats: HeroMaterials, cel: CelKit): Promise<AnimeTemplate> {
  const spec = SPECS[variant];
  const vrm = await source.instance();
  VRMUtils.rotateVRM0(vrm);
  VRMUtils.combineSkeletons(vrm.scene);
  vrm.humanoid.autoUpdateHumanBones = false;
  vrm.humanoid.normalizedHumanBonesRoot.removeFromParent();
  const model = new THREE.Group();
  model.add(vrm.scene);
  model.updateMatrixWorld(true);
  const nodes = mapHumanoid((name) => vrm.humanoid.getRawBoneNode(name));
  const bones = new Map<string, THREE.Bone>();
  for (const [name, node] of nodes) {
    node.name = name;
    bones.set(name, node as THREE.Bone);
  }

  const { mesh, surface, outline } = weld(vrm.scene);
  const uv = mesh.geometry.getAttribute('uv');
  const drawn = DrawnFace.of(mesh);
  const isHair = (v: number): boolean => onHair(uv.getX(v) * 1024, uv.getY(v) * 1024);
  if (drawn) {
    measureLocks(mesh.geometry, drawn.uniforms, isHair);
    // The winged one's horns grow out of the skull there.
    if (WOMEN.has(variant) || variant === 'wisp') paintScalp(mesh.geometry, drawn.uniforms, isHair);
  }
  if (WOMEN.has(variant)) tuckSkin(mesh);
  mesh.geometry.computeBoundingBox();
  const rawHeight = (mesh.geometry.boundingBox as THREE.Box3).max.y;
  dress(surface, outline, rawHeight, spec.glow);
  clear(surface, outline);
  await sizeSheet(surface.map);

  const names = new Set([...COMMON, ...Object.values(spec.moves).filter((name) => name !== true), ...(variant === 'warden' ? ['Fixing_Kneeling'] : [])]);
  const wanted = anims.animations.filter((clip) => names.has(clip.name));
  const clips = new Map(retargetClips({ root: anims.scene, clips: wanted }, { root: model, nodes, stance: spec.stance ?? 0.95, manner: WOMEN.has(variant) ? TOWNSWOMAN : undefined }).map((clip) => [clip.name, clip]));
  for (const clip of clips.values()) bend(clip, spec.posture, clip.name === 'LayToIdle' || clip.name === 'Death01' ? 0.4 : 1);

  const scale = spec.height / bodyHeight(bones, rawHeight);
  if (spec.moves.watch) guardClips(model, bones, clips, spec.moves.walk, spec.moves.idle);
  const context: KitContext = { hero: 'elian', bones, mats, model };
  if (spec.weapon) arm(spec.weapon, context, cel);

  const gait = new Map<string, number>();
  for (const name of new Set([spec.moves.walk, spec.moves.run, 'Walk_B_Loop', MARCH])) {
    const clip = clips.get(name);
    if (clip) gait.set(name, paceOf(model, bones, clip) * scale);
  }
  const attack = clips.get(spec.moves.attack);
  const hitAt = attack ? fastest(model, bones, attack) : 0.3;
  rest(model, bones, clips.get(spec.moves.watch ? WATCH.hand : spec.moves.idle));
  return { variant, spec, scene: model, scale, clips, gait, hitAt, surface, outline, rawHeight };
}

/** The head's top without horns or antlers: they stand over the height the game knows. */
function bodyHeight(bones: Map<string, THREE.Bone>, fallback: number): number {
  const head = bones.get('Head');
  return head ? head.getWorldPosition(new THREE.Vector3()).y + 0.21 : fallback;
}

/** All meshes into one, on one skeleton, with the surface and its outline as the two groups. */
function weld(scene: THREE.Object3D): { mesh: THREE.SkinnedMesh; surface: MToonMaterial; outline: MToonMaterial } {
  const parts: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh);
  });
  const skeleton = parts[0].skeleton;
  const slot = new Map(skeleton.bones.map((bone, i) => [bone, i]));
  const geometries = parts.map((part) => {
    const out = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]] as const) {
      const from = part.geometry.getAttribute(name);
      const to = name === 'skinIndex' ? new Uint16Array(from.count * size) : new Float32Array(from.count * size);
      for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) {
        const value = from.getComponent(i, k);
        to[i * size + k] = name === 'skinIndex' && part.skeleton !== skeleton ? (slot.get(part.skeleton.bones[value]) ?? 0) : value;
      }
      out.setAttribute(name, new THREE.BufferAttribute(to, size));
    }
    const index = part.geometry.index as THREE.BufferAttribute;
    out.setIndex(Array.from(index.array));
    return out;
  });
  const merged = mergeGeometries(geometries);
  for (const g of geometries) g.dispose();
  const materials = parts.flatMap((part) => (Array.isArray(part.material) ? part.material : [part.material])) as MToonMaterial[];
  const surface = materials.find((m) => !m.isOutline) as MToonMaterial;
  const outline = materials.find((m) => m.isOutline) as MToonMaterial;
  const count = (merged.index as THREE.BufferAttribute).count;
  merged.clearGroups();
  merged.addGroup(0, count, 0);
  merged.addGroup(0, count, 1);
  const mesh = new THREE.SkinnedMesh(merged, [surface, outline]);
  mesh.name = 'hollow-body';
  mesh.bind(skeleton, parts[0].bindMatrix);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parts[0].parent?.add(mesh);
  for (const part of parts) {
    part.geometry.dispose();
    part.removeFromParent();
  }
  // A rest-pose sphere grown to cover any swing, lunge or fall; clones share it.
  mesh.computeBoundingSphere();
  (mesh.boundingSphere as THREE.Sphere).radius *= 1.6;
  return { mesh, surface, outline };
}

function dress(surface: MToonMaterial, outline: MToonMaterial, tall: number, glow: number): void {
  for (const m of [surface, outline]) {
    m.shadingToonyFactor = 0.9;
    m.shadingShiftFactor = 0.02;
    m.giEqualizationFactor = 0.9;
    m.matcapTexture = null;
    m.parametricRimColorFactor.set(0xffd9a0).multiplyScalar(0.45);
    m.parametricRimFresnelPowerFactor = 4.5;
    m.parametricRimLiftFactor = 0;
    m.rimLightingMixFactor = 1;
    m.rimMultiplyTexture = m.map;
    patch(m, tall, glow);
    // Every clone brings its own head: `ownMaterial` copies, `AnimeHollow` points it there.
    drawFace(m, faceUniforms(), 'locks');
    m.needsUpdate = true;
  }
  outline.outlineWidthMode = 'screenCoordinates';
  outline.outlineWidthFactor = 0.0023;
  outline.outlineColorFactor.set(0x1c1020);
  outline.outlineLightingMixFactor = 0.6;
  sinkOutline(outline, 0.02);
}

/**
 * #277: three-vrm hands a material's cut-off to its shader only in `MToonMaterial.update`, which nobody calls for these bodies:
 * at 0 nothing is cut, and what the sheet leaves empty (round brows, lashes, strands, a collar) is drawn in black and grey.
 */
function clear(...materials: MToonMaterial[]): void {
  for (const m of materials) {
    (m.uniforms as unknown as Uniforms).alphaTest.value = m.alphaTest;
    if (m.map && m.map.anisotropy < 4) {
      m.map.anisotropy = 4;
      m.map.needsUpdate = true;
    }
  }
}

/** #277: on Low and Medium the townspeople's sheets of 2048 px go to the card at this size: a quarter of the memory. */
const SMALL = 1024;
let small = false;
const whole = new WeakMap<THREE.Texture, ImageBitmap>();

async function sizeSheet(map: THREE.Texture | null): Promise<void> {
  const now = map?.image as ImageBitmap | undefined;
  if (!map || !now) return;
  const full = whole.get(map) ?? now;
  const want = small && full.width > SMALL;
  if (want === now.width < full.width) return;
  const image = want ? await createImageBitmap(full, { resizeWidth: SMALL, resizeHeight: SMALL, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => null) : full;
  // The setting may have turned meanwhile: whoever turned it asks again.
  if (!image || want !== small) return;
  whole.set(map, full);
  // The card's copy has a fixed size: a new one is made.
  map.dispose();
  map.image = image;
  map.needsUpdate = true;
}

/** Settings → Graphics, at any time: everybody already there changes over as well. */
export function setSmallSheets(on: boolean): void {
  if (small === on) return;
  small = on;
  for (const template of Object.values(kit?.templates ?? {})) void sizeSheet(template.surface.map);
}

const _q = new THREE.Quaternion();
const _bend = new THREE.Quaternion();
const _e = new THREE.Euler();

/** VRM's raw bones rest unrotated, facing −Z: a positive pitch leans toward −Z. */
function bend(clip: THREE.AnimationClip, posture: Posture, amount: number): void {
  for (const track of clip.tracks) {
    const [bone, property] = track.name.split('.');
    if (property !== 'quaternion') continue;
    const side = bone.endsWith('_r') ? -1 : 1;
    const turn = posture[bone] ?? posture[bone.replace(/_[lr]$/, '')];
    if (!turn) continue;
    _bend.setFromEuler(_e.set(-turn[0] * amount, turn[1] * side * amount, turn[2] * (bone.length > 2 && /_[lr]$/.test(bone) ? side : 1) * amount));
    for (let i = 0; i < track.values.length; i += 4) {
      _q.fromArray(track.values, i).premultiply(_bend).toArray(track.values, i);
    }
  }
}

function arm(weapon: NonNullable<Spec['weapon']>, context: KitContext, cel: CelKit): void {
  const grip = handGrip(context, weapon === 'bow' ? 'l' : 'r');
  if (!grip) return;
  const built = weapon === 'bow' ? buildBow(context.mats) : weapon === 'greataxe' ? buildGreataxe(context.mats) : buildSword(context.mats);
  const { group } = built;
  cel.weld(group);
  if (weapon === 'greatsword') group.scale.set(2.1, 1.75, 2.1);
  const holder = new THREE.Group();
  holder.name = 'hollow-weapon';
  holder.add(group);
  attach(grip.bone, holder, grip.position, grip.quaternion);
}

/** Put the skeleton in the first frame of `clip`, so a clone never shows the T-pose. */
function rest(model: THREE.Object3D, bones: Map<string, THREE.Bone>, clip: THREE.AnimationClip | undefined): void {
  if (!clip) return;
  pose(bones, clip, 0);
  model.updateMatrixWorld(true);
}

/** Read a clip straight into the bones at `time` (all tracks share one sample rate). */
function pose(bones: Map<string, THREE.Bone>, clip: THREE.AnimationClip, time: number): void {
  for (const track of clip.tracks) {
    const [name, property] = track.name.split('.');
    const bone = bones.get(name);
    if (!bone) continue;
    const i = Math.min(track.times.length - 1, Math.round((time / clip.duration) * (track.times.length - 1)));
    if (property === 'quaternion') bone.quaternion.fromArray(track.values, i * 4);
    else bone.position.fromArray(track.values, i * 3);
  }
}

/** World path of bones over a clip, 1/60 s apart. */
function path(model: THREE.Object3D, bones: Map<string, THREE.Bone>, clip: THREE.AnimationClip, names: string[]): { at: THREE.Vector3[][]; dt: number } {
  const steps = (clip.tracks[0]?.times.length ?? 2) - 1;
  const dt = clip.duration / steps;
  const at: THREE.Vector3[][] = names.map(() => []);
  for (let i = 0; i <= steps; i++) {
    pose(bones, clip, i * dt);
    model.updateMatrixWorld(true);
    names.forEach((name, k) => at[k].push((bones.get(name) as THREE.Bone).getWorldPosition(new THREE.Vector3())));
  }
  return { at, dt };
}

/** Ground speed of a gait at timeScale 1: a toe-ball's median speed while it is down. */
function paceOf(model: THREE.Object3D, bones: Map<string, THREE.Bone>, clip: THREE.AnimationClip): number {
  const { at, dt } = path(model, bones, clip, ['ball_l', 'ball_r']);
  const speeds: number[] = [];
  for (const foot of at) {
    // Down is where it is for the longest: one frame that dips below the ground must not count as the ground.
    const low = [...foot].map((p) => p.y).sort((a, b) => a - b)[Math.floor(foot.length * 0.2)];
    for (let i = 1; i < foot.length; i++) {
      if (foot[i].y > low + 0.02 || foot[i - 1].y > low + 0.02) continue;
      speeds.push(Math.hypot(foot[i].x - foot[i - 1].x, foot[i].z - foot[i - 1].z) / dt);
    }
  }
  speeds.sort((a, b) => a - b);
  return Math.max(0.2, speeds[Math.floor(speeds.length / 2)] ?? 1);
}

/** The moment either hand moves fastest: the blow. */
function fastest(model: THREE.Object3D, bones: Map<string, THREE.Bone>, clip: THREE.AnimationClip): number {
  const { at, dt } = path(model, bones, clip, ['hand_l', 'hand_r']);
  let best = 0;
  let when = 0.3;
  for (const hand of at) for (let i = 1; i < hand.length; i++) {
    const v = hand[i].distanceTo(hand[i - 1]);
    if (v > best) {
      best = v;
      when = i * dt;
    }
  }
  return THREE.MathUtils.clamp(when, 0.08, clip.duration * 0.8);
}
