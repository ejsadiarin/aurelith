/**
 * One skinned hero (#10): a Quaternius Universal Base Character with its
 * modular outfits and hair, all skinned to one UAL skeleton, plus AURELITH's
 * procedural identity kit (cape, skirt, circlet, armour, weapons) attached to
 * the same bones. Animated by an AnimGraph over the UAL 1 + 2 clips.
 *
 * Origin at the feet, facing +Z.
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import type { ClassId, HeroId } from '../../game/types';
import { AnimGraph, type GraphInput } from './AnimGraph';
import { FootIk, type GroundSampler } from './FootIk';
import type { HeroMaterials } from './heroMaterials';
import { buildClassKits, type ClassKits, type KitContext } from './procedural/Gear';
import { SkinnedCape } from './procedural/Cape';

const _hand = new THREE.Quaternion();
const _rigid = new THREE.Quaternion();
const _upright = new THREE.Quaternion();

export type OutfitTexture = 'dawnsworn' | 'sunblade' | 'veilrunner';

export interface HeroSource {
  /** A private clone of the hero GLTF scene (SkeletonUtils). */
  scene: THREE.Object3D;
  /** UAL clips. */
  clips: readonly THREE.AnimationClip[];
  /** The clip file's own skeleton root (for the mannequin's pelvis height). */
  clipRoot: THREE.Object3D;
  textures: Partial<Record<OutfitTexture, THREE.Texture>>;
}

type Part = 'body' | 'eyes' | 'brows' | 'hair' | 'peasant' | 'ranger';
const PARTS: readonly Part[] = ['body', 'eyes', 'brows', 'hair', 'peasant', 'ranger'];

const CLASS_OUTFIT: Record<ClassId, { part: 'peasant' | 'ranger'; texture: OutfitTexture }> = {
  mage: { part: 'peasant', texture: 'dawnsworn' },
  warrior: { part: 'peasant', texture: 'sunblade' },
  ranger: { part: 'ranger', texture: 'veilrunner' },
};

/** Per-hero look: hair and skin tint over the CC0 base textures (ART_BIBLE palette). */
const LOOK: Record<HeroId, { hair: number; hairShade: number; skin: number; eyes: number }> = {
  seraphine: { hair: 0xffe7a8, hairShade: 0xc79a52, skin: 0xfff0e6, eyes: 0x9fe8dc },
  elian: { hair: 0xd9824a, hairShade: 0x7a3a1c, skin: 0xfbe6d6, eyes: 0xb9d7ff },
};

export interface RigInput extends GraphInput {
  /** Hero-local velocity (x right, z forward), m/s, for cloth. */
  localVelocityX: number;
  localVelocityZ: number;
  elapsed: number;
  /** 0..1 held charge: the cape lifts on the gathered energy (#12). */
  charge?: number;
}

export class HeroRig {
  readonly root = new THREE.Group();
  readonly bones = new Map<string, THREE.Bone>();
  readonly graph: AnimGraph;
  readonly focus: Record<ClassId, THREE.Object3D>;
  /** Left palm (spell glow / handAnchor). */
  readonly palm: THREE.Object3D;
  private readonly model: THREE.Object3D;
  readonly footIk: FootIk;
  private readonly parts: Record<Part, THREE.Object3D[]> = { body: [], eyes: [], brows: [], hair: [], peasant: [], ranger: [] };
  private readonly outfitMaterials: Record<'peasant' | 'ranger', THREE.MeshToonMaterial[]> = { peasant: [], ranger: [] };
  private readonly kits: ClassKits;
  private readonly capes: Partial<Record<ClassId, SkinnedCape>> = {};
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly textures: Partial<Record<OutfitTexture, THREE.Texture>>;
  private classId: ClassId = 'mage';
  private uprightW = 0;

  constructor(
    readonly hero: HeroId,
    source: HeroSource,
    mats: HeroMaterials,
  ) {
    this.root.name = `hero-${hero}`;
    this.model = source.scene;
    this.textures = source.textures;
    this.root.add(this.model);
    this.model.updateMatrixWorld(true);

    this.model.traverse((object) => {
      if ((object as THREE.Bone).isBone) this.bones.set(object.name, object as THREE.Bone);
    });
    this.collectParts(mats);

    // Clips were authored on the UAL mannequin; scale pelvis travel to this body.
    const heroPelvis = this.bones.get('pelvis');
    const mannequinPelvis = source.clipRoot.getObjectByName('pelvis');
    source.clipRoot.updateMatrixWorld(true);
    const heroY = heroPelvis ? heroPelvis.getWorldPosition(new THREE.Vector3()).y : 1;
    const mannequinY = mannequinPelvis ? mannequinPelvis.getWorldPosition(new THREE.Vector3()).y : heroY;
    const pelvisScale = mannequinY > 0.01 ? heroY / mannequinY : 1;

    const context: KitContext = { hero, bones: this.bones, mats, model: this.model };
    this.kits = buildClassKits(context);
    this.focus = { mage: this.kits.mage.focus, warrior: this.kits.warrior.focus, ranger: this.kits.ranger.focus };
    this.palm = this.kits.palm;
    for (const id of ['mage', 'warrior', 'ranger'] as const) {
      const spec = this.kits[id].cape;
      if (spec) this.capes[id] = new SkinnedCape(context, spec);
    }

    this.graph = new AnimGraph(this.model, source.clips, pelvisScale);
    this.footIk = new FootIk(this.model, this.bones);
    const pelvis = this.bones.get('pelvis');
    this.graph.protect(this.footIk.touched, pelvis ? [pelvis] : []);
    this.model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Skinned bounds are computed in bind pose; clips stay near it, and the
      // hero is always on screen, so skip the per-frame cull test.
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    });
    this.setClass('mage');
  }

  setClass(classId: ClassId): void {
    this.classId = classId;
    const outfit = CLASS_OUTFIT[classId];
    for (const part of ['peasant', 'ranger'] as const) {
      const visible = part === outfit.part;
      for (const object of this.parts[part]) object.visible = visible;
    }
    // Veilrunner keeps the hood down so the hair reads.
    for (const object of this.parts.ranger) if (/Head_Hood/.test(object.name)) object.visible = false;
    const texture = this.textures[outfit.texture] ?? null;
    for (const material of this.outfitMaterials[outfit.part]) {
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
    }
    // Hide every kit first: shared pieces (the circlet) belong to several.
    for (const id of ['mage', 'warrior', 'ranger'] as const) {
      for (const object of this.kits[id].objects) object.visible = false;
      const cape = this.capes[id];
      if (cape) cape.mesh.visible = id === classId;
    }
    for (const object of this.kits[classId].objects) object.visible = true;
    this.graph.setClass(classId);
  }

  update(dt: number, input: RigInput): void {
    this.graph.update(dt, input);
    this.footIk.update(dt, {
      weight: input.grounded && input.flight < 0.1 && this.graph.feetPlanted ? 1 : 0,
      idle: input.speed < 0.05 && this.graph.state === 'loco',
    });
    this.stabilize(dt);
    this.capes[this.classId]?.update(dt, input);
  }

  /** Ease a held staff/bow toward upright so it doesn't swing with every arm pump. */
  private stabilize(dt: number): void {
    const upright = this.kits[this.classId].upright;
    if (!upright || !upright.object.parent) return;
    const state = this.graph.state;
    const grounded = state === 'death' || state === 'knockdown';
    const target = grounded ? 0 : upright.weight * (this.graph.upperActive ? 0.3 : 1);
    this.uprightW = damp(this.uprightW, target, 8, dt);
    const hand = upright.object.parent;
    hand.getWorldQuaternion(_hand);
    _rigid.copy(_hand).multiply(upright.rest);
    this.root.getWorldQuaternion(_upright).multiply(upright.target);
    _rigid.slerp(_upright, this.uprightW);
    upright.object.quaternion.copy(_hand.invert()).multiply(_rigid);
  }

  /** The active class's weapon tip (smears), if it swings one. */
  get tip(): THREE.Object3D | null {
    return this.kits[this.classId].tip ?? null;
  }

  setGround(sampler: GroundSampler | null): void {
    this.footIk.ground = sampler;
  }

  /** Foot ball/ankle world positions and sole clearances (metrics, debug API). */
  feet(): { l: number[]; r: number[]; clearance: number[]; ball: number[] } {
    const pos = (name: string): number[] => {
      const bone = this.bones.get(name);
      if (!bone) return [0, 0, 0];
      const p = bone.getWorldPosition(new THREE.Vector3());
      return [p.x, p.y, p.z];
    };
    return { l: pos('ball_l'), r: pos('ball_r'), clearance: this.footIk.clearances, ball: this.footIk.ballClearances };
  }

  /** Visible triangles (one hero, one class kit). */
  triangleCount(): number {
    let count = 0;
    this.root.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const index = mesh.geometry.getIndex();
      const position = mesh.geometry.getAttribute('position');
      count += index ? index.count / 3 : position ? position.count / 3 : 0;
    });
    return Math.floor(count);
  }

  dispose(): void {
    this.graph.dispose();
    for (const cape of Object.values(this.capes)) cape?.dispose();
    this.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    for (const material of this.ownedMaterials) material.dispose();
    this.root.removeFromParent();
  }

  /** Tag meshes by node prefix and swap the GLTF PBR materials for toon ones. */
  private collectParts(mats: HeroMaterials): void {
    const look = LOOK[this.hero];
    const converted = new Map<THREE.Material, THREE.MeshToonMaterial>();
    const meshes: THREE.Mesh[] = [];
    this.model.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    for (const mesh of meshes) {
      const part = partOf(mesh);
      if (!part) continue;
      this.parts[part].push(mesh);
      if (part === 'body' && (mesh as THREE.SkinnedMesh).isSkinnedMesh) trimBody(mesh as THREE.SkinnedMesh);
      const source = mesh.material as THREE.MeshStandardMaterial;
      let material = converted.get(source);
      if (!material) {
        material = new THREE.MeshToonMaterial({
          color: source.color,
          map: source.map,
          gradientMap: part === 'body' ? mats.skinGradient : mats.gradient,
          transparent: source.transparent,
          alphaTest: source.alphaTest,
          side: part === 'hair' || part === 'brows' ? THREE.DoubleSide : source.side,
        });
        material.name = source.name;
        if (part === 'hair' || part === 'brows') material.color.setHex(look.hair);
        if (part === 'body' || /Regular/.test(source.name)) material.color.setHex(look.skin);
        if (part === 'eyes') material.color.setHex(look.eyes).lerp(new THREE.Color(1, 1, 1), 0.55);
        if ((part === 'peasant' || part === 'ranger') && !/Regular/.test(source.name)) {
          material.color.setHex(0xffffff);
          this.outfitMaterials[part].push(material);
        }
        converted.set(source, material);
        this.ownedMaterials.push(material);
        source.dispose();
      }
      mesh.material = material;
    }
  }
}

/**
 * Quaternius outfits replace body parts rather than layer over them (their
 * arms carry the hands), so keep only the head, neck and collar of the base
 * body: everything else would poke through the clothes.
 */
function trimBody(mesh: THREE.SkinnedMesh): void {
  const geometry = mesh.geometry;
  const index = geometry.getIndex();
  const skinIndex = geometry.getAttribute('skinIndex');
  const skinWeight = geometry.getAttribute('skinWeight');
  const position = geometry.getAttribute('position');
  if (!index || !skinIndex || !skinWeight || !position) return;
  const bones = mesh.skeleton.bones;
  const keepBone = new Set<number>();
  const collarBone = bones.findIndex((bone) => bone.name === 'spine_03');
  bones.forEach((bone, i) => {
    if (bone.name === 'Head' || bone.name === 'neck_01') keepBone.add(i);
  });
  const neck = bones.find((bone) => bone.name === 'neck_01');
  const neckY = neck ? neck.getWorldPosition(new THREE.Vector3()).y : Infinity;
  const vertex = new THREE.Vector3();
  const keepVertex = new Uint8Array(position.count);
  for (let v = 0; v < position.count; v++) {
    let best = -1;
    let bestW = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(v, k);
      if (w > bestW) {
        bestW = w;
        best = skinIndex.getComponent(v, k);
      }
    }
    vertex.fromBufferAttribute(position, v).applyMatrix4(mesh.bindMatrix);
    keepVertex[v] = keepBone.has(best) || (best === collarBone && vertex.y > neckY - 0.07) ? 1 : 0;
  }
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (keepVertex[a] || keepVertex[b] || keepVertex[c]) kept.push(a, b, c);
  }
  geometry.setIndex(kept);
}

function partOf(mesh: THREE.Object3D): Part | null {
  for (let object: THREE.Object3D | null = mesh; object; object = object.parent) {
    const prefix = object.name.split('-')[0] as Part;
    if (PARTS.includes(prefix)) return prefix;
  }
  return null;
}
