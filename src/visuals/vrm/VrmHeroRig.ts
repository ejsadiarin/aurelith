/**
 * An anime hero (#75): a VRM avatar behind the same surface as `HeroRig`, so
 * the `Mage` facade, the AnimGraph, foot IK, weapons, afterimages and mirror
 * clones drive it unchanged.
 *
 * At load the VRM's humanoid bones take UAL names and the UAL clips are baked
 * onto them (`retarget.ts`), so a frame costs what the classic rig's does plus
 * the VRM's own spring bones, expressions and gaze.
 *
 * Origin at the feet, facing +Z.
 */
import { SaddlePose } from '../hero/SaddlePose';
import { RestPose } from '../hero/RestPose';
import { BodyLook } from './bodyLook';
import { DizzyPose } from '../anim/Dizzy';
import { PetHand } from '../hero/PetHand';
import * as THREE from 'three';
import { MToonMaterial, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';
import type { Attire, ClassId, HeroId } from '../../game/types';
import { AnimGraph } from '../hero/AnimGraph';
import { FootIk, type GroundSampler } from '../hero/FootIk';
import { KIT_WEAPON, type HeroBody, type RigInput } from '../hero/HeroRig';
import { FAMILY, type WeaponFamily } from '../../game/builds';
import { WeaponCarry } from '../hero/WeaponCarry';
import { buildArms, showArms, type Arms } from '../hero/procedural/Arms';
import { StaffStand } from '../hero/StaffStand';
import { GripTurn } from '../hero/GripTurn';
import { ScabbardHold } from '../hero/ScabbardHold';
import { FaceViewer } from '../hero/FaceViewer';
import { GAIT_MANNER, GaitLayer } from '../hero/GaitLayer';
import { WeaponPose } from '../hero/WeaponPose';
import { CAST_ORDER } from '../ContactShadows';
import { OpenCoat } from './OpenCoat';
import { OpenSkirt } from './OpenSkirt';
import { noTints, setTints, takeTints } from './tint';
import type { HeroMaterials } from '../hero/heroMaterials';
import type { KitContext } from '../hero/procedural/Gear';
import type { NamedSteel } from '../hero/procedural/NamedBlade';
import { WeaponDress, type WeaponModels } from '../hero/procedural/WeaponModels';
import { UprightHold } from '../hero/UprightHold';
import { mapHumanoid } from './humanoid';
import { SpringBones, type SpringCollider } from '../anim/SpringBones';
import { SpringCloth } from '../hero/procedural/Cape';
import { CelKit } from './celKit';
import { buildVrmKits, CAPES, type VrmKits } from './kit';
import { DrawnFace, faceUniforms, measureIris, measureLips } from './drawnFace';
import type { FaceChoice, Look } from '../../game/looks';
import { setHair } from './hair';
import { setSkin } from './skin';
import { FaceFeatures, markFace } from './features';
import { ARMOUR_BONES, WornSuit, type SuitModel } from '../armour/wear';
import { classify, smoothFaceNormals, tuneMaterials } from './materials';
import { ClothShade, takeClothShade } from './ClothShade';
import { MANNERS } from './manner';
import { retargetClips, type RetargetSource } from './retarget';
import { VrmFace } from './VrmFace';
import { VrmSprings } from './VrmSprings';

/** Bones the graph, foot IK and weapons can't do without. */
const REQUIRED = ['pelvis', 'spine_03', 'neck_01', 'Head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r'];
const FACE_SMOOTHING = 0.6;

/** Cloth atlases by class, or by dye (`game/attire.ts`) for clothes that aren't the traveller's; `mage` is the one baked into the VRM. */
export type Outfits = Partial<Record<string, THREE.Texture | null>>;

const _watch = new THREE.Vector3();

export class VrmHeroRig implements HeroBody {
  readonly root = new THREE.Group();
  readonly bones = new Map<string, THREE.Bone>();
  readonly graph: AnimGraph;
  readonly footIk: FootIk;
  readonly palm: THREE.Object3D;
  /** Faces +Z whatever the VRM version; the clips and IK work in its space. */
  private readonly model = new THREE.Group();
  private readonly kits: VrmKits;
  private readonly materials: THREE.Material[];
  private readonly face: VrmFace;
  private readonly springs: VrmSprings;
  private readonly skirt: OpenSkirt | null;
  private readonly coat: OpenCoat | null;
  private readonly arms: Arms;
  private readonly stringAt = new THREE.Vector3();
  private readonly upright = new UprightHold();
  private readonly weaponPose: WeaponPose;
  private readonly gait: GaitLayer;
  private readonly viewer: FaceViewer;
  private readonly carry: WeaponCarry;
  private readonly staff: StaffStand;
  private readonly scabbard = new ScabbardHold();
  private readonly grip = new GripTurn();
  private family: WeaponFamily = 'staff';
  private readonly soak = { value: new THREE.Vector2(0, 0) };
  /** #223, #227: the flash of a blow, and the colour of what they suffer. */
  readonly look = new BodyLook();
  private readonly faceBend = faceUniforms();
  /** #155: the meshes of a drawn face, by what they are, and their shaping once a face was chosen. */
  private readonly faceParts: Record<string, THREE.BufferGeometry> = {};
  private features: FaceFeatures | null = null;
  private readonly cel = new CelKit(this.soak);
  private readonly dress: WeaponDress | null;
  private cape: SpringCloth | null = null;
  private readonly capeSprings = new SpringBones();
  private readonly clothMaterials: MToonMaterial[] = [];
  private readonly eye = new THREE.Vector3();
  private hasEye = false;
  /** #155: on the creator's stage nobody holds or wears a weapon. */
  emptyHands = false;
  /** Bones changed since the last full matrix update. */
  private posed = true;
  private classId: ClassId = 'mage';
  /** #149: the chosen colours; the traveller's `weapon` follows what is held. */
  dye = 'weapon';
  private readonly tints = noTints();
  private readonly takers = new WeakSet<THREE.Material>();
  private painted = false;

  constructor(
    readonly hero: HeroId,
    readonly vrm: VRM,
    source: RetargetSource,
    mats: HeroMaterials,
    private readonly outfits: Outfits = {},
    /** #149: what they wear; only the traveller's clothes come with a cape. */
    readonly attire: Attire = 'traveller',
    weapons: WeaponModels | null = null,
    /** #155: made by the player. Each part keeps the sheet it came with, so no dye is laid over them. */
    readonly created = false,
  ) {
    this.root.name = `vrm-${hero}`;
    this.model.name = 'vrm-model';
    this.root.add(this.model);
    const scene = vrm.scene;
    VRMUtils.rotateVRM0(vrm);
    VRMUtils.combineSkeletons(scene);
    // Nothing reads the normalized rig: the clips drive the raw bones.
    vrm.humanoid.autoUpdateHumanBones = false;
    vrm.humanoid.normalizedHumanBonesRoot.removeFromParent();
    this.model.add(scene);
    this.root.updateMatrixWorld(true);

    const nodes = mapHumanoid((name) => vrm.humanoid.getRawBoneNode(name));
    for (const [name, node] of nodes) {
      node.name = name;
      this.bones.set(name, node as THREE.Bone);
    }
    const missing = REQUIRED.filter((name) => !nodes.has(name));
    if (missing.length > 0) throw new Error(`VRM is missing humanoid bones: ${missing.join(', ')}`);

    const clips = retargetClips(source, { root: this.model, nodes, manner: MANNERS[hero] });
    const blush = { value: 0.3 };
    this.materials = tuneMaterials(vrm, blush, this.soak, this.faceBend, this.look);
    this.dressMeshes();
    this.shadeClothes();
    this.dress = weapons ? new WeaponDress(weapons, this.cel.look) : null;
    const context: KitContext = { hero, bones: this.bones, mats, model: this.model, dress: this.dress ?? undefined };
    this.kits = buildVrmKits(context);
    // Welded into one cel mesh and hull each; the rune bands are light, not steel.
    this.arms = buildArms(context, (piece) => this.cel.weld(piece));
    this.weaponPose = new WeaponPose(context);
    this.gait = new GaitLayer(this.bones, GAIT_MANNER[hero]);
    this.viewer = new FaceViewer(this.bones);
    this.carry = new WeaponCarry(context, this.arms, (piece) => this.cel.weld(piece), hero === 'elian' ? 0.045 : 0.03);
    const bone = (name: string): THREE.Bone => this.bones.get(name) as THREE.Bone;
    this.staff = new StaffStand(hero, bone('upperarm_r'), bone('lowerarm_r'), bone('hand_r'));
    // A model built from its own sheets (`Painted`) brings its cape with it, or has none (assets-src/characters/elian.py).
    if (attire === 'traveller' && !this.materials.some((m) => /Painted/.test(m.name))) this.addCape(context);
    for (const material of created ? [] : this.materials) {
      if (!(material instanceof MToonMaterial) || classify(material.name) !== 'cloth') continue;
      this.clothMaterials.push(material);
      if (!/Gold/.test(material.name)) takeTints(material, this.tints, hero, attire);
    }
    this.outfits.mage ??= this.clothMaterials[0]?.map ?? null;
    this.palm = this.kits.palm;

    // The clips already carry this body's proportions, so no pelvis scale.
    this.graph = new AnimGraph(this.model, clips, 1);
    this.graph.manner = MANNERS[hero];
    this.footIk = new FootIk(this.model, this.bones);
    this.graph.protect(this.footIk.touched, [this.bones.get('pelvis') as THREE.Bone]);
    this.face = new VrmFace(vrm, blush, hero === 'seraphine' ? { mouth: 0.5, squint: 0.78 } : { mouth: 1, squint: 0.2 });
    this.skirt = OpenSkirt.of(vrm.scene, this.bones.get('thigh_l'), this.bones.get('thigh_r'));
    this.coat = OpenCoat.of(vrm.scene, this.bones.get('thigh_l'), this.bones.get('thigh_r'));
    this.springs = new VrmSprings(vrm, this.root);
    this.setClass('mage');
    this.updateMatricesOnce();
  }

  /** #261: what lies over the clothes and the body shades them. */
  private clothShade: ClothShade | null = null;
  private shadeClothes(): void {
    const hips = this.bones.get('pelvis');
    if (!hips) return;
    const shade = (this.clothShade = new ClothShade(hips));
    this.vrm.scene.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const materials = [mesh.material].flat();
      const kind = classify(materials[0].name);
      if (kind === 'overlay' || /Face/i.test(materials[0].name)) return;
      shade.cast(mesh);
      if (kind === 'hair') return;
      shade.take(mesh);
      for (const material of new Set(materials)) if (material instanceof MToonMaterial) takeClothShade(material, shade, kind === 'skin' ? 0.6 : 1);
    });
  }

  setClass(classId: ClassId, family: WeaponFamily = KIT_WEAPON[classId], shield = family === 'longsword', second: WeaponFamily | null = null): void {
    this.classId = classId;
    this.family = family;
    this.other = second;
    this.shieldWorn = shield;
    showArms(this.arms, family, shield, second);
    this.weaponPose.shield = this.arms.shield.visible;
    this.carry.show(family, second);
    // Own colours go over the first dye, whose hues tell the parts apart.
    const worn = this.painted ? 'mage' : this.dye === 'weapon' ? classId : this.dye;
    const outfit = this.outfits[worn] ?? this.outfits.mage;
    if (outfit) {
      for (const material of this.clothMaterials) {
        material.map = outfit;
        material.shadeMultiplyTexture = outfit;
        material.rimMultiplyTexture = outfit;
      }
    }
    const cape = CAPES[this.hero]?.[worn as ClassId];
    if (this.cape && cape) {
      const material = this.cel.cape(cape.cloth, cape.trim);
      if (!this.takers.has(material)) {
        this.takers.add(material);
        takeTints(material, this.tints, this.hero, this.attire);
      }
      this.cape.mesh.material = new Array<THREE.Material>(2).fill(material);
    }
    this.graph.setClass(classId);
    const { fists } = this.arms.families[family];
    this.graph.setGrip(fists.r, fists.l || this.arms.shield.visible);
    this.resetSprings();
  }

  paint(colours: ReadonlyArray<string | null>): void {
    setTints(this.tints, this.hero, this.attire, colours);
    const painted = colours.some(Boolean);
    if (painted === this.painted) return;
    this.painted = painted;
    this.setClass(this.classId, this.family, this.shieldWorn, this.other);
  }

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

  /** #285: the sword with their name on it, or (null) the plain ones. */
  nameBlade(steel: NamedSteel | null): void {
    const { longsword, katana } = this.arms.families;
    this.dress?.name(steel, { longsword: longsword.objects[0], katana: katana.objects[0] });
  }

  private dizzy: DizzyPose | null = null;

  update(dt: number, input: RigInput): void {
    const swing = input.swing ?? null;
    const swims = input.swim !== undefined;
    this.graph.shapeHands(swims ? 'open' : this.weaponPose.shape('r', swing), swims ? 'open' : this.weaponPose.shape('l', swing));
    this.graph.relaxed = input.stance?.relaxed ?? false;
    this.graph.stepLength = this.footIk.slope.stride;
    this.graph.update(dt, input);
    this.weaponPose.body(dt, swing, this.graph, this.root);
    const rests = input.rest?.weight ?? 0;
    const rides = Math.max(input.saddle?.weight ?? 0, rests);
    this.gait.scabbard = !this.graph.relaxed && this.carry.atHip(this.family, this.other);
    this.gait.grade = this.footIk.slope.grade;
    this.gait.update(dt, this.graph, this.root, !swing && !input.stroke?.on && input.swim === undefined && rides < 0.01);
    const atEase = !(rests > 0 && input.rest?.kind === 'lie') && this.hasEye && !swing && !input.stroke?.on && !swims && !this.graph.upperActive && this.graph.state === 'loco' && this.graph.runs < 0.3;
    this.viewer.update(dt, atEase ? this.eye : null, this.root);
    this.petHand?.lean(this.root);
    this.footIk.update(dt, {
      weight: input.grounded && input.flight < 0.1 && this.graph.feetPlanted && rides < 0.01 ? 1 : 0,
      idle: input.speed < 0.05 && this.graph.state === 'loco',
    });
    const arm = this.arms.families[this.family];
    // Long shafts are walked with, not worn: nobody swims (#153) or claps (#207) with one in the hand.
    const gesturing = this.graph.state === 'emote';
    if (this.family === 'staff' || this.family === 'spear') for (const held of arm.held) held.object.visible = !swims && !gesturing;
    this.weaponPose.sheathed = this.carry.atHip(this.family, this.other);
    this.weaponPose.arms(dt, this.graph.relaxed ? undefined : arm.twoHand, swing, this.graph, input.speed, this.root, this.graph.relaxed && this.family !== 'staff' && this.family !== 'spear' ? undefined : arm.run, input.wanted);
    if (!swims) this.staff.update(dt, arm.held[0], this.family, this.graph, this.root, input.speed, input.saddle?.mounted ? 1 : this.weaponPose.weight);
    this.upright.update(dt, arm, this.graph, this.root, this.weaponPose.weight);
    // #247: seated first, so that whatever is worn or on its way home finds the body where it is.
    if (input.saddle && input.saddle.weight > 0.004) (this.saddlePose ??= new SaddlePose(this.bones)).lay(input.saddle, this.root, this.carry.hipSword(this.family, this.other));
    if (rests > 0.004 && input.rest) (this.restPose ??= new RestPose(this.bones)).lay(input.rest, this.root);
    this.carry.mounted = input.saddle?.mounted ?? false;
    if (input.stance) this.carry.update(dt, input.stance, this.family, this.graph, this.root, this.other, swing, this.weaponPose.weight);
    const strolls = rides < 0.01 && this.graph.relaxed && !swing && !this.graph.upperActive && this.graph.state === 'loco' && this.graph.strolls > 0.5 && !input.stroke?.on;
    this.weaponPose.restOn(dt, strolls ? this.carry.hilt(this.family, this.other) : null, this.root);
    if (gesturing) this.graph.setGrip(false, false);
    if (!this.carry.shaftAway(this.family)) this.staff.seat(arm.held[0]);
    this.grip.update(dt, this.family === 'twinblades' ? arm.held[1] : undefined, swing);
    this.scabbard.update(dt, arm, swing);
    if (this.family === 'bow') this.arms.bow.update(dt, input.bow?.nocked ?? false, this.arms.stringHand.getWorldPosition(this.stringAt), input.bow?.aimed ?? false, this.root);
    // #236: nobody sits down on a scabbard: what they carry is laid aside.
    if (this.emptyHands || rests > 0.3) for (const object of arm.objects) object.visible = false;
    (this.petHand ??= new PetHand(this.bones)).update(dt, input.stroke, this.root);
    const reeling = (input.stunned ?? 0) > 0;
    if (reeling || this.dizzy) (this.dizzy ??= new DizzyPose((name) => this.bones.get(name))).lay(dt, reeling, input.elapsed);
    this.root.updateWorldMatrix(true, true);
    this.dress?.update(dt, this.family, input.stance?.drawn ?? 1, input.glow ?? 0);
    this.face.update(dt, input.mood ?? 'calm', this.hasEye ? this.eye : null);
    const lids = (name: string): number => this.vrm.expressionManager?.getValue(name) ?? 0;
    this.faceBend.uFaceShut.value = Math.max(Math.min(lids('blink') + lids('happy'), 1), lids('angry') * 0.35, lids('sad') * 0.4);
    this.graph.watched = this.hasEye && this.eye.distanceTo(this.root.getWorldPosition(_watch)) < 3.2;
    this.vrm.nodeConstraintManager?.update();
    this.skirt?.update(dt, input.grounded ? input.speed : Math.max(input.speed, 3.6));
    this.coat?.update(dt);
    this.springs.update(dt, input.airflow, (input.charge ?? 0) * 28);
    if (this.cape) {
      this.capeSprings.force.copy(input.airflow);
      this.capeSprings.lift = (input.charge ?? 0) * 28;
      this.capeSprings.update(dt);
    }
    for (const material of this.materials) (material as { update?: (delta: number) => void }).update?.(dt);
    this.soak.value.set(this.root.getWorldPosition(_watch).y + (input.wet?.height ?? 0), input.wet?.amount ?? 0);
    this.look.update(dt);
    if (this.clothShade) this.clothShade.on = input.selfShade !== false;
    this.clothShade?.update(dt);
    this.posed = true;
  }

  /** #295: a suit of armour in place of the clothes; without its helmet face and hair stay. */
  private suit: WornSuit | null = null;
  wearSuit(model: SuitModel | null, helmet = true): WornSuit | null {
    if (this.suit?.model !== model) {
      this.suit?.dispose();
      this.suit = null;
    }
    let skin: THREE.SkinnedMesh | null = null;
    this.vrm.scene.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || mesh === this.suit?.mesh || mesh === this.suit?.cape) return;
      const { name } = [mesh.material].flat()[0];
      const face = /Face_SKIN|_FACE|HAIR/.test(name);
      if (!face) skin ??= mesh;
      mesh.visible = !model || (face && !helmet);
    });
    const worn = skin as THREE.SkinnedMesh | null;
    if (model && worn && !this.suit) {
      const bones = new Map(ARMOUR_BONES.flatMap((name) => {
        const bone = this.vrm.humanoid.getRawBoneNode(name as VRMHumanBoneName);
        return bone ? [[name, bone] as const] : [];
      }));
      this.suit = new WornSuit(model, bones, worn);
      worn.parent?.add(this.suit.mesh);
    }
    this.suit?.helmet(helmet);
    this.posed = true;
    return this.suit;
  }

  private petHand: PetHand | null = null;
  private saddlePose: SaddlePose | null = null;
  private restPose: RestPose | null = null;

  resetSprings(): void {
    this.weaponPose.reset();
    this.posed = true;
    this.root.updateWorldMatrix(true, true);
    this.springs.reset();
    this.capeSprings.reset();
  }

  /**
   * three updates the whole scene's matrices once per render pass, hidden
   * subtrees included, and an anime body is several hundred nodes: two of them
   * cost ~3 ms a frame. A hidden hero is skipped, and a shown one is recomputed
   * only after it was posed or moved.
   */
  private updateMatricesOnce(): void {
    const root = this.root;
    const own = new THREE.Matrix4();
    const parent = new THREE.Matrix4();
    root.updateMatrixWorld = (): void => {
      if (!root.visible) return;
      root.updateMatrix();
      const above = root.parent?.matrixWorld;
      if (!this.posed && own.equals(root.matrix) && (!above || parent.equals(above))) return;
      this.posed = false;
      own.copy(root.matrix);
      if (above) parent.copy(above);
      THREE.Object3D.prototype.updateMatrixWorld.call(root, true);
    };
  }

  /** Expression state for the debug API. */
  get faceState(): Record<string, number | string> {
    return this.face.debug;
  }

  get springMs(): number {
    return this.springs.lastMs + this.capeSprings.lastMs;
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

  feet(): { l: number[]; r: number[]; clearance: number[]; ball: number[]; twist: number[] } {
    const at = (name: string): number[] => {
      const bone = this.bones.get(name);
      return bone ? bone.getWorldPosition(new THREE.Vector3()).toArray() : [0, 0, 0];
    };
    const ball = this.bones.has('ball_l') ? 'ball' : 'foot';
    return { l: at(`${ball}_l`), r: at(`${ball}_r`), clearance: this.footIk.clearances, ball: this.footIk.ballClearances, twist: this.footIk.twists };
  }

  dispose(): void {
    this.graph.dispose();
    this.suit?.dispose();
    this.clothShade?.dispose();
    this.arms.bow.dispose();
    this.cape?.dispose();
    this.cel.dispose();
    this.dress?.dispose();
    for (const texture of Object.values(this.outfits)) texture?.dispose();
    this.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    // Frees the VRM's own materials, textures and skeletons (not the shared kit materials).
    VRMUtils.deepDispose(this.vrm.scene);
    this.root.removeFromParent();
  }

  /** Elian's cape, on AURELITH's own spring cloth with body colliders. */
  private addCape(context: KitContext): void {
    const look = CAPES[this.hero]?.mage;
    if (!look) return;
    const at = (name: string): THREE.Vector3 => (this.bones.get(name) as THREE.Bone).getWorldPosition(new THREE.Vector3());
    const chest = at('spine_03');
    const neck = at('neck_01');
    const span = at('upperarm_l').distanceTo(at('upperarm_r'));
    this.cape = new SpringCloth(context, {
      name: 'cape',
      material: this.cel.cape(look.cloth, look.trim),
      trim: this.cel.cape(look.cloth, look.trim),
      // Narrower than the shoulders and tapering, so their breadth and the thin waist show (#129).
      width: span * 0.8,
      hemWidth: span * 0.7,
      length: 0.92,
      bone: 'spine_03',
      top: new THREE.Vector3(0, neck.y - 0.035, chest.z - 0.115),
    });
    this.cape.register(this.capeSprings);
    const collide = (name: string, from: THREE.Vector3, radius: number, to?: THREE.Vector3): void => {
      const bone = this.bones.get(name) as THREE.Bone;
      const collider: SpringCollider = { bone, offset: bone.worldToLocal(from.clone()), radius, tail: to ? bone.worldToLocal(to.clone()) : undefined };
      this.capeSprings.addCollider(collider);
    };
    collide('spine_03', chest, 0.125, neck);
    collide('pelvis', at('pelvis'), 0.155, at('pelvis').add(new THREE.Vector3(0, 0.14, 0)));
    for (const side of ['l', 'r'] as const) {
      collide(`thigh_${side}`, at(`thigh_${side}`), 0.095, at(`calf_${side}`));
      collide(`calf_${side}`, at(`calf_${side}`), 0.065, at(`foot_${side}`));
      collide(`upperarm_${side}`, at(`upperarm_${side}`), 0.065);
    }
  }

  private dressMeshes(): void {
    const head = this.bones.get('Head') as THREE.Bone;
    const mouth = this.faceParts;
    this.vrm.scene.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const kind = classify(materials[0]?.name ?? '');
      mesh.castShadow = kind !== 'overlay';
      if (kind !== 'overlay') mesh.renderOrder = CAST_ORDER;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // Eye and brow cards are alpha-cut: as flat-coloured ghosts they would show as slabs.
      if (kind === 'overlay') mesh.userData.noGhost = true;
      if (kind === 'skin' && mesh.isSkinnedMesh && mesh.morphTargetInfluences?.length) smoothFaceNormals(mesh, head, FACE_SMOOTHING);
      const drawn = mesh.isSkinnedMesh ? DrawnFace.of(mesh, this.faceBend) : null;
      const part = /Painted.*(Face_SKIN|Eye_FACE|Flesh_FACE|Lash_FACE)/.exec(materials[0]?.name ?? '')?.[1];
      if (drawn && part) mouth[part] = mesh.geometry;
      if (drawn && /Painted.*Lash/.test(materials[0]?.name ?? '')) measureIris(mesh.geometry, this.faceBend);
      // The gaze and the drawn face need the camera, and the facade never sees one: note it as we are drawn.
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        this.eye.setFromMatrixPosition(camera.matrixWorld);
        this.hasEye = true;
        drawn?.watch(camera);
      };
    });
    if (mouth.Face_SKIN && mouth.Eye_FACE) measureLips(mouth.Face_SKIN, mouth.Eye_FACE, this.faceBend);
  }

  /** #155: all of a look that needs no other files: colours and face. Any time, again and again. */
  wearLook(look: Look): void {
    setSkin(this.vrm.scene, look.skin, look.gender);
    setHair(this.vrm.scene, { colour: look.hairColour, under: look.hairUnder });
    this.setFace(look);
  }

  /** #155: the eyes, nose and mouth of a created hero. Any time, again and again: it starts from the face as built. */
  setFace(choice: FaceChoice): void {
    const { Face_SKIN: skin, Eye_FACE: whites, Lash_FACE: lashes } = this.faceParts;
    if (!skin || !whites || !lashes) return;
    const { uFaceMid, uFaceIris, uFaceLips } = this.faceBend;
    this.features ??= new FaceFeatures(this.hero === 'elian' ? 'male' : 'female', markFace(skin, uFaceMid.value, uFaceIris.value, uFaceLips.value.x), Object.values(this.faceParts), lashes);
    this.features.shape(choice);
    measureIris(lashes, this.faceBend);
    measureLips(skin, whites, this.faceBend);
  }
}
