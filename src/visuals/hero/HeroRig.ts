/**
 * One skinned hero (#10): a Quaternius Universal Base Character with its
 * modular outfits and hair, all skinned to one UAL skeleton, plus AURELITH's
 * procedural identity kit (cape, skirt, circlet, armour, weapons) attached to
 * the same bones. Animated by an AnimGraph over the UAL 1 + 2 clips.
 *
 * Origin at the feet, facing +Z.
 */
import type { SuitModel } from '../armour/wear';
import type { Mood } from '../vrm/VrmFace';
import { DizzyPose } from '../anim/Dizzy';
import { FAMILY, type WeaponFamily } from '../../game/builds';
import type { Stance } from '../../game/stance';
import * as THREE from 'three';
import type { ClassId, HeroId } from '../../game/types';
import { AnimGraph, type GraphInput } from './AnimGraph';
import type { Saddle } from './SaddlePose';
import type { Rest } from './RestPose';
import { PetHand, type Stroke } from './PetHand';
import { FootIk, type GroundSampler } from './FootIk';
import { createWeaponLook, type HeroMaterials } from './heroMaterials';
import type { NamedSteel } from './procedural/NamedBlade';
import { WeaponDress, type WeaponModels } from './procedural/WeaponModels';
import { GripTurn } from './GripTurn';
import { ScabbardHold } from './ScabbardHold';
import { UprightHold } from './UprightHold';
import { WeaponPose, type SwingState } from './WeaponPose';
import { WeaponCarry } from './WeaponCarry';
import { buildArms, showArms, type Arms } from './procedural/Arms';
import { buildClassKits, type ClassKits, type KitContext } from './procedural/Gear';
import { SpringCloth } from './procedural/Cape';
import { rigHairStrands } from './procedural/HairStrands';
import { SpringBones, type SpringCollider } from '../anim/SpringBones';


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

/** The weapon a kit carries when none is named (hero lab, class swaps). */
export const KIT_WEAPON: Record<ClassId, WeaponFamily> = { mage: 'staff', warrior: 'longsword', ranger: 'bow' };

export interface RigInput extends GraphInput {
  /** Hero-local velocity (x right, z forward), m/s, for cloth. */
  localVelocityX: number;
  localVelocityZ: number;
  elapsed: number;
  /** 0..1 held charge: the cape lifts on the gathered energy (#12). */
  charge?: number;
  /** 0..1 of a spell in hand: the weapon's light swells with it (#152). */
  glow?: number;
  /** Air acting on hair and cloth: wind minus body velocity, scaled (m/s², world). */
  airflow: THREE.Vector3;
  /** #89: the weapon's own choreography, while a basic attack plays. */
  swing?: SwingState | null;
  /** #109: the bowstring is in the hand; the bow is held on its target. */
  bow?: { nocked: boolean; aimed: boolean };
  /** #148: an animal's head under the free hand. */
  stroke?: Stroke;
  /** #239: in the saddle. */
  saddle?: Saddle;
  /** #236: on a couch or a bed. */
  rest?: Rest;
  /** Seconds of a stun still to come. */
  stunned?: number;
  /** #153: wet up to this height over the feet (m), and how much, 0…1. */
  wet?: { height: number; amount: number };
  /** #95: whether the weapon is in hand or put away (absent: in hand). */
  stance?: Stance;
  /** #261: false for bodies whose clothes throw no shade on each other (rivals). */
  selfShade?: boolean;
  /** What the hero is doing, for a face that can show it (#75). */
  mood?: Mood;
}

/**
 * A skinned hero as the `Mage` facade drives it: the Quaternius `HeroRig`
 * below, or a VRM (`visuals/vrm/VrmHeroRig`, #75). Bones carry UAL names.
 */
export interface HeroBody {
  readonly root: THREE.Group;
  readonly bones: ReadonlyMap<string, THREE.Bone>;
  readonly graph: AnimGraph;
  readonly footIk: FootIk;
  /** Spell origin of the held weapon. */
  readonly focus: THREE.Object3D;
  /** #176: that of any weapon worn, in the hand or not; where the hands themselves are the weapon, the palm of `hand`. */
  focusOf(family: WeaponFamily, hand: 'l' | 'r'): THREE.Object3D;
  /** #285: a blade with a name on it (`NamedBlade.ts`); the older rig has none. */
  nameBlade?(steel: NamedSteel | null): void;
  /** Left palm (spell glow / handAnchor). */
  readonly palm: THREE.Object3D;
  /** #152: the held weapon is a model that carries its own crystal and light. */
  readonly dressed: boolean;
  /** The held weapon's tip (smears). */
  readonly tip: THREE.Object3D | null;
  /** The left blade's tip, for a pair (#89). */
  readonly offTip: THREE.Object3D | null;
  /** #109: the point of the arrow on the bowstring (world), if there is one. */
  nockedPoint(out: THREE.Vector3): boolean;
  /** Spring-bone cost of the last frame, ms. */
  readonly springMs: number;
  /** #149: the colours of the clothes, on the rigs that have a choice. */
  dye?: string;
  /** Own colours for the parts of the clothes (`PARTS`); none: as dyed. */
  paint?(colours: ReadonlyArray<string | null>): void;
  /** #295: armour in place of the clothes (null: none), with or without its helmet, on the rigs whose bones it fits. */
  wearSuit?(model: SuitModel | null, helmet?: boolean): void;
  /** #223: a flash over the whole body, and the colour of a state, on the rigs that can show them. */
  readonly look?: { flash(color: number, strength: number): void; wear(color: number, amount: number): void };
  /** Expressions, on the rigs that have a face to move (debug API). */
  readonly faceState?: Record<string, number | string>;
  /** The kit, plus the weapon family and shield actually worn (#88). */
  setClass(classId: ClassId, family?: WeaponFamily, shield?: boolean, second?: WeaponFamily | null): void;
  /** #160: use one of the two weapons worn; the clothes stay those of `first`. */
  take(family: WeaponFamily, other: WeaponFamily | null, first: WeaponFamily): void;
  setGround(sampler: GroundSampler | null): void;
  update(dt: number, input: RigInput): void;
  resetSprings(): void;
  feet(): { l: number[]; r: number[]; clearance: number[]; ball: number[]; twist: number[] };
  dispose(): void;
}

export class HeroRig implements HeroBody {
  readonly root = new THREE.Group();
  readonly bones = new Map<string, THREE.Bone>();
  readonly graph: AnimGraph;
  /** Left palm (spell glow / handAnchor). */
  readonly palm: THREE.Object3D;
  private readonly model: THREE.Object3D;
  readonly footIk: FootIk;
  private readonly parts: Record<Part, THREE.Object3D[]> = { body: [], eyes: [], brows: [], hair: [], peasant: [], ranger: [] };
  private readonly outfitMaterials: Record<'peasant' | 'ranger', THREE.MeshToonMaterial[]> = { peasant: [], ranger: [] };
  private readonly kits: ClassKits;
  private readonly cloths: Record<ClassId, SpringCloth[]> = { mage: [], warrior: [], ranger: [] };
  /** Secondary motion (#13): hair always, plus the active class's cloths. */
  private readonly hairSprings = new SpringBones();
  private readonly classSprings: Record<ClassId, SpringBones> = { mage: new SpringBones(), warrior: new SpringBones(), ranger: new SpringBones() };
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly textures: Partial<Record<OutfitTexture, THREE.Texture>>;
  private classId: ClassId = 'mage';
  private readonly arms: Arms;
  private readonly stringAt = new THREE.Vector3();
  private readonly upright = new UprightHold();
  private readonly weaponPose: WeaponPose;
  private readonly carry: WeaponCarry;
  private readonly scabbard = new ScabbardHold();
  private readonly grip = new GripTurn();
  private family: WeaponFamily = 'staff';
  private readonly dress: WeaponDress | null = null;

  constructor(
    readonly hero: HeroId,
    source: HeroSource,
    mats: HeroMaterials,
    weapons: WeaponModels | null = null,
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

    if (weapons) {
      const look = createWeaponLook(mats.gradient);
      this.ownedMaterials.push(look.surface);
      this.dress = new WeaponDress(weapons, look);
    }
    const context: KitContext = { hero, bones: this.bones, mats, model: this.model, dress: this.dress ?? undefined };
    this.kits = buildClassKits(context);
    this.arms = buildArms(context);
    this.weaponPose = new WeaponPose(context);
    this.carry = new WeaponCarry(context, this.arms);
    this.palm = this.kits.palm;
    const colliders = this.buildColliders();
    for (const id of ['mage', 'warrior', 'ranger'] as const) {
      for (const spec of this.kits[id].cloths) {
        const cloth = new SpringCloth(context, spec);
        cloth.register(this.classSprings[id]);
        this.cloths[id].push(cloth);
      }
      for (const collider of colliders) this.classSprings[id].addCollider(collider);
    }
    this.rigHair(colliders);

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

  setClass(classId: ClassId, family: WeaponFamily = KIT_WEAPON[classId], shield = family === 'longsword', second: WeaponFamily | null = null): void {
    this.classId = classId;
    this.family = family;
    this.other = second;
    this.shieldWorn = shield;
    showArms(this.arms, family, shield, second);
    this.weaponPose.shield = this.arms.shield.visible;
    this.carry.show(family, second);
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
      for (const cloth of this.cloths[id]) cloth.mesh.visible = id === classId;
    }
    for (const object of this.kits[classId].objects) object.visible = true;
    this.graph.setClass(classId);
    const { fists } = this.arms.families[family];
    this.graph.setGrip(fists.r, fists.l || this.arms.shield.visible);
    this.classSprings[classId].reset();
  }

  private petHand: PetHand | null = null;

  /** The weapon worn while the other is in use (#160). */
  private other: WeaponFamily | null = null;
  private shieldWorn = false;

  take(family: WeaponFamily, other: WeaponFamily | null, first: WeaponFamily): void {
    this.family = family;
    this.other = other;
    showArms(this.arms, family, this.shieldWorn, other);
    this.weaponPose.shield = this.arms.shield.visible;
    this.weaponPose.change();
    this.carry.handOver();
    this.carry.show(first, family === first ? other : family);
    this.graph.setClass(FAMILY[family].kit);
    const { fists } = this.arms.families[family];
    this.graph.setGrip(fists.r, fists.l || this.arms.shield.visible);
  }

  private dizzy: DizzyPose | null = null;

  update(dt: number, input: RigInput): void {
    const swing = input.swing ?? null;
    this.graph.shapeHands(this.weaponPose.shape('r', swing), this.weaponPose.shape('l', swing));
    this.graph.relaxed = input.stance?.relaxed ?? false;
    this.graph.stepLength = this.footIk.slope.stride;
    this.graph.update(dt, input);
    this.weaponPose.body(dt, swing, this.graph, this.root);
    this.petHand?.lean(this.root);
    this.footIk.update(dt, {
      weight: input.grounded && input.flight < 0.1 && this.graph.feetPlanted ? 1 : 0,
      idle: input.speed < 0.05 && this.graph.state === 'loco',
    });
    const arm = this.arms.families[this.family];
    this.weaponPose.sheathed = this.carry.atHip(this.family, this.other);
    this.weaponPose.arms(dt, this.graph.relaxed ? undefined : arm.twoHand, swing, this.graph, input.speed, this.root, this.graph.relaxed && this.family !== 'staff' && this.family !== 'spear' ? undefined : arm.run, input.wanted);
    this.upright.update(dt, arm, this.graph, this.root, this.weaponPose.weight);
    if (input.stance) this.carry.update(dt, input.stance, this.family, this.graph, this.root, this.other, swing, this.weaponPose.weight);
    if (this.graph.state === 'emote') this.graph.setGrip(false, false);
    this.grip.update(dt, this.family === 'twinblades' ? arm.held[1] : undefined, swing);
    this.scabbard.update(dt, arm, swing);
    if (this.family === 'bow') this.arms.bow.update(dt, input.bow?.nocked ?? false, this.arms.stringHand.getWorldPosition(this.stringAt), input.bow?.aimed ?? false, this.root);
    (this.petHand ??= new PetHand(this.bones)).update(dt, input.stroke, this.root);
    const reeling = (input.stunned ?? 0) > 0;
    if (reeling || this.dizzy) (this.dizzy ??= new DizzyPose((name) => this.bones.get(name))).lay(dt, reeling, input.elapsed);
    const springs = this.classSprings[this.classId];
    // One world-matrix refresh for the posed skeleton; the springs walk their
    // chains from here without recursive updates (parents first: the root moved).
    this.root.updateWorldMatrix(true, true);
    this.dress?.update(dt, this.family, input.stance?.drawn ?? 1, input.glow ?? 0);
    for (const system of [this.hairSprings, springs]) {
      system.force.copy(input.airflow);
      system.lift = (input.charge ?? 0) * 28;
      system.update(dt);
    }
  }

  /** Snap hair and cloth back onto the pose (teleport, respawn). */
  resetSprings(): void {
    this.weaponPose.reset();
    this.model.updateMatrixWorld(true);
    this.hairSprings.reset();
    this.classSprings[this.classId].reset();
  }

  /** Spring-bone cost of the last frame, ms (debug/metrics). */
  get springMs(): number {
    return this.hairSprings.lastMs + this.classSprings[this.classId].lastMs;
  }

  /** Body colliders so hair and cloth don't pass through the hero. */
  private buildColliders(): SpringCollider[] {
    const out: SpringCollider[] = [];
    const at = (name: string, world: THREE.Vector3, radius: number, tailWorld?: THREE.Vector3): void => {
      const bone = this.bones.get(name);
      if (!bone) return;
      bone.updateWorldMatrix(true, false);
      out.push({ bone, offset: bone.worldToLocal(world.clone()), radius, tail: tailWorld ? bone.worldToLocal(tailWorld.clone()) : undefined });
    };
    const pos = (name: string): THREE.Vector3 => this.bones.get(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
    const head = pos('Head');
    at('Head', head.clone().add(new THREE.Vector3(0, 0.05, 0.01)), 0.075);
    at('neck_01', pos('neck_01'), 0.05, head);
    at('spine_02', pos('spine_02'), 0.11, pos('spine_03').add(new THREE.Vector3(0, 0.08, 0)));
    at('pelvis', pos('pelvis'), 0.14);
    for (const side of ['l', 'r'] as const) {
      at(`thigh_${side}`, pos(`thigh_${side}`), 0.075, pos(`calf_${side}`));
      at(`calf_${side}`, pos(`calf_${side}`), 0.055, pos(`foot_${side}`));
      at(`upperarm_${side}`, pos(`upperarm_${side}`), 0.055);
    }
    return out;
  }

  /** Strand chains for the long hair (#13); short hair stays rigid. */
  private rigHair(colliders: SpringCollider[]): void {
    const head = this.bones.get('Head');
    const hair = this.parts.hair.find((mesh) => (mesh as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh | undefined;
    if (!head || !hair) return;
    const long = this.hero === 'seraphine';
    const strands = rigHairStrands(hair, head, {
      angles: long ? [-150, -105, -60, 60, 105, 150, 180] : [-140, 140, 180],
      joints: long ? 3 : 2,
      radius: 0.075,
      frontStiff: long ? 0.8 : 1,
    });
    if (!strands) return;
    const settings = long
      ? { stiffness: 1.1, drag: 0.38, gravity: 0.45, hitRadius: 0.015, windScale: 0.35 }
      : { stiffness: 2.4, drag: 0.5, gravity: 0.2, hitRadius: 0.012, windScale: 0.2 };
    for (const strand of strands) this.hairSprings.addChain(strand, settings, 0.04);
    for (const collider of colliders) this.hairSprings.addCollider(collider);
  }

  focusOf(family: WeaponFamily, hand: 'l' | 'r'): THREE.Object3D {
    const arm = this.arms.families[family];
    return (hand === 'l' && arm.leftFocus) || arm.focus;
  }

  get focus(): THREE.Object3D {
    return this.arms.families[this.family].focus;
  }

  get dressed(): boolean {
    return this.dress?.has(this.family) ?? false;
  }

  get tip(): THREE.Object3D | null {
    return this.arms.families[this.family].tip;
  }

  /** #109: the point of the arrow on the string. */
  nockedPoint(out: THREE.Vector3): boolean {
    return this.family === 'bow' && this.arms.bow.point(out);
  }

  get offTip(): THREE.Object3D | null {
    return this.arms.families[this.family].offTip ?? null;
  }

  setGround(sampler: GroundSampler | null): void {
    this.footIk.ground = sampler;
  }

  /** Foot ball/ankle world positions and sole clearances (metrics, debug API). */
  feet(): { l: number[]; r: number[]; clearance: number[]; ball: number[]; twist: number[] } {
    const pos = (name: string): number[] => {
      const bone = this.bones.get(name);
      if (!bone) return [0, 0, 0];
      const p = bone.getWorldPosition(new THREE.Vector3());
      return [p.x, p.y, p.z];
    };
    return { l: pos('ball_l'), r: pos('ball_r'), clearance: this.footIk.clearances, ball: this.footIk.ballClearances, twist: this.footIk.twists };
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
    this.arms.bow.dispose();
    this.dress?.dispose();
    for (const list of Object.values(this.cloths)) for (const cloth of list) cloth.dispose();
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
  mesh.updateMatrixWorld(true);
  mesh.skeleton.update();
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
    // Rest position through the skinning (vertices may be quantized).
    mesh.getVertexPosition(v, vertex).applyMatrix4(mesh.matrixWorld);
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
