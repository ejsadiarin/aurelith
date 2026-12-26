/**
 * Hero asset build (#10): Quaternius Universal Base Characters + Modular
 * Outfits + hair, merged onto ONE skeleton per hero, plus the UAL 1 + 2 clip
 * library. All sources are CC0 (see ASSETS.md).
 *
 *   npm run assets:fetch -- quaternius-base-characters quaternius-outfits-fantasy quaternius-ual quaternius-ual2
 *   (unzip each archive into .cache/assets-src/<id>/extracted/)
 *   npx tsx scripts/assets/build-hero.ts
 *
 * Writes public/assets/models/hero/:
 *   seraphine.glb / elian.glb   body + eyes + brows + hair + peasant + ranger
 *                               meshes, one skin, outfit materials untextured
 *   anims.glb                   skeleton + clips only (rotations, plus root and
 *                               pelvis translation so proportions survive)
 *   tex-*.webp                  outfit atlases recoloured per class
 *
 * Node names are tagged `<part>-<original>` (body, eyes, brows, hair, peasant,
 * ranger) so HeroRig can toggle outfits by prefix.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { PropertyType, type Document, type Node, type Transform } from '@gltf-transform/core';
import {
  dedup,
  mergeDocuments,
  meshopt,
  prune,
  quantize,
  resample,
  simplifyPrimitive,
  textureCompress,
  unpartition,
  weld,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { addDirectional, DIRECTIONS, type GaitShape } from './directional';
import { createIO } from './io';
import { addClips, readMoves, type MoveSpec } from './lib/moves';
import { disposeAnimation, stripStaticTracks } from './optimize';

const SRC = '.cache/assets-src';
const OUT = 'public/assets/models/hero';
const BASE = `${SRC}/quaternius-base-characters/extracted/Universal Base Characters[Standard]`;
const BODY_DIR = `${BASE}/Base Characters/Godot - UE`;
const HAIR_DIR = `${BASE}/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)`;
const OUTFIT_DIR = `${SRC}/quaternius-outfits-fantasy/extracted/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Outfits`;
const UAL1 = `${SRC}/quaternius-ual/extracted/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb`;
const UAL2 = `${SRC}/quaternius-ual2/extracted/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb`;

interface Part {
  tag: string;
  file: string;
  /** Drop these meshes (name substring). */
  skip?: string[];
}

interface HeroSpec {
  id: string;
  body: string;
  parts: Part[];
}

const HEROES: HeroSpec[] = [
  {
    id: 'seraphine',
    body: `${BODY_DIR}/Superhero_Female_FullBody.gltf`,
    parts: [
      { tag: 'hair', file: `${HAIR_DIR}/Hair_Long.gltf` },
      { tag: 'peasant', file: `${OUTFIT_DIR}/Female_Peasant.gltf` },
      { tag: 'ranger', file: `${OUTFIT_DIR}/Female_Ranger.gltf` },
    ],
  },
  {
    id: 'elian',
    body: `${BODY_DIR}/Superhero_Male_FullBody.gltf`,
    parts: [
      { tag: 'hair', file: `${HAIR_DIR}/Hair_SimpleParted.gltf` },
      { tag: 'peasant', file: `${OUTFIT_DIR}/Male_Peasant.gltf` },
      { tag: 'ranger', file: `${OUTFIT_DIR}/Male_Ranger.gltf` },
    ],
  },
];

/** Fraction of triangles kept, by mesh-name substring (first match wins). */
const SIMPLIFY: Array<[string, number]> = [
  ['Superhero', 0.55],
  ['SuperHero', 0.55],
  ['Eyebrows', 0.45],
  ['Eyes', 1],
  ['Hair_Long', 0.75],
  ['Hair_', 1],
  ['Peasant_Arms', 0.45],
  ['Peasant_Feet', 0.4],
  ['Peasant_Body', 0.7],
  ['Peasant_Legs', 0.75],
  ['Ranger_Feet', 0.25],
  ['Ranger_Arms_Bracer', 0.35],
  ['Ranger_Arms', 0.5],
  ['Ranger_Head_Hood', 0.5],
  ['Ranger_Acc_Pauldron', 0.55],
  ['Ranger_Body_Belt', 0.6],
  ['Ranger_Body', 0.7],
  ['Ranger_Legs', 0.8],
];

/** UAL clips the AnimGraph uses (#10) and the cast/attack sets #12 builds on. */
const CLIPS = [
  // UAL 1
  'Idle_Loop',
  'Idle_Talking_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Sprint_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
  'Roll',
  'Hit_Chest',
  'Hit_Head',
  'Death01',
  'Spell_Simple_Enter',
  'Spell_Simple_Idle_Loop',
  'Spell_Simple_Shoot',
  'Spell_Simple_Exit',
  'Sword_Attack',
  'Sword_Idle',
  'Punch_Jab',
  'Punch_Cross',
  'Pistol_Aim_Neutral',
  'Interact',
  'Crouch_Idle_Loop',
  // #153
  'Swim_Idle_Loop',
  'Swim_Fwd_Loop',
  // #12 ability poses
  'Pistol_Shoot',
  'Pistol_Idle_Loop',
  'Fixing_Kneeling',
  'Push_Loop',
  'Idle_Torch_Loop',
  // UAL 2
  'Hit_Knockback',
  'LayToIdle',
  'Idle_FoldArms_Loop',
  'Idle_Shield_Loop',
  'Idle_Shield_Break',
  'Shield_Dash',
  'Shield_OneShot',
  'Sword_Block',
  'Sword_Dash',
  'Sword_Regular_A',
  'Sword_Regular_B',
  'Sword_Regular_C',
  'Sword_Heavy_Combo',
  'OverhandThrow',
  'NinjaJump_Start',
  'NinjaJump_Idle_Loop',
  'NinjaJump_Land',
  'Yes',
  'Farm_PlantSeed',
  'Melee_Hook',
  'TreeChopping_Loop',
  'Consume',
  // #76 follow-throughs
  'Sword_Regular_A_Rec',
  'Sword_Regular_B_Rec',
  'Melee_Hook_Rec',
];

/** Forward loops the strafe, backpedal and diagonal loops are derived from (#76, #48). */
const DIRECTIONAL: Array<[string, GaitShape]> = [
  ['Walk_Loop', { side: 0.8, back: 0.8, lift: 0.9, clear: 0.03, arms: 0.6, upright: 3 }],
  ['Jog_Fwd_Loop', { side: 0.74, back: 0.7, lift: 0.75, clear: 0.07, arms: 0.5, upright: 16 }],
];

/** Each hero's own gaits (#143), from Mesh2Motion (CC0), in step with ours; worn through `takes` in `src/visuals/vrm/manner.ts`. */
const MOVES: MoveSpec[] = [
  { file: 'walk-female', name: 'Walk_Her', inStepWith: 'Walk_Loop' },
  { file: 'run-female', name: 'Run_Her', inStepWith: 'Walk_Loop' },
  { file: 'walk-relaxed', name: 'Walk_Him', inStepWith: 'Walk_Loop' },
  { file: 'run-anime', name: 'Sprint_Him', inStepWith: 'Walk_Loop' },
  // #207: gestures of the emote wheel (`src/game/emotes.ts`).
  { file: 'greeting', name: 'Emote_Wave' },
  { file: 'bow', name: 'Emote_Bow' },
  { file: 'clapping', name: 'Emote_Clap_Loop' },
  { file: 'cheer-two-arms', name: 'Emote_Cheer_Loop', centred: true },
  { file: 'salute', name: 'Emote_Salute' },
  { file: 'dance-charleston', name: 'Emote_Dance_Loop', centred: true },
  { file: 'sit-ground-idle', name: 'Emote_Sit_Loop' },
  { file: 'confused', name: 'Emote_Puzzled' },
  { file: 'reject', name: 'Emote_No' },
];

/** Bones whose translation tracks survive; every other bone keeps its own rest length. */
const TRANSLATED_BONES = new Set(['root', 'pelvis']);

/* ------------------------------------------------------------------ */
/* Texture recolour                                                     */
/* ------------------------------------------------------------------ */

type Hsl = [number, number, number];
type Rule = { match: (h: number, s: number, l: number) => boolean; to: (h: number, s: number, l: number) => Hsl };

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l];
  const f = (p: number, q: number, t: number): number => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [f(p, q, hue + 1 / 3), f(p, q, hue), f(p, q, hue - 1 / 3)];
}

const between = (v: number, a: number, b: number): boolean => v >= a && v <= b;

/** Class palettes (docs/ART_BIBLE.md): plum + wine for Dawnsworn, crimson for Sunblade, forest-teal for Veilrunner. */
const RECOLOR: Record<string, { source: string; rules: Rule[] }> = {
  'peasant-dawnsworn': {
    source: `${OUTFIT_DIR}/T_Peasant_BaseColor.png`,
    rules: [
      // Dark cloth (vest, trousers) → deep plum.
      { match: (h, s, l) => l < 0.24 && (between(h, 0, 60) || s < 0.2), to: (_h, s, l) => [322, Math.min(0.5, 0.28 + s * 0.5), l * 1.08 + 0.015] },
      // Mid browns → wine.
      { match: (h, s, l) => between(h, 8, 48) && between(l, 0.24, 0.42) && s > 0.2, to: (_h, s, l) => [345, Math.min(0.55, s * 0.95), l * 0.92] },
      // Cream linen → warm ivory.
      { match: (_h, s, l) => l > 0.55 && s < 0.35, to: (h, s, l) => [h * 0.2 + 40 * 0.8, s * 0.7 + 0.08, Math.min(0.92, l * 1.06)] },
    ],
  },
  'peasant-sunblade': {
    source: `${OUTFIT_DIR}/T_Peasant_BaseColor.png`,
    rules: [
      { match: (h, s, l) => l < 0.24 && (between(h, 0, 60) || s < 0.2), to: (_h, s, l) => [352, Math.min(0.62, 0.4 + s * 0.4), l * 1.25 + 0.02] },
      { match: (_h, s, l) => l > 0.55 && s < 0.35, to: (h, s, l) => [h * 0.3 + 36 * 0.7, s * 0.6 + 0.06, Math.min(0.9, l * 1.02)] },
    ],
  },
  'ranger-veilrunner': {
    source: `${OUTFIT_DIR}/T_Ranger_BaseColor.png`,
    rules: [
      // Greens → the forest-teal of the old Veilrunner cloak.
      { match: (h, s) => between(h, 65, 170) && s > 0.12, to: (h, s, l) => [h + 22, s * 0.82, l * 1.04] },
    ],
  },
};

async function recolor(id: string, size: number): Promise<void> {
  const spec = RECOLOR[id];
  const { data, info } = await sharp(spec.source).resize(size, size).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) {
    const [h, s, l] = rgbToHsl(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
    for (const rule of spec.rules) {
      if (!rule.match(h, s, l)) continue;
      const [nh, ns, nl] = rule.to(h, s, l);
      const [r, g, b] = hslToRgb(nh, Math.max(0, Math.min(1, ns)), Math.max(0, Math.min(1, nl)));
      data[i] = Math.round(r * 255);
      data[i + 1] = Math.round(g * 255);
      data[i + 2] = Math.round(b * 255);
      break;
    }
  }
  const out = join(OUT, `tex-${id}.webp`);
  await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .modulate({ saturation: 0.95 })
    .linear([1.03, 1.005, 0.97], [2, 1, 0])
    .webp({ quality: 84 })
    .toFile(out);
  console.log(`build-hero: ${out} ${(statSync(out).size / 1024).toFixed(0)} KB`);
}

/* ------------------------------------------------------------------ */
/* Hero merge                                                           */
/* ------------------------------------------------------------------ */

/** Quaternius sometimes references `X_png.png` while shipping `X.png`. */
async function aliasMissingTextures(dir: string): Promise<void> {
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.png') || file.endsWith('_png.png')) continue;
    const alias = join(dir, file.replace(/\.png$/, '_png.png'));
    if (!existsSync(alias)) await copyFile(join(dir, file), alias);
  }
}

function tagFor(name: string, fallback: string): string {
  if (name.startsWith('Eyebrows')) return 'brows';
  if (name.startsWith('Eyes')) return 'eyes';
  return fallback;
}

function meshNodes(doc: Document): Node[] {
  return doc.getRoot().listNodes().filter((node) => node.getMesh());
}

/** Tag mesh nodes and materials, drop non-colour maps (toon shading needs only albedo). */
function prepare(doc: Document, tag: string, skip: string[] = []): void {
  for (const node of meshNodes(doc)) {
    const name = node.getName();
    if (skip.some((part) => name.includes(part))) {
      node.getMesh()?.dispose();
      node.dispose();
      continue;
    }
    node.setName(`${tagFor(name, tag)}-${name}`);
    // Vertex colours are unused by the toon materials.
    for (const prim of node.getMesh()?.listPrimitives() ?? []) prim.setAttribute('COLOR_0', null);
  }
  for (const material of doc.getRoot().listMaterials()) {
    material.setName(`${tag}-${material.getName()}`);
    material.setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null);
    // Outfit atlases ship separately, recoloured per class (tex-*.webp); skin
    // materials (MI_Regular_*) keep their own texture.
    if (/MI_(Peasant|Ranger)/.test(material.getName())) material.setBaseColorTexture(null);
  }
}

/** Merge `part` into `target` and rebind its skins to the target's joints by name. */
function mergeOnto(target: Document, part: Document): void {
  const root = target.getRoot();
  const bodySkin = root.listSkins()[0];
  const joints = new Map(bodySkin.listJoints().map((joint) => [joint.getName(), joint]));
  const armature = root.listScenes()[0].listChildren()[0];
  const before = new Set(root.listSkins());
  const scenesBefore = new Set(root.listScenes());
  mergeDocuments(target, part);
  for (const skin of root.listSkins()) {
    if (before.has(skin)) continue;
    for (const joint of skin.listJoints()) {
      const replacement = joints.get(joint.getName());
      if (!replacement) throw new Error(`build-hero: joint ${joint.getName()} missing on the body skeleton`);
      skin.swap(joint, replacement);
    }
    skin.setSkeleton(bodySkin.getSkeleton());
  }
  for (const scene of root.listScenes()) {
    if (scenesBefore.has(scene)) continue;
    // Collect first: re-parenting while traversing skips siblings.
    const nodes: Node[] = [];
    scene.traverse((node) => nodes.push(node));
    for (const node of nodes) if (node.getMesh()) armature.addChild(node);
    for (const node of nodes) if (!node.getMesh()) node.dispose();
    scene.dispose();
  }
}

function simplifyMeshes(doc: Document): Transform {
  return () => {
    for (const node of meshNodes(doc)) {
      const name = node.getName();
      const ratio = SIMPLIFY.find(([part]) => name.includes(part))?.[1] ?? 1;
      if (ratio >= 1) continue;
      for (const prim of node.getMesh()!.listPrimitives()) {
        simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error: 0.01, lockBorder: true });
      }
    }
  };
}

function triangles(doc: Document): Record<string, number> {
  const out: Record<string, number> = {};
  for (const node of meshNodes(doc)) {
    let count = 0;
    for (const prim of node.getMesh()!.listPrimitives()) count += (prim.getIndices()?.getCount() ?? 0) / 3;
    out[node.getName()] = count;
  }
  return out;
}

async function buildHero(spec: HeroSpec): Promise<void> {
  const io = await createIO();
  await aliasMissingTextures(dirname(spec.body));
  const doc = await io.read(spec.body);
  prepare(doc, 'body');
  for (const part of spec.parts) {
    await aliasMissingTextures(dirname(part.file));
    const partDoc = await io.read(part.file);
    prepare(partDoc, part.tag, part.skip);
    mergeOnto(doc, partDoc);
  }
  await MeshoptSimplifier.ready;
  // Materials are not deduplicated: the untextured peasant and ranger
  // materials would merge and lose their per-class atlas at runtime.
  const dedupData = dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] });
  await doc.transform(
    unpartition(),
    dedupData,
    // keepAttributes: outfit UVs feed atlases bound at runtime, not in the file.
    prune({ keepAttributes: true }),
    weld(),
    simplifyMeshes(doc),
    dedupData,
    prune({ keepAttributes: true }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 84 }),
    // UVs stay float: outfit materials have no texture to carry a dequantize transform.
    quantize({ pattern: /^(POSITION|NORMAL|TANGENT|JOINTS|WEIGHTS)/ }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }),
  );
  const out = join(OUT, `${spec.id}.glb`);
  await io.write(out, doc);
  const tris = triangles(doc);
  console.log(`build-hero: ${out} ${(statSync(out).size / 1024).toFixed(0)} KB`);
  for (const [name, count] of Object.entries(tris)) console.log(`  ${name.padEnd(36)} ${count}`);
}

/** Drop translation (except root/pelvis) and scale tracks so clips keep each body's proportions. */
function boneRotationsOnly(): Transform {
  return (doc: Document) => {
    let removed = 0;
    for (const animation of doc.getRoot().listAnimations()) {
      for (const channel of animation.listChannels()) {
        const node = channel.getTargetNode();
        const path = channel.getTargetPath();
        if (path === 'scale' || (path === 'translation' && !TRANSLATED_BONES.has(node?.getName() ?? ''))) {
          channel.getSampler()?.dispose();
          channel.dispose();
          removed++;
        }
      }
    }
    console.log(`build-hero: dropped ${removed} translation/scale channels`);
  };
}

/**
 * Store rotation keys as normalized int16 (glTF allows it for rotation
 * outputs; GLTFLoader dequantizes), and pelvis/root translation stays float.
 */
function quantizeRotations(): Transform {
  return (doc: Document) => {
    const done = new Set<unknown>();
    for (const animation of doc.getRoot().listAnimations()) {
      for (const channel of animation.listChannels()) {
        if (channel.getTargetPath() !== 'rotation') continue;
        const output = channel.getSampler()?.getOutput();
        if (!output || done.has(output) || output.getComponentType() !== 5126) continue;
        done.add(output);
        const src = output.getArray() as Float32Array;
        const dst = new Int16Array(src.length);
        for (let i = 0; i < src.length; i++) dst[i] = Math.round(Math.max(-1, Math.min(1, src[i])) * 32767);
        output.setArray(dst).setNormalized(true);
      }
    }
  };
}

async function buildAnims(): Promise<void> {
  const io = await createIO();
  const doc = await io.read(UAL1);
  if (existsSync(UAL2)) {
    const second = await io.read(UAL2);
    // Keep UAL 2's clips; its skeleton matches UAL 1 exactly (verified rest pose).
    const before = new Set(doc.getRoot().listScenes());
    mergeDocuments(doc, second);
    const joints = new Map(
      doc
        .getRoot()
        .listSkins()[0]
        .listJoints()
        .map((joint) => [joint.getName(), joint]),
    );
    for (const animation of doc.getRoot().listAnimations()) {
      for (const channel of animation.listChannels()) {
        const node = channel.getTargetNode();
        const replacement = node ? joints.get(node.getName()) : undefined;
        if (node && replacement && node !== replacement) channel.setTargetNode(replacement);
      }
    }
    for (const scene of doc.getRoot().listScenes()) {
      if (before.has(scene)) continue;
      const nodes: Node[] = [];
      scene.traverse((node) => nodes.push(node));
      for (const node of nodes) node.dispose();
      scene.dispose();
    }
  } else {
    console.warn('build-hero: UAL 2 not found; building anims.glb from UAL 1 only.');
  }
  let derived = 0;
  for (const [source, shape] of DIRECTIONAL) {
    for (const direction of DIRECTIONS) {
      addDirectional(doc, source, direction, shape);
      derived++;
    }
  }
  const own = await readMoves(readFileSync(UAL1), MOVES);
  addClips(doc, own);
  // Clips only: no mannequin mesh or skin.
  for (const node of doc.getRoot().listNodes()) {
    node.getMesh()?.dispose();
    node.setSkin(null);
  }
  const keep = new Set(CLIPS);
  for (const animation of doc.getRoot().listAnimations().slice(0, -(derived + own.length))) {
    if (!keep.has(animation.getName())) disposeAnimation(animation);
  }
  for (const skin of doc.getRoot().listSkins()) skin.dispose();
  await doc.transform(unpartition(), boneRotationsOnly(), resample({ tolerance: 4e-4 }), stripStaticTracks(), quantizeRotations(), dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }), prune());
  const out = join(OUT, 'anims.glb');
  await io.write(out, doc);
  const names = doc.getRoot().listAnimations().map((animation) => animation.getName());
  console.log(`build-hero: ${out} ${(statSync(out).size / 1024).toFixed(0)} KB · ${names.length} clips`);
  const missing = CLIPS.filter((name) => !names.includes(name));
  if (missing.length) console.warn(`build-hero: missing clips ${missing.join(', ')}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const want = (id: string): boolean => only.length === 0 || only.includes(id);
  for (const id of Object.keys(RECOLOR)) if (want('textures')) await recolor(id, 1024);
  for (const hero of HEROES) if (want(hero.id)) await buildHero(hero);
  if (want('anims')) await buildAnims();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
