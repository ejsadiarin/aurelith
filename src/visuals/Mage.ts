/**
 * Seraphine, the Dawnsworn — a hand-built procedural heroine for AURELITH.
 *
 * Origin at the feet, facing +Z, ~1.75 m tall. Every surface is authored from
 * primitives and custom BufferGeometry. Animation is entirely procedural:
 * loco IK, layered cloth and hair chains, a cast state machine and soft
 * exponential dampening. No per-frame allocations in the hot path.
 */
import * as THREE from 'three';
import type { ClassId, HeroId } from '../game/types';
import {
  TAU,
  addMesh,
  applyFade,
  clamp,
  collectFadeEntries,
  createToonGradient,
  damp,
  hash01,
  lerp,
  limbGeometry,
  loftZ,
  mergeStaticMeshes,
  ribbonGeometry,
  smoothstep,
  smootherstep,
  solveTwoBone,
  taperedTubeGeometry,
  toon,
  tubeGeometry,
  wrapAngle,
  type FadeEntry,
} from './characters/ProceduralKit';

export interface MageMotion {
  speed: number;
  casting: null | 'bolt' | 'nova' | 'beam' | 'heal';
  hurt: boolean;
  /** 0..1 levitation blend, smoothed internally. Optional for compatibility. */
  flight?: number;
  /** Bank angle in radians; positive banks right. Optional. */
  flightBank?: number;
  /** Forward lean in radians; positive leans into travel. Optional. */
  flightPitch?: number;
  /** 0..1 airborne (jump/fall) blend: legs stop cycling and tuck. */
  air?: number;
  /** Vertical speed while airborne, m/s (positive rising). */
  airVelocity?: number;
  /** 0..1 dash lunge: torso drives forward, legs split, arms sweep back. */
  lunge?: number;
}

type CastKind = 'bolt' | 'nova' | 'beam' | 'heal';

const HIP_Y = 0.945;
const THIGH_LEN = 0.435;
const SHIN_LEN = 0.395;
const ANKLE_Y = 0.105;
const UPPER_ARM = 0.27;
const FOREARM = 0.25;

const CAST_DURATION: Record<CastKind, number> = {
  bolt: 0.9,
  nova: 1.5,
  beam: 1.15,
  heal: 1.55,
};

interface MageMats {
  skin: THREE.MeshToonMaterial;
  skinShade: THREE.MeshToonMaterial;
  faceSkin: THREE.MeshToonMaterial;
  hair: THREE.MeshToonMaterial;
  plum: THREE.MeshToonMaterial;
  plumLight: THREE.MeshToonMaterial;
  skirtDark: THREE.MeshToonMaterial;
  skirtLight: THREE.MeshToonMaterial;
  wine: THREE.MeshToonMaterial;
  wineDeep: THREE.MeshToonMaterial;
  leather: THREE.MeshToonMaterial;
  leatherLight: THREE.MeshToonMaterial;
  wood: THREE.MeshToonMaterial;
  sclera: THREE.MeshToonMaterial;
  pupil: THREE.MeshToonMaterial;
  lip: THREE.MeshToonMaterial;
  lipLight: THREE.MeshToonMaterial;
  brow: THREE.MeshToonMaterial;
  glove: THREE.MeshToonMaterial;
  gold: THREE.MeshStandardMaterial;
  goldBright: THREE.MeshStandardMaterial;
  goldCloth: THREE.MeshStandardMaterial;
  aether: THREE.MeshStandardMaterial;
  iris: THREE.MeshStandardMaterial;
  eyeGlint: THREE.MeshBasicMaterial;
  aetherGlow: THREE.MeshBasicMaterial;
  aetherGlowSoft: THREE.MeshBasicMaterial;
  palmRune: THREE.MeshBasicMaterial;
  cape: THREE.MeshToonMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  blade: THREE.MeshStandardMaterial;
  crimson: THREE.MeshToonMaterial;
  crimsonDeep: THREE.MeshToonMaterial;
  crimsonLight: THREE.MeshToonMaterial;
  warLeather: THREE.MeshToonMaterial;
  warLeatherLight: THREE.MeshToonMaterial;
  teal: THREE.MeshToonMaterial;
  tealDeep: THREE.MeshToonMaterial;
  tealLight: THREE.MeshToonMaterial;
  forest: THREE.MeshToonMaterial;
  rangerLeather: THREE.MeshToonMaterial;
  rangerLeatherLight: THREE.MeshToonMaterial;
  hoodLining: THREE.MeshToonMaterial;
  warCape: THREE.MeshToonMaterial;
  rangerCloak: THREE.MeshToonMaterial;
  maleUnder: THREE.MeshToonMaterial;
  maleTrouser: THREE.MeshToonMaterial;
  maleBoot: THREE.MeshToonMaterial;
}

interface HairChain {
  joints: THREE.Bone[];
  baseX: Float32Array;
  baseZ: Float32Array;
  curX: Float32Array;
  curZ: Float32Array;
  phase: number;
  flutter: number;
  stiffness: number;
  response: number;
}

interface SkirtPanel {
  root: THREE.Group;
  tip: THREE.Group;
  phase: number;
  response: number;
  curRootX: number;
  curRootZ: number;
  curTipX: number;
  curTipZ: number;
}

interface CapeSheet {
  mesh: THREE.Mesh;
  base: Float32Array;
  cols: number;
  rows: number;
  variant: ClassId;
}

interface OrbitShard {
  pivot: THREE.Object3D;
  mesh: THREE.Object3D;
  phase: number;
  height: number;
}

/**
 * One class's costume is built into the same bone hierarchy but isolated in
 * per-bone groups. Hiding a group removes every mesh beneath it, so inactive
 * classes cost no draw calls and cast no shadows while retaining their baked
 * merge groups for an instant swap.
 */
interface OutfitRig {
  groups: THREE.Group[];
  torso: THREE.Group;
  chest: THREE.Group;
  hips: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  upperArmL: THREE.Group;
  upperArmR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  wristL: THREE.Group;
  wristR: THREE.Group;
  thighL: THREE.Group;
  thighR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  ankleL: THREE.Group;
  ankleR: THREE.Group;
  cape: THREE.Group;
  weapon: THREE.Group;
  shield: THREE.Group;
}

const CLASS_IDS: ClassId[] = ['mage', 'warrior', 'ranger'];
const HERO_IDS: HeroId[] = ['seraphine', 'elian'];

/**
 * Everything that belongs to one hero body. Both heroes are fully built at
 * construction time on separate copies of the same skeleton so switching is a
 * visibility/pointer swap, never a rebuild.
 */
interface HeroRuntime {
  hero: HeroId;
  bodyRoot: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  clavicleL: THREE.Group;
  clavicleR: THREE.Group;
  upperArmL: THREE.Group;
  upperArmR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  wristL: THREE.Group;
  wristR: THREE.Group;
  thighL: THREE.Group;
  thighR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  ankleL: THREE.Group;
  ankleR: THREE.Group;
  capeRoot: THREE.Group;
  staffGrip: THREE.Group;
  rangerBowGrip: THREE.Group;
  rangerDrawGrip: THREE.Object3D;
  rigs: Record<ClassId, OutfitRig>;
  focusAnchors: Record<ClassId, THREE.Object3D>;
  eyeGroups: THREE.Group[];
  browGroups: THREE.Group[];
  capeSheets: CapeSheet[];
  skirtPanels: SkirtPanel[];
  hairChains: HairChain[];
  hairBones: THREE.Bone[];
  braidGroup: THREE.Group | null;
  hairSkinned: THREE.SkinnedMesh | null;
  staff: THREE.Group;
  sword: THREE.Group;
  rangerBow: THREE.Group;
  rangerArrow: THREE.Group;
  rangerDrawString: THREE.Group;
  rangerDrawTop: THREE.Mesh;
  rangerDrawBottom: THREE.Mesh;
  rangerString: THREE.Mesh;
  warriorShieldFace: THREE.Group;
}

function isEmissiveMaterial(m: THREE.Material): m is THREE.MeshToonMaterial | THREE.MeshStandardMaterial {
  return m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshStandardMaterial;
}

export class Mage {
  readonly root = new THREE.Group();
  readonly handAnchor = new THREE.Object3D();
  readonly staffOrb: THREE.Mesh;

  private readonly gradient: THREE.DataTexture;
  private readonly skinGradient: THREE.DataTexture;
  private readonly mats: MageMats;
  private readonly fadeEntries: FadeEntry[];

  private readonly spin: THREE.Group;
  private bodyRoot!: THREE.Group;
  private hips!: THREE.Group;
  private torso!: THREE.Group;
  private chest!: THREE.Group;
  private neck!: THREE.Group;
  private head!: THREE.Group;
  private clavicleL!: THREE.Group;
  private clavicleR!: THREE.Group;
  private upperArmL!: THREE.Group;
  private upperArmR!: THREE.Group;
  private elbowL!: THREE.Group;
  private elbowR!: THREE.Group;
  private wristL!: THREE.Group;
  private wristR!: THREE.Group;
  private thighL!: THREE.Group;
  private thighR!: THREE.Group;
  private kneeL!: THREE.Group;
  private kneeR!: THREE.Group;
  private ankleL!: THREE.Group;
  private ankleR!: THREE.Group;
  private capeRoot!: THREE.Group;
  private staff!: THREE.Group;
  private staffGrip!: THREE.Group;
  private sword!: THREE.Group;
  private rangerBow!: THREE.Group;
  private rangerBowGrip!: THREE.Group;
  private rangerArrow!: THREE.Group;
  private rangerDrawString!: THREE.Group;
  private rangerDrawTop!: THREE.Mesh;
  private rangerDrawBottom!: THREE.Mesh;
  private rangerString!: THREE.Mesh;
  private warriorShieldFace!: THREE.Group;
  private rangerDrawGrip!: THREE.Object3D;
  private readonly heroRuntimes: Partial<Record<HeroId, HeroRuntime>> = {};
  private activeHero: HeroId = 'seraphine';
  private buildHero: HeroId = 'seraphine';
  private maleFace = false;
  private hasExternalHero = false;
  private readonly ikShoulder = new THREE.Vector3();
  private readonly ikTarget = new THREE.Vector3();
  private readonly ikRest = new THREE.Vector3();
  private readonly ikElbow = new THREE.Vector3();
  private readonly ikAxis = new THREE.Vector3();
  private readonly ikBend = new THREE.Vector3();
  private readonly ikBase = new THREE.Vector3();
  private readonly ikDir = new THREE.Vector3();
  private readonly ikParentQuat = new THREE.Quaternion();
  private readonly ikUpperQuat = new THREE.Quaternion();
  private readonly ikElbowQuat = new THREE.Quaternion();
  private readonly ikLowerQuat = new THREE.Quaternion();
  private readonly ikStartQuat = new THREE.Quaternion();
  private readonly ikTmpQuat = new THREE.Quaternion();
  private readonly ikUp = new THREE.Vector3(0, -1, 0);
  private readonly ikForward = new THREE.Vector3(0, 0, 1);
  private readonly drawApex = new THREE.Vector3();
  private readonly drawLocal = new THREE.Vector3();
  private readonly drawTipA = new THREE.Vector3();
  private readonly drawTipB = new THREE.Vector3();
  private readonly drawDir = new THREE.Vector3();
  private readonly drawMid = new THREE.Vector3();
  private readonly _stringUp = new THREE.Vector3(0, 1, 0);
  private rigs!: Record<ClassId, OutfitRig>;
  private focusAnchors!: Record<ClassId, THREE.Object3D>;
  private rigsReady = false;
  private activeClass: ClassId = 'mage';
  private hasExternalClass = false;
  private stanceW = 1;
  private readonly orbBaseScale = new THREE.Vector3(0.82, 1.9, 0.82);
  private palmGlow!: THREE.Group;
  private staffGlow!: THREE.Mesh;
  private staffHalo!: THREE.Mesh;
  private staffEffectGroup!: THREE.Group;
  private orbMesh!: THREE.Mesh;
  private shards: OrbitShard[] = [];
  private capeSheets: CapeSheet[] = [];
  private hairChains: HairChain[] = [];
  private hairBones: THREE.Bone[] = [];
  private hairSkinPositions: number[] = [];
  private hairSkinNormals: number[] = [];
  private hairSkinColors: number[] = [];
  private hairSkinTriangles: number[] = [];
  private hairSkinBoneIndex: number[] = [];
  private hairSkinBoneWeight: number[] = [];
  private hairSkinned: THREE.SkinnedMesh | null = null;
  private skirtPanels: SkirtPanel[] = [];
  private eyeGroups: THREE.Group[] = [];
  private browGroups: THREE.Group[] = [];
  private braidGroup: THREE.Group | null = null;
  private hairMatColors: [THREE.Color, THREE.Color][] = [];

  private readonly seraphineHairColors: [THREE.Color, THREE.Color][] = [
    [new THREE.Color(0xe7cf98), new THREE.Color(0xbe8c43)],
    [new THREE.Color(0xd9bc7c), new THREE.Color(0xa97732)],
    [new THREE.Color(0xf2e2b6), new THREE.Color(0xd2a75b)],
    [new THREE.Color(0xba9a66), new THREE.Color(0x825c2c)],
  ];
  private readonly elianHairColors: [THREE.Color, THREE.Color][] = [
    [new THREE.Color(0xb56f3d), new THREE.Color(0x6d351d)],
    [new THREE.Color(0xcf8a50), new THREE.Color(0x82401f)],
    [new THREE.Color(0x9a542f), new THREE.Color(0x562512)],
    [new THREE.Color(0xdd9a5b), new THREE.Color(0x8f4a24)],
  ];

  private readonly staffCrystalMat: THREE.MeshStandardMaterial;
  private readonly staffGlowMat: THREE.MeshBasicMaterial;
  private readonly palmRuneMat: THREE.MeshBasicMaterial;
  private readonly irisMat: THREE.MeshStandardMaterial;

  // ---- animation state -----------------------------------------------------
  private currentFacing = 0;
  private targetFacing = 0;
  private turnRate = 0;
  private walkPhase = 0;
  private moveW = 0;
  private runW = 0;
  private speedSmoothed = 0;
  private airW = 0;
  private airRise = 0;
  private lungeW = 0;
  private flightW = 0;
  private flightBank = 0;
  private flightPitch = 0;

  private castKind: CastKind | null = null;
  private castTime = 0;
  private castDuration = 0;
  private castActive = false;
  private castW = 0;
  private castSpin = 0;

  private hurtActive = false;
  private hurtTime = 0;
  private hurtW = 0;

  private blinkTimer = 2.4;
  private blinkT = 0;
  private blinkAmount = 0;
  private blinkSeed = 17;

  private lookTimer = 1.8;
  private lookYaw = 0;
  private lookPitch = 0;
  private lookTargetYaw = 0;
  private lookTargetPitch = 0;
  private lookSeed = 91;

  private hairLift = 0;
  private hairLean = 0;
  private capeLift = 0;
  private capeLean = 0;
  private capePhase = 0;
  private shardPhase = 0;
  private braidSwingX = 0;
  private braidSwingZ = 0;

  private spellGlow = 0;
  private palmIntensity = 0;
  private orbPulse = 0;

  private lastElapsed = 0;
  private lastMotion: MageMotion = { speed: 0, casting: null, hurt: false };
  private motionCastLast: CastKind | null = null;
  private motionHurtLast = false;
  private alphaApplied = 1;

  private readonly footData = new Float32Array(6);
  private readonly tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.root.name = 'Seraphine';
    this.gradient = createToonGradient([102, 176, 255]);
    this.skinGradient = createToonGradient([70, 120, 170, 215, 255]);
    this.mats = this.createMaterials();

    this.spin = new THREE.Group();
    this.spin.name = 'hero-spin';
    this.root.add(this.spin);

    // Build both complete heroes on identical-but-independent skeletons.
    for (const hero of HERO_IDS) {
      this.buildHero = hero;
      this.maleFace = hero === 'elian';
      this.createSkeleton(hero);
      this.rigs = this.createOutfitRigs();
      this.hairMatColors = hero === 'elian' ? this.elianHairColors : this.seraphineHairColors;
      this.resetBuildCollections();
      if (hero === 'seraphine') {
        this.buildTorso();
        this.buildPelvisAndSkirt();
        this.buildLegs();
        this.buildArms();
        this.buildHead();
        this.buildHair();
        this.buildCape();
        this.buildStaff();
        this.buildWarriorGear();
        this.buildRangerGear();
      } else {
        this.buildMaleBody();
        this.buildMaleHead();
        this.buildMaleHair();
        this.buildStaff();
        this.buildWarriorGear();
        this.buildRangerGear();
        this.buildMaleMageGear();
      }

      this.focusAnchors = {
        mage: this.createFocusAnchor(this.staff, new THREE.Vector3(0, 1.155, 0)),
        warrior: this.createFocusAnchor(this.sword, new THREE.Vector3(0, 0.045, 0.018)),
        ranger: this.createFocusAnchor(this.rangerBow, new THREE.Vector3(0, 0.0, 0.0)),
      };
      this.heroRuntimes[hero] = this.captureHeroRuntime(hero);
    }

    this.buildSharedStaffEffects();
    this.buildHandGlow();

    this.staffCrystalMat = this.mats.aether;
    this.staffGlowMat = this.mats.aetherGlow;
    this.palmRuneMat = this.mats.palmRune;
    this.irisMat = this.mats.iris;
    this.staffOrb = this.orbMesh;

    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.receiveShadow = true;
      }
    });

    // Collapse static detail that shares an animated parent and material.
    // Bones remain separate so hands, hair chains, cape, staff and eyes still move.
    const protectedMeshes = new Set<THREE.Mesh>();
    protectedMeshes.add(this.staffOrb);
    protectedMeshes.add(this.staffGlow);
    protectedMeshes.add(this.staffHalo);
    for (const hero of HERO_IDS) {
      const runtime = this.heroRuntimes[hero];
      if (!runtime) continue;
      protectedMeshes.add(runtime.rangerString);
      for (const sheet of runtime.capeSheets) protectedMeshes.add(sheet.mesh);
    }
    for (const shard of this.shards) protectedMeshes.add(shard.mesh as THREE.Mesh);
    this.root.userData.mergeStats = mergeStaticMeshes(this.root, protectedMeshes);
    // Hair shadows throw long stripe artefacts across the face at gameplay
    // shadow-map resolution. Hair still receives light and casts no shadow.
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material === this.mats.hair) mesh.castShadow = false;
    });
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.userData.authoredCast = mesh.castShadow === true;
    });

    this.fadeEntries = collectFadeEntries(this.root);
    this.rigsReady = true;
    this.applyHero(this.activeHero, false);
    this.applyClass(this.activeClass, false);

    this.setFacing(0, true);
    this.evaluatePose();
    scene.add(this.root);
  }

  private createSkeleton(hero: HeroId): void {
    const male = hero === 'elian';
    this.bodyRoot = new THREE.Group();
    this.bodyRoot.name = `${hero}-rig`;
    // Elian is ~3.5% taller; skeleton-local animation remains unchanged.
    this.bodyRoot.scale.setScalar(male ? 1.035 : 1);
    this.spin.add(this.bodyRoot);

    this.hips = new THREE.Group();
    this.hips.name = `${hero}-hips`;
    this.hips.position.set(0, HIP_Y, 0);
    this.bodyRoot.add(this.hips);

    this.torso = new THREE.Group();
    this.torso.position.set(0, male ? 0.115 : 0.11, 0);
    this.hips.add(this.torso);

    this.chest = new THREE.Group();
    this.chest.position.set(0, male ? 0.29 : 0.275, 0);
    this.torso.add(this.chest);

    this.neck = new THREE.Group();
    this.neck.position.set(0, male ? 0.16 : 0.15, 0);
    this.chest.add(this.neck);

    this.head = new THREE.Group();
    this.head.position.set(0, male ? 0.071 : 0.065, 0);
    this.neck.add(this.head);

    const shoulderX = male ? 0.176 : 0.158;
    this.clavicleL = new THREE.Group();
    this.clavicleL.position.set(shoulderX, 0.085, 0);
    this.chest.add(this.clavicleL);
    this.clavicleR = new THREE.Group();
    this.clavicleR.position.set(-shoulderX, 0.085, 0);
    this.chest.add(this.clavicleR);

    this.upperArmL = new THREE.Group();
    this.clavicleL.add(this.upperArmL);
    this.upperArmR = new THREE.Group();
    this.clavicleR.add(this.upperArmR);

    this.elbowL = new THREE.Group();
    this.elbowL.position.set(0, -UPPER_ARM, 0);
    this.upperArmL.add(this.elbowL);
    this.elbowR = new THREE.Group();
    this.elbowR.position.set(0, -UPPER_ARM, 0);
    this.upperArmR.add(this.elbowR);

    this.wristL = new THREE.Group();
    this.wristL.position.set(0, -FOREARM, 0);
    this.elbowL.add(this.wristL);
    this.wristR = new THREE.Group();
    this.wristR.position.set(0, -FOREARM, 0);
    this.elbowR.add(this.wristR);

    const hipX = male ? 0.086 : 0.093;
    this.thighL = new THREE.Group();
    this.thighL.position.set(hipX, -0.012, 0);
    this.hips.add(this.thighL);
    this.thighR = new THREE.Group();
    this.thighR.position.set(-hipX, -0.012, 0);
    this.hips.add(this.thighR);

    this.kneeL = new THREE.Group();
    this.kneeL.position.set(0, -THIGH_LEN, 0);
    this.thighL.add(this.kneeL);
    this.kneeR = new THREE.Group();
    this.kneeR.position.set(0, -THIGH_LEN, 0);
    this.thighR.add(this.kneeR);

    this.ankleL = new THREE.Group();
    this.ankleL.position.set(0, -SHIN_LEN, 0);
    this.kneeL.add(this.ankleL);
    this.ankleR = new THREE.Group();
    this.ankleR.position.set(0, -SHIN_LEN, 0);
    this.kneeR.add(this.ankleR);

    this.capeRoot = new THREE.Group();
    this.capeRoot.position.set(0, 0.092, -0.06);
    this.chest.add(this.capeRoot);

    this.staffGrip = new THREE.Group();
    this.staffGrip.position.set(0, -0.048, 0.012);
    this.wristR.add(this.staffGrip);
    this.staff = new THREE.Group();
    this.staffGrip.add(this.staff);

    this.rangerDrawGrip = new THREE.Object3D();
    this.rangerDrawGrip.position.set(0, -0.062, 0.03);
    this.wristR.add(this.rangerDrawGrip);

    this.rangerBowGrip = new THREE.Group();
    this.rangerBowGrip.position.set(0, -0.07, 0.038);
    this.wristL.add(this.rangerBowGrip);
  }

  private resetBuildCollections(): void {
    this.capeSheets = [];
    this.hairChains = [];
    this.hairBones = [];
    this.skirtPanels = [];
    this.eyeGroups = [];
    this.browGroups = [];
    this.braidGroup = null;
    this.hairSkinned = null;
    this.hairSkinPositions = [];
    this.hairSkinNormals = [];
    this.hairSkinColors = [];
    this.hairSkinTriangles = [];
    this.hairSkinBoneIndex = [];
    this.hairSkinBoneWeight = [];
  }

  private captureHeroRuntime(hero: HeroId): HeroRuntime {
    return {
      hero,
      bodyRoot: this.bodyRoot,
      hips: this.hips,
      torso: this.torso,
      chest: this.chest,
      neck: this.neck,
      head: this.head,
      clavicleL: this.clavicleL,
      clavicleR: this.clavicleR,
      upperArmL: this.upperArmL,
      upperArmR: this.upperArmR,
      elbowL: this.elbowL,
      elbowR: this.elbowR,
      wristL: this.wristL,
      wristR: this.wristR,
      thighL: this.thighL,
      thighR: this.thighR,
      kneeL: this.kneeL,
      kneeR: this.kneeR,
      ankleL: this.ankleL,
      ankleR: this.ankleR,
      capeRoot: this.capeRoot,
      staffGrip: this.staffGrip,
      rangerBowGrip: this.rangerBowGrip,
      rangerDrawGrip: this.rangerDrawGrip,
      rigs: this.rigs,
      focusAnchors: this.focusAnchors,
      eyeGroups: this.eyeGroups,
      browGroups: this.browGroups,
      capeSheets: this.capeSheets,
      skirtPanels: this.skirtPanels,
      hairChains: this.hairChains,
      hairBones: this.hairBones,
      braidGroup: this.braidGroup,
      hairSkinned: this.hairSkinned,
      staff: this.staff,
      sword: this.sword,
      rangerBow: this.rangerBow,
      rangerArrow: this.rangerArrow,
      rangerDrawString: this.rangerDrawString,
      rangerDrawTop: this.rangerDrawTop,
      rangerDrawBottom: this.rangerDrawBottom,
      rangerString: this.rangerString,
      warriorShieldFace: this.warriorShieldFace,
    };
  }

  // =========================================================================
  // Materials
  // =========================================================================

  private createMaterials(): MageMats {
    const g = this.gradient;
    const sg = this.skinGradient;
    const gold = new THREE.MeshStandardMaterial({
      color: 0xe7b65f,
      metalness: 0.42,
      roughness: 0.3,
      emissive: 0x2c1a06,
      emissiveIntensity: 0.32,
    });
    const goldBright = new THREE.MeshStandardMaterial({
      color: 0xf6d590,
      metalness: 0.38,
      roughness: 0.24,
      emissive: 0x5c3c12,
      emissiveIntensity: 0.4,
    });
    const goldCloth = new THREE.MeshStandardMaterial({
      color: 0xe7b65f,
      metalness: 0.35,
      roughness: 0.36,
      emissive: 0x2c1a06,
      emissiveIntensity: 0.28,
      side: THREE.DoubleSide,
    });
    const aether = new THREE.MeshStandardMaterial({
      color: 0xa9fff2,
      emissive: 0x2fd9c5,
      emissiveIntensity: 1.0,
      metalness: 0.1,
      roughness: 0.14,
      transparent: true,
      opacity: 0.96,
    });
    const iris = new THREE.MeshStandardMaterial({
      color: 0xb9873d,
      emissive: 0x3f2a0b,
      emissiveIntensity: 0.35,
      metalness: 0.2,
      roughness: 0.3,
    });
    const aetherGlow = new THREE.MeshBasicMaterial({
      color: 0x83f6e4,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const aetherGlowSoft = new THREE.MeshBasicMaterial({
      color: 0x9dfbee,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const palmRune = new THREE.MeshBasicMaterial({
      color: 0xffe2a0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const steel = new THREE.MeshStandardMaterial({
      color: 0x9aa6b2,
      metalness: 0.78,
      roughness: 0.26,
      emissive: 0x1a2028,
      emissiveIntensity: 0.34,
    });
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x59636e,
      metalness: 0.72,
      roughness: 0.33,
      emissive: 0x11161c,
      emissiveIntensity: 0.3,
    });
    const blade = new THREE.MeshStandardMaterial({
      color: 0xd7e3ec,
      metalness: 0.85,
      roughness: 0.18,
      emissive: 0x33404c,
      emissiveIntensity: 0.34,
    });

    return {
      skin: toon(sg, 0xf1c9b0),
      skinShade: toon(sg, 0xe2b096),
      faceSkin: toon(sg, 0xffffff, { vertexColors: true }),
      hair: toon(sg, 0xffffff, { vertexColors: true, side: THREE.DoubleSide }),
      plum: toon(g, 0x2d2437),
      plumLight: toon(g, 0x3a2c48),
      skirtDark: toon(g, 0x251e2f, { side: THREE.DoubleSide }),
      skirtLight: toon(g, 0x3a2b47, { side: THREE.DoubleSide }),
      wine: toon(g, 0x6d2f4a, { side: THREE.DoubleSide }),
      wineDeep: toon(g, 0x481e31, { side: THREE.DoubleSide }),
      leather: toon(g, 0x3a2a2b),
      leatherLight: toon(g, 0x513c3a),
      wood: toon(g, 0x382721),
      sclera: toon(sg, 0xfff3e4),
      pupil: toon(sg, 0x241a20),
      lip: toon(sg, 0xb86563),
      lipLight: toon(sg, 0xd08480),
      brow: toon(sg, 0x3a2a24),
      glove: toon(g, 0x2b2227),
      gold,
      goldBright,
      goldCloth,
      aether,
      iris,
      eyeGlint: new THREE.MeshBasicMaterial({ color: 0xfff8ea, toneMapped: false }),
      aetherGlow,
      aetherGlowSoft,
      palmRune,
      cape: toon(g, 0x71324e, { vertexColors: true, side: THREE.DoubleSide }),
      steel,
      steelDark,
      blade,
      crimson: toon(g, 0x94323c, { side: THREE.DoubleSide }),
      crimsonDeep: toon(g, 0x5e1e29, { side: THREE.DoubleSide }),
      crimsonLight: toon(g, 0xb94a4a, { side: THREE.DoubleSide }),
      warLeather: toon(g, 0x4a2c25),
      warLeatherLight: toon(g, 0x6c4433),
      teal: toon(g, 0x2d5a55, { side: THREE.DoubleSide }),
      tealDeep: toon(g, 0x193b3d, { side: THREE.DoubleSide }),
      tealLight: toon(g, 0x437c70, { side: THREE.DoubleSide }),
      forest: toon(g, 0x2b4636, { side: THREE.DoubleSide }),
      rangerLeather: toon(g, 0x57402b),
      rangerLeatherLight: toon(g, 0x7a5b3b),
      hoodLining: toon(g, 0x1d3335, { side: THREE.DoubleSide }),
      warCape: toon(g, 0x94323c, { vertexColors: true, side: THREE.DoubleSide }),
      rangerCloak: toon(g, 0x2d5a55, { vertexColors: true, side: THREE.DoubleSide }),
      maleUnder: toon(g, 0x241d24),
      maleTrouser: toon(g, 0x2c2523),
      maleBoot: toon(g, 0x332522),
    };
  }

  // =========================================================================
  // Class rigs
  // =========================================================================

  private createOutfitRigs(): Record<ClassId, OutfitRig> {
    const make = (id: ClassId): OutfitRig => {
      const groups: THREE.Group[] = [];
      const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group => {
        const g = new THREE.Group();
        g.name = `${id}-outfit`;
        g.position.set(x, y, z);
        parent.add(g);
        groups.push(g);
        return g;
      };
      const rig: OutfitRig = {
        groups,
        torso: group(this.torso),
        chest: group(this.chest),
        hips: group(this.hips),
        neck: group(this.neck),
        head: group(this.head),
        upperArmL: group(this.upperArmL),
        upperArmR: group(this.upperArmR),
        elbowL: group(this.elbowL),
        elbowR: group(this.elbowR),
        wristL: group(this.wristL),
        wristR: group(this.wristR),
        thighL: group(this.thighL),
        thighR: group(this.thighR),
        kneeL: group(this.kneeL),
        kneeR: group(this.kneeR),
        ankleL: group(this.ankleL),
        ankleR: group(this.ankleR),
        cape: group(this.capeRoot),
        weapon: group(
          id === 'ranger' ? this.rangerBowGrip : this.staffGrip,
        ),
        shield: group(this.elbowL),
      };
      return rig;
    };

    const rigs = {
      mage: make('mage'),
      warrior: make('warrior'),
      ranger: make('ranger'),
    };
    // The mage's existing staff pivot is the mage weapon group.
    this.staffGrip.add(this.staff);
    rigs.mage.weapon = this.staff;
    rigs.mage.groups.push(this.staff);
    this.sword = rigs.warrior.weapon;
    this.rangerBow = rigs.ranger.weapon;
    return rigs;
  }

  private createFocusAnchor(parent: THREE.Object3D, position: THREE.Vector3): THREE.Object3D {
    const anchor = new THREE.Object3D();
    anchor.name = 'weapon-focus';
    anchor.position.copy(position);
    parent.add(anchor);
    return anchor;
  }

  /** Swap the active hero body. Safe at any point in the model lifecycle. */
  setHero(hero: HeroId): void {
    this.applyHero(hero, true);
  }

  private applyHero(hero: HeroId, external: boolean): void {
    if (!HERO_IDS.includes(hero)) return;
    this.activeHero = hero;
    if (!this.rigsReady) return;
    const runtime = this.heroRuntimes[hero];
    if (!runtime) return;
    for (const id of HERO_IDS) {
      const other = this.heroRuntimes[id];
      if (other) {
        other.bodyRoot.visible = id === hero;
        other.bodyRoot.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = id === hero && mesh.userData.authoredCast === true;
        });
      }
    }
    this.bodyRoot = runtime.bodyRoot;
    this.hips = runtime.hips;
    this.torso = runtime.torso;
    this.chest = runtime.chest;
    this.neck = runtime.neck;
    this.head = runtime.head;
    this.clavicleL = runtime.clavicleL;
    this.clavicleR = runtime.clavicleR;
    this.upperArmL = runtime.upperArmL;
    this.upperArmR = runtime.upperArmR;
    this.elbowL = runtime.elbowL;
    this.elbowR = runtime.elbowR;
    this.wristL = runtime.wristL;
    this.wristR = runtime.wristR;
    this.thighL = runtime.thighL;
    this.thighR = runtime.thighR;
    this.kneeL = runtime.kneeL;
    this.kneeR = runtime.kneeR;
    this.ankleL = runtime.ankleL;
    this.ankleR = runtime.ankleR;
    this.capeRoot = runtime.capeRoot;
    this.staffGrip = runtime.staffGrip;
    this.rangerBowGrip = runtime.rangerBowGrip;
    this.rangerDrawGrip = runtime.rangerDrawGrip;
    this.rigs = runtime.rigs;
    this.focusAnchors = runtime.focusAnchors;
    this.eyeGroups = runtime.eyeGroups;
    this.browGroups = runtime.browGroups;
    this.capeSheets = runtime.capeSheets;
    this.skirtPanels = runtime.skirtPanels;
    this.hairChains = runtime.hairChains;
    this.hairBones = runtime.hairBones;
    this.braidGroup = runtime.braidGroup;
    this.hairSkinned = runtime.hairSkinned;
    this.staff = runtime.staff;
    this.sword = runtime.sword;
    this.rangerBow = runtime.rangerBow;
    this.rangerArrow = runtime.rangerArrow;
    this.rangerDrawString = runtime.rangerDrawString;
    this.rangerDrawTop = runtime.rangerDrawTop;
    this.rangerDrawBottom = runtime.rangerDrawBottom;
    this.rangerString = runtime.rangerString;
    this.warriorShieldFace = runtime.warriorShieldFace;
    this.root.name = hero === 'elian' ? 'Elian' : 'Seraphine';
    this.handAnchor.position.set(0, -0.07, 0.038);
    runtime.wristL.add(this.handAnchor);
    if (this.palmGlow) runtime.wristL.add(this.palmGlow);
    this.stanceW = external && this.hasExternalHero ? 0 : 1;
    if (external) this.hasExternalHero = true;
    this.applyClass(this.activeClass, false);
  }

  /** Swap the visible class kit. Safe at any point in the model lifecycle. */
  setClass(classId: ClassId): void {
    this.applyClass(classId, true);
  }

  private applyClass(classId: ClassId, external: boolean): void {
    if (!CLASS_IDS.includes(classId)) return;
    this.activeClass = classId;
    if (!this.rigsReady) return;
    for (const id of CLASS_IDS) {
      const rig = this.rigs[id];
      const active = id === classId;
      for (const group of rig.groups) group.visible = active;
      for (const group of rig.groups) {
        group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = active && mesh.userData.authoredCast === true;
        });
      }
    }
    // Load-time class selection snaps to its stance; a live swap eases in.
    if (external) {
      this.stanceW = this.hasExternalClass ? 0 : 1;
      this.hasExternalClass = true;
    }
    const anchor = this.focusAnchors[classId];
    if (anchor && this.staffOrb) {
      anchor.add(this.staffOrb);
      this.staffOrb.position.set(0, 0, 0);
      if (classId === 'mage') {
        this.orbBaseScale.set(0.82, 1.9, 0.82);
      } else if (classId === 'warrior') {
        this.orbBaseScale.set(0.34, 0.5, 0.34);
      } else {
        this.orbBaseScale.set(0.28, 0.42, 0.28);
      }
      this.staffOrb.scale.copy(this.orbBaseScale);
    }
    if (this.staffEffectGroup) {
      if (classId === 'mage' && anchor) {
        anchor.add(this.staffEffectGroup);
        this.staffEffectGroup.visible = true;
      } else {
        this.staffEffectGroup.visible = false;
      }
    }
  }

  // =========================================================================
  // Torso — corset, sculpted bustier, standing collar, back lacing
  // =========================================================================

  private buildTorso(): void {
    const m = this.mats;
    const rig = this.rigs.mage;

    // Fitted dark corset shell, waist → underbust.
    addMesh(
      rig.torso,
      this.revolveRings(
        [
          { y: -0.078, rx: 0.124, rz: 0.092 },
          { y: -0.045, rx: 0.113, rz: 0.084 },
          { y: -0.005, rx: 0.101, rz: 0.075 },
          { y: 0.055, rx: 0.098, rz: 0.073 },
          { y: 0.115, rx: 0.106, rz: 0.079 },
          { y: 0.17, rx: 0.118, rz: 0.087 },
          { y: 0.205, rx: 0.126, rz: 0.092 },
        ],
        24,
      ),
      m.plum,
    );

    // Bodice bust panel with a low sculpted neckline.
    addMesh(rig.chest, this.buildBustier(), m.plumLight);

    // Bare skin above the neckline — extends under the bustier to avoid gaps.
    addMesh(
      this.chest,
      this.revolveRings(
        [
          { y: -0.1, rx: 0.121, rz: 0.09 },
          { y: -0.03, rx: 0.128, rz: 0.094 },
          { y: 0.02, rx: 0.134, rz: 0.098 },
          { y: 0.065, rx: 0.13, rz: 0.095 },
          { y: 0.105, rx: 0.117, rz: 0.086 },
          { y: 0.14, rx: 0.089, rz: 0.073 },
          { y: 0.158, rx: 0.06, rz: 0.056 },
        ],
        24,
      ),
      m.skin,
    );

    // Neck — painted with a soft under-jaw shadow.
    const neckGeo = this.revolveRings(
      [
        { y: -0.045, rx: 0.044, rz: 0.039 },
        { y: -0.012, rx: 0.037, rz: 0.034 },
        { y: 0.035, rx: 0.033, rz: 0.031 },
        { y: 0.075, rx: 0.035, rz: 0.034 },
      ],
      16,
    );
    this.paintFaceGeometry(neckGeo, 'neck');
    addMesh(this.neck, neckGeo, m.faceSkin);

    // Gold neckline piping.
    const topPoints: THREE.Vector3[] = [];
    const segs = 32;
    for (let i = 0; i < segs; i++) {
      const theta = (i / segs) * TAU;
      const topY = this.bustierTop(theta);
      const rx = 0.148;
      const rz = 0.108;
      topPoints.push(new THREE.Vector3(Math.sin(theta) * rx, topY, Math.cos(theta) * rz));
    }
    addMesh(
      rig.chest,
      tubeGeometry(topPoints, 0.0045, 80, 5, true),
      m.gold,
      false,
    );

    // Underbust band.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: -0.1, rx: 0.127, rz: 0.094 },
          { y: -0.088, rx: 0.131, rz: 0.097 },
          { y: -0.076, rx: 0.127, rz: 0.094 },
        ],
        24,
      ),
      m.gold,
      false,
    );

    // Corset boning — fine gold seams on the front and sides.
    const boneAngles = [-1.15, -0.55, 0, 0.55, 1.15];
    for (const theta of boneAngles) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        const y = lerp(-0.055, 0.185, t);
        const rr = 0.1 + 0.02 * Math.sin(t * Math.PI);
        pts.push(new THREE.Vector3(Math.sin(theta) * rr, y, Math.cos(theta) * rr * 0.78));
      }
      addMesh(rig.torso, tubeGeometry(pts, 0.0028, 8, 4, false), m.gold, false);
    }

    // Back lacing: eyelets and crossed cords in warm gold.
    const laceYs = [-0.02, 0.035, 0.09, 0.145];
    const lacePtsL: THREE.Vector3[] = [];
    const lacePtsR: THREE.Vector3[] = [];
    for (let i = 0; i < laceYs.length; i++) {
      const y = laceYs[i];
      const rx = 0.104 + 0.012 * ((y + 0.02) / 0.165);
      const rz = 0.079 + 0.006 * ((y + 0.02) / 0.165);
      const pl = new THREE.Vector3(Math.sin(Math.PI - 0.26) * rx, y, Math.cos(Math.PI - 0.26) * rz - 0.003);
      const pr = new THREE.Vector3(Math.sin(Math.PI + 0.26) * rx, y, Math.cos(Math.PI + 0.26) * rz - 0.003);
      lacePtsL.push(pl);
      lacePtsR.push(pr);
      const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.0065, 0.0015, 4, 10), m.gold);
      eyelet.position.copy(pl);
      eyelet.rotation.y = Math.PI;
      rig.torso.add(eyelet);
      const eyelet2 = new THREE.Mesh(new THREE.TorusGeometry(0.0065, 0.0015, 4, 10), m.gold);
      eyelet2.position.copy(pr);
      eyelet2.rotation.y = Math.PI;
      rig.torso.add(eyelet2);
    }
    for (let i = 0; i < laceYs.length - 1; i++) {
      const a = i % 2 === 0 ? lacePtsL[i] : lacePtsR[i];
      const b = i % 2 === 0 ? lacePtsR[i + 1] : lacePtsL[i + 1];
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      mid.z -= 0.006;
      addMesh(rig.torso, tubeGeometry([a, mid, b], 0.0022, 10, 4, false), m.gold, false);
    }

    // Standing collar — a sculpted back frame for the head.
    const collarSegs = 18;
    const collarRows = 4;
    const collarPos: number[] = [];
    const collarIdx: number[] = [];
    for (let r = 0; r <= collarRows; r++) {
      const t = r / collarRows;
      for (let c = 0; c <= collarSegs; c++) {
        const u = c / collarSegs;
        const theta = lerp(Math.PI * 0.44, Math.PI * 1.56, u);
        const topY = 0.25 + 0.035 * Math.sin(theta) - 0.02 * Math.abs(u - 0.5) * 2;
        const y = lerp(0.115, topY, Math.pow(t, 1.1));
        const rx = lerp(0.082, 0.145, t);
        const rz = lerp(0.066, 0.108, t);
        collarPos.push(Math.sin(theta) * rx, y, Math.cos(theta) * rz);
      }
    }
    for (let r = 0; r < collarRows; r++) {
      for (let c = 0; c < collarSegs; c++) {
        const a = r * (collarSegs + 1) + c;
        const b = (r + 1) * (collarSegs + 1) + c;
        const cc = (r + 1) * (collarSegs + 1) + c + 1;
        const d = r * (collarSegs + 1) + c + 1;
        collarIdx.push(a, b, cc, a, cc, d);
      }
    }
    const collarGeo = new THREE.BufferGeometry();
    collarGeo.setAttribute('position', new THREE.Float32BufferAttribute(collarPos, 3));
    collarGeo.setIndex(collarIdx);
    collarGeo.computeVertexNormals();
    addMesh(rig.chest, collarGeo, m.plumLight);

    // Collar gold rim.
    const collarRim: THREE.Vector3[] = [];
    for (let c = 0; c <= collarSegs; c++) {
      const u = c / collarSegs;
      const theta = lerp(Math.PI * 0.44, Math.PI * 1.56, u);
      const topY = 0.25 + 0.035 * Math.sin(theta) - 0.02 * Math.abs(u - 0.5) * 2;
      collarRim.push(new THREE.Vector3(Math.sin(theta) * 0.145, topY, Math.cos(theta) * 0.108));
    }
    addMesh(rig.chest, tubeGeometry(collarRim, 0.0028, 40, 4, false), m.gold, false);

    // Choker and pendant.
    const choker = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0032, 4, 18), m.gold);
    choker.rotation.x = Math.PI / 2;
    choker.scale.z = 0.86;
    choker.position.y = -0.006;
    rig.neck.add(choker);
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), m.aether);
    drop.scale.set(0.75, 1.4, 0.75);
    drop.position.set(0, -0.03, 0.035);
    rig.neck.add(drop);

    // A fitted high-front yoke with a deep V fills the chest.
    this.buildChestYoke();

    // Left shoulder mantle: layered cloth over the cape's anchor.
    this.buildShoulderMantle();

    // Sun brooch and fine chains across the décolletage.
    const brooch = new THREE.Group();
    brooch.position.set(0, 0.004, 0.112);
    rig.chest.add(brooch);
    const broochDisc = new THREE.Mesh(new THREE.CircleGeometry(0.0175, 18), m.gold);
    brooch.add(broochDisc);
    const broochRim = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0025, 3, 18), m.goldBright);
    brooch.add(broochRim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.0024, 0.014, 3), m.gold);
      ray.position.set(Math.cos(a) * 0.025, Math.sin(a) * 0.025, 0);
      ray.rotation.z = a - Math.PI / 2;
      brooch.add(ray);
    }
    const broochGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), m.aether);
    broochGem.scale.set(0.8, 1.3, 0.5);
    broochGem.position.z = 0.007;
    brooch.add(broochGem);

    const chainA = [
      new THREE.Vector3(0.129, 0.108, 0.058),
      new THREE.Vector3(0.09, 0.06, 0.096),
      new THREE.Vector3(0.038, 0.022, 0.11),
      new THREE.Vector3(0.0, 0.004, 0.114),
    ];
    addMesh(rig.chest, tubeGeometry(chainA, 0.0021, 22, 4, false), m.gold, false);
    const chainB = [
      new THREE.Vector3(-0.06, 0.125, 0.078),
      new THREE.Vector3(-0.04, 0.075, 0.102),
      new THREE.Vector3(-0.012, 0.03, 0.112),
      new THREE.Vector3(0.0, 0.004, 0.114),
    ];
    addMesh(rig.chest, tubeGeometry(chainB, 0.0021, 20, 4, false), m.gold, false);
    const chainC = [
      new THREE.Vector3(0.0, 0.145, 0.052),
      new THREE.Vector3(0.0, 0.1, 0.09),
      new THREE.Vector3(0.0, 0.05, 0.108),
      new THREE.Vector3(0.0, 0.021, 0.114),
    ];
    addMesh(rig.chest, tubeGeometry(chainC, 0.0016, 16, 4, false), m.gold, false);
  }

  /** Top edge of the bustier in chest-local space. */
  private bustierTop(theta: number): number {
    const frontDist = Math.min(theta, TAU - theta);
    const base = -0.008 + (0.096 * (1 - Math.cos(theta))) / 2;
    const notch = 0.022 * Math.exp(-(frontDist * frontDist) / (0.16 * 0.16));
    return base - notch;
  }

  private buildBustier(): THREE.BufferGeometry {
    const segments = 28;
    const rows = 7;
    const positions: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c < segments; c++) {
        const theta = (c / segments) * TAU;
        const topY = this.bustierTop(theta);
        const y = lerp(-0.094, topY, Math.pow(t, 0.94));
        const rx = lerp(0.127, 0.149, Math.sin(t * Math.PI * 0.5));
        const rz = lerp(0.095, 0.11, Math.sin(t * Math.PI * 0.5));
        positions.push(Math.sin(theta) * rx, y, Math.cos(theta) * rz);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < segments; c++) {
        const c2 = (c + 1) % segments;
        const a = r * segments + c;
        const b = r * segments + c2;
        const cc = (r + 1) * segments + c2;
        const d = (r + 1) * segments + c;
        indices.push(a, b, cc, a, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /** Fitted high-front bodice yoke with a deep V neckline. */
  private buildChestYoke(): void {
    const m = this.mats;
    const rig = this.rigs.mage;
    const cols = 13;
    const rows = 4;
    const positions: number[] = [];
    const indices: number[] = [];
    const topEdge: THREE.Vector3[] = [];
    const leftEdge: THREE.Vector3[] = [];
    const rightEdge: THREE.Vector3[] = [];
    const radii = [
      { y: -0.03, rx: 0.132, rz: 0.097 },
      { y: 0.02, rx: 0.134, rz: 0.098 },
      { y: 0.065, rx: 0.13, rz: 0.095 },
      { y: 0.105, rx: 0.117, rz: 0.086 },
      { y: 0.145, rx: 0.089, rz: 0.073 },
    ];
    const sample = (y: number): { rx: number; rz: number } => {
      if (y <= radii[0].y) return radii[0];
      for (let i = 0; i < radii.length - 1; i++) {
        const a = radii[i];
        const b = radii[i + 1];
        if (y <= b.y) {
          const t = (y - a.y) / (b.y - a.y);
          return { rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t) };
        }
      }
      return radii[radii.length - 1];
    };

    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1)) * 2 - 1;
        const topY = 0.07 + 0.072 * Math.pow(Math.abs(u), 1.12);
        const bottomY = -0.02;
        const y = lerp(bottomY, topY, t);
        const x = u * lerp(0.097, 0.074, t);
        const rr = sample(y);
        const z = rr.rz * Math.sqrt(Math.max(0, 1 - (x / rr.rx) * (x / rr.rx))) + 0.0045;
        positions.push(x, y, z);
        if (r === 0) {
          if (c === 0) leftEdge.push(new THREE.Vector3(x, y, z + 0.002));
          if (c === cols - 1) rightEdge.push(new THREE.Vector3(x, y, z + 0.002));
        }
        if (r === rows) topEdge.push(new THREE.Vector3(x, y, z + 0.002));
        if (c === 0 && r > 0) leftEdge.push(new THREE.Vector3(x, y, z + 0.002));
        if (c === cols - 1 && r > 0) rightEdge.push(new THREE.Vector3(x, y, z + 0.002));
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const cc = (r + 1) * cols + c + 1;
        const d = r * cols + c + 1;
        indices.push(a, d, cc, a, cc, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    addMesh(rig.chest, geo, m.plumLight);

    addMesh(rig.chest, tubeGeometry(topEdge, 0.0026, 40, 4, false), m.gold, false);
    addMesh(rig.chest, tubeGeometry(leftEdge, 0.0015, 18, 3, false), m.gold, false);
    addMesh(rig.chest, tubeGeometry(rightEdge, 0.0015, 18, 3, false), m.gold, false);
    // Fine boning lines on the yoke.
    for (const u of [-0.42, 0.42]) {
      const pts: THREE.Vector3[] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const topY = 0.07 + 0.072 * Math.pow(Math.abs(u), 1.12);
        const y = lerp(-0.02, topY, t);
        const x = u * lerp(0.097, 0.074, t);
        const rr = sample(y);
        const z = rr.rz * Math.sqrt(Math.max(0, 1 - (x / rr.rx) * (x / rr.rx))) + 0.006;
        pts.push(new THREE.Vector3(x, y, z));
      }
      addMesh(rig.chest, tubeGeometry(pts, 0.0013, 16, 3, false), m.gold, false);
    }
    // A small sun clasp at the V point.
    const vY = 0.07;
    const rr = sample(vY);
    const sun = new THREE.Group();
    sun.position.set(0, vY + 0.008, rr.rz + 0.008);
    rig.chest.add(sun);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.011, 12), m.gold);
    sun.add(disc);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.0016, 0.009, 3), m.gold);
      ray.position.set(Math.cos(a) * 0.016, Math.sin(a) * 0.016, 0);
      ray.rotation.z = a - Math.PI / 2;
      sun.add(ray);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.006, 0), m.aether);
    gem.scale.set(0.7, 1.3, 0.45);
    gem.position.z = 0.006;
    sun.add(gem);
  }

  private buildShoulderMantle(): void {
    const m = this.mats;
    const rig = this.rigs.mage;
    const group = new THREE.Group();
    group.position.set(0.148, 0.09, 0);
    rig.chest.add(group);

    // Three cloth layers: front, outer, back. Each gets a fine gold hem.
    const layers: Array<{
      len: number;
      wTop: number;
      wBot: number;
      rot: [number, number, number];
      pos: [number, number, number];
      material: THREE.Material;
    }> = [
      { len: 0.18, wTop: 0.045, wBot: 0.12, rot: [-0.35, 0.12, 0.4], pos: [0.02, -0.005, 0.035], material: m.wine },
      { len: 0.22, wTop: 0.05, wBot: 0.14, rot: [0.0, 1.35, 0.42], pos: [0.052, -0.01, 0.0], material: m.wineDeep },
      { len: 0.2, wTop: 0.045, wBot: 0.13, rot: [0.3, -0.1, 0.38], pos: [0.01, -0.005, -0.03], material: m.wine },
    ];
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      const panel = new THREE.Group();
      panel.position.set(L.pos[0], L.pos[1], L.pos[2]);
      panel.rotation.set(L.rot[0], L.rot[1], L.rot[2]);
      group.add(panel);
      addMesh(
        panel,
        ribbonGeometry({
          length: L.len,
          widthTop: L.wTop,
          widthBottom: L.wBot,
          rows: 4,
          columns: 3,
          ridge: 0.008,
          curveZ: 0.03,
          bulge: 0.06,
        }),
        L.material,
      );
      const hem = addMesh(
        panel,
        ribbonGeometry({
          length: 0.016,
          widthTop: L.wBot * 0.985,
          widthBottom: L.wBot * 0.985,
          rows: 1,
          columns: 3,
          ridge: 0.004,
        }),
        m.goldCloth,
        false,
      );
      hem.position.set(0, -L.len + 0.002, 0.03);
      // A small pointed leaf at the front layer.
      if (i === 0) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.075, 4), m.gold);
        leaf.position.set(0, -L.len - 0.025, 0.038);
        leaf.rotation.x = Math.PI;
        panel.add(leaf);
      }
    }

    // Sun clasp at the shoulder.
    const clasp = new THREE.Group();
    clasp.position.set(0.145, 0.135, 0.058);
    clasp.rotation.y = 0.48;
    rig.chest.add(clasp);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.026, 20), m.gold);
    clasp.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0034, 4, 20), m.goldBright);
    clasp.add(rim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.021, 3), m.gold);
      ray.position.set(Math.cos(a) * 0.038, Math.sin(a) * 0.038, 0);
      ray.rotation.z = a - Math.PI / 2;
      clasp.add(ray);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), m.aether);
    gem.position.z = 0.011;
    gem.scale.set(0.8, 1.2, 0.5);
    clasp.add(gem);
  }

  // =========================================================================
  // Pelvis, belt, skirt panels, thigh strap
  // =========================================================================

  private buildPelvisAndSkirt(): void {
    const m = this.mats;
    const rig = this.rigs.mage;

    addMesh(
      this.hips,
      this.revolveRings(
        [
          { y: 0.025, rx: 0.127, rz: 0.095 },
          { y: -0.015, rx: 0.137, rz: 0.101 },
          { y: -0.075, rx: 0.132, rz: 0.098 },
          { y: -0.14, rx: 0.113, rz: 0.088 },
          { y: -0.17, rx: 0.094, rz: 0.077 },
        ],
        22,
        false,
        true,
      ),
      m.plum,
    );

    // Asymmetric wine hip sash.
    const sash = addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: -0.058, rx: 0.134, rz: 0.101, cz: 0.002 },
          { y: -0.02, rx: 0.143, rz: 0.106, cz: 0.004 },
          { y: 0.018, rx: 0.139, rz: 0.104, cz: 0.002 },
        ],
        24,
      ),
      m.wineDeep,
    );
    sash.rotation.y = 0.1;

    // Gold sash edge.
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: -0.062, rx: 0.136, rz: 0.102 },
          { y: -0.052, rx: 0.137, rz: 0.103 },
        ],
        24,
      ),
      m.gold,
      false,
    );

    // Waist belt.
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.028, rx: 0.129, rz: 0.098 },
          { y: 0.043, rx: 0.134, rz: 0.102 },
          { y: 0.066, rx: 0.13, rz: 0.099 },
        ],
        24,
      ),
      m.leather,
    );
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.062, rx: 0.131, rz: 0.1 },
          { y: 0.068, rx: 0.132, rz: 0.101 },
        ],
        24,
      ),
      m.gold,
      false,
    );

    this.buildBeltMedallion(0, 0.05, 0.108, 0, 0.04);
    this.buildBeltMedallion(0, 0.048, -0.104, Math.PI, 0.032);
    this.buildHipChains();

    // Wine under-skirt at the back, visible between the long panels.
    const underCols = 16;
    const underRows = 6;
    const underPos: number[] = [];
    const underIdx: number[] = [];
    const underRim: THREE.Vector3[] = [];
    for (let r = 0; r <= underRows; r++) {
      const t = r / underRows;
      for (let c = 0; c <= underCols; c++) {
        const u = c / underCols;
        const theta = lerp(Math.PI * 0.54, Math.PI * 1.43, u);
        const rx = lerp(0.13, 0.235, Math.pow(t, 0.8));
        const rz = lerp(0.1, 0.19, Math.pow(t, 0.8));
        const y = lerp(0.0, -0.56, t) + Math.sin(u * Math.PI) * -0.06 * t;
        const x = Math.sin(theta) * rx + Math.sin(u * 10.0) * 0.008 * t;
        const z = Math.cos(theta) * rz + Math.cos(u * 8.0 + 0.5) * 0.01 * t;
        underPos.push(x, y, z);
        if (r === underRows) underRim.push(new THREE.Vector3(x, y, z));
      }
    }
    for (let r = 0; r < underRows; r++) {
      for (let c = 0; c < underCols; c++) {
        const a = r * (underCols + 1) + c;
        const b = (r + 1) * (underCols + 1) + c;
        const cc = (r + 1) * (underCols + 1) + c + 1;
        const d = r * (underCols + 1) + c + 1;
        underIdx.push(a, b, cc, a, cc, d);
      }
    }
    const underGeo = new THREE.BufferGeometry();
    underGeo.setAttribute('position', new THREE.Float32BufferAttribute(underPos, 3));
    underGeo.setIndex(underIdx);
    underGeo.computeVertexNormals();
    addMesh(rig.hips, underGeo, m.wineDeep);
    addMesh(rig.hips, tubeGeometry(underRim, 0.0028, 40, 4, false), m.goldCloth, false);

    // A short asymmetric wine drape over the left hip and back.
    const peplumAngles = [0.35, 1.15, 1.9];
    for (const angle of peplumAngles) {
      const g = new THREE.Group();
      g.position.set(Math.sin(angle) * 0.108, 0.03, Math.cos(angle) * 0.097);
      g.rotation.y = angle;
      g.rotation.x = 0.05;
      rig.hips.add(g);
      const len = 0.22 + 0.06 * Math.abs(Math.sin(angle));
      addMesh(
        g,
        ribbonGeometry({
          length: len,
          widthTop: 0.09,
          widthBottom: 0.19,
          rows: 3,
          columns: 3,
          ridge: 0.006,
          curveZ: 0.045,
        }),
        m.wine,
      );
      const hem = addMesh(
        g,
        ribbonGeometry({
          length: 0.01,
          widthTop: 0.185,
          widthBottom: 0.185,
          rows: 1,
          columns: 3,
          ridge: 0.0015,
        }),
        m.goldCloth,
        false,
      );
      hem.position.set(0, -len + 0.002, 0.045);
    }

    // Long asymmetric skirt panels.
    const panels: Array<{ angle: number; len: number; w: number; material: THREE.Material; lining: boolean; phase: number }> = [
      { angle: 0.45, len: 0.58, w: 0.104, material: m.skirtDark, lining: true, phase: 0.1 },
      { angle: -0.5, len: 0.52, w: 0.096, material: m.skirtDark, lining: true, phase: 2.1 },
      { angle: 1.02, len: 0.63, w: 0.112, material: m.skirtLight, lining: true, phase: 4.2 },
      { angle: -1.08, len: 0.58, w: 0.106, material: m.skirtLight, lining: false, phase: 1.4 },
      { angle: 1.55, len: 0.7, w: 0.124, material: m.skirtDark, lining: true, phase: 3.6 },
      { angle: -1.6, len: 0.65, w: 0.118, material: m.skirtLight, lining: false, phase: 5.1 },
      { angle: 2.1, len: 0.77, w: 0.13, material: m.skirtDark, lining: true, phase: 2.8 },
      { angle: -2.15, len: 0.72, w: 0.124, material: m.skirtLight, lining: true, phase: 0.4 },
      { angle: Math.PI, len: 0.84, w: 0.138, material: m.skirtDark, lining: true, phase: 4.7 },
    ];

    for (const p of panels) {
      const root = new THREE.Group();
      root.position.set(Math.sin(p.angle) * 0.112, 0.042, Math.cos(p.angle) * 0.1);
      root.rotation.y = p.angle;
      rig.hips.add(root);

      const upperLen = p.len * 0.53;
      const lowerLen = p.len - upperLen;
      const upper = addMesh(
        root,
        ribbonGeometry({
          length: upperLen,
          widthTop: p.w * 0.68,
          widthBottom: p.w,
          rows: 3,
          columns: 3,
          ridge: 0.005,
          curveZ: 0.028,
          bulge: 0.04,
        }),
        p.material,
      );
      upper.receiveShadow = true;

      const tip = new THREE.Group();
      tip.position.y = -upperLen;
      root.add(tip);
      const lower = addMesh(
        tip,
        ribbonGeometry({
          length: lowerLen,
          widthTop: p.w,
          widthBottom: p.w * 1.72,
          rows: 4,
          columns: 3,
          ridge: 0.009,
          curveZ: 0.07,
          bulge: 0.04,
        }),
        p.material,
      );
      lower.receiveShadow = true;

      if (p.lining) {
        const lining = addMesh(
          tip,
          ribbonGeometry({
            length: lowerLen * 1.015,
            widthTop: p.w * 1.06,
            widthBottom: p.w * 1.84,
            rows: 4,
            columns: 3,
            ridge: 0,
            curveZ: 0.065,
          }),
          m.wineDeep,
          false,
        );
        lining.position.z = -0.004;
      }

      const hem = addMesh(
        tip,
        ribbonGeometry({
          length: 0.014,
          widthTop: p.w * 1.69,
          widthBottom: p.w * 1.69,
          rows: 1,
          columns: 3,
          ridge: 0.003,
          curveZ: 0.0,
        }),
        m.goldCloth,
        false,
      );
      hem.position.set(0, -lowerLen + 0.004, 0.068);

      this.skirtPanels.push({
        root,
        tip,
        phase: p.phase,
        response: 0.62 + (p.len - 0.35) * 0.9,
        curRootX: 0,
        curRootZ: 0,
        curTipX: 0,
        curTipZ: 0,
      });
    }

    // Long hip drape tails on the left, with a small gold tassel.
    const drape = new THREE.Group();
    drape.position.set(0.115, -0.005, 0.045);
    drape.rotation.y = 0.4;
    rig.hips.add(drape);
    addMesh(
      drape,
      ribbonGeometry({
        length: 0.3,
        widthTop: 0.055,
        widthBottom: 0.075,
        rows: 4,
        columns: 2,
        ridge: 0.004,
        curveZ: 0.03,
      }),
      m.wine,
    );
    addMesh(
      drape,
      ribbonGeometry({
        length: 0.33,
        widthTop: 0.032,
        widthBottom: 0.045,
        rows: 4,
        columns: 2,
        ridge: 0.003,
        curveZ: 0.02,
      }),
      m.wineDeep,
    ).position.set(0.038, -0.02, 0.004);
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.045, 6), m.gold);
    tassel.position.set(0.015, -0.33, 0.03);
    tassel.rotation.x = Math.PI;
    drape.add(tassel);
  }

  private buildBeltMedallion(x: number, y: number, z: number, ry: number, radius: number): void {
    const m = this.mats;
    const rig = this.rigs.mage;
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;
    rig.hips.add(group);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 22), m.gold);
    group.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.06, 0.0038, 4, 22), m.goldBright);
    group.add(rim);
    const rays = 8;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * TAU + Math.PI / 8;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.0038, radius * 0.65, 3), m.gold);
      ray.position.set(Math.cos(a) * radius * 1.36, Math.sin(a) * radius * 1.36, 0);
      ray.rotation.z = a - Math.PI / 2;
      group.add(ray);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(radius * 0.38, 0), m.aether);
    gem.scale.set(0.8, 1.2, 0.45);
    gem.position.z = 0.007;
    group.add(gem);
  }

  private buildHipChains(): void {
    const m = this.mats;
    const rig = this.rigs.mage;
    for (let k = 0; k < 2; k++) {
      const pts = [
        new THREE.Vector3(0.108, 0.036, 0.045 - k * 0.03),
        new THREE.Vector3(0.14, -0.03, 0.05 - k * 0.02),
        new THREE.Vector3(0.125, -0.1, 0.06 - k * 0.015),
        new THREE.Vector3(0.1, -0.145, 0.055),
      ];
      addMesh(rig.hips, tubeGeometry(pts, 0.0026, 20, 4, false), m.gold, false);
      const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), m.goldBright);
      charm.position.copy(pts[3]);
      charm.scale.y = 1.5;
      rig.hips.add(charm);
    }
  }

  // =========================================================================
  // Legs and boots
  // =========================================================================

  private buildLegs(): void {
    const m = this.mats;
    const mage = this.rigs.mage;
    for (const s of [1, -1] as const) {
      const thigh = s === 1 ? this.thighL : this.thighR;
      const knee = s === 1 ? this.kneeL : this.kneeR;
      const ankle = s === 1 ? this.ankleL : this.ankleR;
      const mageKnee = s === 1 ? mage.kneeL : mage.kneeR;
      const mageAnkle = s === 1 ? mage.ankleL : mage.ankleR;

      // Bare upper thigh.
      addMesh(thigh, limbGeometry(THIGH_LEN + 0.015, 0.081, 0.055, 12, 4, 0.006), m.skin);
      const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), m.skin);
      hipJoint.scale.set(1, 0.85, 0.95);
      hipJoint.castShadow = true;
      thigh.add(hipJoint);

      // Shin under the boot.
      addMesh(knee, limbGeometry(SHIN_LEN + 0.03, 0.054, 0.033, 10, 3), m.skinShade);
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), m.skin);
      kneeCap.scale.set(1, 0.9, 1);
      knee.add(kneeCap);
      kneeCap.castShadow = true;

      // Boot shaft (stays with the shin).
      addMesh(
        knee,
        this.revolveRings(
          [
            { y: -0.385, rx: 0.055, rz: 0.052, cz: 0.005 },
            { y: -0.34, rx: 0.062, rz: 0.056, cz: 0.006 },
            { y: -0.24, rx: 0.082, rz: 0.073, cz: 0.004 },
            { y: -0.13, rx: 0.078, rz: 0.07, cz: 0.002 },
            { y: -0.045, rx: 0.075, rz: 0.069 },
            { y: -0.012, rx: 0.083, rz: 0.075 },
            { y: 0.004, rx: 0.089, rz: 0.08 },
          ],
          16,
          false,
          false,
        ),
        m.leather,
      );

      // Folded boot cuff + gold rim.
      addMesh(
        mageKnee,
        this.revolveRings(
          [
            { y: -0.05, rx: 0.084, rz: 0.078 },
            { y: 0.0, rx: 0.093, rz: 0.084 },
            { y: 0.025, rx: 0.087, rz: 0.08 },
          ],
          16,
        ),
        m.leatherLight,
      );
      addMesh(
        mageKnee,
        this.revolveRings(
          [
            { y: 0.018, rx: 0.088, rz: 0.081 },
            { y: 0.028, rx: 0.089, rz: 0.082 },
          ],
          16,
        ),
        m.gold,
        false,
      );

      // Gold shin plate.
      const shinPlateShape = new THREE.Shape();
      shinPlateShape.moveTo(0, 0);
      shinPlateShape.quadraticCurveTo(0.03, -0.06, 0.016, -0.17);
      shinPlateShape.quadraticCurveTo(0, -0.2, -0.016, -0.17);
      shinPlateShape.quadraticCurveTo(-0.03, -0.06, 0, 0);
      const shinPlate = addMesh(
        mageKnee,
        new THREE.ExtrudeGeometry(shinPlateShape, {
          depth: 0.008,
          bevelEnabled: true,
          bevelSegments: 1,
          bevelSize: 0.002,
          bevelThickness: 0.002,
          curveSegments: 5,
        }),
        m.gold,
        false,
      );
      shinPlate.position.set(0, -0.1, 0.075);
      shinPlate.rotation.x = -0.03;

      // Boot straps.
      for (const yy of [-0.17, -0.3]) {
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.073, 0.0055, 4, 16), m.leatherLight);
        strap.rotation.x = Math.PI / 2;
        strap.position.set(0, yy, 0.005);
        strap.scale.z = 0.94;
        mageKnee.add(strap);
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.006), m.gold);
        buckle.position.set(s * -0.068, yy, 0.018);
        mageKnee.add(buckle);
      }

      // Foot.
      const foot = addMesh(
        ankle,
        loftZ([
          { z: -0.07, halfWidth: 0.045, yCenter: -0.055, halfHeight: 0.04 },
          { z: -0.02, halfWidth: 0.055, yCenter: -0.054, halfHeight: 0.042 },
          { z: 0.06, halfWidth: 0.062, yCenter: -0.06, halfHeight: 0.036 },
          { z: 0.135, halfWidth: 0.058, yCenter: -0.065, halfHeight: 0.029 },
          { z: 0.19, halfWidth: 0.036, yCenter: -0.072, halfHeight: 0.018 },
        ], 9),
        m.leather,
      );
      foot.castShadow = true;
      // Sole.
      addMesh(
        ankle,
        new THREE.BoxGeometry(0.1, 0.018, 0.255),
        m.leatherLight,
        false,
      ).position.set(0, -0.098, 0.058);
      const heel = addMesh(ankle, new THREE.BoxGeometry(0.072, 0.035, 0.06), m.leatherLight, false);
      heel.position.set(0, -0.088, -0.045);
      // Gold toe cap.
      const toeCap = addMesh(mageAnkle, new THREE.SphereGeometry(0.05, 10, 6), m.gold, false);
      toeCap.scale.set(0.8, 0.38, 1.3);
      toeCap.position.set(0, -0.066, 0.155);
      // Wine ribbon at the cuff (only left, a small asymmetry).
      if (s === 1) {
        const ribbon = addMesh(
          mageKnee,
          ribbonGeometry({
            length: 0.12,
            widthTop: 0.022,
            widthBottom: 0.014,
            rows: 2,
            columns: 2,
            curveZ: 0.03,
          }),
          m.wine,
          false,
        );
        ribbon.position.set(0.07, -0.02, 0.03);
        ribbon.rotation.z = -0.65;
      }

      ankle.rotation.y = s * 0.035;

      if (s === -1) {
        // Right thigh strap with a gold buckle and charm.
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.0055, 4, 16), m.leatherLight);
        strap.rotation.x = Math.PI / 2;
        strap.position.set(0, -0.26, 0);
        strap.scale.z = 0.94;
        mage.thighR.add(strap);
        const strapGold = new THREE.Mesh(new THREE.TorusGeometry(0.0675, 0.0018, 3, 16), m.gold);
        strapGold.rotation.x = Math.PI / 2;
        strapGold.position.set(0, -0.255, 0);
        strapGold.scale.z = 0.94;
        mage.thighR.add(strapGold);
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.008), m.gold);
        buckle.position.set(-0.064, -0.26, 0.012);
        mage.thighR.add(buckle);
        const charm = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.026, 4), m.goldBright);
        charm.position.set(-0.072, -0.3, 0.012);
        charm.rotation.x = Math.PI;
        mage.thighR.add(charm);
      }
    }
  }

  // =========================================================================
  // Arms and hands
  // =========================================================================

  private buildArms(): void {
    const m = this.mats;
    const mage = this.rigs.mage;

    // Shared skin arms sit under every class kit. Sleeves, pauldrons and
    // bracers are layered on top in their own class group.
    for (const s of [1, -1] as const) {
      const arm = s === 1 ? this.upperArmL : this.upperArmR;
      const elbow = s === 1 ? this.elbowL : this.elbowR;
      addMesh(arm, limbGeometry(UPPER_ARM, 0.042, 0.032, 10, 3, 0.003), m.skin);
      const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.047, 10, 8), m.skin);
      shoulderBall.scale.set(1, 0.94, 1);
      shoulderBall.castShadow = true;
      arm.add(shoulderBall);
      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.033, 9, 7), m.skin);
      elbowBall.castShadow = true;
      elbow.add(elbowBall);
      addMesh(elbow, limbGeometry(FOREARM, 0.032, 0.023, 10, 3), m.skin);
    }

    // Mage: fitted right sleeve with a gold seam and armoured elbow.
    addMesh(
      mage.upperArmR,
      limbGeometry(UPPER_ARM, 0.047, 0.036, 10, 3, 0.003),
      m.plum,
    );
    const sleeveSeam = [
      new THREE.Vector3(0.04, -0.025, 0.006),
      new THREE.Vector3(0.042, -0.11, 0.004),
      new THREE.Vector3(0.037, -0.245, 0.002),
    ];
    addMesh(mage.upperArmR, tubeGeometry(sleeveSeam, 0.0022, 10, 4, false), m.gold, false);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.004, 4, 16), m.gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = -0.065;
    mage.upperArmR.add(band);
    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), m.gold);
    elbowCap.scale.set(1.05, 0.7, 0.8);
    elbowCap.position.set(0, 0.005, -0.026);
    mage.elbowR.add(elbowCap);

    // Mage: bare left arm with a gold arm ring and sun charm.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0042, 4, 16), m.gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.12;
    mage.upperArmL.add(ring);
    const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), m.goldBright);
    charm.position.set(0.036, -0.135, 0.002);
    mage.upperArmL.add(charm);

    // Mage forearm sleeves and bracers.
    addMesh(
      mage.elbowR,
      limbGeometry(FOREARM, 0.034, 0.024, 10, 3),
      m.plum,
    );
    this.buildBracer(mage.elbowL, m.leatherLight, m.gold);
    this.buildBracer(mage.elbowR, m.leather, m.gold);

    // Mage hands: bare left with a signet ring, gloved staff hand.
    this.buildHand(mage.wristL, 1, m.skin, false, true);
    this.buildHand(mage.wristR, -1, m.glove, true, false);
  }

  private buildBracer(elbow: THREE.Group, leather: THREE.Material, trim: THREE.Material): void {
    addMesh(
      elbow,
      this.revolveRings(
        [
          { y: -0.245, rx: 0.0255, rz: 0.024 },
          { y: -0.22, rx: 0.0275, rz: 0.026 },
          { y: -0.13, rx: 0.031, rz: 0.029 },
          { y: -0.075, rx: 0.032, rz: 0.03 },
        ],
        12,
      ),
      leather,
    );
    for (const yy of [-0.238, -0.085]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.0032, 3, 14), trim);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = yy;
      elbow.add(rim);
    }
    const pts = [
      new THREE.Vector3(0.026, -0.09, 0.005),
      new THREE.Vector3(0.03, -0.16, 0.0),
      new THREE.Vector3(0.026, -0.235, 0.004),
    ];
    addMesh(elbow, tubeGeometry(pts, 0.0018, 10, 4, false), trim, false);
  }

  private buildHand(
    wrist: THREE.Group,
    side: 1 | -1,
    mat: THREE.Material,
    gloved: boolean,
    signet: boolean,
  ): void {
    const m = this.mats;
    const handRoot = new THREE.Group();
    handRoot.scale.setScalar(this.buildHero === 'elian' ? 1.08 : 1);
    wrist.add(handRoot);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat);
    palm.scale.set(0.95, 1.35, 0.72);
    palm.position.set(0, -0.048, 0.012);
    palm.castShadow = true;
    handRoot.add(palm);
    const knuckles = new THREE.Mesh(new THREE.SphereGeometry(0.025, 9, 6), mat);
    knuckles.scale.set(1.1, 0.55, 0.9);
    knuckles.position.set(0, -0.075, 0.017);
    handRoot.add(knuckles);

    const xs = [-0.019, -0.0065, 0.0065, 0.019];
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, 0.024, 2, 5), mat);
      const curl = gloved ? -0.85 : -0.28 - i * 0.02;
      finger.position.set(xs[i], -0.091 - Math.abs(curl) * 0.012, 0.021 + (gloved ? 0.008 : 0.002));
      finger.rotation.x = curl;
      finger.castShadow = false;
      handRoot.add(finger);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 4), mat);
      tip.position.set(xs[i], -0.108 - Math.abs(curl) * 0.017, 0.028 + Math.abs(curl) * 0.013);
      handRoot.add(tip);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.024, 2, 5), mat);
    thumb.position.set(side * 0.028, -0.072, 0.032);
    thumb.rotation.set(-0.6, 0, side * 0.8);
    handRoot.add(thumb);

    if (signet) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0062, 0.0012, 3, 8), m.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0.0065, -0.095, 0.021);
      handRoot.add(ring);
    }
    if (gloved) {
      // A fitted cuff joins glove and bracer.
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0034, 3, 14), m.gold);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = 0.005;
      handRoot.add(cuff);
    }
  }

  // =========================================================================
  // Elian — male body, face and hair
  // =========================================================================

  private buildMaleBody(): void {
    const m = this.mats;

    // Fitted dark under-tunic; flat chest, broad upper back, narrow waist.
    addMesh(
      this.torso,
      this.revolveRings(
        [
          { y: -0.09, rx: 0.12, rz: 0.092 },
          { y: -0.035, rx: 0.118, rz: 0.09 },
          { y: 0.03, rx: 0.128, rz: 0.096 },
          { y: 0.1, rx: 0.142, rz: 0.104 },
          { y: 0.17, rx: 0.15, rz: 0.11 },
          { y: 0.215, rx: 0.138, rz: 0.1 },
        ],
        24,
      ),
      m.maleUnder,
    );
    addMesh(
      this.chest,
      this.revolveRings(
        [
          { y: -0.125, rx: 0.143, rz: 0.104 },
          { y: -0.06, rx: 0.153, rz: 0.112 },
          { y: 0.015, rx: 0.159, rz: 0.116 },
          { y: 0.09, rx: 0.151, rz: 0.111 },
          { y: 0.14, rx: 0.125, rz: 0.094 },
          { y: 0.17, rx: 0.087, rz: 0.072 },
        ],
        26,
      ),
      m.maleUnder,
    );
    // Trapezius / shoulder shelf softens the neck-to-shoulder line.
    for (const s of [1, -1] as const) {
      const trap = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), m.maleUnder);
      trap.scale.set(0.095, 0.043, 0.072);
      trap.position.set(s * 0.075, 0.145, -0.012);
      trap.castShadow = true;
      this.chest.add(trap);
    }

    // Thick neck with the same painterly under-jaw shadow.
    const neckGeo = this.revolveRings(
      [
        { y: -0.045, rx: 0.054, rz: 0.047 },
        { y: -0.012, rx: 0.047, rz: 0.042 },
        { y: 0.035, rx: 0.042, rz: 0.039 },
        { y: 0.08, rx: 0.043, rz: 0.04 },
      ],
      16,
    );
    this.paintFaceGeometry(neckGeo, 'neck');
    addMesh(this.neck, neckGeo, m.faceSkin);

    // Narrow male pelvis in leather trousers.
    addMesh(
      this.hips,
      this.revolveRings(
        [
          { y: 0.03, rx: 0.122, rz: 0.092 },
          { y: -0.02, rx: 0.126, rz: 0.096 },
          { y: -0.085, rx: 0.121, rz: 0.092 },
          { y: -0.15, rx: 0.105, rz: 0.082 },
          { y: -0.185, rx: 0.088, rz: 0.072 },
        ],
        22,
        false,
        true,
      ),
      m.maleTrouser,
    );

    for (const s of [1, -1] as const) {
      const thigh = s === 1 ? this.thighL : this.thighR;
      const knee = s === 1 ? this.kneeL : this.kneeR;
      const ankle = s === 1 ? this.ankleL : this.ankleR;

      // Thigh and knee in fitted leather.
      addMesh(thigh, limbGeometry(THIGH_LEN + 0.018, 0.092, 0.064, 12, 4, 0.006), m.maleTrouser);
      const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), m.maleTrouser);
      hipJoint.scale.set(1, 0.86, 0.96);
      hipJoint.castShadow = true;
      thigh.add(hipJoint);

      // Calves are visibly heavier than the female rig.
      addMesh(knee, limbGeometry(SHIN_LEN + 0.03, 0.062, 0.039, 10, 3), m.maleTrouser);
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), m.maleTrouser);
      kneeCap.scale.set(1, 0.92, 1);
      knee.add(kneeCap);
      kneeCap.castShadow = true;
      const calf = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), m.maleTrouser);
      calf.scale.set(1.02, 1.35, 0.95);
      calf.position.set(0, -0.15, -0.012);
      knee.add(calf);

      // Heavy travel boots; class kits add greaves, wraps or gold trim.
      addMesh(
        knee,
        this.revolveRings(
          [
            { y: -0.39, rx: 0.06, rz: 0.057, cz: 0.004 },
            { y: -0.345, rx: 0.07, rz: 0.064, cz: 0.006 },
            { y: -0.24, rx: 0.09, rz: 0.082, cz: 0.004 },
            { y: -0.13, rx: 0.085, rz: 0.078, cz: 0.002 },
            { y: -0.045, rx: 0.081, rz: 0.075 },
            { y: -0.012, rx: 0.09, rz: 0.082 },
            { y: 0.004, rx: 0.097, rz: 0.088 },
          ],
          16,
        ),
        m.maleBoot,
      );
      addMesh(
        knee,
        this.revolveRings(
          [
            { y: -0.05, rx: 0.09, rz: 0.084 },
            { y: 0.0, rx: 0.101, rz: 0.092 },
            { y: 0.028, rx: 0.094, rz: 0.087 },
          ],
          16,
        ),
        m.leather,
      );
      for (const yy of [-0.16, -0.3]) {
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.006, 4, 16), m.leatherLight);
        strap.rotation.x = Math.PI / 2;
        strap.position.set(0, yy, 0.005);
        strap.scale.z = 0.94;
        knee.add(strap);
      }

      const foot = addMesh(
        ankle,
        loftZ(
          [
            { z: -0.075, halfWidth: 0.052, yCenter: -0.056, halfHeight: 0.043 },
            { z: -0.02, halfWidth: 0.064, yCenter: -0.055, halfHeight: 0.045 },
            { z: 0.065, halfWidth: 0.071, yCenter: -0.062, halfHeight: 0.039 },
            { z: 0.145, halfWidth: 0.067, yCenter: -0.068, halfHeight: 0.031 },
            { z: 0.203, halfWidth: 0.042, yCenter: -0.075, halfHeight: 0.02 },
          ],
          9,
        ),
        m.maleBoot,
      );
      foot.castShadow = true;
      addMesh(ankle, new THREE.BoxGeometry(0.112, 0.02, 0.275), m.leatherLight, false).position.set(0, -0.101, 0.062);
      const heel = addMesh(ankle, new THREE.BoxGeometry(0.078, 0.038, 0.064), m.leatherLight, false);
      heel.position.set(0, -0.09, -0.05);
      const toe = addMesh(ankle, new THREE.SphereGeometry(0.055, 9, 6), m.maleBoot, false);
      toe.scale.set(0.9, 0.42, 1.3);
      toe.position.set(0, -0.069, 0.16);
      ankle.rotation.y = s * 0.035;
    }

    // Thicker skin arms under the class sleeves.
    for (const s of [1, -1] as const) {
      const arm = s === 1 ? this.upperArmL : this.upperArmR;
      const elbow = s === 1 ? this.elbowL : this.elbowR;
      addMesh(arm, limbGeometry(UPPER_ARM, 0.043, 0.033, 10, 3, 0.004), m.skin);
      const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), m.skin);
      shoulderBall.scale.set(1.04, 0.95, 1);
      shoulderBall.castShadow = true;
      arm.add(shoulderBall);
      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.036, 9, 7), m.skin);
      elbowBall.castShadow = true;
      elbow.add(elbowBall);
      addMesh(elbow, limbGeometry(FOREARM, 0.033, 0.024, 10, 3, 0.0025), m.skin);
      const forearmMuscle = new THREE.Mesh(new THREE.SphereGeometry(0.034, 9, 7), m.skin);
      forearmMuscle.scale.set(1.05, 1.7, 1.0);
      forearmMuscle.position.set(0, -0.09, 0.006);
      elbow.add(forearmMuscle);
    }
  }

  private buildMaleHead(): void {
    const m = this.mats;
    const rig = this.rigs.mage;

    const headGeo = this.revolveRings(
      [
        { y: -0.024, rx: 0.042, rz: 0.056, cz: 0.008 },
        { y: -0.006, rx: 0.058, rz: 0.073, cz: 0.008 },
        { y: 0.014, rx: 0.076, rz: 0.089, cz: 0.006 },
        { y: 0.034, rx: 0.088, rz: 0.096, cz: 0.003 },
        { y: 0.054, rx: 0.095, rz: 0.101, cz: 0.002 },
        { y: 0.075, rx: 0.097, rz: 0.103, cz: 0.001 },
        { y: 0.098, rx: 0.101, rz: 0.105 },
        { y: 0.123, rx: 0.099, rz: 0.102 },
        { y: 0.151, rx: 0.092, rz: 0.096 },
        { y: 0.177, rx: 0.078, rz: 0.085 },
        { y: 0.199, rx: 0.053, rz: 0.061 },
        { y: 0.212, rx: 0.022, rz: 0.028 },
      ],
      32,
      false,
      true,
    );
    const headPos = headGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < headPos.count; i++) {
      const x = headPos.getX(i);
      const y = headPos.getY(i);
      let z = headPos.getZ(i);
      const jaw = Math.exp(-(x * x) / 0.0011) * Math.exp(-((y - 0.006) * (y - 0.006)) / 0.00042);
      z += 0.0092 * jaw;
      const browRidge = Math.exp(-(x * x) / 0.0048) * Math.exp(-((y - 0.108) * (y - 0.108)) / 0.00024);
      z += 0.003 * browRidge;
      headPos.setZ(i, z);
    }
    headGeo.computeVertexNormals();
    this.paintFaceGeometry(headGeo, 'head');
    addMesh(this.head, headGeo, m.faceSkin);

    // Pointed ears, slightly smaller than Seraphine's.
    for (const s of [1, -1] as const) {
      const earGeo = new THREE.SphereGeometry(0.017, 10, 7);
      earGeo.scale(0.52, 1.12, 0.7);
      earGeo.translate(s * 0.097, 0.078, -0.002);
      earGeo.applyMatrix4(new THREE.Matrix4().makeRotationZ(s * 0.12));
      this.paintFaceGeometry(earGeo, 'ear');
      addMesh(this.head, earGeo, m.faceSkin);
      const helixPts = [
        new THREE.Vector3(s * 0.095, 0.06, 0.006),
        new THREE.Vector3(s * 0.101, 0.071, 0.004),
        new THREE.Vector3(s * 0.102, 0.088, -0.001),
        new THREE.Vector3(s * 0.099, 0.102, -0.006),
      ];
      const helixGeo = taperedTubeGeometry(helixPts, 0.0032, 0.0016, 12, 4, false, 1, 1);
      this.paintFaceGeometry(helixGeo, 'ear');
      addMesh(this.head, helixGeo, m.faceSkin);
      const tipGeo = new THREE.ConeGeometry(0.0058, 0.024, 5);
      tipGeo.translate(s * 0.1005, 0.11, -0.007);
      tipGeo.applyMatrix4(new THREE.Matrix4().makeRotationZ(-s * 0.26));
      this.paintFaceGeometry(tipGeo, 'ear');
      addMesh(this.head, tipGeo, m.faceSkin);
    }

    // Narrow almond eyes, same amber iris and catchlights.
    const eyeZ = 0.1025;
    for (const s of [1, -1] as const) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(s * 0.0355, 0.082, eyeZ);
      eyeGroup.rotation.set(0, s * 0.15, s * 0.038);
      this.head.add(eyeGroup);
      this.eyeGroups.push(eyeGroup);
      const liner = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9), m.pupil);
      liner.scale.set(0.0225, 0.0098, 0.0032);
      eyeGroup.add(liner);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9), m.sclera);
      sclera.scale.set(0.0182, 0.0076, 0.0034);
      sclera.position.z = 0.0024;
      eyeGroup.add(sclera);
      const limbal = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m.brow);
      limbal.scale.set(0.0072, 0.0075, 0.0022);
      limbal.position.set(0, 0, 0.0054);
      eyeGroup.add(limbal);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m.iris);
      iris.scale.set(0.0061, 0.0068, 0.0023);
      iris.position.set(0, 0, 0.0062);
      eyeGroup.add(iris);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), m.pupil);
      pupil.scale.set(0.0024, 0.004, 0.0014);
      pupil.position.set(0, 0, 0.0074);
      eyeGroup.add(pupil);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0017, 6, 5), m.eyeGlint);
      glint.position.set(-0.0019, 0.0025, 0.0086);
      eyeGroup.add(glint);
      const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.00065, 5, 4), m.eyeGlint);
      glint2.position.set(0.002, -0.0017, 0.0081);
      eyeGroup.add(glint2);

      const lidGeo = new THREE.SphereGeometry(1, 16, 8);
      lidGeo.scale(0.0232, 0.0074, 0.0052);
      lidGeo.translate(0, 0.0086, 0.0036);
      this.paintFaceGeometry(lidGeo, 'lid');
      addMesh(eyeGroup, lidGeo, m.faceSkin, false);
      const lowerLidGeo = new THREE.SphereGeometry(1, 12, 6);
      lowerLidGeo.scale(0.019, 0.0038, 0.004);
      lowerLidGeo.translate(0, -0.0088, 0.0034);
      this.paintFaceGeometry(lowerLidGeo, 'lid');
      addMesh(eyeGroup, lowerLidGeo, m.faceSkin, false);
      const lashPts = [
        new THREE.Vector3(-s * 0.0195, 0.0014, 0.0088),
        new THREE.Vector3(-s * 0.006, 0.0068, 0.0104),
        new THREE.Vector3(s * 0.011, 0.0064, 0.0098),
        new THREE.Vector3(s * 0.0215, 0.0044, 0.0082),
      ];
      addMesh(eyeGroup, taperedTubeGeometry(lashPts, 0.0013, 0.0005, 14, 4, false, 1, 0.8), m.pupil, false);
      const lowerLashPts = [
        new THREE.Vector3(s * 0.004, -0.0072, 0.0079),
        new THREE.Vector3(s * 0.014, -0.0068, 0.0072),
        new THREE.Vector3(s * 0.021, -0.0038, 0.006),
      ];
      addMesh(eyeGroup, tubeGeometry(lowerLashPts, 0.0004, 8, 3, false), m.brow, false);

      // Heavier, straighter brow.
      const brow = new THREE.Group();
      brow.position.set(s * 0.037, 0.106, 0.1025);
      brow.rotation.y = s * 0.13;
      this.head.add(brow);
      this.browGroups.push(brow);
      const browPts = [
        new THREE.Vector3(-s * 0.026, -0.0018, 0.0004),
        new THREE.Vector3(-s * 0.009, 0.003, 0.003),
        new THREE.Vector3(s * 0.011, 0.0028, 0.0022),
        new THREE.Vector3(s * 0.0275, -0.002, -0.0006),
      ];
      addMesh(brow, taperedTubeGeometry(browPts, 0.0042, 0.0014, 14, 4, false, 1, 0.8), m.brow, false);
      const browShadow = browPts.map((p) => new THREE.Vector3(p.x, p.y - 0.0024, p.z + 0.0004));
      addMesh(brow, taperedTubeGeometry(browShadow, 0.0049, 0.0016, 12, 4, false, 1, 0.7), m.skinShade, false);
      if (s === 1) {
        // Small brow scar.
        addMesh(
          brow,
          taperedTubeGeometry(
            [
              new THREE.Vector3(0.01, -0.0045, 0.0032),
              new THREE.Vector3(0.013, 0.0085, 0.0036),
            ],
            0.0008,
            0.0003,
            5,
            3,
            false,
            1,
            1,
          ),
          m.skinShade,
          false,
        );
      }
    }

    // Straight bridge, firm tip and alae.
    const bridgePts = [
      new THREE.Vector3(0, 0.1, 0.1005),
      new THREE.Vector3(0, 0.079, 0.1045),
      new THREE.Vector3(0, 0.058, 0.1095),
    ];
    const bridgeGeo = taperedTubeGeometry(bridgePts, 0.0052, 0.008, 12, 6, false, 0.9, 1);
    this.paintFaceGeometry(bridgeGeo, 'simple');
    addMesh(this.head, bridgeGeo, m.faceSkin);
    const noseGeo = new THREE.SphereGeometry(0.011, 10, 7);
    noseGeo.scale(1.08, 0.7, 0.98);
    noseGeo.translate(0, 0.049, 0.114);
    this.paintFaceGeometry(noseGeo, 'simple');
    addMesh(this.head, noseGeo, m.faceSkin);
    for (const s of [1, -1] as const) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.006, 7, 5), m.skinShade);
      wing.scale.set(1.15, 0.5, 0.68);
      wing.position.set(s * 0.009, 0.044, 0.106);
      this.head.add(wing);
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.0033, 6, 4), m.skinShade);
      nostril.scale.set(1.05, 0.38, 0.5);
      nostril.position.set(s * 0.0053, 0.042, 0.1085);
      this.head.add(nostril);
    }

    // Thin, restrained lips with a firm seam.
    const mouth = new THREE.Group();
    mouth.position.set(0, 0.0235, 0.0935);
    this.head.add(mouth);
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 8), m.lipLight);
    lowerLip.scale.set(1.7, 0.46, 0.52);
    lowerLip.position.set(0, -0.0038, 0.002);
    mouth.add(lowerLip);
    for (const s of [1, -1] as const) {
      const upperLobe = new THREE.Mesh(new THREE.SphereGeometry(0.0061, 10, 6), m.lip);
      upperLobe.scale.set(1.5, 0.36, 0.5);
      upperLobe.position.set(s * 0.0052, 0.0006, 0.0014);
      upperLobe.rotation.z = -s * 0.14;
      mouth.add(upperLobe);
      const cornerShade = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 6, 4), m.skinShade);
      cornerShade.scale.set(1.8, 0.4, 0.4);
      cornerShade.position.set(s * 0.017, 0.001, -0.0004);
      mouth.add(cornerShade);
    }
    const seamPts = [
      new THREE.Vector3(-0.0158, 0.002, 0.0028),
      new THREE.Vector3(-0.0055, -0.0007, 0.0048),
      new THREE.Vector3(0.0055, -0.0007, 0.0048),
      new THREE.Vector3(0.0158, 0.0022, 0.0028),
    ];
    const seam = addMesh(mouth, taperedTubeGeometry(seamPts, 0.00045, 0.0008, 12, 3, false, 1, 1), m.wineDeep, false);
    seam.castShadow = false;

    // A single gold ear cuff; no dangling feminine hoops.
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.0095, 0.0015, 3, 10, Math.PI * 1.25), m.goldBright);
    cuff.position.set(0.0985, 0.087, 0.002);
    cuff.rotation.x = Math.PI / 2;
    cuff.rotation.z = 0.3;
    this.head.add(cuff);
  }

  private buildMaleHairMass(): void {
    const cols = 20;
    const rows = 8;
    const rings = [
      { y: 0.185, rx: 0.104, rz: 0.097, cz: -0.012 },
      { y: 0.145, rx: 0.118, rz: 0.11, cz: -0.016 },
      { y: 0.09, rx: 0.126, rz: 0.118, cz: -0.02 },
      { y: 0.04, rx: 0.118, rz: 0.108, cz: -0.024 },
      { y: 0.005, rx: 0.1, rz: 0.09, cz: -0.024 },
      { y: -0.02, rx: 0.08, rz: 0.07, cz: -0.022 },
    ];
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const topColor = new THREE.Color(0xa45f35);
    const tipColor = new THREE.Color(0x5d2c16);
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const theta = lerp(Math.PI * 0.62, Math.PI * 1.38, u);
        const wobble = 1 + 0.018 * Math.sin(u * 15 + r * 1.4);
        positions.push(
          Math.sin(theta) * ring.rx * wobble,
          ring.y - 0.078 * Math.sin(Math.PI * u) + 0.005 * Math.sin(u * 9 + r * 0.8),
          ring.cz + Math.cos(theta) * ring.rz * wobble,
        );
        const t = r / (rings.length - 1);
        this.tmpColor.copy(topColor).lerp(tipColor, Math.pow(t, 0.85));
        const edge = 0.82 + 0.1 * Math.sin(u * Math.PI);
        const strand = 0.94 + 0.06 * Math.sin(u * 29 + r * 2.1);
        colors.push(this.tmpColor.r * edge * strand, this.tmpColor.g * edge * strand, this.tmpColor.b * edge * strand);
      }
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = (r + 1) * (cols + 1) + c;
        const cc = (r + 1) * (cols + 1) + c + 1;
        const d = r * (cols + 1) + c + 1;
        indices.push(a, b, cc, a, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.mats.hair);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.head.add(mesh);
  }

  private buildMaleHair(): void {
    const m = this.mats;
    this.buildMaleHairMass();

    // Short, swept-back cap; covers crown, sides and back.
    const capGeo = new THREE.SphereGeometry(
      0.128,
      26,
      16,
      THREE.MathUtils.degToRad(136),
      THREE.MathUtils.degToRad(268),
      0,
      Math.PI * 0.55,
    );
    const capPos = capGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < capPos.count; i++) {
      const x = capPos.getX(i);
      const y = capPos.getY(i);
      const z = capPos.getZ(i);
      const azimuth = Math.atan2(x, z);
      const groove = 1 + 0.016 * Math.sin(azimuth * 17 + y * 30) + 0.006 * Math.cos(y * 60);
      capPos.setXYZ(i, x * groove, y, z * groove);
    }
    capGeo.computeVertexNormals();
    const cap = new THREE.Mesh(capGeo, m.hair);
    cap.scale.set(1, 0.9, 0.96);
    cap.position.set(0, 0.108, -0.012);
    cap.castShadow = true;
    cap.receiveShadow = true;
    const capColors = new Float32Array(capPos.count * 3);
    const rootShade = new THREE.Color(0x5f2c17);
    const ivory = new THREE.Color(0xab6638);
    for (let i = 0; i < capPos.count; i++) {
      const x = capPos.getX(i);
      const y = capPos.getY(i);
      const z = capPos.getZ(i);
      const t = clamp((y + 0.02) / 0.15, 0, 1);
      this.tmpColor.copy(rootShade).lerp(ivory, t);
      const azimuth = Math.atan2(z, x);
      const band = 0.88 + 0.12 * Math.pow(0.5 + 0.5 * Math.sin(azimuth * 19 + y * 24), 1.5);
      capColors[i * 3] = this.tmpColor.r * band;
      capColors[i * 3 + 1] = this.tmpColor.g * band;
      capColors[i * 3 + 2] = this.tmpColor.b * band;
    }
    capGeo.setAttribute('color', new THREE.Float32BufferAttribute(capColors, 3));
    this.head.add(cap);

    // Short swept fringe and a soft widow's peak at the hairline.
    const fringe: Array<{ x: number; z: number; len: number; w: number; rz: number; pal: number }> = [
      { x: -0.055, z: 0.068, len: 0.07, w: 0.032, rz: -0.5, pal: 3 },
      { x: -0.024, z: 0.085, len: 0.055, w: 0.028, rz: 0.26, pal: 0 },
      { x: 0.008, z: 0.09, len: 0.06, w: 0.03, rz: 0.42, pal: 2 },
      { x: 0.04, z: 0.082, len: 0.075, w: 0.034, rz: 0.56, pal: 1 },
    ];
    for (let i = 0; i < fringe.length; i++) {
      const f = fringe[i];
      this.addHairChain({
        anchor: new THREE.Vector3(f.x, 0.193, f.z),
        lengths: [f.len * 0.55, f.len * 0.45],
        width: f.w,
        tipScale: 0.1,
        restX: -0.14,
        restZ: f.rz,
        bendX: [0, -0.04],
        bendZ: [0, f.rz * 0.55],
        curveX: f.rz * 0.05,
        twist: 0.2,
        palette: f.pal,
        phase: 1.4 + i * 0.7,
        flutter: 0.01,
        stiffness: 8.8,
        response: 0.6,
        ridge: 0.001,
        curveZ: 0.008,
        columns: 3,
        rows: 2,
      });
    }
    // Top layer: broad swept-back locks that give the short cut a layered
    // silhouette rather than a smooth cap.
    const topLocks = [
      { x: -0.052, z: 0.02, w: 0.078, rz: -0.16, pal: 1 },
      { x: -0.004, z: 0.018, w: 0.082, rz: 0.02, pal: 2 },
      { x: 0.05, z: 0.008, w: 0.074, rz: 0.19, pal: 0 },
    ];
    for (let i = 0; i < topLocks.length; i++) {
      const c = topLocks[i];
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.214, c.z),
        lengths: [0.125, 0.11, 0.085],
        width: c.w,
        tipScale: 0.14,
        restX: 0.52,
        restZ: c.rz,
        bendX: [0, -0.28, -0.42],
        bendZ: [0, c.rz * 0.4, c.rz * 0.7],
        curveX: c.rz * 0.08,
        twist: 0.16,
        palette: c.pal,
        phase: 0.8 + i * 1.1,
        flutter: 0.008,
        stiffness: 8.4,
        response: 0.5,
        ridge: -0.003,
        curveZ: -0.012,
        columns: 4,
        rows: 3,
      });
    }
    // A single side-swept forelock breaks the hairline.
    this.addHairChain({
      anchor: new THREE.Vector3(-0.03, 0.198, 0.082),
      lengths: [0.07, 0.06],
      width: 0.046,
      tipScale: 0.1,
      restX: -0.24,
      restZ: 0.58,
      bendX: [0, -0.03],
      bendZ: [0, 0.2],
      curveX: 0.03,
      twist: 0.24,
      palette: 2,
      phase: 2.6,
      flutter: 0.01,
      stiffness: 8.6,
      response: 0.6,
      ridge: 0.001,
      curveZ: 0.008,
      columns: 3,
      rows: 2,
    });

    // Swept-back crown locks: short, overlapping and directional.
    const crown: Array<{ x: number; z: number; len: number; w: number; rx: number; rz: number; pal: number }> = [
      { x: -0.07, z: 0.02, len: 0.16, w: 0.07, rx: 0.72, rz: -0.22, pal: 1 },
      { x: -0.03, z: 0.035, len: 0.18, w: 0.075, rx: 0.62, rz: -0.06, pal: 0 },
      { x: 0.015, z: 0.035, len: 0.18, w: 0.075, rx: 0.58, rz: 0.08, pal: 2 },
      { x: 0.058, z: 0.02, len: 0.16, w: 0.07, rx: 0.66, rz: 0.2, pal: 1 },
      { x: -0.048, z: -0.03, len: 0.14, w: 0.065, rx: 0.9, rz: -0.12, pal: 2 },
      { x: 0.006, z: -0.04, len: 0.15, w: 0.072, rx: 0.88, rz: 0.02, pal: 1 },
      { x: 0.055, z: -0.03, len: 0.14, w: 0.065, rx: 0.86, rz: 0.14, pal: 3 },
    ];
    for (let i = 0; i < crown.length; i++) {
      const c = crown[i];
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.205, c.z),
        lengths: [c.len * 0.5, c.len * 0.3, c.len * 0.2],
        width: c.w,
        tipScale: 0.16,
        restX: c.rx,
        restZ: c.rz,
        bendX: [0, -0.26, -0.38],
        bendZ: [0, c.rz * 0.45, c.rz * 0.7],
        curveX: c.rz * 0.06,
        twist: 0.14,
        palette: c.pal,
        phase: 0.6 + i * 0.9,
        flutter: 0.007,
        stiffness: 8.6,
        response: 0.45,
        ridge: -0.003,
        curveZ: -0.012,
        columns: 4,
        rows: 3,
      });
    }
    // Short side locks in front of the ears.
    for (const s of [1, -1] as const) {
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.09, 0.17, 0.018),
        lengths: [0.052, 0.042, 0.03],
        width: 0.034,
        tipScale: 0.08,
        restX: 0.24,
        restZ: s * 0.08,
        bendX: [0, -0.12, -0.18],
        bendZ: [0, s * 0.02, s * 0.03],
        curveX: s * 0.008,
        twist: 0.2,
        palette: s === 1 ? 1 : 2,
        phase: 2.8 + s * 0.4,
        flutter: 0.012,
        stiffness: 7.6,
        response: 0.7,
        ridge: 0.001,
        curveZ: 0.005,
        columns: 3,
        rows: 3,
      });
      // Loose temple strand.
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.082, 0.165, 0.058),
        lengths: [0.042, 0.032, 0.024],
        width: 0.011,
        tipScale: 0.06,
        restX: 0.05,
        restZ: s * 0.16,
        bendX: [0, -0.02, 0],
        bendZ: [0, s * 0.03, s * 0.03],
        curveX: s * 0.012,
        twist: 0.3,
        palette: 3,
        phase: 4.1 + s,
        flutter: 0.03,
        stiffness: 6.4,
        response: 1.1,
        ridge: 0.001,
        curveZ: 0.008,
        columns: 2,
        rows: 3,
      });
      // Side/occiput coverage keeps the short cut from exposing the skull.
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.085, 0.155, -0.028),
        lengths: [0.07, 0.055, 0.04],
        width: 0.05,
        tipScale: 0.12,
        restX: 0.24,
        restZ: s * 0.08,
        bendX: [0, -0.1, -0.14],
        bendZ: [0, s * 0.03, s * 0.04],
        curveX: s * 0.012,
        twist: 0.18,
        palette: s === 1 ? 1 : 2,
        phase: 3.6 + s * 0.3,
        flutter: 0.012,
        stiffness: 7.4,
        response: 0.7,
        ridge: 0.001,
        curveZ: 0.004,
        columns: 3,
        rows: 3,
      });
    }
    // Short nape hair and the small tied tail.
    for (const c of [
      { x: -0.05, rz: -0.18, pal: 1 },
      { x: 0.0, rz: 0.0, pal: 2 },
      { x: 0.05, rz: 0.18, pal: 0 },
    ]) {
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.14, -0.115),
        lengths: [0.07, 0.05],
        width: 0.055,
        tipScale: 0.12,
        restX: 0.18,
        restZ: c.rz,
        bendX: [0, -0.12],
        bendZ: [0, c.rz * 0.4],
        palette: c.pal,
        phase: 3.3 + c.x * 9,
        flutter: 0.012,
        stiffness: 7.2,
        response: 0.8,
        ridge: -0.003,
        curveZ: -0.006,
        columns: 3,
        rows: 3,
      });
    }
    this.buildMaleTail();
    this.finalizeHairMesh();
  }

  private buildMaleTail(): void {
    const m = this.mats;
    const group = new THREE.Group();
    group.position.set(0, 0.15, -0.14);
    this.head.add(group);
    this.braidGroup = group;
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.012, -0.055, -0.018),
      new THREE.Vector3(0.02, -0.115, -0.03),
      new THREE.Vector3(0.01, -0.165, -0.035),
    ]);
    const colors = [new THREE.Color(0xc0753f), new THREE.Color(0xa85d30), new THREE.Color(0x7f4222)];
    for (let strand = 0; strand < 3; strand++) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const p = path.getPoint(t);
        const a = t * Math.PI * 4.6 + (strand / 3) * TAU;
        const r = 0.008 * (1 - 0.45 * t);
        pts.push(new THREE.Vector3(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r));
      }
      const geo = taperedTubeGeometry(pts, 0.0065, 0.0032, 20, 4, false, 1, 1);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const t = clamp(-pos.getY(i) / 0.17, 0, 1);
        this.tmpColor.copy(colors[0]).lerp(colors[2], t * 0.8);
        const edge = 1 - Math.abs(pos.getX(i)) * 6;
        col[i * 3] = this.tmpColor.r * (0.9 + edge * 0.1);
        col[i * 3 + 1] = this.tmpColor.g * (0.9 + edge * 0.1);
        col[i * 3 + 2] = this.tmpColor.b * (0.9 + edge * 0.1);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(geo, m.hair);
      mesh.castShadow = false;
      group.add(mesh);
    }
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0032, 3, 12), m.gold);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.045;
    group.add(cuff);
  }

  private bulkMaleGear(rig: OutfitRig, shield: boolean): void {
    if (this.buildHero !== 'elian') return;
    rig.chest.scale.set(1.055, 1.02, 1.055);
    rig.hips.scale.set(1.04, 1, 1.04);
    rig.upperArmL.scale.set(1.05, 1.02, 1.05);
    rig.upperArmR.scale.set(1.05, 1.02, 1.05);
    rig.elbowL.scale.set(1.04, 1, 1.04);
    rig.elbowR.scale.set(1.04, 1, 1.04);
    rig.thighL.scale.set(1.04, 1, 1.04);
    rig.thighR.scale.set(1.04, 1, 1.04);
    rig.kneeL.scale.set(1.04, 1, 1.04);
    rig.kneeR.scale.set(1.04, 1, 1.04);
    rig.ankleL.scale.setScalar(1.03);
    rig.ankleR.scale.setScalar(1.03);
    rig.head.scale.set(1.055, 1.04, 1.055);
    rig.cape.scale.set(1.05, 1.02, 1.03);
    rig.weapon.scale.setScalar(1.03);
    if (shield) rig.shield.scale.setScalar(1.05);
  }

  private buildMaleMageGear(): void {
    const m = this.mats;
    const rig = this.rigs.mage;

    // Long oxblood coat; flat chest and a fitted waist.
    addMesh(
      rig.torso,
      this.revolveRings(
        [
          { y: -0.09, rx: 0.13, rz: 0.098 },
          { y: -0.02, rx: 0.125, rz: 0.095 },
          { y: 0.06, rx: 0.134, rz: 0.1 },
          { y: 0.14, rx: 0.148, rz: 0.108 },
          { y: 0.2, rx: 0.156, rz: 0.113 },
        ],
        26,
      ),
      m.wine,
    );
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: -0.12, rx: 0.15, rz: 0.108 },
          { y: -0.05, rx: 0.159, rz: 0.114 },
          { y: 0.02, rx: 0.165, rz: 0.118 },
          { y: 0.09, rx: 0.157, rz: 0.113 },
          { y: 0.14, rx: 0.13, rz: 0.096 },
          { y: 0.165, rx: 0.09, rz: 0.075 },
        ],
        26,
      ),
      m.wine,
    );
    // High collar and gold piping.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: 0.145, rx: 0.086, rz: 0.074 },
          { y: 0.19, rx: 0.098, rz: 0.082 },
          { y: 0.235, rx: 0.108, rz: 0.092 },
        ],
        20,
      ),
      m.wineDeep,
    );
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: 0.233, rx: 0.108, rz: 0.092 },
          { y: 0.241, rx: 0.11, rz: 0.094 },
        ],
        20,
      ),
      m.gold,
      false,
    );
    for (const s of [1, -1] as const) {
      addMesh(
        rig.chest,
        tubeGeometry(
          [
            new THREE.Vector3(s * 0.022, 0.16, 0.082),
            new THREE.Vector3(s * 0.06, 0.08, 0.113),
            new THREE.Vector3(s * 0.085, -0.02, 0.114),
            new THREE.Vector3(s * 0.1, -0.11, 0.102),
          ],
          0.0035,
          18,
          4,
          false,
        ),
        m.gold,
        false,
      );
      addMesh(
        rig.chest,
        tubeGeometry(
          [
            new THREE.Vector3(s * 0.09, 0.228, 0.082),
            new THREE.Vector3(s * 0.05, 0.208, 0.098),
            new THREE.Vector3(0, 0.19, 0.104),
          ],
          0.003,
          12,
          4,
          false,
        ),
        m.gold,
        false,
      );
    }
    // Centre closure and small sun buttons.
    addMesh(
      rig.chest,
      tubeGeometry(
        [
          new THREE.Vector3(0, 0.14, 0.104),
          new THREE.Vector3(0, 0.04, 0.122),
          new THREE.Vector3(0, -0.1, 0.11),
        ],
        0.0023,
        16,
        4,
        false,
      ),
      m.gold,
      false,
    );
    for (const y of [0.08, 0.0, -0.07]) {
      const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), m.goldBright);
      stud.scale.set(0.8, 1.3, 0.45);
      stud.position.set(0, y, 0.122 - y * 0.05);
      rig.chest.add(stud);
    }
    // Belt and sun clasp.
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.02, rx: 0.126, rz: 0.097 },
          { y: 0.04, rx: 0.134, rz: 0.103 },
          { y: 0.07, rx: 0.128, rz: 0.099 },
        ],
        22,
      ),
      m.leather,
    );
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.064, rx: 0.13, rz: 0.1 },
          { y: 0.072, rx: 0.131, rz: 0.101 },
        ],
        22,
      ),
      m.gold,
      false,
    );
    this.buildBeltMedallion(0, 0.05, 0.108, 0, 0.032);

    // Less-flared long tunic panels, with animated tips.
    const panels: Array<{ angle: number; len: number; w: number; material: THREE.Material; phase: number }> = [
      { angle: 0.32, len: 0.7, w: 0.15, material: m.wine, phase: 0.4 },
      { angle: -0.36, len: 0.66, w: 0.145, material: m.wineDeep, phase: 2.2 },
      { angle: 1.05, len: 0.73, w: 0.145, material: m.wineDeep, phase: 4.1 },
      { angle: -1.12, len: 0.7, w: 0.14, material: m.skirtDark, phase: 1.5 },
      { angle: 1.65, len: 0.77, w: 0.145, material: m.skirtLight, phase: 3.3 },
      { angle: -1.7, len: 0.74, w: 0.14, material: m.wineDeep, phase: 5.0 },
      { angle: Math.PI, len: 0.8, w: 0.15, material: m.skirtLight, phase: 2.7 },
    ];
    for (const p of panels) {
      const root = new THREE.Group();
      root.position.set(Math.sin(p.angle) * 0.112, 0.035, Math.cos(p.angle) * 0.108);
      root.rotation.y = p.angle;
      rig.hips.add(root);
      const upperLen = p.len * 0.58;
      const lowerLen = p.len - upperLen;
      addMesh(
        root,
        ribbonGeometry({
          length: upperLen,
          widthTop: p.w * 0.72,
          widthBottom: p.w,
          rows: 3,
          columns: 3,
          ridge: 0.006,
          curveZ: 0.02,
          bulge: 0.03,
        }),
        p.material,
      );
      const tip = new THREE.Group();
      tip.position.y = -upperLen;
      root.add(tip);
      addMesh(
        tip,
        ribbonGeometry({
          length: lowerLen,
          widthTop: p.w,
          widthBottom: p.w * 1.35,
          rows: 4,
          columns: 3,
          ridge: 0.01,
          curveZ: 0.04,
        }),
        p.material,
      );
      const hem = addMesh(
        tip,
        ribbonGeometry({
          length: 0.014,
          widthTop: p.w * 1.33,
          widthBottom: p.w * 1.33,
          rows: 1,
          columns: 3,
          ridge: 0.002,
        }),
        m.goldCloth,
        false,
      );
      hem.position.set(0, -lowerLen + 0.004, 0.042);
      this.skirtPanels.push({
        root,
        tip,
        phase: p.phase,
        response: 0.58 + (p.len - 0.4) * 0.9,
        curRootX: 0,
        curRootZ: 0,
        curTipX: 0,
        curTipZ: 0,
      });
    }
    // Short asymmetric half-cape and shoulder clasp.
    this.addDrape(
      rig.cape,
      {
        cols: 16,
        rows: 12,
        variant: 'mage',
        topLeft: [-0.17, 0.055, -0.03],
        topRight: [0.17, 0.095, -0.03],
        bottomLeft: [-0.24, -0.62, -0.14],
        bottomRight: [0.33, -0.92, -0.15],
        bulge: 0.055,
        foldAmp: 0.032,
        foldFreq: 7.8,
        hemWave: 0.016,
        hasColors: true,
      },
      m.cape,
    );
    this.addDrape(
      rig.cape,
      {
        cols: 16,
        rows: 12,
        variant: 'mage',
        topLeft: [-0.17, 0.055, -0.03],
        topRight: [0.17, 0.095, -0.03],
        bottomLeft: [-0.24, -0.62, -0.14],
        bottomRight: [0.33, -0.92, -0.15],
        borderOnly: true,
        expand: 0.018,
      },
      m.goldCloth,
    );
    const clasp = new THREE.Group();
    clasp.position.set(0.145, 0.135, 0.06);
    clasp.rotation.y = 0.4;
    rig.chest.add(clasp);
    const claspDisc = new THREE.Mesh(new THREE.CircleGeometry(0.027, 18), m.gold);
    clasp.add(claspDisc);
    const claspRim = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.0035, 4, 18), m.goldBright);
    clasp.add(claspRim);
    const claspGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), m.aether);
    claspGem.scale.set(0.8, 1.3, 0.5);
    claspGem.position.z = 0.01;
    clasp.add(claspGem);

    // Long fitted sleeves, bracers and hands.
    for (const s of [1, -1] as const) {
      const upper = s === 1 ? rig.upperArmL : rig.upperArmR;
      const elbow = s === 1 ? rig.elbowL : rig.elbowR;
      addMesh(upper, limbGeometry(UPPER_ARM, 0.052, 0.041, 10, 3, 0.003), m.wine);
      const sleeveSeam = [
        new THREE.Vector3(0.045, -0.025, 0.006),
        new THREE.Vector3(0.047, -0.12, 0.004),
        new THREE.Vector3(0.041, -0.25, 0.002),
      ];
      addMesh(upper, tubeGeometry(sleeveSeam, 0.0022, 10, 4, false), m.gold, false);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0038, 4, 16), m.gold);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.245;
      upper.add(cuff);
      addMesh(elbow, limbGeometry(FOREARM, 0.038, 0.028, 10, 3, 0.002), m.wineDeep);
    }
    this.buildBracer(rig.elbowL, m.leatherLight, m.gold);
    this.buildBracer(rig.elbowR, m.leather, m.gold);
    this.buildHand(rig.wristL, 1, m.skin, false, true);
    this.buildHand(rig.wristR, -1, m.glove, true, false);

    // Layered shoulder mantle on the cape side.
    const mantle = new THREE.Group();
    mantle.position.set(0.155, 0.09, 0);
    rig.chest.add(mantle);
    for (const layer of [
      { len: 0.24, wt: 0.055, wb: 0.15, rot: [0.05, 1.32, 0.42], pos: [0.06, -0.01, 0.0], mat: m.wineDeep },
      { len: 0.2, wt: 0.05, wb: 0.13, rot: [-0.32, 0.1, 0.4], pos: [0.02, -0.005, 0.035], mat: m.wine },
    ] as const) {
      const panel = new THREE.Group();
      panel.position.set(layer.pos[0], layer.pos[1], layer.pos[2]);
      panel.rotation.set(layer.rot[0], layer.rot[1], layer.rot[2]);
      mantle.add(panel);
      addMesh(
        panel,
        ribbonGeometry({
          length: layer.len,
          widthTop: layer.wt,
          widthBottom: layer.wb,
          rows: 3,
          columns: 3,
          ridge: 0.007,
          curveZ: 0.03,
          bulge: 0.04,
        }),
        layer.mat,
      );
      const hem = addMesh(
        panel,
        ribbonGeometry({
          length: 0.014,
          widthTop: layer.wb,
          widthBottom: layer.wb,
          rows: 1,
          columns: 3,
          ridge: 0.002,
        }),
        m.goldCloth,
        false,
      );
      hem.position.set(0, -layer.len + 0.003, 0.03);
    }

    // Boot trim and circlet.
    for (const s of [1, -1] as const) {
      const knee = s === 1 ? rig.kneeL : rig.kneeR;
      const ankle = s === 1 ? rig.ankleL : rig.ankleR;
      addMesh(
        knee,
        this.revolveRings(
          [
            { y: 0.018, rx: 0.098, rz: 0.09 },
            { y: 0.03, rx: 0.099, rz: 0.091 },
          ],
          16,
        ),
        m.gold,
        false,
      );
      const toeCap = addMesh(ankle, new THREE.SphereGeometry(0.052, 9, 6), m.gold, false);
      toeCap.scale.set(0.82, 0.4, 1.28);
      toeCap.position.set(0, -0.068, 0.158);
    }
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.121, 0.0034, 4, 30), m.goldBright);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.163;
    band.scale.z = 0.93;
    rig.head.add(band);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), m.aether);
    gem.scale.set(0.75, 1.5, 0.5);
    gem.position.set(0, 0.172, 0.108);
    rig.head.add(gem);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.0045, 0.03, 3), m.goldBright);
    crest.position.set(0, 0.19, 0.102);
    crest.rotation.x = 0.22;
    rig.head.add(crest);
  }


  /**
   * Bake gentle painterly skin modelling into vertex colours: warm cheeks,
   * a soft eye-socket shade, a lit brow/forehead plane and a cooler jaw
   * and nape. Kept low-contrast so it reads as skin rather than make-up.
   */
  private paintFaceGeometry(
    geo: THREE.BufferGeometry,
    kind: 'head' | 'neck' | 'ear' | 'lid' | 'simple',
  ): void {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const base = new THREE.Color(0xf1c9b0);
    const blush = new THREE.Color(0xe6a08b);
    const shade = new THREE.Color(0xd6a18a);
    const cool = new THREE.Color(0xe2b198);
    const light = new THREE.Color(0xf9ddc6);
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      col.copy(base);
      if (kind === 'head') {
        const front = smoothstep(-0.006, 0.032, z);
        const back = 1 - smoothstep(-0.02, 0.03, z);
        col.lerp(cool, back * 0.11);
        // Cheek warmth sits low and wide, not as two round doll spots.
        const chx = Math.abs(x) - 0.047;
        const chy = y - 0.045;
        const cheek = Math.exp(-(chx * chx) / 0.0008 - (chy * chy) / 0.00085) * (this.maleFace ? 0.09 : 0.19) * front;
        col.lerp(blush, cheek);
        // Soft sockets under the brow, warmed rather than grey.
        const ex = Math.abs(x) - 0.032;
        const ey = y - 0.088;
        const socket = Math.exp(-(ex * ex) / 0.00052 - (ey * ey) / 0.00028) * (this.maleFace ? 0.13 : 0.105);
        col.lerp(shade, socket);
        col.lerp(blush, Math.exp(-(ex * ex) / 0.0008 - (ey * ey) / 0.0004) * 0.035);
        // A small lift under the eye keeps the gaze open.
        col.lerp(light, Math.exp(-(ex * ex) / 0.00045 - ((y - 0.071) * (y - 0.071)) / 0.00018) * 0.035);
        // Forehead / central facial light and cheekbone plane.
        col.lerp(light, Math.exp(-(x * x) / 0.0026 - ((y - 0.142) * (y - 0.142)) / 0.0042) * 0.065 * front);
        col.lerp(light, Math.exp(-((Math.abs(x) - 0.058) * (Math.abs(x) - 0.058)) / 0.00055 - ((y - 0.075) * (y - 0.075)) / 0.0007) * 0.025 * front);
        const noseLight = Math.exp(-(x * x) / 0.00016 - ((y - 0.058) * (y - 0.058)) / 0.0011) * 0.055 * front;
        col.lerp(light, noseLight);
        // Jaw contour and a lit chin.
        const jawAmount = this.maleFace ? 0.22 : 0.13;
        const jaw = (1 - smoothstep(0.0, 0.04, y)) * smoothstep(0.022, 0.065, Math.abs(x)) * jawAmount;
        col.lerp(shade, jaw);
        if (this.maleFace) {
          // A faint clean-shaven shadow along the jaw and upper lip.
          const beard = smoothstep(0.005, 0.045, Math.abs(x)) * (1 - smoothstep(0.01, 0.065, y)) * 0.10 * front;
          col.lerp(shade, beard);
          col.lerp(cool, smoothstep(0.05, 0.085, Math.abs(x)) * (1 - smoothstep(0.03, 0.08, y)) * 0.05 * front);
        }
        col.lerp(light, Math.exp(-(x * x) / 0.00055 - ((y - 0.005) * (y - 0.005)) / 0.0003) * 0.06 * front);
        col.lerp(cool, smoothstep(0.07, 0.095, Math.abs(x)) * smoothstep(0.06, 0.14, y) * 0.07);
        const tip = Math.exp(-(x * x) / 0.00014 - ((y - 0.047) * (y - 0.047)) / 0.0003) * 0.065;
        col.lerp(blush, tip * front);
      } else if (kind === 'neck') {
        const front = smoothstep(-0.01, 0.028, z);
        const underJaw = smoothstep(0.015, 0.07, y) * (this.maleFace ? 0.16 : 0.11);
        col.lerp(shade, underJaw);
        col.lerp(light, smoothstep(0.0, 0.05, y) * front * 0.05);
        col.lerp(cool, (1 - front) * 0.07);
      } else if (kind === 'ear') {
        col.lerp(blush, 0.1);
        col.lerp(shade, 0.045);
      } else if (kind === 'lid') {
        col.lerp(shade, 0.14);
        col.lerp(blush, 0.045);
      } else {
        col.lerp(light, 0.03);
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  private buildHead(): void {
    const m = this.mats;
    const mage = this.rigs.mage;

    const headGeo = this.revolveRings(
      [
        { y: -0.020, rx: 0.03, rz: 0.048, cz: 0.008 },
        { y: -0.004, rx: 0.044, rz: 0.063, cz: 0.008 },
        { y: 0.014, rx: 0.058, rz: 0.078, cz: 0.006 },
        { y: 0.032, rx: 0.072, rz: 0.086, cz: 0.003 },
        { y: 0.052, rx: 0.083, rz: 0.093, cz: 0.002 },
        { y: 0.074, rx: 0.091, rz: 0.099, cz: 0.001 },
        { y: 0.097, rx: 0.095, rz: 0.101 },
        { y: 0.122, rx: 0.094, rz: 0.099 },
        { y: 0.15, rx: 0.088, rz: 0.093 },
        { y: 0.176, rx: 0.074, rz: 0.082 },
        { y: 0.197, rx: 0.05, rz: 0.058 },
        { y: 0.209, rx: 0.02, rz: 0.026 },
      ],
      32,
      false,
      true,
    );
    // Humanise the profile: a little chin projection, a soft brow ridge and
    // a jaw that tapers behind the cheekbone instead of reading as an oval.
    const headPos = headGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < headPos.count; i++) {
      const x = headPos.getX(i);
      const y = headPos.getY(i);
      let z = headPos.getZ(i);
      const chin = Math.exp(-(x * x) / 0.0007) * Math.exp(-((y - 0.003) * (y - 0.003)) / 0.00034);
      z += 0.0052 * chin;
      const browRidge = Math.exp(-(x * x) / 0.0038) * Math.exp(-((y - 0.105) * (y - 0.105)) / 0.00022);
      z += 0.0014 * browRidge;
      headPos.setZ(i, z);
    }
    headGeo.computeVertexNormals();
    this.paintFaceGeometry(headGeo, 'head');
    addMesh(this.head, headGeo, m.faceSkin);

    // Elegant pointed ears: shell, helix rim, concha and pointed tip.
    for (const s of [1, -1] as const) {
      const earGeo = new THREE.SphereGeometry(0.018, 10, 7);
      earGeo.scale(0.52, 1.18, 0.72);
      earGeo.translate(s * 0.0925, 0.075, -0.002);
      earGeo.applyMatrix4(new THREE.Matrix4().makeRotationZ(s * 0.12));
      this.paintFaceGeometry(earGeo, 'ear');
      addMesh(this.head, earGeo, m.faceSkin);
      const helixPts = [
        new THREE.Vector3(s * 0.0905, 0.056, 0.006),
        new THREE.Vector3(s * 0.0965, 0.066, 0.004),
        new THREE.Vector3(s * 0.0985, 0.084, -0.001),
        new THREE.Vector3(s * 0.0955, 0.099, -0.006),
      ];
      const helixGeo = taperedTubeGeometry(helixPts, 0.0034, 0.0018, 12, 4, false, 1, 1);
      this.paintFaceGeometry(helixGeo, 'ear');
      addMesh(this.head, helixGeo, m.faceSkin);
      const tipGeo = new THREE.ConeGeometry(0.0062, 0.026, 5);
      tipGeo.translate(s * 0.0965, 0.108, -0.007);
      tipGeo.applyMatrix4(new THREE.Matrix4().makeRotationZ(-s * 0.28));
      this.paintFaceGeometry(tipGeo, 'ear');
      addMesh(this.head, tipGeo, m.faceSkin);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.0078, 7, 5), m.skinShade);
      inner.scale.set(0.38, 0.95, 0.4);
      inner.position.set(s * 0.0945, 0.077, 0.006);
      this.head.add(inner);
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 4), m.skin);
      lobe.scale.set(0.6, 0.9, 0.7);
      lobe.position.set(s * 0.0925, 0.061, 0.004);
      this.head.add(lobe);
    }

    // Eyes — a calm, almond aperture with a soft hooded lid, amber iris and
    // two catchlights. Smaller sclera and a heavier lid avoid the doll stare.
    const eyeZ = 0.0998;
    for (const s of [1, -1] as const) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(s * 0.0345, 0.0795, eyeZ);
      eyeGroup.rotation.set(0, s * 0.16, s * 0.058);
      this.head.add(eyeGroup);
      this.eyeGroups.push(eyeGroup);

      const liner = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9), m.pupil);
      liner.scale.set(0.0218, 0.011, 0.0032);
      eyeGroup.add(liner);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9), m.sclera);
      sclera.scale.set(0.018, 0.0086, 0.0034);
      sclera.position.z = 0.0024;
      eyeGroup.add(sclera);
      const limbal = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m.brow);
      limbal.scale.set(0.0074, 0.0079, 0.0022);
      limbal.position.set(0, 0.0002, 0.0054);
      eyeGroup.add(limbal);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m.iris);
      iris.scale.set(0.0063, 0.0071, 0.0023);
      iris.position.set(0, 0.0002, 0.0062);
      eyeGroup.add(iris);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), m.pupil);
      pupil.scale.set(0.0025, 0.0042, 0.0014);
      pupil.position.set(0, 0.0002, 0.0074);
      eyeGroup.add(pupil);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0018, 6, 5), m.eyeGlint);
      glint.position.set(-0.0020, 0.0026, 0.0086);
      eyeGroup.add(glint);
      const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.0007, 5, 4), m.eyeGlint);
      glint2.position.set(0.0022, -0.0019, 0.0081);
      eyeGroup.add(glint2);

      // Upper lid shell, kept above the iris but angled to hood the top edge.
      const lidGeo = new THREE.SphereGeometry(1, 16, 8);
      lidGeo.scale(0.0226, 0.0082, 0.0052);
      lidGeo.translate(0, 0.0088, 0.0036);
      this.paintFaceGeometry(lidGeo, 'lid');
      addMesh(eyeGroup, lidGeo, m.faceSkin, false);
      // Lower lid carries a thin skin ledge under the aperture.
      const lowerLidGeo = new THREE.SphereGeometry(1, 12, 6);
      lowerLidGeo.scale(0.0188, 0.0042, 0.0042);
      lowerLidGeo.translate(0, -0.0092, 0.0034);
      this.paintFaceGeometry(lowerLidGeo, 'lid');
      addMesh(eyeGroup, lowerLidGeo, m.faceSkin, false);

      // Upper lash line, small wing and individual outer lashes.
      const lashPts = [
        new THREE.Vector3(-s * 0.019, 0.0018, 0.0088),
        new THREE.Vector3(-s * 0.006, 0.0076, 0.0106),
        new THREE.Vector3(s * 0.011, 0.0072, 0.0098),
        new THREE.Vector3(s * 0.021, 0.0052, 0.0082),
        new THREE.Vector3(s * 0.0255, 0.0068, 0.0068),
      ];
      addMesh(eyeGroup, taperedTubeGeometry(lashPts, 0.0015, 0.0006, 14, 4, false, 1, 0.8), m.pupil, false);
      for (let i = 0; i < 3; i++) {
        const a = 0.55 + i * 0.22;
        const lash = [
          new THREE.Vector3(s * (0.021 + i * 0.0015), 0.0062 + i * 0.0006, 0.0084 - i * 0.0007),
          new THREE.Vector3(s * (0.025 + i * 0.003), 0.0095 + i * 0.0022, 0.0072 - i * 0.0008),
        ];
        addMesh(eyeGroup, taperedTubeGeometry(lash, 0.0009, 0.0002, 5, 3, false, 1, 1), m.pupil, false);
        void a;
      }
      const lowerLashPts = [
        new THREE.Vector3(s * 0.004, -0.0076, 0.0079),
        new THREE.Vector3(s * 0.0135, -0.0074, 0.0072),
        new THREE.Vector3(s * 0.0205, -0.0044, 0.0060),
      ];
      addMesh(eyeGroup, tubeGeometry(lowerLashPts, 0.00045, 8, 3, false), m.brow, false);
      // Lid crease.
      addMesh(
        eyeGroup,
        taperedTubeGeometry(
          [
            new THREE.Vector3(-s * 0.016, 0.0142, 0.0068),
            new THREE.Vector3(0, 0.016, 0.0078),
            new THREE.Vector3(s * 0.019, 0.0135, 0.0062),
          ],
          0.0009,
          0.0003,
          9,
          3,
          false,
          1,
          1,
        ),
        m.skinShade,
        false,
      );

      // Eyebrow: low, tapered and quietly arched, with a soft under-shadow.
      const brow = new THREE.Group();
      brow.position.set(s * 0.0365, 0.1062, 0.0998);
      brow.rotation.y = s * 0.14;
      this.head.add(brow);
      this.browGroups.push(brow);
      const browPts = [
        new THREE.Vector3(-s * 0.0235, -0.001, 0.0004),
        new THREE.Vector3(-s * 0.009, 0.0036, 0.0028),
        new THREE.Vector3(s * 0.01, 0.0033, 0.0021),
        new THREE.Vector3(s * 0.026, -0.0008, -0.0006),
      ];
      addMesh(brow, taperedTubeGeometry(browPts, 0.0026, 0.0007, 14, 4, false, 1, 0.8), m.brow, false);
      const browShadow = browPts.map((p) => new THREE.Vector3(p.x, p.y - 0.0018, p.z + 0.0004));
      addMesh(brow, taperedTubeGeometry(browShadow, 0.0034, 0.001, 12, 4, false, 1, 0.7), m.skinShade, false);
    }

    // Nose — a tapered bridge, soft tip, alae and small nostril dents.
    const bridgePts = [
      new THREE.Vector3(0, 0.096, 0.098),
      new THREE.Vector3(0, 0.078, 0.1005),
      new THREE.Vector3(0, 0.058, 0.1045),
    ];
    const bridgeGeo = taperedTubeGeometry(bridgePts, 0.0042, 0.0066, 12, 6, false, 0.85, 1);
    this.paintFaceGeometry(bridgeGeo, 'simple');
    addMesh(this.head, bridgeGeo, m.faceSkin);
    const noseGeo = new THREE.SphereGeometry(0.0098, 10, 7);
    noseGeo.scale(1.02, 0.72, 0.92);
    noseGeo.translate(0, 0.048, 0.1055);
    this.paintFaceGeometry(noseGeo, 'simple');
    addMesh(this.head, noseGeo, m.faceSkin);
    for (const s of [1, -1] as const) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 7, 5), m.skinShade);
      wing.scale.set(1.2, 0.55, 0.72);
      wing.position.set(s * 0.0085, 0.0438, 0.1015);
      this.head.add(wing);
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.0033, 6, 4), m.skinShade);
      nostril.scale.set(1.1, 0.4, 0.5);
      nostril.position.set(s * 0.005, 0.0418, 0.1035);
      this.head.add(nostril);
    }

    // Mouth — fuller lower lip, cupid's bow, a soft seam and lifted corners.
    const mouth = new THREE.Group();
    mouth.position.set(0, 0.024, 0.0898);
    this.head.add(mouth);
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(0.0088, 14, 8), m.lipLight);
    lowerLip.scale.set(1.75, 0.62, 0.55);
    lowerLip.position.set(0, -0.0042, 0.0022);
    mouth.add(lowerLip);
    const lowerHighlight = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 8, 5), m.lipLight);
    lowerHighlight.scale.set(1.4, 0.35, 0.4);
    lowerHighlight.position.set(0, -0.0048, 0.0052);
    mouth.add(lowerHighlight);
    for (const s of [1, -1] as const) {
      const upperLobe = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 6), m.lip);
      upperLobe.scale.set(1.5, 0.48, 0.55);
      upperLobe.position.set(s * 0.0052, 0.0008, 0.0016);
      upperLobe.rotation.z = -s * 0.18;
      mouth.add(upperLobe);
      const corner = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 6, 4), m.lip);
      corner.scale.set(1.5, 0.5, 0.45);
      corner.position.set(s * 0.0142, 0.0018, 0.0006);
      mouth.add(corner);
      const cornerShade = new THREE.Mesh(new THREE.SphereGeometry(0.0036, 6, 4), m.skinShade);
      cornerShade.scale.set(1.8, 0.42, 0.4);
      cornerShade.position.set(s * 0.0168, 0.0011, -0.0004);
      mouth.add(cornerShade);
    }
    const seamPts = [
      new THREE.Vector3(-0.0152, 0.0024, 0.0028),
      new THREE.Vector3(-0.0055, -0.0008, 0.0052),
      new THREE.Vector3(0.0055, -0.0008, 0.0052),
      new THREE.Vector3(0.0152, 0.0028, 0.0028),
    ];
    const seam = addMesh(mouth, taperedTubeGeometry(seamPts, 0.0005, 0.0009, 12, 3, false, 1, 1), m.wineDeep, false);
    seam.castShadow = false;
    // Philtrum: two soft grooves rather than a single blob.
    for (const s of [1, -1] as const) {
      addMesh(
        this.head,
        taperedTubeGeometry(
          [
            new THREE.Vector3(s * 0.0022, 0.039, 0.095),
            new THREE.Vector3(s * 0.0036, 0.032, 0.0925),
          ],
          0.0005,
          0.0002,
          5,
          3,
          false,
          1,
          1,
        ),
        m.skinShade,
        false,
      );
    }

    // Earrings and a tiny ear cuff.
    for (const s of [1, -1] as const) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0016, 3, 12), m.gold);
      hoop.position.set(s * 0.0965, 0.055, 0.008);
      hoop.rotation.y = Math.PI / 2;
      this.head.add(hoop);
      const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.0062, 0), m.aether);
      drop.scale.set(0.65, 1.5, 0.65);
      drop.position.set(s * 0.0975, 0.034, 0.010);
      this.head.add(drop);
      if (s === 1) {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0012, 3, 10, Math.PI * 1.3), m.goldBright);
        cuff.position.set(s * 0.094, 0.086, 0.002);
        cuff.rotation.x = Math.PI / 2;
        cuff.rotation.z = 0.3;
        this.head.add(cuff);
      }
    }

    // Circlet resting on the hairline.
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.113, 0.003, 4, 36), m.goldBright);
    circlet.rotation.x = Math.PI / 2;
    circlet.position.y = 0.16;
    circlet.scale.z = 0.93;
    mage.head.add(circlet);
    const circletGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.0115, 0), m.aether);
    circletGem.scale.set(0.75, 1.55, 0.5);
    circletGem.position.set(0, 0.17, 0.106);
    mage.head.add(circletGem);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.033, 3), m.goldBright);
    crest.position.set(0, 0.19, 0.10);
    crest.rotation.x = 0.22;
    mage.head.add(crest);
    for (const s of [1, -1] as const) {
      for (let i = 0; i < 2; i++) {
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.003, 0.017, 3), m.gold);
        const a = s * (0.5 + i * 0.3);
        pin.position.set(Math.sin(a) * 0.11, 0.168, Math.cos(a) * 0.103);
        pin.rotation.z = -a;
        mage.head.add(pin);
      }
    }
  }

  // =========================================================================
  // Hair: cap, braid, long layered chains, fringe, loose strands
  // =========================================================================

  private buildHair(): void {
    const m = this.mats;

    // A soft curtain of hair behind the individual locks gives the style body
    // and prevents gaps between ribbons from showing the scalp or background.
    this.buildHairMass();

    // Partial sphere cap, open at the face. A fine wobble breaks the dome.
    const capGeo = new THREE.SphereGeometry(
      0.122,
      26,
      14,
      THREE.MathUtils.degToRad(138),
      THREE.MathUtils.degToRad(264),
      0,
      Math.PI * 0.62,
    );
    const capPos = capGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < capPos.count; i++) {
      const x = capPos.getX(i);
      const y = capPos.getY(i);
      const z = capPos.getZ(i);
      const azimuth = Math.atan2(x, z);
      const groove = 1 + 0.012 * Math.sin(azimuth * 18 + y * 24) + 0.006 * Math.cos(y * 54);
      const wobble = 1 + 0.016 * Math.sin(x * 38 + y * 31) + 0.01 * Math.cos(z * 47 - y * 22);
      capPos.setXYZ(i, x * wobble * groove, y * wobble, z * wobble * groove);
    }
    capGeo.computeVertexNormals();
    const cap = new THREE.Mesh(capGeo, m.hair);
    cap.scale.set(0.995, 0.94, 0.955);
    cap.position.set(0, 0.104, -0.012);
    cap.castShadow = true;
    cap.receiveShadow = true;
    const capColors = new Float32Array(capPos.count * 3);
    const ivory = new THREE.Color(0xd3ae6b);
    const rootShade = new THREE.Color(0x9d7744);
    for (let i = 0; i < capPos.count; i++) {
      const x = capPos.getX(i);
      const y = capPos.getY(i);
      const z = capPos.getZ(i);
      const t = clamp(y / 0.125, 0, 1);
      this.tmpColor.copy(rootShade).lerp(ivory, t);
      const azimuth = Math.atan2(z, x);
      const band = 0.9 + 0.1 * Math.pow(0.5 + 0.5 * Math.sin(azimuth * 15 + y * 22), 1.4);
      const partShadow = 1 - 0.16 * Math.exp(-((x + 0.02) * (x + 0.02)) / 0.00022) * smoothstep(0.09, 0.18, y);
      capColors[i * 3] = this.tmpColor.r * band * partShadow;
      capColors[i * 3 + 1] = this.tmpColor.g * band * partShadow;
      capColors[i * 3 + 2] = this.tmpColor.b * band * partShadow;
    }
    capGeo.setAttribute('color', new THREE.Float32BufferAttribute(capColors, 3));
    this.head.add(cap);

    // Hair part and hairline rim — a soft side part.
    const partPts = [
      new THREE.Vector3(-0.022, 0.213, 0.058),
      new THREE.Vector3(-0.018, 0.209, 0.0),
      new THREE.Vector3(-0.006, 0.185, -0.06),
      new THREE.Vector3(0.0, 0.146, -0.106),
    ];
    const partGeo = tubeGeometry(partPts, 0.0018, 14, 4, false);
    const partPos = partGeo.getAttribute('position') as THREE.BufferAttribute;
    const partColors = new Float32Array(partPos.count * 3);
    const partC = new THREE.Color(0x8f6b3b);
    for (let i = 0; i < partPos.count; i++) {
      partColors[i * 3] = partC.r;
      partColors[i * 3 + 1] = partC.g;
      partColors[i * 3 + 2] = partC.b;
    }
    partGeo.setAttribute('color', new THREE.Float32BufferAttribute(partColors, 3));
    addMesh(this.head, partGeo, m.hair, false);

    // Back clasp with a moonstone, set proud of the hair.
    const claspGroup = new THREE.Group();
    claspGroup.position.set(0, 0.151, -0.139);
    this.head.add(claspGroup);
    const claspRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.0032, 4, 18, Math.PI * 1.55),
      m.gold,
    );
    claspRim.rotation.z = 0.4;
    claspGroup.add(claspRim);
    const claspGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.0115, 0), m.aether);
    claspGem.scale.set(0.7, 1.25, 0.55);
    claspGem.position.z = -0.005;
    claspGroup.add(claspGem);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.0021, 0.017, 3), m.gold);
      ray.position.set(Math.cos(a) * 0.029, Math.sin(a) * 0.029, 0);
      ray.rotation.z = a - Math.PI / 2;
      ray.rotation.y = Math.PI;
      claspGroup.add(ray);
    }

    // A braided crown arcs from the part around the back of the head.
    this.buildCrownBraid();

    // Crown-cover locks: these drape across the cap so it never reads as a dome.
    const crownCovers: Array<{ x: number; z: number; len: number; w: number; rz: number; pal: number }> = [
      { x: -0.08, z: -0.028, len: 0.21, w: 0.078, rz: -0.24, pal: 3 },
      { x: -0.032, z: -0.012, len: 0.25, w: 0.09, rz: -0.09, pal: 1 },
      { x: 0.03, z: -0.012, len: 0.25, w: 0.09, rz: 0.1, pal: 2 },
      { x: 0.078, z: -0.028, len: 0.21, w: 0.078, rz: 0.24, pal: 3 },
    ];
    for (let i = 0; i < crownCovers.length; i++) {
      const c = crownCovers[i];
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.19, c.z),
        lengths: [0.12, 0.12],
        width: c.w,
        tipScale: 0.29,
        restX: 0.24,
        restZ: c.rz,
        bendX: [0, 0.1],
        bendZ: [0, c.rz * 0.35],
        palette: c.pal,
        phase: 0.3 + i * 1.2,
        flutter: 0.009,
        stiffness: 8,
        response: 0.55,
        ridge: -0.005,
        curveZ: -0.014,
        columns: 4,
        rows: 3,
      });
    }
    // Two broad crown locks that lie across the top and break the dome.
    for (const s of [1, -1] as const) {
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.038, 0.212, 0.028),
        lengths: [0.1, 0.09, 0.07],
        width: 0.075,
        tipScale: 0.18,
        restX: 0.45,
        restZ: s * 0.13,
        bendX: [0, -0.08, -0.12],
        bendZ: [0, s * 0.06, s * 0.08],
        palette: s === 1 ? 2 : 1,
        phase: 1.1 + s * 0.4,
        flutter: 0.01,
        stiffness: 8,
        response: 0.5,
        ridge: -0.005,
        curveZ: -0.012,
        columns: 4,
        rows: 3,
      });
    }
    // A central crown sweep to break the part.
    this.addHairChain({
      anchor: new THREE.Vector3(-0.012, 0.207, 0.025),
      lengths: [0.13, 0.08],
      width: 0.06,
      tipScale: 0.18,
      restX: 0.5,
      restZ: -0.12,
      bendX: [0, -0.25],
      palette: 2,
      phase: 2.2,
      flutter: 0.01,
      stiffness: 8.5,
      response: 0.5,
      ridge: -0.004,
      curveZ: -0.01,
      columns: 3,
      rows: 3,
    });

    // Four swept crown locks cover the top of the cap and give a clear part.
    const crownSweeps = [
      { x: -0.072, z: 0.02, w: 0.078, rz: -0.16, pal: 1 },
      { x: -0.028, z: 0.03, w: 0.085, rz: -0.05, pal: 2 },
      { x: 0.024, z: 0.03, w: 0.085, rz: 0.06, pal: 1 },
      { x: 0.072, z: 0.02, w: 0.078, rz: 0.17, pal: 0 },
    ];
    for (let i = 0; i < crownSweeps.length; i++) {
      const c = crownSweeps[i];
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.207, c.z),
        lengths: [0.13, 0.12, 0.1],
        width: c.w * 1.04,
        tipScale: 0.22,
        restX: 0.62,
        restZ: c.rz,
        bendX: [0, -0.32, -0.44],
        bendZ: [0, c.rz * 0.5, c.rz * 0.8],
        palette: c.pal,
        phase: 0.5 + i * 1.1,
        flutter: 0.008,
        stiffness: 8,
        response: 0.5,
        ridge: -0.004,
        curveZ: -0.015,
        columns: 4,
        rows: 3,
      });
    }
    // Back-of-crown cover locks hide the cap and soften the bun's base.
    for (const c of [
      { x: -0.062, z: -0.05, rz: -0.22, pal: 1 },
      { x: 0.0, z: -0.064, rz: 0.02, pal: 2 },
      { x: 0.062, z: -0.05, rz: 0.22, pal: 0 },
    ]) {
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.202, c.z),
        lengths: [0.13, 0.12, 0.09],
        width: 0.09,
        tipScale: 0.2,
        restX: 0.48,
        restZ: c.rz,
        bendX: [0, -0.28, -0.38],
        bendZ: [0, c.rz * 0.5, c.rz * 0.8],
        palette: c.pal,
        phase: 2.2 + c.x * 8,
        flutter: 0.008,
        stiffness: 8.2,
        response: 0.5,
        ridge: -0.004,
        curveZ: -0.01,
        columns: 4,
        rows: 3,
      });
    }
    // Gathered half-up locks beneath the clasp.
    for (const g of [
      { x: -0.04, rz: -0.34, pal: 1 },
      { x: 0.0, rz: 0.06, pal: 2 },
      { x: 0.042, rz: 0.4, pal: 0 },
    ]) {
      this.addHairChain({
        anchor: new THREE.Vector3(g.x, 0.145, -0.128),
        lengths: [0.12, 0.1],
        width: 0.056,
        tipScale: 0.16,
        restX: 0.18,
        restZ: g.rz,
        bendX: [0, 0.1],
        bendZ: [0, g.rz * 0.4],
        palette: g.pal,
        phase: g.x * 7 + 1,
        flutter: 0.014,
        stiffness: 7.5,
        response: 0.8,
        ridge: -0.003,
        curveZ: -0.006,
        columns: 2,
        rows: 3,
      });
    }

    // Deep underlayer: width and warmth behind the main locks.
    const under: Array<{ x: number; fan: number; len: number; w: number; phase: number }> = [
      { x: -0.105, fan: -0.22, len: 0.55, w: 0.078, phase: 1.3 },
      { x: -0.07, fan: -0.13, len: 0.6, w: 0.082, phase: 2.1 },
      { x: -0.028, fan: -0.04, len: 0.65, w: 0.088, phase: 2.7 },
      { x: 0.028, fan: 0.04, len: 0.64, w: 0.088, phase: 3.4 },
      { x: 0.07, fan: 0.13, len: 0.59, w: 0.082, phase: 4.1 },
      { x: 0.105, fan: 0.22, len: 0.54, w: 0.078, phase: 4.7 },
    ];
    for (let i = 0; i < under.length; i++) {
      const c = under[i];
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.122, -0.11),
        lengths: [c.len * 0.35, c.len * 0.34, c.len * 0.31],
        width: c.w,
        tipScale: 0.13,
        restX: 0.12,
        restZ: c.fan,
        bendX: [0, 0.06, -0.025],
        bendZ: [0, c.fan * 0.7, c.fan * 0.45],
        curveX: c.fan * 0.1,
        twist: 0.14,
        palette: 3,
        phase: c.phase,
        flutter: 0.02,
        stiffness: 6.5,
        response: 1,
        ridge: -0.008,
        curveZ: -0.016,
        columns: 4,
        rows: 3,
      });
    }

    // Main long locks: many narrower overlapping falls rather than wide
    // planks, so the back reads as layered hair from gameplay distance.
    const mains: Array<{
      x: number;
      y: number;
      z: number;
      lengths: number[];
      w: number;
      pal: number;
      fan: number;
      phase: number;
      bendX: number[];
    }> = [
      { x: -0.112, y: 0.14, z: -0.083, lengths: [0.2, 0.19, 0.17], w: 0.06, pal: 1, fan: -0.22, phase: 0.4, bendX: [0, -0.02, 0.04] },
      { x: -0.096, y: 0.145, z: -0.09, lengths: [0.23, 0.22, 0.19], w: 0.062, pal: 0, fan: -0.18, phase: 0.8, bendX: [0, -0.01, 0.04] },
      { x: -0.078, y: 0.15, z: -0.098, lengths: [0.26, 0.24, 0.21], w: 0.066, pal: 2, fan: -0.14, phase: 1.2, bendX: [0, 0.01, 0.04] },
      { x: -0.058, y: 0.155, z: -0.105, lengths: [0.28, 0.27, 0.23], w: 0.068, pal: 1, fan: -0.1, phase: 1.6, bendX: [0, 0.02, 0.035] },
      { x: -0.036, y: 0.159, z: -0.11, lengths: [0.3, 0.28, 0.25], w: 0.07, pal: 0, fan: -0.06, phase: 2.0, bendX: [0, 0.03, 0.03] },
      { x: -0.014, y: 0.162, z: -0.114, lengths: [0.31, 0.29, 0.26], w: 0.07, pal: 2, fan: -0.02, phase: 2.4, bendX: [0, 0.035, 0.03] },
      { x: 0.009, y: 0.162, z: -0.114, lengths: [0.3, 0.28, 0.25], w: 0.07, pal: 0, fan: 0.02, phase: 2.8, bendX: [0, 0.03, 0.035] },
      { x: 0.031, y: 0.158, z: -0.11, lengths: [0.29, 0.27, 0.24], w: 0.068, pal: 2, fan: 0.06, phase: 3.2, bendX: [0, 0.025, 0.04] },
      { x: 0.053, y: 0.154, z: -0.104, lengths: [0.27, 0.26, 0.22], w: 0.066, pal: 1, fan: 0.1, phase: 3.6, bendX: [0, 0.02, 0.04] },
      { x: 0.074, y: 0.149, z: -0.096, lengths: [0.25, 0.24, 0.2], w: 0.062, pal: 2, fan: 0.14, phase: 4.0, bendX: [0, 0.01, 0.04] },
      { x: 0.094, y: 0.143, z: -0.089, lengths: [0.22, 0.21, 0.18], w: 0.06, pal: 0, fan: 0.18, phase: 4.4, bendX: [0, -0.01, 0.04] },
      { x: 0.112, y: 0.138, z: -0.08, lengths: [0.2, 0.19, 0.17], w: 0.058, pal: 1, fan: 0.22, phase: 4.8, bendX: [0, -0.02, 0.04] },
    ];
    for (let i = 0; i < mains.length; i++) {
      const b = mains[i];
      const chain = this.addHairChain({
        anchor: new THREE.Vector3(b.x, b.y, b.z),
        lengths: b.lengths,
        width: b.w,
        tipScale: 0.07,
        restX: 0.06,
        restZ: b.fan,
        bendX: b.bendX,
        bendZ: [0, b.fan * 0.45, b.fan * 0.8],
        curveX: b.fan * 0.12,
        twist: 0.16,
        palette: b.pal,
        phase: b.phase,
        flutter: 0.016,
        stiffness: 7.2,
        response: 1,
        ridge: -0.006,
        curveZ: -0.014,
        columns: 3,
        rows: 3,
      });
      if (i === 1 || i === 9) {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(b.w * 0.42, 0.0028, 3, 10), m.gold);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = -0.12;
        chain.joints[1].add(cuff);
      }
      if (i === 4) {
        const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.0062, 0), m.goldBright);
        bead.position.y = -b.lengths[2] + 0.006;
        chain.joints[2].add(bead);
      }
    }

    // Short over-layer locks that sit over the main fall and catch highlights.
    const over: Array<{ x: number; z: number; lengths: number[]; w: number; fan: number; pal: number; phase: number }> = [
      { x: -0.088, z: -0.123, lengths: [0.15, 0.14, 0.12], w: 0.062, fan: -0.18, pal: 2, phase: 0.7 },
      { x: -0.055, z: -0.128, lengths: [0.17, 0.16, 0.14], w: 0.064, fan: -0.1, pal: 0, phase: 1.3 },
      { x: -0.02, z: -0.132, lengths: [0.19, 0.18, 0.15], w: 0.066, fan: -0.03, pal: 2, phase: 2.0 },
      { x: 0.018, z: -0.132, lengths: [0.19, 0.17, 0.15], w: 0.066, fan: 0.03, pal: 0, phase: 2.7 },
      { x: 0.053, z: -0.128, lengths: [0.17, 0.16, 0.14], w: 0.064, fan: 0.1, pal: 1, phase: 3.4 },
      { x: 0.086, z: -0.122, lengths: [0.15, 0.14, 0.12], w: 0.062, fan: 0.18, pal: 2, phase: 4.2 },
    ];
    for (const o of over) {
      this.addHairChain({
        anchor: new THREE.Vector3(o.x, 0.158, o.z),
        lengths: o.lengths,
        width: o.w,
        tipScale: 0.1,
        restX: 0.14,
        restZ: o.fan,
        bendX: [0, 0.02, 0.03],
        bendZ: [0, o.fan * 0.4, o.fan * 0.6],
        curveX: o.fan * 0.14,
        twist: 0.2,
        palette: o.pal,
        phase: o.phase,
        flutter: 0.02,
        stiffness: 6.8,
        response: 1.05,
        ridge: -0.004,
        curveZ: -0.018,
        columns: 3,
        rows: 3,
      });
    }

    // Fine, luminous over-strands.
    const highlights: Array<{ x: number; z: number; lengths: number[]; w: number; fan: number; phase: number }> = [
      { x: -0.06, z: -0.126, lengths: [0.2, 0.19, 0.17], w: 0.016, fan: -0.12, phase: 1.1 },
      { x: -0.028, z: -0.13, lengths: [0.22, 0.21, 0.18], w: 0.015, fan: -0.05, phase: 1.5 },
      { x: 0.028, z: -0.13, lengths: [0.22, 0.21, 0.18], w: 0.015, fan: 0.06, phase: 3.1 },
      { x: 0.062, z: -0.126, lengths: [0.2, 0.19, 0.17], w: 0.016, fan: 0.13, phase: 3.6 },
    ];
    for (let i = 0; i < highlights.length; i++) {
      const h = highlights[i];
      this.addHairChain({
        anchor: new THREE.Vector3(h.x, 0.132, h.z),
        lengths: h.lengths,
        width: h.w,
        tipScale: 0.06,
        restX: 0.14,
        restZ: h.fan,
        bendX: [0, 0.02, 0.0],
        bendZ: [0, h.fan * 0.3, h.fan * 0.5],
        curveX: h.fan * 0.2,
        twist: 0.3,
        palette: 2,
        phase: h.phase,
        flutter: 0.026,
        stiffness: 6.5,
        response: 1.1,
        ridge: -0.002,
        curveZ: -0.017,
        columns: 2,
        rows: 3,
      });
    }

    // Two very fine loose strands.
    for (const cfg of [
      { x: -0.066, z: -0.122, lengths: [0.21, 0.2, 0.2], phase: 1.1, fan: -0.3 },
      { x: 0.066, z: -0.12, lengths: [0.22, 0.22, 0.21], phase: 4.4, fan: 0.3 },
    ]) {
      this.addHairChain({
        anchor: new THREE.Vector3(cfg.x, 0.108, cfg.z),
        lengths: cfg.lengths,
        width: 0.0095,
        tipScale: 0.16,
        restX: 0.12,
        restZ: cfg.fan,
        bendX: [0, 0.02, 0.0],
        bendZ: [0, cfg.fan * 0.3, cfg.fan * 0.5],
        palette: 3,
        phase: cfg.phase,
        flutter: 0.042,
        stiffness: 5.2,
        response: 1.4,
        ridge: -0.002,
        curveZ: -0.015,
        columns: 2,
        rows: 3,
      });
    }

    // Face-framing temple locks and long shoulder pieces.
    for (const s of [1, -1] as const) {
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.094, 0.15, 0.028),
        lengths: [0.14, 0.13, 0.11],
        width: 0.03,
        tipScale: 0.08,
        restX: -0.05,
        restZ: s * 0.12,
        bendX: [0, -0.015, 0.0],
        bendZ: [0, s * 0.035, s * 0.03],
        curveX: s * 0.018,
        twist: 0.22,
        palette: s === 1 ? 2 : 0,
        phase: 0.7 + s * 0.3,
        flutter: 0.015,
        stiffness: 7,
        response: 1.15,
        ridge: 0.002,
        curveZ: 0.012,
        columns: 3,
        rows: 3,
      });
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.088, 0.132, -0.038),
        lengths: [0.17, 0.16, 0.14],
        width: 0.04,
        tipScale: 0.1,
        restX: 0.08,
        restZ: s * 0.16,
        bendX: [0, 0.02, 0.0],
        bendZ: [0, s * 0.045, s * 0.05],
        curveX: s * 0.02,
        twist: 0.18,
        palette: s === 1 ? 1 : 3,
        phase: 1.9 + s * 0.4,
        flutter: 0.02,
        stiffness: 6.4,
        response: 1.1,
        ridge: -0.004,
        curveZ: -0.01,
        columns: 3,
        rows: 3,
      });
      // A soft lock that falls in front of the shoulder.
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.082, 0.108, 0.018),
        lengths: [0.17, 0.16, 0.14],
        width: 0.022,
        tipScale: 0.06,
        restX: -0.03,
        restZ: s * 0.03,
        bendX: [0, 0.02, 0.0],
        bendZ: [0, s * 0.02, s * 0.03],
        curveX: s * 0.014,
        twist: 0.3,
        palette: 2,
        phase: 3.1 + s * 0.5,
        flutter: 0.024,
        stiffness: 5.8,
        response: 1.25,
        ridge: 0.001,
        curveZ: 0.006,
        columns: 2,
        rows: 3,
      });
      // Baby hairs at the temple soften the hairline.
      for (let i = 0; i < 2; i++) {
        this.addHairChain({
          anchor: new THREE.Vector3(s * (0.07 + i * 0.012), 0.166 + i * 0.008, 0.054 - i * 0.012),
          lengths: [0.042, 0.03],
          width: 0.0075,
          tipScale: 0.05,
          restX: -0.18,
          restZ: s * (0.25 + i * 0.2),
          bendX: [0, -0.01],
          bendZ: [0, s * 0.02],
          twist: 0.4,
          palette: i === 0 ? 2 : 0,
          phase: 4.3 + i,
          flutter: 0.03,
          stiffness: 8,
          response: 1,
          ridge: 0.001,
          curveZ: 0.006,
          columns: 2,
          rows: 2,
        });
      }
    }

    // Fringe: broad, side-swept locks that lie on the forehead and clear the
    // eyes. Heavy forward rotations are avoided so the hair never floats.
    const fringe: Array<{
      x: number;
      y: number;
      z: number;
      segs: number[];
      w: number;
      rx: number;
      rz: number;
      cx: number;
      bendX: number[];
      bendZ: number[];
      pal: number;
      phase: number;
      cols: number;
    }> = [
      { x: -0.022, y: 0.196, z: 0.078, segs: [0.04, 0.036, 0.03], w: 0.054, rx: -0.34, rz: 0.52, cx: 0.03, bendX: [0, -0.02, 0.0], bendZ: [0, 0.16, 0.12], pal: 2, phase: 2.2, cols: 4 },
      { x: -0.003, y: 0.198, z: 0.08, segs: [0.045, 0.04, 0.032], w: 0.05, rx: -0.32, rz: 0.38, cx: 0.036, bendX: [0, -0.015, 0.0], bendZ: [0, 0.13, 0.1], pal: 1, phase: 1.3, cols: 3 },
      { x: 0.018, y: 0.196, z: 0.076, segs: [0.04, 0.034, 0.028], w: 0.043, rx: -0.3, rz: 0.56, cx: 0.03, bendX: [0, -0.01, 0.0], bendZ: [0, 0.12, 0.09], pal: 2, phase: 2.8, cols: 3 },
      { x: -0.047, y: 0.193, z: 0.07, segs: [0.038, 0.032, 0.026], w: 0.038, rx: -0.3, rz: -0.18, cx: -0.018, bendX: [0, -0.02, 0.0], bendZ: [0, -0.05, -0.04], pal: 3, phase: 1.6, cols: 3 },
      { x: -0.068, y: 0.188, z: 0.052, segs: [0.034, 0.03, 0.024], w: 0.033, rx: -0.24, rz: -0.32, cx: -0.012, bendX: [0, -0.01, 0.0], bendZ: [0, -0.06, -0.04], pal: 0, phase: 3.4, cols: 3 },
      { x: -0.034, y: 0.206, z: 0.062, segs: [0.05, 0.044, 0.034], w: 0.06, rx: -0.4, rz: 0.62, cx: 0.04, bendX: [0, -0.03, -0.005], bendZ: [0, 0.2, 0.14], pal: 2, phase: 0.5, cols: 4 },
      { x: -0.056, y: 0.202, z: 0.048, segs: [0.042, 0.036, 0.028], w: 0.046, rx: -0.34, rz: -0.08, cx: -0.01, bendX: [0, -0.02, 0.0], bendZ: [0, -0.08, -0.06], pal: 1, phase: 2.4, cols: 3 },
      { x: 0.048, y: 0.191, z: 0.058, segs: [0.036, 0.03, 0.024], w: 0.032, rx: -0.25, rz: 0.4, cx: 0.022, bendX: [0, -0.01, 0.0], bendZ: [0, 0.08, 0.06], pal: 3, phase: 4.0, cols: 3 },
    ];
    for (const f of fringe) {
      this.addHairChain({
        anchor: new THREE.Vector3(f.x, f.y, f.z),
        lengths: f.segs,
        width: f.w,
        tipScale: 0.14,
        restX: f.rx,
        restZ: f.rz,
        bendX: f.bendX,
        bendZ: f.bendZ,
        curveX: f.cx,
        twist: 0.24,
        palette: f.pal,
        phase: f.phase,
        flutter: 0.009,
        stiffness: 9,
        response: 0.7,
        ridge: 0.002,
        curveZ: 0.012,
        columns: f.cols,
        rows: 3,
      });
    }
    // A sheer top layer catches the light and breaks the cap silhouette.
    for (const c of [
      { x: -0.06, y: 0.214, z: 0.015, rz: -0.28, pal: 2 },
      { x: -0.012, y: 0.218, z: 0.012, rz: 0.12, pal: 1 },
      { x: 0.045, y: 0.214, z: 0.004, rz: 0.34, pal: 2 },
    ]) {
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, c.y, c.z),
        lengths: [0.13, 0.12, 0.1],
        width: 0.088,
        tipScale: 0.22,
        restX: 0.58,
        restZ: c.rz,
        bendX: [0, -0.3, -0.42],
        bendZ: [0, c.rz * 0.4, c.rz * 0.7],
        curveX: c.rz * 0.07,
        twist: 0.16,
        palette: c.pal,
        phase: 0.9 + c.x * 9,
        flutter: 0.008,
        stiffness: 8.4,
        response: 0.55,
        ridge: -0.003,
        curveZ: -0.012,
        columns: 4,
        rows: 3,
      });
    }

    // Side braid, built as three twisted strands with gold cuffs.
    this.buildBraid();
    // A coiled half-up knot gives the crown a rounded, styled silhouette.
    this.buildHairKnot();
    this.finalizeHairMesh();
  }

  private buildHairMass(): void {
    const cols = 22;
    const rows = 9;
    const rings = [
      { y: 0.182, rx: 0.1, rz: 0.094, cz: -0.012 },
      { y: 0.14, rx: 0.117, rz: 0.108, cz: -0.016 },
      { y: 0.08, rx: 0.128, rz: 0.12, cz: -0.02 },
      { y: 0.015, rx: 0.132, rz: 0.121, cz: -0.024 },
      { y: -0.055, rx: 0.134, rz: 0.116, cz: -0.03 },
      { y: -0.12, rx: 0.128, rz: 0.108, cz: -0.032 },
      { y: -0.18, rx: 0.116, rz: 0.096, cz: -0.03 },
    ];
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const topColor = new THREE.Color(0xc7a363);
    const tipColor = new THREE.Color(0x7f5a2f);
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const theta = lerp(Math.PI * 0.5, Math.PI * 1.5, u);
        const wobble = 1 + 0.02 * Math.sin(u * 16 + r * 1.3);
        positions.push(
          Math.sin(theta) * ring.rx * wobble,
          ring.y + 0.006 * Math.sin(u * 9 + r * 0.8),
          ring.cz + Math.cos(theta) * ring.rz * wobble,
        );
        const t = r / (rings.length - 1);
        this.tmpColor.copy(topColor).lerp(tipColor, Math.pow(t, 0.8));
        const edge = 0.8 + 0.12 * Math.sin(u * Math.PI);
        const strand = 0.94 + 0.06 * Math.sin(u * 31 + r * 2.2);
        colors.push(this.tmpColor.r * edge * strand, this.tmpColor.g * edge * strand, this.tmpColor.b * edge * strand);
      }
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = (r + 1) * (cols + 1) + c;
        const cc = (r + 1) * (cols + 1) + c + 1;
        const d = r * (cols + 1) + c + 1;
        indices.push(a, b, cc, a, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.mats.hair);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.head.add(mesh);
  }

  private buildHairKnot(): void {
    const m = this.mats;
    const center = new THREE.Vector3(0, 0.207, -0.045);
    const topColor = new THREE.Color(0xe2c98e);
    const tipColor = new THREE.Color(0xb98644);
    for (let loop = 0; loop < 3; loop++) {
      const points: THREE.Vector3[] = [];
      const count = 22;
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const a = t * TAU + loop * 1.9;
        const r = 0.04 * (1 - 0.25 * Math.abs(Math.sin(a)));
        points.push(
          new THREE.Vector3(
            center.x + Math.cos(a) * r,
            center.y + Math.sin(a) * 0.026 + loop * 0.009,
            center.z + Math.sin(a * 1.15 + loop) * 0.02 + 0.006,
          ),
        );
      }
      const geo = tubeGeometry(points, 0.014, 22, 4, false);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const t = clamp((pos.getY(i) - 0.17) / 0.09, 0, 1);
        this.tmpColor.copy(topColor).lerp(tipColor, t);
        const edge = 0.94 + 0.06 * Math.sin(i * 0.9);
        colors[i * 3] = this.tmpColor.r * edge;
        colors[i * 3 + 1] = this.tmpColor.g * edge;
        colors[i * 3 + 2] = this.tmpColor.b * edge;
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      addMesh(this.head, geo, m.hair, true);
    }
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.004, 3, 16), m.gold);
    cuff.position.set(0, 0.187, -0.043);
    cuff.rotation.x = Math.PI / 2.2;
    this.head.add(cuff);
    // Two crossed pins with aether heads.
    for (const s of [1, -1] as const) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.09, 4), m.goldBright);
      pin.position.set(s * 0.018, 0.223, -0.045);
      pin.rotation.z = s * 0.9;
      pin.rotation.x = 0.2;
      this.head.add(pin);
      const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.006, 0), m.aether);
      bead.position.set(s * 0.041, 0.237, -0.045);
      bead.scale.set(0.7, 1.3, 0.6);
      this.head.add(bead);
    }
  }

  private addHairChain(opts: {
    anchor: THREE.Vector3;
    lengths: number[];
    width: number;
    tipScale: number;
    restX: number;
    restZ: number;
    palette: number;
    phase: number;
    flutter: number;
    stiffness: number;
    response: number;
    ridge: number;
    curveZ: number;
    curveX?: number;
    twist?: number;
    columns?: number;
    rows?: number;
    bendX?: number[];
    bendZ?: number[];
  }): HairChain {
    const baseBone = this.hairBones.length;
    const root = new THREE.Bone();
    root.name = 'hair-bone';
    root.position.copy(opts.anchor);
    this.head.add(root);
    this.hairBones.push(root);

    const joints: THREE.Bone[] = [root];
    const baseX: number[] = [opts.restX];
    const baseZ: number[] = [opts.restZ];
    for (let i = 1; i < opts.lengths.length; i++) {
      const bone = new THREE.Bone();
      bone.name = 'hair-bone';
      bone.position.y = -opts.lengths[i - 1];
      joints[i - 1].add(bone);
      joints.push(bone);
      this.hairBones.push(bone);
      baseX.push(opts.bendX?.[i] ?? opts.restX * 0.32 + 0.014 * i);
      baseZ.push(opts.bendZ?.[i] ?? opts.restZ * 0.18);
    }

    const total = opts.lengths.reduce((a, b) => a + b, 0);
    const cum: number[] = [0];
    for (const length of opts.lengths) cum.push(cum[cum.length - 1] + length);
    const rows = Math.max(4, opts.lengths.length * 2 - 1);
    const radial = opts.width >= 0.05 ? 8 : opts.width >= 0.03 ? 6 : 5;
    const curveX = opts.curveX ?? 0;
    const twist = opts.twist ?? 0.12;
    const positions: number[] = [];
    const colors: number[] = [];
    const triangles: number[] = [];
    const boneIndices: number[] = [];
    const boneWeights: number[] = [];
    const palette = this.hairMatColors[opts.palette % this.hairMatColors.length];
    const topColor = palette[0];
    const tipColor = palette[1];

    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const distance = total * t;
      let seg = 0;
      while (seg < opts.lengths.length - 1 && distance > cum[seg + 1]) seg++;
      const localT = clamp((distance - cum[seg]) / Math.max(0.0001, opts.lengths[seg]), 0, 1);
      const nextWeight = seg < opts.lengths.length - 1 ? smoothstep(0, 1, localT) : 0;
      const width =
        opts.width *
        lerp(1, opts.tipScale, Math.pow(t, 0.92)) *
        (1 + 0.055 * Math.sin(Math.PI * t));
      const thickness = Math.max(0.0022, width * lerp(0.47, 0.28, t));
      const centreZ = opts.curveZ * t * t;
      const centreX = curveX * t * t;
      const y = opts.anchor.y - distance;
      this.tmpColor.copy(topColor).lerp(tipColor, Math.min(1, t * 1.06));
      const rootShade = lerp(0.7, 1, smoothstep(0, 0.14, t));
      const strandPhase = opts.phase * 1.7;
      const twistAngle = twist * t;
      const tw = Math.cos(twistAngle);
      const ts = Math.sin(twistAngle);
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * TAU;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        const lobe = 1 + 0.045 * Math.sin(a * 3 + strandPhase + t * 2.6);
        const lx = sa * width * 0.5 * lobe;
        const lz = ca * thickness * 0.5 * lobe;
        positions.push(
          opts.anchor.x + centreX + lx * tw - lz * ts,
          y,
          opts.anchor.z + centreZ + lx * ts + lz * tw,
        );
        const edge =
          (0.91 + 0.12 * ca + 0.05 * Math.sin(a * 3 + strandPhase + t * 19)) * rootShade;
        colors.push(
          this.tmpColor.r * edge,
          this.tmpColor.g * edge,
          this.tmpColor.b * edge,
        );
        const currentBone = baseBone + seg;
        const nextBone = baseBone + Math.min(seg + 1, opts.lengths.length - 1);
        boneIndices.push(currentBone, nextBone, 0, 0);
        boneWeights.push(1 - nextWeight, nextWeight, 0, 0);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let j = 0; j < radial; j++) {
        const j2 = (j + 1) % radial;
        const a = r * radial + j;
        const b = r * radial + j2;
        const c = (r + 1) * radial + j2;
        const d = (r + 1) * radial + j;
        triangles.push(a, d, c, a, c, b);
      }
    }
    // Closed tip.
    const tipIndex = positions.length / 3;
    this.tmpColor.copy(topColor).lerp(tipColor, 1);
    positions.push(opts.anchor.x + curveX, opts.anchor.y - total, opts.anchor.z + opts.curveZ);
    colors.push(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
    boneIndices.push(baseBone + opts.lengths.length - 1, 0, 0, 0);
    boneWeights.push(1, 0, 0, 0);
    const lastRing = rows * radial;
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      triangles.push(tipIndex, lastRing + j, lastRing + j2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(triangles);
    geo.computeVertexNormals();
    const normals = geo.getAttribute('normal') as THREE.BufferAttribute;
    const offset = this.hairSkinPositions.length / 3;
    for (let i = 0; i < positions.length; i++) this.hairSkinPositions.push(positions[i]);
    for (let i = 0; i < normals.count; i++) {
      this.hairSkinNormals.push(normals.getX(i), normals.getY(i), normals.getZ(i));
    }
    for (let i = 0; i < colors.length; i++) this.hairSkinColors.push(colors[i]);
    for (let i = 0; i < triangles.length; i++) this.hairSkinTriangles.push(triangles[i] + offset);
    for (let i = 0; i < boneIndices.length; i++) {
      this.hairSkinBoneIndex.push(boneIndices[i]);
      this.hairSkinBoneWeight.push(boneWeights[i]);
    }
    geo.dispose();

    const chain: HairChain = {
      joints,
      baseX: new Float32Array(baseX),
      baseZ: new Float32Array(baseZ),
      curX: new Float32Array(baseX),
      curZ: new Float32Array(baseZ),
      phase: opts.phase,
      flutter: opts.flutter,
      stiffness: opts.stiffness,
      response: opts.response,
    };
    this.hairChains.push(chain);
    return chain;
  }

  /**
   * One skinned mesh carries every hair lock. Bones retain the authored
   * two/three-joint lag chains, but the cost is a single draw call and the
   * locks bend smoothly across segment boundaries.
   */
  private finalizeHairMesh(): void {
    if (this.hairSkinPositions.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.hairSkinPositions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.hairSkinNormals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.hairSkinColors, 3));
    geo.setAttribute(
      'skinIndex',
      new THREE.Uint16BufferAttribute(new Uint16Array(this.hairSkinBoneIndex), 4),
    );
    geo.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(new Float32Array(this.hairSkinBoneWeight), 4),
    );
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(this.hairSkinTriangles), 1));
    geo.computeBoundingSphere();

    const mesh = new THREE.SkinnedMesh(geo, this.mats.hair);
    mesh.name = 'SeraphineHair';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.head.add(mesh);
    this.root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.hairBones));
    for (const chain of this.hairChains) {
      for (let i = 0; i < chain.joints.length; i++) {
        chain.joints[i].rotation.x = chain.baseX[i];
        chain.joints[i].rotation.z = chain.baseZ[i];
      }
    }
    this.root.updateMatrixWorld(true);
    this.hairSkinned = mesh;
    this.hairSkinPositions = [];
    this.hairSkinNormals = [];
    this.hairSkinColors = [];
    this.hairSkinTriangles = [];
    this.hairSkinBoneIndex = [];
    this.hairSkinBoneWeight = [];
  }

  private buildCrownBraid(): void {
    const m = this.mats;
    const points = [
      new THREE.Vector3(-0.026, 0.213, 0.05),
      new THREE.Vector3(-0.056, 0.218, -0.004),
      new THREE.Vector3(-0.042, 0.21, -0.074),
      new THREE.Vector3(0.01, 0.185, -0.119),
      new THREE.Vector3(0.07, 0.145, -0.114),
      new THREE.Vector3(0.106, 0.104, -0.059),
      new THREE.Vector3(0.113, 0.079, -0.004),
    ];
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
    const center = new THREE.Vector3(0, 0.1, 0);
    const topColor = new THREE.Color(0xf5e5c2);
    const tipColor = new THREE.Color(0xd5ac6b);
    const radial = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();
    for (let strand = 0; strand < 3; strand++) {
      const strandPts: THREE.Vector3[] = [];
      const samples = 30;
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const p = curve.getPoint(t);
        tangent.copy(curve.getTangent(t)).normalize();
        radial.copy(p).sub(center).normalize();
        side.crossVectors(tangent, radial).normalize();
        const angle = t * Math.PI * 5.2 + (strand / 3) * TAU;
        const r = 0.0075 * (1 - 0.18 * t);
        strandPts.push(
          new THREE.Vector3(
            p.x + radial.x * 0.005 + (radial.x * Math.cos(angle) + side.x * Math.sin(angle)) * r,
            p.y + radial.y * 0.005 + (radial.y * Math.cos(angle) + side.y * Math.sin(angle)) * r,
            p.z + radial.z * 0.005 + (radial.z * Math.cos(angle) + side.z * Math.sin(angle)) * r,
          ),
        );
      }
      const geo = tubeGeometry(strandPts, 0.0044, 26, 4, false);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const t = clamp(-(pos.getY(i) - 0.21) / 0.27, 0, 1);
        this.tmpColor.copy(topColor).lerp(tipColor, t);
        colors[i * 3] = this.tmpColor.r;
        colors[i * 3 + 1] = this.tmpColor.g;
        colors[i * 3 + 2] = this.tmpColor.b;
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      addMesh(this.head, geo, m.hair, true);
    }
    // Gold cuffs and a small dawnstone at the braid's end.
    for (const t of [0.25, 0.72]) {
      const p = curve.getPoint(t);
      radial.copy(p).sub(center).normalize();
      tangent.copy(curve.getTangent(t)).normalize();
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0022, 3, 12), m.gold);
      cuff.position.set(p.x + radial.x * 0.012, p.y + radial.y * 0.012, p.z + radial.z * 0.012);
      cuff.lookAt(
        cuff.position.x + tangent.x,
        cuff.position.y + tangent.y,
        cuff.position.z + tangent.z,
      );
      this.head.add(cuff);
    }
    const end = curve.getPoint(0.985);
    radial.copy(end).sub(center).normalize();
    const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), m.aether);
    bead.scale.set(0.7, 1.4, 0.7);
    bead.position.set(end.x + radial.x * 0.022, end.y + radial.y * 0.022, end.z + radial.z * 0.022);
    this.head.add(bead);
  }

  private buildBraid(): void {
    const m = this.mats;
    const group = new THREE.Group();
    group.position.set(0.094, 0.13, 0.048);
    this.head.add(group);
    this.braidGroup = group;

    const pathPoints = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.008, -0.09, 0.012),
      new THREE.Vector3(0.016, -0.18, 0.026),
      new THREE.Vector3(0.01, -0.27, 0.022),
      new THREE.Vector3(-0.006, -0.34, 0.006),
    ];
    const path = new THREE.CatmullRomCurve3(pathPoints, false, 'catmullrom', 0.5);
    const strandCol = [new THREE.Color(0xf1dfb8), new THREE.Color(0xe8d2a8), new THREE.Color(0xd7b77b)];
    for (let strand = 0; strand < 3; strand++) {
      const pts: THREE.Vector3[] = [];
      const samples = 22;
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const p = path.getPoint(t);
        const angle = t * Math.PI * 5.2 + (strand / 3) * TAU;
        const r = 0.011 * (1 - 0.55 * t);
        pts.push(new THREE.Vector3(p.x + Math.cos(angle) * r, p.y, p.z + Math.sin(angle) * r * 0.7));
      }
      const geo = tubeGeometry(pts, 0.0052, 36, 4, false);
      const mesh = new THREE.Mesh(geo, m.hair);
      // Vertex mood colours for the braid (approximate ivory → gold).
      const c = strandCol[strand];
      mesh.castShadow = true;
      group.add(mesh);
      const pos = geo.getAttribute('position');
      const colorAttr = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = clamp(-y / 0.34, 0, 1);
        this.tmpColor.copy(c).lerp(new THREE.Color(0xd7b274), t);
        colorAttr[i * 3] = this.tmpColor.r;
        colorAttr[i * 3 + 1] = this.tmpColor.g;
        colorAttr[i * 3 + 2] = this.tmpColor.b;
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colorAttr, 3));
    }
    // Cuffs.
    for (const t of [0.48, 0.82]) {
      const p = path.getPoint(t);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0032, 3, 12), m.gold);
      cuff.position.copy(p);
      cuff.rotation.x = Math.PI / 2;
      group.add(cuff);
    }
    const end = path.getPoint(0.99);
    const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), m.aether);
    bead.scale.set(0.8, 1.4, 0.8);
    bead.position.copy(end);
    group.add(bead);
  }

  // =========================================================================
  // Cape: dynamically deforming asymmetric wine half-cape with gold piping
  // =========================================================================

  private buildCape(): void {
    const m = this.mats;
    const capeGroup = this.rigs.mage.cape;
    const cols = 18;
    const rows = 16;

    // Outer wine sheet: a diagonal half-cape that leaves the right back free.
    const outer = this.createCapeSheet(cols, rows, false, true);
    const outerMesh = new THREE.Mesh(outer.geometry, m.cape);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    capeGroup.add(outerMesh);
    this.capeSheets.push({ mesh: outerMesh, base: outer.base, cols: outer.cols, rows: outer.rows, variant: 'mage' });

    // Gold piping — border faces only, expanded just beyond the wine edge.
    const border = this.createCapeSheet(cols, rows, true, false);
    const borderMesh = new THREE.Mesh(border.geometry, m.goldCloth);
    borderMesh.castShadow = false;
    borderMesh.receiveShadow = true;
    capeGroup.add(borderMesh);
    this.capeSheets.push({ mesh: borderMesh, base: border.base, cols: border.cols, rows: border.rows, variant: 'mage' });

    // A single gold chain linking the cape to the shoulder clasp.
    const link = [
      new THREE.Vector3(0.1, 0.02, -0.03),
      new THREE.Vector3(0.115, -0.02, -0.045),
      new THREE.Vector3(0.128, -0.06, -0.06),
    ];
    addMesh(capeGroup, tubeGeometry(link, 0.0024, 10, 4, false), m.gold, false);
  }

  /**
   * Generic quad-grid drape used by the warrior battle cape and the ranger's
   * long cloak. The sheet is animated by updateCapeSheet just like the mage's
   * half-cape, so all three classes share one cloth solver.
   */
  private createDrapeSheet(opts: {
    cols: number;
    rows: number;
    variant: ClassId;
    topLeft: [number, number, number];
    topRight: [number, number, number];
    bottomLeft: [number, number, number];
    bottomRight: [number, number, number];
    bulge?: number;
    foldAmp?: number;
    foldFreq?: number;
    centerLift?: number;
    hemWave?: number;
    borderOnly?: boolean;
    hasColors?: boolean;
    expand?: number;
  }): { geometry: THREE.BufferGeometry; base: Float32Array; cols: number; rows: number } {
    const { cols, rows } = opts;
    const colsV = cols + 1;
    const expand = opts.expand ?? (opts.borderOnly ? 0.018 : 0);
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const topX = lerp(opts.topLeft[0], opts.topRight[0], u);
        const topY = lerp(opts.topLeft[1], opts.topRight[1], u);
        const topZ = lerp(opts.topLeft[2], opts.topRight[2], u);
        const botX = lerp(opts.bottomLeft[0], opts.bottomRight[0], u);
        const botY = lerp(opts.bottomLeft[1], opts.bottomRight[1], u);
        const botZ = lerp(opts.bottomLeft[2], opts.bottomRight[2], u);
        let x = lerp(topX, botX, t);
        let y = lerp(topY, botY, t);
        const z = lerp(topZ, botZ, t);
        x += (u - 0.5) * expand;
        y -= t * expand * 0.35;
        const split = (opts.centerLift ?? 0) * Math.sin(Math.PI * u) * Math.pow(t, 3.2);
        y += split;
        y += (opts.hemWave ?? 0) * Math.sin(u * 12.5 + 0.4) * Math.pow(t, 7);
        const fold = Math.sin(u * (opts.foldFreq ?? 8.2) + t * 1.7);
        const fold2 = Math.sin(u * 17.3 - 1.1 + t * 2.4);
        const bulge = (opts.bulge ?? 0.05) * Math.sin(Math.PI * u) * Math.pow(t, 1.2);
        const zz =
          z - bulge + (opts.foldAmp ?? 0.035) * fold * Math.pow(t, 0.9) + 0.012 * fold2 * t * t;
        positions.push(x, y, zz);
        if (opts.hasColors) {
          const shade = clamp(0.58 + 0.26 * (0.5 + 0.5 * fold) + 0.17 * (1 - t) + 0.06 * u, 0.4, 1.05);
          colors.push(shade, shade * 0.93, shade * 0.95);
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const borderCell = r >= rows - 2 || c === 0 || c === cols - 1;
        if (opts.borderOnly && !borderCell) continue;
        const a = r * colsV + c;
        const b = (r + 1) * colsV + c;
        const cc = (r + 1) * colsV + c + 1;
        const d = r * colsV + c + 1;
        indices.push(a, b, cc, a, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (opts.hasColors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return { geometry: geo, base: new Float32Array(positions), cols, rows };
  }

  private addDrape(
    parent: THREE.Object3D,
    opts: Parameters<Mage['createDrapeSheet']>[0],
    material: THREE.Material,
    castShadow = false,
  ): void {
    const sheet = this.createDrapeSheet(opts);
    const mesh = new THREE.Mesh(sheet.geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.capeSheets.push({
      mesh,
      base: sheet.base,
      cols: sheet.cols,
      rows: sheet.rows,
      variant: opts.variant,
    });
  }

  private createCapeSheet(
    cols: number,
    rows: number,
    borderOnly: boolean,
    hasColors: boolean,
  ): { geometry: THREE.BufferGeometry; base: Float32Array; cols: number; rows: number } {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const colsV = cols + 1;
    const expandX = borderOnly ? 0.028 : 0;
    const dropY = borderOnly ? 0.015 : 0;
    const backZ = borderOnly ? 0.006 : 0;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const topX = lerp(-0.1, 0.165, u);
        const topY = lerp(0.004, 0.1, u);
        const bottomX = lerp(0.0, 0.335, u);
        const bottomY = lerp(-0.54, -1.06, u);
        let x = lerp(topX, bottomX, t);
        x += 0.02 * Math.sin(Math.PI * t) * u;
        x += (u - 0.5) * expandX;
        let y = lerp(topY, bottomY, t);
        y -= dropY * t;
        // Pointed, slightly irregular hem.
        y += Math.sin(u * 13.0 + 0.45) * 0.018 * Math.pow(t, 7);
        const foldA = Math.sin(u * 7.2 + 0.5);
        const foldB = Math.sin(u * 15.5 - 1.3 + t * 1.4);
        const billow = Math.exp(-((u - 0.57) * (u - 0.57)) / 0.028);
        const z =
          -0.034 -
          0.13 * t -
          0.05 * t * u +
          0.055 * u * u * (1 - 0.45 * t) +
          0.045 * foldA * Math.pow(t, 0.8) +
          0.022 * foldB * t * t -
          0.04 * billow * t * (0.4 + 0.6 * t) +
          0.009 * Math.sin(t * 4.2 + u * 2.1) * t +
          backZ;
        positions.push(x, y, z);
        if (hasColors) {
          const fold = 0.5 + 0.5 * foldA;
          const seam = Math.abs(u - 0.36) < 0.016 || Math.abs(u - 0.72) < 0.012 ? 0.84 : 1;
          let shade = 0.58 + 0.3 * fold + 0.16 * (1 - t) + 0.06 * u;
          shade *= seam;
          shade = clamp(shade, 0.42, 1.07);
          colors.push(shade, shade * 0.94, shade * 0.97);
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const borderCell =
          r >= rows - 2 || c === 0 || c === cols - 1;
        if (borderOnly && !borderCell) continue;
        const a = r * colsV + c;
        const b = (r + 1) * colsV + c;
        const cc = (r + 1) * colsV + c + 1;
        const d = r * colsV + c + 1;
        indices.push(a, b, cc, a, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (hasColors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return { geometry: geo, base: new Float32Array(positions), cols, rows };
  }

  // =========================================================================
  // Staff
  // =========================================================================

  private buildStaff(): void {
    const m = this.mats;

    // Shaft.
    addMesh(
      this.staff,
      this.revolveRings(
        [
          { y: -0.86, rx: 0.0092, rz: 0.0092 },
          { y: -0.82, rx: 0.017, rz: 0.017 },
          { y: -0.55, rx: 0.0185, rz: 0.0185 },
          { y: -0.1, rx: 0.021, rz: 0.021 },
          { y: 0.35, rx: 0.0205, rz: 0.0205 },
          { y: 0.75, rx: 0.0185, rz: 0.0185 },
          { y: 0.92, rx: 0.016, rz: 0.016 },
          { y: 0.985, rx: 0.019, rz: 0.019 },
        ],
        10,
        true,
        false,
      ),
      m.wood,
    );

    // Helical gold vine.
    const helix: THREE.Vector3[] = [];
    const turns = 3.6;
    for (let i = 0; i <= 64; i++) {
      const t = i / 64;
      const a = t * turns * TAU;
      const y = lerp(-0.8, 0.83, t);
      const r = 0.021 + 0.002;
      helix.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    addMesh(this.staff, tubeGeometry(helix, 0.0034, 38, 4, false), m.gold, false);

    // Grip.
    addMesh(
      this.staff,
      this.revolveRings(
        [
          { y: -0.16, rx: 0.023, rz: 0.023 },
          { y: -0.13, rx: 0.025, rz: 0.025 },
          { y: 0.12, rx: 0.0245, rz: 0.0245 },
          { y: 0.15, rx: 0.022, rz: 0.022 },
        ],
        12,
      ),
      m.leather,
    );
    for (const yy of [-0.13, -0.04, 0.05, 0.14]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0255, 0.0028, 3, 12), m.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = yy;
      this.staff.add(ring);
    }

    // Butt ferrule.
    const ferrule = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.12, 6), m.gold);
    ferrule.position.y = -0.9;
    ferrule.rotation.x = Math.PI;
    this.staff.add(ferrule);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 4, 14), m.goldBright);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.835;
    this.staff.add(collar);

    // Top collar.
    addMesh(
      this.staff,
      this.revolveRings(
        [
          { y: 0.955, rx: 0.022, rz: 0.022 },
          { y: 0.985, rx: 0.032, rz: 0.032 },
          { y: 1.005, rx: 0.025, rz: 0.025 },
        ],
        10,
      ),
      m.gold,
      false,
    );

    // Crescent cage in the XY plane, opening upward/outward.
    const shape = new THREE.Shape();
    const a0 = -2.5;
    const a1 = 1.82;
    shape.absarc(0, 0, 0.128, a0, a1, false);
    shape.absarc(0, 0, 0.108, a1, a0, true);
    const crescent = new THREE.ExtrudeGeometry(shape, {
      depth: 0.017,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      curveSegments: 22,
    });
    const crescentMesh = addMesh(this.staff, crescent, m.gold, false);
    crescentMesh.position.set(0, 1.14, -0.008);
    crescentMesh.rotation.z = -0.08;
    // Crescent spikes — sparse and delicate.
    for (const angle of [-2.15, -1.15, -0.1, 0.95, 1.62]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.0052, 0.038, 4), m.goldBright);
      spike.position.set(Math.cos(angle) * 0.141, 1.14 + Math.sin(angle) * 0.141, 0);
      spike.rotation.z = angle - Math.PI / 2;
      spike.castShadow = false;
      this.staff.add(spike);
    }
    // Gold beads at the crescent tips.
    for (const a of [a0, a1]) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), m.goldBright);
      bead.position.set(Math.cos(a) * 0.118, 1.14 + Math.sin(a) * 0.118, 0);
      this.staff.add(bead);
    }
    // Three thin prongs cradle the crystal.
    const prongDefs: Array<[number, number, number][]> = [
      [
        [0.0, 1.0, 0.012],
        [-0.055, 1.09, 0.04],
        [-0.1, 1.19, 0.02],
      ],
      [
        [0.0, 1.0, 0.012],
        [0.06, 1.1, 0.04],
        [0.105, 1.2, 0.016],
      ],
      [
        [0.0, 1.0, -0.012],
        [0.02, 1.11, -0.055],
        [0.04, 1.23, -0.035],
      ],
    ];
    for (const def of prongDefs) {
      const pts = def.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      addMesh(this.staff, tubeGeometry(pts, 0.0048, 14, 4, false), m.gold, false);
    }

    // A little gold cage bridge under the crystal.
    const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.003, 3, 16, Math.PI), m.gold);
    bridge.position.set(0, 1.045, 0);
    bridge.rotation.z = Math.PI;
    this.staff.add(bridge);
  }

  /**
   * Shared focus effects. One orb/glow/halo/shard set follows the active
   * hero's weapon focus, so both staffs can exist without duplicating VFX.
   */
  private buildSharedStaffEffects(): void {
    const m = this.mats;
    this.staffEffectGroup = new THREE.Group();
    this.staffEffectGroup.name = 'staff-effects';
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), m.aetherGlowSoft);
    inner.position.set(0, 0, 0);
    inner.scale.set(0.7, 1.8, 0.7);
    this.staffEffectGroup.add(inner);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), m.aetherGlow);
    glow.position.set(0, 0, 0);
    glow.scale.set(0.95, 1.3, 0.95);
    glow.castShadow = false;
    this.staffEffectGroup.add(glow);
    this.staffGlow = glow;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0026, 4, 24), m.goldBright);
    halo.position.set(0, 0, 0);
    halo.rotation.x = Math.PI / 2;
    halo.rotation.z = 0.25;
    halo.castShadow = false;
    this.staffEffectGroup.add(halo);
    this.staffHalo = halo;
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.002, 3, 20), m.aetherGlowSoft);
    halo2.position.set(0, 0, 0);
    halo2.rotation.y = Math.PI / 2;
    halo2.rotation.x = 0.4;
    this.staffEffectGroup.add(halo2);
    const shardGroup = new THREE.Group();
    shardGroup.position.set(0, 0, 0);
    this.staffEffectGroup.add(shardGroup);
    this.shards = [];
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Object3D();
      pivot.rotation.y = (i / 6) * TAU;
      shardGroup.add(pivot);
      const shard = new THREE.Mesh(
        i % 2 === 0 ? new THREE.OctahedronGeometry(0.0125, 0) : new THREE.TetrahedronGeometry(0.012, 0),
        i % 3 === 0 ? m.goldBright : m.aether,
      );
      shard.position.set(0.12 + (i % 2) * 0.012, (i - 2.5) * 0.014, 0);
      shard.scale.set(0.7, 1.4, 0.7);
      shard.castShadow = false;
      pivot.add(shard);
      this.shards.push({ pivot, mesh: shard, phase: (i / 6) * TAU, height: (i - 2) * 0.014 });
    }
    this.orbMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), m.aether);
    this.orbMesh.scale.set(0.82, 1.9, 0.82);
    this.orbMesh.castShadow = false;
    this.orbMesh.name = 'staffOrb';
  }

  // =========================================================================
  // Warrior / Sunblade kit
  // =========================================================================

  private buildWarriorGear(): void {
    const m = this.mats;
    const rig = this.rigs.warrior;
    this.bulkMaleGear(rig, true);

    // Crimson padded gambeson under the plate.
    addMesh(
      rig.torso,
      this.revolveRings(
        [
          { y: -0.085, rx: 0.132, rz: 0.1 },
          { y: -0.02, rx: 0.146, rz: 0.11 },
          { y: 0.06, rx: 0.152, rz: 0.114 },
          { y: 0.14, rx: 0.126, rz: 0.096 },
        ],
        22,
      ),
      m.crimsonDeep,
    );

    // Steel cuirass with a high collar and a flared lower edge.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: -0.115, rx: 0.138, rz: 0.104 },
          { y: -0.08, rx: 0.148, rz: 0.112 },
          { y: -0.02, rx: 0.157, rz: 0.118 },
          { y: 0.045, rx: 0.158, rz: 0.119 },
          { y: 0.1, rx: 0.14, rz: 0.107 },
          { y: 0.14, rx: 0.112, rz: 0.088 },
          { y: 0.162, rx: 0.082, rz: 0.072 },
        ],
        26,
        true,
        false,
      ),
      m.steel,
    );
    for (const y of [-0.108, 0.136]) {
      addMesh(
        rig.chest,
        this.revolveRings(
          [
            { y, rx: 0.147, rz: 0.11 },
            { y: y + 0.012, rx: 0.149, rz: 0.112 },
          ],
          24,
        ),
        m.gold,
        false,
      );
    }

    // Raised sternum ridge and segmented pectoral lines.
    addMesh(
      rig.chest,
      tubeGeometry(
        [
          new THREE.Vector3(0, -0.09, 0.112),
          new THREE.Vector3(0, -0.01, 0.122),
          new THREE.Vector3(0, 0.09, 0.112),
          new THREE.Vector3(0, 0.135, 0.092),
        ],
        0.005,
        18,
        4,
        false,
      ),
      m.gold,
      false,
    );
    for (const s of [1, -1] as const) {
      addMesh(
        rig.chest,
        tubeGeometry(
          [
            new THREE.Vector3(s * 0.012, 0.035, 0.12),
            new THREE.Vector3(s * 0.07, 0.02, 0.113),
            new THREE.Vector3(s * 0.11, -0.025, 0.104),
            new THREE.Vector3(s * 0.132, -0.08, 0.094),
          ],
          0.0032,
          16,
          4,
          false,
        ),
        m.gold,
        false,
      );
      // Shoulder strap.
      addMesh(
        rig.chest,
        tubeGeometry(
          [
            new THREE.Vector3(s * 0.075, 0.14, 0.08),
            new THREE.Vector3(s * 0.115, 0.155, 0.045),
            new THREE.Vector3(s * 0.135, 0.12, 0.005),
          ],
          0.013,
          10,
          5,
          false,
        ),
        m.warLeather,
      );
    }

    // Solar chest sigil.
    const sigil = new THREE.Group();
    sigil.position.set(0, 0.055, 0.124);
    rig.chest.add(sigil);
    const sigilDisc = new THREE.Mesh(new THREE.CircleGeometry(0.034, 20), m.gold);
    sigil.add(sigilDisc);
    const sigilRim = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0045, 4, 20), m.goldBright);
    sigil.add(sigilRim);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.0045, 0.026, 3), m.gold);
      ray.position.set(Math.cos(a) * 0.047, Math.sin(a) * 0.047, 0);
      ray.rotation.z = a - Math.PI / 2;
      sigil.add(ray);
    }
    const sigilGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), m.aether);
    sigilGem.scale.set(0.8, 1.35, 0.5);
    sigilGem.position.z = 0.012;
    sigil.add(sigilGem);

    // Back spine and bands keep the armour readable from behind.
    addMesh(
      rig.chest,
      tubeGeometry(
        [
          new THREE.Vector3(0, -0.1, -0.11),
          new THREE.Vector3(0, 0.0, -0.122),
          new THREE.Vector3(0, 0.12, -0.098),
        ],
        0.008,
        12,
        4,
        false,
      ),
      m.gold,
      false,
    );
    for (const y of [-0.055, 0.045]) {
      addMesh(
        rig.chest,
        this.revolveRings(
          [
            { y, rx: 0.149, rz: 0.113 },
            { y: y + 0.011, rx: 0.151, rz: 0.115 },
          ],
          22,
        ),
        m.gold,
        false,
      );
    }

    // Gorget.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: 0.148, rx: 0.086, rz: 0.076 },
          { y: 0.176, rx: 0.078, rz: 0.069 },
          { y: 0.19, rx: 0.09, rz: 0.079 },
        ],
        18,
      ),
      m.steelDark,
    );

    // Belt and buckle.
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.02, rx: 0.138, rz: 0.104 },
          { y: 0.038, rx: 0.146, rz: 0.11 },
          { y: 0.072, rx: 0.14, rz: 0.106 },
        ],
        22,
      ),
      m.warLeather,
    );
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.066, rx: 0.142, rz: 0.107 },
          { y: 0.074, rx: 0.143, rz: 0.108 },
        ],
        22,
      ),
      m.gold,
      false,
    );
    const buckleGroup = new THREE.Group();
    buckleGroup.position.set(0, 0.05, 0.113);
    rig.hips.add(buckleGroup);
    const buckleDisc = new THREE.Mesh(new THREE.CircleGeometry(0.028, 16), m.gold);
    buckleGroup.add(buckleDisc);
    const buckleRim = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 4, 16), m.goldBright);
    buckleGroup.add(buckleRim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.0035, 0.019, 3), m.gold);
      ray.position.set(Math.cos(a) * 0.038, Math.sin(a) * 0.038, 0);
      ray.rotation.z = a - Math.PI / 2;
      buckleGroup.add(ray);
    }
    const buckleGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.01, 0), m.aether);
    buckleGem.scale.set(0.8, 1.3, 0.5);
    buckleGem.position.z = 0.01;
    buckleGroup.add(buckleGem);

    // Fauld plates around the hips.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.06;
      const root = new THREE.Group();
      root.position.set(Math.sin(a) * 0.128, 0.04, Math.cos(a) * 0.104);
      root.rotation.y = a;
      root.rotation.x = 0.04;
      rig.hips.add(root);
      const len = 0.24 + 0.03 * Math.abs(Math.cos(a));
      addMesh(
        root,
        ribbonGeometry({
          length: len,
          widthTop: 0.085,
          widthBottom: 0.115,
          rows: 3,
          columns: 2,
          ridge: 0.012,
          curveZ: 0.016,
        }),
        m.steel,
      );
      const trim = addMesh(
        root,
        ribbonGeometry({
          length: 0.016,
          widthTop: 0.116,
          widthBottom: 0.116,
          rows: 1,
          columns: 2,
          ridge: 0.003,
        }),
        m.gold,
        false,
      );
      trim.position.set(0, -len + 0.004, 0.016);
    }

    // Side tassets with a second plate.
    for (const s of [1, -1] as const) {
      const root = new THREE.Group();
      root.position.set(s * 0.142, 0.03, -0.005);
      root.rotation.z = s * 0.08;
      root.rotation.y = s * 1.55;
      rig.hips.add(root);
      addMesh(
        root,
        ribbonGeometry({
          length: 0.32,
          widthTop: 0.1,
          widthBottom: 0.145,
          rows: 3,
          columns: 2,
          ridge: 0.016,
          curveZ: 0.02,
        }),
        m.steelDark,
      );
      const trim = addMesh(
        root,
        ribbonGeometry({
          length: 0.018,
          widthTop: 0.148,
          widthBottom: 0.148,
          rows: 1,
          columns: 2,
          ridge: 0.004,
        }),
        m.gold,
        false,
      );
      trim.position.set(0, -0.318, 0.02);
    }

    // Crimson tabard front and back.
    for (const a of [0, Math.PI]) {
      const root = new THREE.Group();
      root.position.set(0, 0.035, Math.cos(a) * 0.1);
      root.rotation.y = a;
      rig.hips.add(root);
      addMesh(
        root,
        ribbonGeometry({
          length: 0.5,
          widthTop: 0.09,
          widthBottom: 0.15,
          rows: 4,
          columns: 3,
          ridge: 0.008,
          curveZ: 0.04,
          bulge: 0.04,
        }),
        a === 0 ? m.crimson : m.crimsonDeep,
      );
      const trim = addMesh(
        root,
        ribbonGeometry({
          length: 0.014,
          widthTop: 0.148,
          widthBottom: 0.148,
          rows: 1,
          columns: 3,
          ridge: 0.002,
        }),
        m.gold,
        false,
      );
      trim.position.set(0, -0.493, 0.04);
    }

    // Arms: padded crimson sleeves, layered pauldrons, steel bracers.
    for (const s of [1, -1] as const) {
      const upper = s === 1 ? rig.upperArmL : rig.upperArmR;
      const elbow = s === 1 ? rig.elbowL : rig.elbowR;
      const wrist = s === 1 ? rig.wristL : rig.wristR;
      addMesh(upper, limbGeometry(UPPER_ARM, 0.05, 0.039, 10, 3, 0.003), m.crimson);
      // Pauldron cap.
      for (let layer = 0; layer < 3; layer++) {
        const plate = new THREE.Mesh(
          new THREE.SphereGeometry(1, 12, 7, 0, TAU, 0, Math.PI * 0.56),
          layer === 2 ? m.gold : m.steel,
        );
        plate.scale.set(0.096 + layer * 0.012, 0.052 + layer * 0.007, 0.088 + layer * 0.011);
        plate.position.set(s * 0.006, 0.024 - layer * 0.031, -0.002);
        plate.rotation.x = -0.1;
        plate.castShadow = layer === 0;
        upper.add(plate);
      }
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.005, 4, 16), m.gold);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.048;
      rim.scale.z = 0.9;
      upper.add(rim);
      const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), m.goldBright);
      stud.position.set(s * 0.088, 0.016, 0);
      upper.add(stud);
      // Bracer and elbow cop.
      this.buildBracer(elbow, m.steelDark, m.gold);
      const cop = new THREE.Mesh(new THREE.SphereGeometry(0.038, 9, 6), m.steel);
      cop.scale.set(1.1, 0.8, 0.85);
      cop.position.set(0, 0.01, -0.016);
      elbow.add(cop);
      this.buildHand(wrist, s, m.steelDark, true, false);
    }

    // Legs: cuisses, knee cops, greaves, sabatons.
    for (const s of [1, -1] as const) {
      const thigh = s === 1 ? rig.thighL : rig.thighR;
      const knee = s === 1 ? rig.kneeL : rig.kneeR;
      const ankle = s === 1 ? rig.ankleL : rig.ankleR;
      addMesh(
        thigh,
        this.revolveRings(
          [
            { y: -0.02, rx: 0.086, rz: 0.081 },
            { y: -0.14, rx: 0.08, rz: 0.076 },
            { y: -0.27, rx: 0.067, rz: 0.064 },
          ],
          14,
        ),
        m.steelDark,
      );
      addMesh(
        thigh,
        this.revolveRings(
          [
            { y: -0.024, rx: 0.088, rz: 0.083 },
            { y: -0.012, rx: 0.088, rz: 0.083 },
          ],
          14,
        ),
        m.gold,
        false,
      );
      const cop = new THREE.Mesh(new THREE.SphereGeometry(0.074, 10, 7), m.steel);
      cop.scale.set(1.05, 0.8, 1.08);
      cop.position.set(0, -0.008, 0.024);
      knee.add(cop);
      const copGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), m.goldBright);
      copGem.scale.set(0.8, 1.3, 0.5);
      copGem.position.set(0, -0.006, 0.095);
      knee.add(copGem);
      addMesh(
        knee,
        this.revolveRings(
          [
            { y: -0.055, rx: 0.071, rz: 0.068 },
            { y: -0.12, rx: 0.075, rz: 0.071 },
            { y: -0.24, rx: 0.065, rz: 0.062 },
            { y: -0.33, rx: 0.059, rz: 0.057 },
          ],
          16,
        ),
        m.steel,
      );
      for (const y of [-0.06, -0.33]) {
        addMesh(
          knee,
          this.revolveRings(
            [
              { y, rx: 0.073, rz: 0.07 },
              { y: y + 0.01, rx: 0.074, rz: 0.071 },
            ],
            16,
          ),
          m.gold,
          false,
        );
      }
      addMesh(
        knee,
        tubeGeometry(
          [
            new THREE.Vector3(0, -0.07, 0.073),
            new THREE.Vector3(0, -0.18, 0.07),
            new THREE.Vector3(0, -0.32, 0.061),
          ],
          0.0042,
          12,
          4,
          false,
        ),
        m.gold,
        false,
      );
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 6), m.steel);
      toe.scale.set(0.9, 0.52, 1.35);
      toe.position.set(0, -0.064, 0.15);
      ankle.add(toe);
      const toeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.004, 3, 14), m.gold);
      toeTrim.rotation.x = Math.PI / 2;
      toeTrim.position.set(0, -0.065, 0.1);
      toeTrim.scale.z = 0.9;
      ankle.add(toeTrim);
    }

    // Short battle cape, split at the centre, with a gold hem.
    this.addDrape(
      rig.cape,
      {
        cols: 16,
        rows: 10,
        variant: 'warrior',
        topLeft: [-0.19, 0.05, -0.028],
        topRight: [0.19, 0.05, -0.028],
        bottomLeft: [-0.255, -0.53, -0.16],
        bottomRight: [0.255, -0.53, -0.16],
        bulge: 0.055,
        foldAmp: 0.028,
        foldFreq: 7.4,
        centerLift: 0.12,
        hemWave: 0.014,
        hasColors: true,
      },
      m.warCape,
    );
    this.addDrape(
      rig.cape,
      {
        cols: 16,
        rows: 10,
        variant: 'warrior',
        topLeft: [-0.19, 0.05, -0.028],
        topRight: [0.19, 0.05, -0.028],
        bottomLeft: [-0.255, -0.53, -0.16],
        bottomRight: [0.255, -0.53, -0.16],
        centerLift: 0.12,
        borderOnly: true,
        expand: 0.02,
      },
      m.goldCloth,
    );
    for (const s of [1, -1] as const) {
      const clasp = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 14), m.gold);
      clasp.rotation.z = Math.PI / 2;
      clasp.position.set(s * 0.17, 0.105, -0.035);
      rig.chest.add(clasp);
      const claspGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.01, 0), m.aether);
      claspGem.scale.set(0.8, 1.2, 0.5);
      claspGem.position.set(s * 0.17, 0.105, -0.02);
      rig.chest.add(claspGem);
    }

    // Brow band and sun seal.
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.004, 4, 30), m.gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.162;
    band.scale.z = 0.93;
    rig.head.add(band);
    const browSun = new THREE.Mesh(new THREE.CircleGeometry(0.016, 14), m.goldBright);
    browSun.position.set(0, 0.17, 0.112);
    rig.head.add(browSun);
    const browGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), m.aether);
    browGem.scale.set(0.8, 1.3, 0.5);
    browGem.position.set(0, 0.17, 0.118);
    rig.head.add(browGem);

    this.buildWarriorSword(rig.weapon);
    this.buildWarriorShield(rig.shield);
  }

  private buildWarriorSword(group: THREE.Group): void {
    const m = this.mats;
    // Grip and pommel.
    addMesh(
      group,
      this.revolveRings(
        [
          { y: -0.105, rx: 0.016, rz: 0.016 },
          { y: -0.075, rx: 0.02, rz: 0.02 },
          { y: 0.035, rx: 0.019, rz: 0.019 },
          { y: 0.052, rx: 0.023, rz: 0.023 },
        ],
        10,
      ),
      m.warLeather,
    );
    for (const y of [-0.085, -0.03, 0.025]) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0022, 3, 12), m.gold);
      wrap.rotation.x = Math.PI / 2;
      wrap.position.y = y;
      group.add(wrap);
    }
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), m.gold);
    pommel.scale.set(1, 0.85, 1);
    pommel.position.y = -0.12;
    group.add(pommel);
    // Crossguard with flared wings.
    addMesh(group, new THREE.BoxGeometry(0.2, 0.018, 0.04), m.gold, false).position.y = 0.058;
    for (const s of [1, -1] as const) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.075, 4), m.goldBright);
      wing.position.set(s * 0.095, 0.07, 0);
      wing.rotation.z = s * -0.45;
      group.add(wing);
    }
    // Blade.
    addMesh(
      group,
      this.revolveRings(
        [
          { y: 0.066, rx: 0.034, rz: 0.007 },
          { y: 0.12, rx: 0.055, rz: 0.01 },
          { y: 0.55, rx: 0.046, rz: 0.008 },
          { y: 0.76, rx: 0.031, rz: 0.006 },
          { y: 0.83, rx: 0.0018, rz: 0.001 },
        ],
        8,
        false,
        true,
      ),
      m.blade,
    );
    for (const z of [0.0065, -0.0065]) {
      addMesh(
        group,
        tubeGeometry(
          [
            new THREE.Vector3(0, 0.08, z),
            new THREE.Vector3(0, 0.46, z),
            new THREE.Vector3(0, 0.72, z),
          ],
          0.0014,
          10,
          3,
          false,
        ),
        m.goldBright,
        false,
      );
    }
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.58, 0.004), m.gold);
    fuller.position.set(0, 0.38, 0.009);
    group.add(fuller);
    // Socket for the aether focus; the shared staff orb docks here.
    const socket = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0035, 4, 12), m.goldBright);
    socket.position.set(0, 0.048, 0.021);
    group.add(socket);
  }

  private buildWarriorShield(group: THREE.Group): void {
    const m = this.mats;
    const center = new THREE.Group();
    center.position.set(0.015, -0.16, 0.095);
    group.add(center);
    this.warriorShieldFace = center;
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.04, 28), m.crimsonDeep);
    face.rotation.x = Math.PI / 2;
    center.add(face);
    const field = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.046, 28), m.crimson);
    field.rotation.x = Math.PI / 2;
    field.position.z = 0.003;
    center.add(field);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.228, 0.014, 4, 28), m.gold);
    rim.position.z = 0.018;
    center.add(rim);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8, 0, TAU, 0, Math.PI * 0.55), m.steel);
    boss.position.z = 0.035;
    boss.scale.set(1, 1, 0.6);
    center.add(boss);
    const bossRim = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.005, 4, 18), m.goldBright);
    bossRim.position.z = 0.03;
    center.add(bossRim);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const ray = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.115, 0.006), m.gold);
      ray.position.set(Math.cos(a) * 0.122, Math.sin(a) * 0.122, 0.026);
      ray.rotation.z = a - Math.PI / 2;
      center.add(ray);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), m.goldBright);
      stud.position.set(Math.cos(a) * 0.207, Math.sin(a) * 0.207, 0.028);
      center.add(stud);
    }
    // Back brace and grip for the forearm.
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.035), m.warLeather);
    brace.position.set(0, 0, -0.045);
    center.add(brace);
    const armStrap = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 4, 14, Math.PI), m.warLeather);
    armStrap.rotation.x = Math.PI / 2;
    armStrap.position.set(0, -0.022, -0.04);
    center.add(armStrap);
  }

  // =========================================================================
  // Ranger / Veilrunner kit
  // =========================================================================

  private buildRangerGear(): void {
    const m = this.mats;
    const rig = this.rigs.ranger;
    this.bulkMaleGear(rig, false);

    // Fitted leather chestpiece with stitched seams.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: -0.105, rx: 0.135, rz: 0.102 },
          { y: -0.04, rx: 0.146, rz: 0.108 },
          { y: 0.035, rx: 0.151, rz: 0.113 },
          { y: 0.09, rx: 0.143, rz: 0.107 },
          { y: 0.135, rx: 0.116, rz: 0.091 },
        ],
        22,
        true,
        false,
      ),
      m.rangerLeather,
    );
    addMesh(
      rig.torso,
      this.revolveRings(
        [
          { y: -0.085, rx: 0.126, rz: 0.096 },
          { y: -0.02, rx: 0.138, rz: 0.103 },
          { y: 0.05, rx: 0.142, rz: 0.106 },
          { y: 0.12, rx: 0.125, rz: 0.094 },
        ],
        20,
      ),
      m.forest,
    );
    for (const s of [1, -1] as const) {
      addMesh(
        rig.chest,
        tubeGeometry(
          [
            new THREE.Vector3(s * 0.005, 0.12, 0.104),
            new THREE.Vector3(s * 0.06, 0.075, 0.105),
            new THREE.Vector3(s * 0.105, 0.0, 0.101),
            new THREE.Vector3(s * 0.133, -0.06, 0.09),
          ],
          0.0022,
          14,
          3,
          false,
        ),
        m.rangerLeatherLight,
        false,
      );
    }
    // Diagonal teal wrap from the right shoulder to the left hip.
    addMesh(
      rig.chest,
      tubeGeometry(
        [
          new THREE.Vector3(-0.12, 0.135, 0.065),
          new THREE.Vector3(-0.075, 0.09, 0.104),
          new THREE.Vector3(0.0, 0.035, 0.116),
          new THREE.Vector3(0.075, -0.02, 0.112),
          new THREE.Vector3(0.125, -0.07, 0.095),
        ],
        0.022,
        18,
        5,
        false,
      ),
      m.teal,
    );
    addMesh(
      rig.chest,
      tubeGeometry(
        [
          new THREE.Vector3(-0.12, 0.148, 0.058),
          new THREE.Vector3(-0.075, 0.103, 0.11),
          new THREE.Vector3(0.0, 0.048, 0.123),
          new THREE.Vector3(0.075, -0.007, 0.119),
          new THREE.Vector3(0.125, -0.057, 0.102),
        ],
        0.0026,
        18,
        3,
        false,
      ),
      m.gold,
      false,
    );
    const wrapPin = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), m.goldBright);
    wrapPin.scale.set(0.8, 1.4, 0.5);
    wrapPin.position.set(-0.1, 0.1, 0.095);
    rig.chest.add(wrapPin);
    // Strap and buckle across the ribs.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: -0.07, rx: 0.143, rz: 0.106 },
          { y: -0.052, rx: 0.146, rz: 0.109 },
        ],
        20,
      ),
      m.rangerLeatherLight,
    );
    const ribBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.01), m.gold);
    ribBuckle.position.set(0.09, -0.06, 0.1);
    rig.chest.add(ribBuckle);

    // Shoulder cowl: layered teal cloth over both shoulders.
    for (const s of [1, -1] as const) {
      const panel = new THREE.Group();
      panel.position.set(s * 0.115, 0.135, 0.015);
      panel.rotation.y = s * 0.35;
      panel.rotation.z = s * 0.12;
      rig.chest.add(panel);
      addMesh(
        panel,
        ribbonGeometry({
          length: 0.24,
          widthTop: 0.07,
          widthBottom: 0.15,
          rows: 3,
          columns: 3,
          ridge: 0.008,
          curveZ: 0.035,
          bulge: 0.02,
        }),
        m.teal,
      );
      const trim = addMesh(
        panel,
        ribbonGeometry({
          length: 0.012,
          widthTop: 0.15,
          widthBottom: 0.15,
          rows: 1,
          columns: 3,
          ridge: 0.002,
        }),
        m.tealLight,
        false,
      );
      trim.position.set(0, -0.232, 0.035);
    }
    // Front cowl fold and clasp.
    addMesh(
      rig.chest,
      this.revolveRings(
        [
          { y: 0.108, rx: 0.1, rz: 0.08 },
          { y: 0.14, rx: 0.135, rz: 0.104 },
          { y: 0.162, rx: 0.165, rz: 0.123 },
          { y: 0.13, rx: 0.178, rz: 0.13 },
        ],
        20,
      ),
      m.tealDeep,
    );
    const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 4, 16), m.gold);
    clasp.rotation.x = Math.PI / 2;
    clasp.position.set(0, 0.12, 0.112);
    rig.chest.add(clasp);

    // Ranger hood.
    this.buildRangerHood(rig.head);

    // Belt, pouches and asymmetric hip wrap.
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.02, rx: 0.135, rz: 0.102 },
          { y: 0.04, rx: 0.142, rz: 0.108 },
          { y: 0.07, rx: 0.136, rz: 0.104 },
        ],
        20,
      ),
      m.rangerLeather,
    );
    addMesh(
      rig.hips,
      this.revolveRings(
        [
          { y: 0.064, rx: 0.138, rz: 0.105 },
          { y: 0.071, rx: 0.139, rz: 0.106 },
        ],
        20,
      ),
      m.gold,
      false,
    );
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.045), m.rangerLeatherLight);
    pouch.position.set(-0.11, -0.015, 0.075);
    pouch.rotation.y = -0.35;
    rig.hips.add(pouch);
    const pouchFlap = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.03, 0.05), m.rangerLeather);
    pouchFlap.position.set(-0.11, 0.022, 0.077);
    pouchFlap.rotation.y = -0.35;
    rig.hips.add(pouchFlap);
    const pouchStud = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 4), m.gold);
    pouchStud.position.set(-0.11, 0.006, 0.101);
    rig.hips.add(pouchStud);

    // Asymmetric teal half-skirt over the left hip.
    const wrap = new THREE.Group();
    wrap.position.set(0.108, 0.03, 0.025);
    wrap.rotation.y = 0.35;
    rig.hips.add(wrap);
    addMesh(
      wrap,
      ribbonGeometry({
        length: 0.34,
        widthTop: 0.075,
        widthBottom: 0.18,
        rows: 3,
        columns: 3,
        ridge: 0.008,
        curveZ: 0.03,
        bulge: 0.02,
      }),
      m.teal,
    );
    const wrapTrim = addMesh(
      wrap,
      ribbonGeometry({
        length: 0.012,
        widthTop: 0.18,
        widthBottom: 0.18,
        rows: 1,
        columns: 3,
        ridge: 0.002,
      }),
      m.gold,
      false,
    );
    wrapTrim.position.set(0, -0.332, 0.03);

    // Split forest tabard front and back.
    for (const a of [0, Math.PI]) {
      const root = new THREE.Group();
      root.position.set(0, 0.032, Math.cos(a) * 0.1);
      root.rotation.y = a;
      rig.hips.add(root);
      addMesh(
        root,
        ribbonGeometry({
          length: 0.43,
          widthTop: 0.075,
          widthBottom: 0.14,
          rows: 4,
          columns: 3,
          ridge: 0.006,
          curveZ: 0.032,
          bulge: 0.03,
        }),
        a === 0 ? m.forest : m.tealDeep,
      );
    }

    // Arms: leather sleeves, bracers and gloves.
    for (const s of [1, -1] as const) {
      const upper = s === 1 ? rig.upperArmL : rig.upperArmR;
      const elbow = s === 1 ? rig.elbowL : rig.elbowR;
      const wrist = s === 1 ? rig.wristL : rig.wristR;
      addMesh(upper, limbGeometry(UPPER_ARM, 0.046, 0.036, 10, 3, 0.003), m.rangerLeather);
      if (this.buildHero === 'elian') {
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(1, 12, 7, 0, TAU, 0, Math.PI * 0.56),
          m.rangerLeatherLight,
        );
        cap.scale.set(0.062, 0.042, 0.058);
        cap.position.set(s * 0.004, 0.016, 0);
        upper.add(cap);
        const capRim = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.004, 3, 14), m.teal);
        capRim.rotation.x = Math.PI / 2;
        capRim.position.y = -0.016;
        upper.add(capRim);
      }
      addMesh(
        upper,
        this.revolveRings(
          [
            { y: -0.06, rx: 0.05, rz: 0.046 },
            { y: -0.048, rx: 0.051, rz: 0.047 },
          ],
          10,
        ),
        m.tealLight,
      );
      this.buildBracer(elbow, m.rangerLeatherLight, m.rangerLeather);
      addMesh(
        elbow,
        this.revolveRings(
          [
            { y: -0.2, rx: 0.03, rz: 0.028 },
            { y: -0.188, rx: 0.031, rz: 0.029 },
          ],
          10,
        ),
        m.teal,
      );
      this.buildHand(wrist, s, m.rangerLeather, true, false);
    }

    // Legs: leather leggings, knee wraps, slim boots.
    for (const s of [1, -1] as const) {
      const thigh = s === 1 ? rig.thighL : rig.thighR;
      const knee = s === 1 ? rig.kneeL : rig.kneeR;
      const ankle = s === 1 ? rig.ankleL : rig.ankleR;
      addMesh(thigh, limbGeometry(THIGH_LEN + 0.01, 0.08, 0.057, 12, 4, 0.005), m.rangerLeather);
      addMesh(
        thigh,
        this.revolveRings(
          [
            { y: -0.09, rx: 0.083, rz: 0.08 },
            { y: -0.078, rx: 0.084, rz: 0.081 },
          ],
          12,
        ),
        m.rangerLeatherLight,
      );
      addMesh(
        knee,
        this.revolveRings(
          [
            { y: -0.04, rx: 0.082, rz: 0.078 },
            { y: -0.012, rx: 0.087, rz: 0.083 },
            { y: 0.014, rx: 0.08, rz: 0.076 },
          ],
          14,
        ),
        m.rangerLeatherLight,
      );
      for (const y of [-0.13, -0.24]) {
        addMesh(
          knee,
          this.revolveRings(
            [
              { y, rx: 0.075, rz: 0.071 },
              { y: y + 0.016, rx: 0.077, rz: 0.073 },
            ],
            14,
          ),
          m.teal,
          false,
        );
      }
      addMesh(
        knee,
        tubeGeometry(
          [
            new THREE.Vector3(0.06, -0.02, 0.04),
            new THREE.Vector3(0.065, -0.12, 0.045),
            new THREE.Vector3(0.045, -0.2, 0.035),
          ],
          0.0022,
          12,
          3,
          false,
        ),
        m.gold,
        false,
      );
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.05, 9, 5), m.rangerLeatherLight);
      toe.scale.set(0.85, 0.4, 1.28);
      toe.position.set(0, -0.068, 0.15);
      ankle.add(toe);
      const ankleWrap = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.005, 3, 12), m.teal);
      ankleWrap.rotation.x = Math.PI / 2;
      ankleWrap.position.set(0, -0.076, 0.055);
      ankleWrap.scale.z = 1.4;
      ankle.add(ankleWrap);
    }

    // Long wind-catching cloak.
    this.addDrape(
      rig.cape,
      {
        cols: 18,
        rows: 14,
        variant: 'ranger',
        topLeft: [-0.235, 0.06, -0.035],
        topRight: [0.235, 0.06, -0.035],
        bottomLeft: [-0.36, -1.02, -0.16],
        bottomRight: [0.36, -1.02, -0.16],
        bulge: 0.075,
        foldAmp: 0.045,
        foldFreq: 8.6,
        centerLift: 0.05,
        hemWave: 0.024,
        hasColors: true,
      },
      m.rangerCloak,
    );
    this.addDrape(
      rig.cape,
      {
        cols: 18,
        rows: 14,
        variant: 'ranger',
        topLeft: [-0.235, 0.06, -0.035],
        topRight: [0.235, 0.06, -0.035],
        bottomLeft: [-0.36, -1.02, -0.16],
        bottomRight: [0.36, -1.02, -0.16],
        centerLift: 0.05,
        borderOnly: true,
        expand: 0.018,
      },
      m.tealDeep,
    );

    // Quiver and arrows on the back.
    const quiver = new THREE.Group();
    quiver.position.set(-0.145, -0.035, -0.145);
    quiver.rotation.z = 0.38;
    quiver.rotation.x = -0.12;
    rig.chest.add(quiver);
    addMesh(
      quiver,
      this.revolveRings(
        [
          { y: -0.22, rx: 0.048, rz: 0.048 },
          { y: 0.13, rx: 0.055, rz: 0.055 },
          { y: 0.17, rx: 0.05, rz: 0.05 },
        ],
        12,
      ),
      m.rangerLeather,
    );
    for (const y of [-0.18, -0.02, 0.15]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.004, 3, 12), m.rangerLeatherLight);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      quiver.add(band);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.38, 4), m.wood);
      shaft.position.set(Math.cos(a) * 0.024, 0.31, Math.sin(a) * 0.024);
      quiver.add(shaft);
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 4), i % 2 === 0 ? m.tealLight : m.gold);
      feather.position.set(Math.cos(a) * 0.032, 0.51, Math.sin(a) * 0.032);
      feather.rotation.z = Math.cos(a) * 0.18;
      feather.rotation.x = Math.sin(a) * 0.18;
      quiver.add(feather);
    }
    // Quiver strap across the chest.
    addMesh(
      rig.chest,
      tubeGeometry(
        [
          new THREE.Vector3(-0.12, 0.135, 0.068),
          new THREE.Vector3(-0.02, 0.04, 0.118),
          new THREE.Vector3(0.13, -0.05, 0.085),
        ],
        0.012,
        14,
        4,
        false,
      ),
      m.rangerLeatherLight,
    );

    // Belt dagger on the left hip.
    const dagger = new THREE.Group();
    dagger.position.set(0.12, -0.01, 0.055);
    dagger.rotation.y = 0.4;
    dagger.rotation.z = -0.22;
    rig.hips.add(dagger);
    addMesh(
      dagger,
      new THREE.BoxGeometry(0.032, 0.22, 0.02),
      m.rangerLeather,
    ).position.y = -0.1;
    const daggerGuard = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.012, 0.025), m.gold);
    daggerGuard.position.y = 0.012;
    dagger.add(daggerGuard);
    const daggerGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 6), m.rangerLeatherLight);
    daggerGrip.position.y = 0.052;
    dagger.add(daggerGrip);
    const daggerPommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), m.goldBright);
    daggerPommel.position.y = 0.095;
    dagger.add(daggerPommel);

    this.buildRangerBow(rig.weapon);
  }

  private buildRangerHood(head: THREE.Group): void {
    const m = this.mats;
    const cols = 24;
    const rows = 6;
    const frontGap = 0.62;
    const rings = [
      { y: -0.055, rx: 0.112, rz: 0.104, cz: -0.005 },
      { y: 0.0, rx: 0.138, rz: 0.128, cz: -0.006 },
      { y: 0.075, rx: 0.148, rz: 0.14, cz: -0.012 },
      { y: 0.14, rx: 0.142, rz: 0.136, cz: -0.022 },
      { y: 0.195, rx: 0.115, rz: 0.115, cz: -0.036 },
      { y: 0.245, rx: 0.074, rz: 0.085, cz: -0.055 },
      { y: 0.285, rx: 0.026, rz: 0.04, cz: -0.078 },
    ];
    const positions: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const ring = rings[r];
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const theta = lerp(frontGap, TAU - frontGap, u);
        const wobble = 1 + 0.018 * Math.sin(u * 19 + r * 1.7);
        positions.push(
          Math.sin(theta) * ring.rx * wobble,
          ring.y + 0.006 * Math.sin(u * 11 + r),
          ring.cz + Math.cos(theta) * ring.rz * wobble,
        );
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = (r + 1) * (cols + 1) + c;
        const cc = (r + 1) * (cols + 1) + c + 1;
        const d = r * (cols + 1) + c + 1;
        indices.push(a, b, cc, a, cc, d);
      }
    }
    const hoodGeo = new THREE.BufferGeometry();
    hoodGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    hoodGeo.setIndex(indices);
    hoodGeo.computeVertexNormals();
    addMesh(this.rigs.ranger.head, hoodGeo, m.teal);
    // Lining visible at the brim.
    addMesh(this.rigs.ranger.head, hoodGeo.clone(), m.hoodLining).scale.setScalar(0.985);
    // Front opening brim.
    for (const side of [0, 1]) {
      const pts: THREE.Vector3[] = [];
      const theta = side === 0 ? frontGap : TAU - frontGap;
      for (const ring of rings) {
        pts.push(new THREE.Vector3(Math.sin(theta) * ring.rx, ring.y, ring.cz + Math.cos(theta) * ring.rz));
      }
      addMesh(this.rigs.ranger.head, tubeGeometry(pts, 0.006, 20, 4, false), m.tealLight, false);
    }
    // Soft pointed tail behind the hood.
    addMesh(
      this.rigs.ranger.head,
      tubeGeometry(
        [
          new THREE.Vector3(0, 0.265, -0.11),
          new THREE.Vector3(0, 0.22, -0.17),
          new THREE.Vector3(0, 0.15, -0.2),
        ],
        0.028,
        16,
        5,
        false,
      ),
      m.tealDeep,
    );
    // Throat clasp.
    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), m.gold);
    clasp.scale.set(1, 1.4, 0.5);
    clasp.position.set(0, 0.06, 0.135);
    this.rigs.ranger.head.add(clasp);
  }

  private buildRangerBow(group: THREE.Group): void {
    const m = this.mats;
    const bow = new THREE.Group();
    bow.rotation.y = 0;
    group.add(bow);
    const limbPoints = [
      new THREE.Vector3(0, -0.62, 0.025),
      new THREE.Vector3(0, -0.48, -0.045),
      new THREE.Vector3(0, -0.29, -0.085),
      new THREE.Vector3(0, -0.11, -0.03),
      new THREE.Vector3(0, 0, 0),
    ];
    const upper = limbPoints
      .map((p) => new THREE.Vector3(p.x, -p.y, p.z))
      .reverse();
    addMesh(bow, taperedTubeGeometry(limbPoints, 0.022, 0.01, 24, 6, false, 1, 1.05), m.wood);
    addMesh(bow, taperedTubeGeometry(upper, 0.01, 0.022, 24, 6, false, 1, 1.05), m.wood);
    // Riser and leather grip.
    addMesh(
      bow,
      this.revolveRings(
        [
          { y: -0.115, rx: 0.024, rz: 0.024 },
          { y: -0.09, rx: 0.03, rz: 0.027 },
          { y: 0.09, rx: 0.03, rz: 0.027 },
          { y: 0.115, rx: 0.024, rz: 0.024 },
        ],
        12,
      ),
      m.rangerLeather,
    );
    addMesh(
      bow,
      this.revolveRings(
        [
          { y: -0.09, rx: 0.026, rz: 0.024 },
          { y: 0.09, rx: 0.026, rz: 0.024 },
        ],
        12,
      ),
      m.rangerLeatherLight,
    );
    for (const y of [-0.145, -0.075, 0.075, 0.145]) {
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 4, 14), m.gold);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = y;
      bow.add(cuff);
    }
    // Gold limb bands and teal wraps.
    for (const y of [-0.38, 0.38]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.004, 4, 12), y > 0 ? m.gold : m.tealLight);
      band.position.set(0, y, -0.08);
      band.rotation.x = Math.PI / 2;
      bow.add(band);
    }
    // Recurve tips.
    for (const s of [1, -1] as const) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.065, 5), m.goldBright);
      tip.position.set(0, s * 0.63, 0.025);
      tip.rotation.x = s * 0.35;
      bow.add(tip);
    }
    // String.
    this.rangerString = addMesh(
      bow,
      taperedTubeGeometry(
        [
          new THREE.Vector3(0, -0.62, 0.018),
          new THREE.Vector3(0, 0, 0.02),
          new THREE.Vector3(0, 0.62, 0.018),
        ],
        0.0022,
        0.0022,
        16,
        3,
        false,
        1,
        1,
      ),
      m.rangerLeatherLight,
      false,
    );
    // Two dynamic string halves and a nocked arrow. The apex is driven from
    // the ranger's right-hand grip each frame at draw time.
    this.rangerDrawString = new THREE.Group();
    this.rangerDrawString.visible = false;
    bow.add(this.rangerDrawString);
    const stringGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 1, 4, 1, true);
    this.rangerDrawTop = new THREE.Mesh(stringGeo, m.rangerLeatherLight);
    this.rangerDrawTop.userData.noMerge = true;
    this.rangerDrawTop.castShadow = false;
    this.rangerDrawString.add(this.rangerDrawTop);
    this.rangerDrawBottom = new THREE.Mesh(stringGeo.clone(), m.rangerLeatherLight);
    this.rangerDrawBottom.userData.noMerge = true;
    this.rangerDrawBottom.castShadow = false;
    this.rangerDrawString.add(this.rangerDrawBottom);
    const arrow = new THREE.Group();
    arrow.visible = false;
    bow.add(arrow);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.62, 5), m.rangerLeatherLight);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.31;
    arrow.add(shaft);
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.085, 4), m.blade);
    arrowHead.rotation.x = Math.PI / 2;
    arrowHead.position.z = 0.66;
    arrow.add(arrowHead);
    const nock = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), m.aether);
    nock.scale.set(0.6, 1.2, 0.45);
    nock.position.z = 0.006;
    arrow.add(nock);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.085, 4), i === 0 ? m.gold : m.tealLight);
      feather.rotation.x = -Math.PI / 2;
      feather.rotation.z = a;
      feather.position.set(Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.035);
      arrow.add(feather);
    }
    this.rangerArrow = arrow;
    // Teal wind ribbon tied below the grip.
    addMesh(
      bow,
      ribbonGeometry({
        length: 0.28,
        widthTop: 0.022,
        widthBottom: 0.008,
        rows: 3,
        columns: 2,
        ridge: 0.002,
        curveZ: 0.075,
      }),
      m.tealLight,
      false,
    ).position.set(0.018, -0.06, -0.01);
    // Aether focus at the grip.
    const focus = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), m.aether);
    focus.scale.set(0.7, 1.3, 0.5);
    focus.position.set(0, 0.02, 0.026);
    bow.add(focus);
  }

  private buildHandGlow(): void {
    const m = this.mats;
    this.palmGlow = new THREE.Group();
    this.palmGlow.position.set(0, -0.07, 0.038);
    this.wristL.add(this.palmGlow);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 9, 6), m.palmRune);
    this.palmGlow.add(orb);
    const rune = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0021, 3, 16), m.palmRune);
    rune.position.z = 0.006;
    this.palmGlow.add(rune);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.0028, 0), m.palmRune);
      dot.position.set(Math.cos(a) * 0.023, Math.sin(a) * 0.023, 0.005);
      this.palmGlow.add(dot);
    }
    this.palmGlow.visible = false;
  }

  private revolveRings(
    rings: Array<{ y: number; rx: number; rz: number; cx?: number; cz?: number }>,
    segments: number,
    capBottom = false,
    capTop = false,
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const cx = r.cx ?? 0;
      const cz = r.cz ?? 0;
      for (let j = 0; j < segments; j++) {
        const a = (j / segments) * TAU;
        positions.push(cx + Math.sin(a) * r.rx, r.y, cz + Math.cos(a) * r.rz);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < segments; j++) {
        const j2 = (j + 1) % segments;
        const a = i * segments + j;
        const b = i * segments + j2;
        const c = (i + 1) * segments + j2;
        const d = (i + 1) * segments + j;
        indices.push(a, b, c, a, c, d);
      }
    }
    // Caps.
    if (capBottom) {
      const c0 = rings[0];
      const center = positions.length / 3;
      positions.push(c0.cx ?? 0, c0.y, c0.cz ?? 0);
      for (let j = 0; j < segments; j++) {
        const j2 = (j + 1) % segments;
        indices.push(center, j2, j);
      }
    }
    if (capTop) {
      const c1 = rings[rings.length - 1];
      const center = positions.length / 3;
      positions.push(c1.cx ?? 0, c1.y, c1.cz ?? 0);
      const base = (rings.length - 1) * segments;
      for (let j = 0; j < segments; j++) {
        const j2 = (j + 1) % segments;
        indices.push(center, base + j, base + j2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // =========================================================================
  // Public API
  // =========================================================================

  setFacing(yaw: number, immediate = false): void {
    this.targetFacing = yaw;
    if (immediate) {
      this.currentFacing = yaw;
      this.root.rotation.y = yaw;
      this.turnRate = 0;
    }
  }

  cast(kind: CastKind): void {
    this.startCast(kind, true);
  }

  hurt(): void {
    this.startHurt(true);
  }

  private startCast(kind: CastKind, immediate: boolean): void {
    this.castKind = kind;
    this.castTime = 0;
    this.castDuration = CAST_DURATION[kind];
    this.castActive = true;
    this.castSpin = 0;
    // A tiny immediate brace so even a call without an update reads as an event.
    this.castW = Math.max(this.castW, 0.32);
    this.spellGlow = Math.max(this.spellGlow, 0.35);
    if (immediate) {
      this.evaluatePose();
    }
  }

  private startHurt(immediate: boolean): void {
    this.hurtActive = true;
    this.hurtTime = 0;
    this.hurtW = 1;
    this.blinkT = 1;
    if (immediate) this.evaluatePose();
  }

  setTransparent(alpha: number): void {
    this.alphaApplied = applyFade(this.fadeEntries, alpha, this.alphaApplied);
    // Glow materials are re-authored every frame; keep them in sync.
    this.evaluateEffects(0);
  }

  update(dt: number, elapsed: number, motion: MageMotion): void {
    dt = clamp(dt, 0, 1 / 20);
    this.lastElapsed = elapsed;
    this.lastMotion.speed = motion.speed;
    this.lastMotion.casting = motion.casting;
    this.lastMotion.hurt = motion.hurt;

    // External state triggers (idempotent per state change).
    if (motion.casting !== null) {
      if (motion.casting !== this.motionCastLast) {
        if (!(this.castActive && this.castKind === motion.casting)) {
          this.startCast(motion.casting, false);
        }
        this.motionCastLast = motion.casting;
      }
    } else {
      this.motionCastLast = null;
    }
    if (motion.hurt && !this.motionHurtLast && !this.hurtActive) this.startHurt(false);
    this.motionHurtLast = motion.hurt;

    // Facing: shortest-angle damped turn.
    const beforeFacing = this.currentFacing;
    const delta = wrapAngle(this.targetFacing - this.currentFacing);
    if (Math.abs(delta) > 0.0001) {
      this.currentFacing += delta * (1 - Math.exp(-9 * dt));
      this.root.rotation.y = this.currentFacing;
    }
    if (dt > 0.00001) {
      const rawTurn = wrapAngle(this.currentFacing - beforeFacing) / dt;
      this.turnRate = damp(this.turnRate, clamp(rawTurn, -7, 7), 7, dt);
    }

    // Locomotion weights. Flight folds the gait down so high air speed reads as
    // levitation rather than a jog, while speedSmoothed keeps cloth streaming.
    this.speedSmoothed = damp(this.speedSmoothed, Math.max(0, motion.speed), 10, dt);
    const speed = this.speedSmoothed;
    this.flightW = damp(this.flightW, clamp(motion.flight ?? 0, 0, 1), 4.2, dt);
    this.flightBank = damp(this.flightBank, clamp(motion.flightBank ?? 0, -1.4, 1.4), 3.6, dt);
    this.flightPitch = damp(this.flightPitch, clamp(motion.flightPitch ?? 0, -1.2, 1.2), 4.0, dt);
    const gait = 1 - 0.92 * smoothstep(0, 0.85, this.flightW);
    this.moveW = damp(this.moveW, clamp(speed / 1.35, 0, 1) * gait, 8, dt);
    this.runW = damp(this.runW, clamp((speed - 2.5) / 2.3, 0, 1) * gait, 5.5, dt);
    this.stanceW = damp(this.stanceW, 1, 3.4, dt);
    this.airW = damp(this.airW, clamp(motion.air ?? 0, 0, 1), (motion.air ?? 0) > this.airW ? 16 : 22, dt);
    this.airRise = damp(this.airRise, clamp((motion.airVelocity ?? 0) / 5, -1, 1), 10, dt);
    this.lungeW = damp(this.lungeW, clamp(motion.lunge ?? 0, 0, 1), (motion.lunge ?? 0) > this.lungeW ? 30 : 9, dt);

    const stride = lerp(0.92, 1.6, this.runW);
    if (speed > 0.035 && this.flightW < 0.985) {
      const strideScale = 1 - 0.86 * smoothstep(0.1, 0.9, this.flightW);
      this.walkPhase = (this.walkPhase + dt * TAU * 0.62 * speed * strideScale / stride) % TAU;
    }

    // Cast clock.
    if (this.castActive) {
      this.castTime += dt;
      if (this.castTime >= this.castDuration) {
        this.castTime = this.castDuration;
        this.castActive = false;
      }
    }
    this.castW = damp(this.castW, this.castActive ? 1 : 0, this.castActive ? 13 : 6.5, dt);
    if (!this.castActive && this.castW < 0.015) {
      this.castW = 0;
      this.castKind = null;
      this.castSpin = 0;
    }

    // Hurt clock.
    if (this.hurtActive) {
      this.hurtTime += dt;
      const hp = this.hurtTime;
      this.hurtW = 1 - smoothstep(0, 0.5, hp);
      if (hp >= 0.55) {
        this.hurtActive = false;
        this.hurtW = 0;
      }
    }

    // Blink timer.
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkSeed = (this.blinkSeed * 1664525 + 1013904223) >>> 0;
      this.blinkTimer = 2.2 + hash01(this.blinkSeed * 0.0000001) * 3.4;
      this.blinkT = 1;
    }
    if (this.blinkT > 0) this.blinkT = Math.max(0, this.blinkT - dt / 0.145);
    let blink = this.blinkT > 0 ? Math.sin(Math.PI * (1 - this.blinkT)) : 0;
    blink = Math.max(blink, this.hurtW * 0.82);
    this.blinkAmount = blink;

    // Wandering gaze while idle.
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookSeed = (this.lookSeed * 1103515245 + 12345) >>> 0;
      const r1 = hash01(this.lookSeed * 0.000001);
      const r2 = hash01(this.lookSeed * 0.000001 + 7.1);
      this.lookTargetYaw = (r1 * 2 - 1) * 0.38;
      this.lookTargetPitch = (r2 * 2 - 1) * 0.06;
      this.lookTimer = 2.2 + r2 * 3.1;
    }
    const lookInfluence = (1 - this.moveW * 0.88) * (1 - this.castW * 0.9);
    this.lookYaw = damp(this.lookYaw, this.lookTargetYaw * lookInfluence, 2.2, dt);
    this.lookPitch = damp(this.lookPitch, this.lookTargetPitch * lookInfluence, 2.0, dt);

    this.updateSecondary(dt, elapsed);
    this.evaluatePose();
  }

  // =========================================================================
  // Pose
  // =========================================================================

  /**
   * Pull the draw wrist to a cheek anchor with a two-bone solve. The string
   * and nocked arrow are then rebuilt from that actual hand point, so the
   * silhouette always reads as a connected archery pose rather than a raised
   * hand.
   */
  private poseRangerDrawArm(weight: number, release: number): void {
    // Cheek anchor at full draw, then a controlled return to the ribs after
    // the loose. Keeping the hand on IK through recovery prevents the elbow
    // from snapping to the old cast pose.
    this.ikTarget.set(
      this.activeHero === 'elian' ? -0.124 : -0.114,
      this.activeHero === 'elian' ? 0.006 : 0.012,
      this.activeHero === 'elian' ? 0.074 : 0.064,
    );
    this.head.localToWorld(this.ikTarget);
    if (release > 0) {
      this.ikRest.set(
        this.activeHero === 'elian' ? -0.27 : -0.24,
        this.activeHero === 'elian' ? -0.25 : -0.23,
        0.075,
      );
      this.chest.localToWorld(this.ikRest);
      this.ikTarget.lerp(this.ikRest, release);
    }
    this.upperArmR.getWorldPosition(this.ikShoulder);
    this.ikAxis.subVectors(this.ikTarget, this.ikShoulder);
    let dist = this.ikAxis.length();
    if (dist < 0.0001) return;
    this.ikAxis.multiplyScalar(1 / dist);
    dist = clamp(dist, Math.abs(UPPER_ARM - FOREARM) + 0.01, UPPER_ARM + FOREARM - 0.004);
    const along = (UPPER_ARM * UPPER_ARM - FOREARM * FOREARM + dist * dist) / (2 * dist);
    const height = Math.sqrt(Math.max(0, UPPER_ARM * UPPER_ARM - along * along));
    this.ikBase.copy(this.ikShoulder).addScaledVector(this.ikAxis, along);
    // High, outward elbow: the classic archer's draw triangle.
    this.ikBend.set(-0.92, 0.46, -0.18).applyQuaternion(this.root.quaternion);
    this.ikBend.addScaledVector(this.ikAxis, -this.ikBend.dot(this.ikAxis));
    if (this.ikBend.lengthSq() > 0.000001) this.ikBend.normalize();
    this.ikElbow.copy(this.ikBase).addScaledVector(this.ikBend, height);

    this.ikDir.subVectors(this.ikElbow, this.ikShoulder).normalize();
    this.ikUpperQuat.setFromUnitVectors(this.ikUp, this.ikDir);
    this.ikTmpQuat.copy(this.ikUpperQuat);
    this.ikDir.subVectors(this.ikTarget, this.ikElbow).normalize();
    this.ikLowerQuat.setFromUnitVectors(this.ikUp, this.ikDir);
    this.ikElbowQuat.copy(this.ikTmpQuat).invert().multiply(this.ikLowerQuat);
    this.clavicleR.getWorldQuaternion(this.ikParentQuat).invert();
    this.ikUpperQuat.premultiply(this.ikParentQuat);

    this.ikStartQuat.copy(this.upperArmR.quaternion);
    this.upperArmR.quaternion.copy(this.ikStartQuat).slerp(this.ikUpperQuat, weight);
    this.ikStartQuat.copy(this.elbowR.quaternion);
    this.elbowR.quaternion.copy(this.ikStartQuat).slerp(this.ikElbowQuat, weight);
  }

  private setDrawStringSegment(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    this.drawDir.subVectors(b, a);
    const length = this.drawDir.length();
    if (length < 0.0001) return;
    this.drawDir.multiplyScalar(1 / length);
    this.drawMid.copy(a).addScaledVector(this.drawDir, length * 0.5);
    mesh.position.copy(this.drawMid);
    mesh.quaternion.setFromUnitVectors(this._stringUp, this.drawDir);
    mesh.scale.set(1, length, 1);
  }

  private updateRangerDrawRig(): void {
    // Grip point in bow-local space.
    this.rangerDrawGrip.getWorldPosition(this.drawApex);
    this.rangerBow.worldToLocal(this.drawApex);
    this.drawTipA.set(0, 0.62, 0.018);
    this.drawTipB.set(0, -0.62, 0.018);
    this.setDrawStringSegment(this.rangerDrawTop, this.drawTipA, this.drawApex);
    this.setDrawStringSegment(this.rangerDrawBottom, this.drawTipB, this.drawApex);
    // Arrow: tail at the hand, tip on the bow grip / aim line.
    this.drawDir.set(0, 0, 0.02).sub(this.drawApex);
    const dist = this.drawDir.length();
    if (dist > 0.0001) this.drawDir.multiplyScalar(1 / dist);
    this.rangerArrow.position.copy(this.drawApex);
    this.rangerArrow.quaternion.setFromUnitVectors(this.ikForward, this.drawDir);
    this.rangerArrow.scale.set(1, 1, Math.max(0.2, dist / 0.69));
  }

  private evaluatePose(): void {
    const t = this.lastElapsed;
    const move = this.moveW;
    const run = this.runW;
    const idle = clamp(1 - move, 0, 1);
    const speedN = clamp(this.speedSmoothed / 4.8, 0, 1);
    const breath = Math.sin(t * 1.32);
    const breath2 = Math.sin(t * 1.32 - 0.55);
    const phase = this.walkPhase;
    const castW = this.castW;
    const h = this.hurtW;
    const maleHero = this.activeHero === 'elian';
    const sway = maleHero ? 0.72 : 1;
    const idleSway = maleHero ? 0.72 : 1;

    // ---- base locomotion -------------------------------------------------
    let hipX =
      idle * (0.016 * idleSway * Math.sin(t * 0.48) + 0.005 * idleSway * Math.sin(t * 0.21)) +
      move * 0.016 * sway * Math.sin(phase + 0.35) +
      run * 0.006 * sway * Math.sin(phase + 0.2);
    let hipY =
      HIP_Y -
      (maleHero ? 0.008 : 0) +
      idle * 0.002 * breath -
      move * (0.008 + 0.01 * run) +
      move * (0.012 + 0.026 * run) * Math.cos(2 * phase + Math.PI);
    let hipZ = move * 0.008;
    const turnBank = clamp(this.turnRate * 0.016, -0.09, 0.09);
    let hipYaw = move * 0.08 * sway * Math.sin(phase) + idle * 0.018 * idleSway * Math.sin(t * 0.31);
    let hipRoll =
      idle * 0.018 * idleSway * Math.sin(t * 0.47 + 0.5) +
      move * 0.022 * sway * Math.sin(phase + 0.4) +
      turnBank;
    let hipPitch = move * 0.015 + run * 0.04;
    let torsoYaw = move * 0.042 * sway * Math.sin(phase - 0.08) + idle * 0.012 * idleSway * Math.sin(t * 0.27 + 1.1);
    let torsoPitch = move * 0.03 + run * 0.075 + breath * 0.007 * idle;
    let torsoRoll = -hipRoll * 0.3 + idle * 0.008 * idleSway * Math.sin(t * 0.42 + 1.3) + move * 0.008 * sway * Math.sin(phase + 1);
    let chestYaw = move * -0.118 * sway * Math.sin(phase - 0.16) + idle * 0.016 * idleSway * Math.sin(t * 0.22);
    let chestPitch = move * 0.018 + run * 0.095 + breath * (0.012 * idle + 0.006);
    let chestRoll = -hipRoll * 0.34 + idle * 0.007 * idleSway * Math.sin(t * 0.4 + 2) - turnBank * 0.25;
    let neckYaw = -chestYaw * 0.28;
    let neckPitch = -chestPitch * 0.22 + breath2 * 0.008;
    let neckRoll = -chestRoll * 0.3;
    let headYaw = -chestYaw * 0.55 - torsoYaw * 0.25 + this.lookYaw;
    let headPitch = -chestPitch * 0.55 - torsoPitch * 0.2 + this.lookPitch + breath2 * 0.006;
    let headRoll =
      -chestRoll * 0.3 +
      idle * idleSway * (0.009 * Math.sin(t * 0.37 + 0.4) + 0.006 * Math.sin(t * 0.17 + 1.8));

    // Arms. Right holds the staff; left is free.
    let armLUpperX =
      -0.015 +
      0.46 * Math.sin(phase - 0.18) * move +
      0.03 * Math.sin(t * 0.7) * idle;
    let armLUpperY = 0.04;
    let armLUpperZ = 0.11 + 0.008 * breath * idle;
    let armLElbowX = -(
      0.3 +
      0.3 * move +
      0.18 * Math.max(0, -Math.sin(phase - 0.22)) * move
    );
    let armLElbowZ = 0.03;
    let armLWristX = 0.06 + 0.08 * Math.sin(phase - 0.5) * move;
    let armLWristZ = 0.02;
    let armRUpperX = 0.02 - 0.13 * Math.sin(phase - 0.13) * move;
    let armRUpperY = -0.05;
    let armRUpperZ = -0.095 - 0.012 * breath * idle;
    let armRElbowX = -(0.37 + 0.07 * run) - 0.02 * Math.sin(phase - 0.15) * move;
    let armRElbowZ = -0.015;
    let armRWristX = 0.13 + 0.015 * Math.sin(phase - 0.4) * move;
    let armRWristZ = -0.03;
    let clavLZ = 0.018 + breath * 0.006 * idle;
    let clavRZ = -0.018 - breath * 0.006 * idle;
    let staffPitch = 0.035 + 0.012 * Math.sin(t * 0.58) + run * 0.16 + move * 0.018;
    let staffRoll = 0.012 * Math.sin(t * 0.44) - run * 0.035;
    let staffYaw = 0.03 * Math.sin(t * 0.33);

    // ---- class stance ----------------------------------------------------
    const stance = this.stanceW;
    let stanceFootLZ = 0;
    let stanceFootRZ = 0;
    let stanceWidth = 0.016;
    if (this.activeClass === 'warrior') {
      hipX += 0.006 * stance;
      hipY -= 0.032 * stance;
      hipYaw += 0.025 * stance;
      chestYaw += 0.045 * stance;
      chestPitch += 0.03 * stance;
      headYaw -= 0.04 * stance;
      headPitch -= 0.012 * stance;
      armLUpperX += -0.52 * stance;
      armLUpperZ += 0.18 * stance;
      armLElbowX += -1.02 * stance;
      armLWristX += 0.1 * stance;
      armRUpperX += 0.06 * stance;
      armRUpperZ += -0.26 * stance;
      armRElbowX += -0.3 * stance;
      armRWristX += 0.08 * stance;
      stanceFootLZ = 0.075 * stance;
      stanceFootRZ = -0.062 * stance;
      stanceWidth = lerp(0.016, 0.082, stance);
    } else if (this.activeClass === 'ranger') {
      hipY -= 0.008 * stance;
      hipX -= 0.004 * stance;
      hipYaw -= 0.035 * stance;
      chestYaw += 0.1 * stance;
      chestRoll -= 0.018 * stance;
      headYaw -= 0.06 * stance;
      headRoll += 0.016 * stance;
      armLUpperX += -0.46 * stance;
      armLUpperZ += 0.54 * stance;
      armLElbowX += -0.46 * stance;
      armLWristX += 0.12 * stance;
      armLWristZ += 0.08 * stance;
      armRUpperX += -0.04 * stance;
      armRUpperZ += -0.2 * stance;
      armRElbowX += -0.62 * stance;
      armRWristX += 0.22 * stance;
      stanceFootLZ = 0.028 * stance;
      stanceFootRZ = -0.055 * stance;
      stanceWidth = lerp(0.016, 0.04, stance);
    } else {
      hipX -= 0.004 * stance;
      hipRoll += 0.012 * stance;
      chestPitch -= 0.008 * stance;
      headRoll += 0.016 * stance;
      armLWristX += 0.04 * stance;
      stanceFootLZ = 0.008 * stance;
      stanceFootRZ = -0.035 * stance;
      stanceWidth = lerp(0.014, 0.022, stance);
    }
    if (maleHero) {
      stanceWidth += 0.01;
      stanceFootLZ += 0.012 * stance;
      stanceFootRZ -= 0.01 * stance;
    }

    // Cast deltas (additive, so transitions are always smooth).
    let dHipX = 0;
    let dHipY = 0;
    let dHipZ = 0;
    let dHipYaw = 0;
    let dHipRoll = 0;
    let dHipPitch = 0;
    let dTorsoYaw = 0;
    let dTorsoPitch = 0;
    let dTorsoRoll = 0;
    let dChestYaw = 0;
    let dChestPitch = 0;
    let dChestRoll = 0;
    let dNeckYaw = 0;
    let dNeckPitch = 0;
    let dHeadYaw = 0;
    let dHeadPitch = 0;
    let dHeadRoll = 0;
    let dClavLZ = 0;
    let dClavRZ = 0;
    let dArmLUpperX = 0;
    let dArmLUpperY = 0;
    let dArmLUpperZ = 0;
    let dArmLElbowX = 0;
    let dArmLElbowZ = 0;
    let dArmLWristX = 0;
    let dArmLWristZ = 0;
    let dArmRUpperX = 0;
    let dArmRUpperY = 0;
    let dArmRUpperZ = 0;
    let dArmRElbowX = 0;
    let dArmRElbowZ = 0;
    let dArmRWristX = 0;
    let dArmRWristZ = 0;
    let dStaffPitch = 0;
    let dStaffRoll = 0;
    let dStaffYaw = 0;
    let dFootLZ = 0;
    let dFootRZ = 0;
    let dFootLY = 0;
    let dFootRY = 0;
    let dFootLPitch = 0;
    let dFootRPitch = 0;
    let dSpin = 0;
    let spell = 0;
    let palm = 0;
    let bowDraw = 0;

    if (this.castKind !== null && castW > 0.001) {
      const ct = this.castTime;
      if (this.castKind === 'bolt') {
        if (this.activeClass === 'warrior') {
          const wind = smoothstep(0.0, 0.28, ct) * (1 - smoothstep(0.3, 0.44, ct));
          const rel = smoothstep(0.3, 0.45, ct) * (1 - smoothstep(0.64, 0.9, ct));
          const step = smoothstep(0, 0.24, ct) * (1 - smoothstep(0.72, 0.94, ct));
          dHipYaw += -0.18 * wind + 0.3 * rel;
          dHipZ += -0.035 * wind + 0.06 * rel;
          dHipY += -0.028 * wind + 0.008 * rel;
          dChestYaw += -0.48 * wind + 0.55 * rel;
          dChestPitch += -0.03 * wind + 0.1 * rel;
          dChestRoll += 0.06 * wind - 0.05 * rel;
          dHeadYaw += 0.4 * wind - 0.22 * rel;
          dHeadPitch += -0.02 * wind + 0.05 * rel;
          dArmRUpperX += -0.5 * wind - 0.05 * rel;
          dArmRUpperY += 0.1 * wind - 0.14 * rel;
          dArmRUpperZ += 0.18 * wind - 0.3 * rel;
          dArmRElbowX += -0.35 * wind + 0.15 * rel;
          dArmRWristX += 0.1 * wind;
          dArmLUpperX += -0.12 * wind;
          dArmLElbowX += -0.08 * wind;
          dStaffPitch += -0.45 * wind + 0.55 * rel;
          dStaffRoll += -0.7 * wind + 1.7 * rel;
          dStaffYaw += 0.15 * rel;
          dFootLZ += 0.08 * step;
          dFootRZ += -0.05 * step;
          spell = Math.max(spell, 0.18 * rel);
        } else if (this.activeClass === 'ranger') {
          const draw = smoothstep(0.04, 0.28, ct) * (1 - smoothstep(0.46, 0.6, ct));
          const loose = smoothstep(0.44, 0.52, ct) * (1 - smoothstep(0.56, 0.72, ct));
          bowDraw = draw;
          dHipYaw += 0.05 * draw;
          dHipZ += -0.02 * draw;
          dChestYaw += 0.18 * draw - 0.05 * loose;
          dChestPitch += -0.035 * draw;
          dChestRoll += -0.02 * draw;
          dHeadYaw += -0.16 * draw + 0.04 * loose;
          dHeadPitch += 0.012 * draw;
          dArmLUpperX += -0.825 * draw - 0.1 * loose;
          dArmLUpperZ += -0.47 * draw;
          dArmLElbowX += 0.4 * draw;
          dArmLWristX += 0.02 * draw;
          dArmRUpperX += -0.58 * draw - 0.16 * loose;
          dArmRUpperZ += -0.48 * draw + 0.1 * loose;
          dArmRElbowX += -1.32 * draw + 0.42 * loose;
          dArmRWristX += 0.16 * draw + 0.22 * loose;
          dArmRWristZ += -0.16 * loose;
          dFootLZ += 0.035 * draw;
          dFootRZ += -0.025 * draw;
          spell = Math.max(spell, 0.24 * loose);
        } else {
          const wind = smoothstep(0.0, 0.3, ct) * (1 - smoothstep(0.34, 0.47, ct));
          const rel = smoothstep(0.34, 0.45, ct) * (1 - smoothstep(0.62, 0.9, ct));
          dHipYaw += -0.16 * wind + 0.09 * rel;
          dHipZ += -0.025 * wind + 0.045 * rel;
          dHipY += -0.016 * wind;
          dChestYaw += -0.38 * wind + 0.24 * rel;
          dChestPitch += -0.07 * wind + 0.1 * rel;
          dChestRoll += 0.04 * wind - 0.03 * rel;
          dHeadYaw += 0.27 * wind - 0.08 * rel;
          dHeadPitch += -0.02 * wind + 0.04 * rel;
          dArmRUpperX += -0.5 * wind - 0.17 * rel;
          dArmRUpperZ += -0.34 * wind + 0.2 * rel;
          dArmRElbowX += -0.72 * wind + 0.54 * rel;
          dArmRWristX += 0.14 * wind;
          dArmLUpperX += -0.47 * wind - 0.82 * rel;
          dArmLUpperZ += -0.44 * wind - 0.04 * rel;
          dArmLElbowX += -0.82 * wind + 0.34 * rel;
          dArmLWristX += -0.16 * wind - 0.36 * rel;
          dStaffPitch += -0.78 * wind + 1.3 * rel;
          dStaffRoll += 0.16 * wind - 0.24 * rel;
          dStaffYaw += 0.1 * rel;
          const step = smoothstep(0, 0.25, ct) * (1 - smoothstep(0.72, 0.94, ct));
          dFootLZ += 0.1 * step;
          dFootRZ += -0.045 * step;
          spell = Math.max(spell, rel);
          palm = Math.max(palm, rel);
        }
      } else if (this.castKind === 'nova') {
        const gather = smoothstep(0.01, 0.28, ct) * (1 - smoothstep(0.36, 0.52, ct));
        const spinE = smoothstep(0.32, 0.5, ct) * (1 - smoothstep(0.8, 0.96, ct));
        const burst = smoothstep(0.76, 0.92, ct) * (1 - smoothstep(1.15, 1.5, ct));
        dSpin = TAU * smootherstep(0.36, 0.86, ct);
        dHipY -= 0.055 * gather;
        dHipY += 0.028 * spinE;
        dChestPitch += 0.26 * gather - 0.19 * burst;
        dChestYaw += -0.11 * gather + 0.08 * burst;
        dHeadPitch += 0.12 * gather - 0.2 * burst;
        dHeadYaw += 0.08 * gather;
        dArmRUpperX += 0.13 * gather - 0.44 * burst;
        dArmRUpperZ += -0.3 * gather + 0.62 * burst;
        dArmRElbowX += -0.55 * gather + 0.3 * burst;
        dArmRWristX += -0.1 * gather;
        dArmLUpperX += 0.03 * gather - 0.7 * burst;
        dArmLUpperZ += -0.52 * gather + 0.92 * burst;
        dArmLElbowX += -0.72 * gather + 0.25 * burst;
        dArmLWristX += -0.1 * gather - 0.2 * burst;
        dStaffPitch += 0.85 * gather - 0.34 * burst;
        dStaffRoll += -0.58 * gather + 0.52 * burst;
        dFootLY += 0.07 * spinE;
        dFootLZ += 0.09 * spinE;
        dFootRY += 0.02 * spinE;
        dFootLPitch += 0.3 * spinE;
        dFootRPitch += 0.16 * spinE;
        spell = Math.max(spell, gather * 0.55, burst);
        palm = Math.max(palm, burst * 0.9, gather * 0.4);
      } else if (this.castKind === 'beam') {
        const brace = smoothstep(0.01, 0.22, ct) * (1 - smoothstep(0.68, 1.08, ct));
        const thrust = smoothstep(0.22, 0.34, ct) * (1 - smoothstep(0.72, 1.12, ct));
        const channel = smoothstep(0.3, 0.38, ct) * (1 - smoothstep(0.68, 0.86, ct));
        const shake = Math.sin(ct * 28) * 0.008 * channel;
        dHipY -= 0.038 * brace;
        dHipZ += -0.04 * brace + 0.05 * thrust;
        dChestPitch += 0.16 * brace + 0.13 * thrust + shake;
        dChestYaw += -0.07 * brace + 0.035 * thrust;
        dHeadPitch += 0.055 * brace + 0.07 * thrust;
        dArmRUpperX += -0.98 * brace - 0.18 * thrust;
        dArmRUpperZ += -0.06 * brace + 0.03 * thrust;
        dArmRElbowX += -0.26 * brace + 0.42 * thrust;
        dArmRWristX += -0.05 * brace;
        dArmLUpperX += -0.88 * brace - 0.3 * thrust;
        dArmLUpperZ += -0.3 * brace - 0.04 * thrust;
        dArmLElbowX += -0.36 * brace + 0.5 * thrust;
        dArmLWristX += -0.3 * brace - 0.1 * thrust;
        dStaffPitch += 0.56 * brace + 0.88 * thrust;
        dStaffRoll += 0.04 * brace;
        dFootLZ += 0.09 * brace;
        dFootRZ -= 0.075 * brace;
        spell = Math.max(spell, thrust, channel * 0.55);
        palm = Math.max(palm, thrust);
      } else {
        const plant = smoothstep(0.0, 0.24, ct) * (1 - smoothstep(1.16, 1.55, ct));
        const reach = smoothstep(0.28, 0.8, ct) * (1 - smoothstep(1.05, 1.45, ct));
        const hover = reach * (0.5 + 0.5 * Math.sin(ct * 2.4));
        dHipY += 0.012 * plant;
        dChestPitch += -0.05 * plant - 0.09 * reach;
        dChestYaw += 0.07 * plant;
        dHeadPitch += -0.08 * plant - 0.19 * reach;
        dHeadYaw += -0.04 * plant;
        dArmRUpperX += -0.12 * plant;
        dArmRElbowX += -0.05 * plant;
        dArmLUpperX += -0.4 * plant - 1.48 * reach;
        dArmLUpperZ += 0.2 * plant + 0.3 * reach;
        dArmLElbowX += -0.25 * plant - 0.15 * reach;
        dArmLWristX += -0.15 * plant - 0.25 * reach;
        dArmLWristZ += 0.1 * reach;
        dStaffPitch += 0.02 * plant;
        dFootLZ += 0.02 * plant;
        dFootRZ -= 0.02 * plant;
        spell = Math.max(spell, 0.35 * plant, 0.62 * reach + hover * 0.1);
        palm = Math.max(palm, reach);
      }
    }

    // Hurt jolt.
    if (h > 0.001) {
      const snap = Math.sin(this.hurtTime * 27) * 0.06 * h;
      dChestPitch += -0.29 * h + snap;
      dChestYaw += 0.2 * h;
      dChestRoll += -0.1 * h;
      dHipY -= 0.018 * h;
      dHipZ -= 0.045 * h;
      dHipPitch += -0.06 * h;
      dHeadPitch += -0.42 * h - snap * 1.5;
      dHeadYaw += 0.24 * h;
      dHeadRoll += -0.16 * h;
      dNeckPitch += -0.1 * h;
      dArmLUpperX += -0.14 * h;
      dArmLUpperZ += 0.18 * h;
      dArmLElbowX += -0.25 * h;
      dArmRUpperX += 0.12 * h;
      dArmRUpperZ += -0.12 * h;
      dArmRElbowX += -0.12 * h;
      dStaffPitch += -0.12 * h;
      dFootLZ -= 0.04 * h;
      dFootRZ += 0.025 * h;
    }

    // Apply cast / hurt deltas.
    hipX += dHipX * castW;
    hipY += dHipY * castW;
    hipZ += dHipZ * castW;
    hipYaw += dHipYaw * castW;
    hipRoll += dHipRoll * castW;
    hipPitch += dHipPitch * castW;
    torsoYaw += dTorsoYaw * castW;
    torsoPitch += dTorsoPitch * castW;
    torsoRoll += dTorsoRoll * castW;
    chestYaw += dChestYaw * castW;
    chestPitch += dChestPitch * castW;
    chestRoll += dChestRoll * castW;
    neckYaw += dNeckYaw * castW;
    neckPitch += dNeckPitch * castW;
    headYaw += dHeadYaw * castW;
    headPitch += dHeadPitch * castW;
    headRoll += dHeadRoll * castW;
    clavLZ += dClavLZ * castW;
    clavRZ += dClavRZ * castW;
    armLUpperX += dArmLUpperX * castW;
    armLUpperY += dArmLUpperY * castW;
    armLUpperZ += dArmLUpperZ * castW;
    armLElbowX += dArmLElbowX * castW;
    armLElbowZ += dArmLElbowZ * castW;
    armLWristX += dArmLWristX * castW;
    armLWristZ += dArmLWristZ * castW;
    armRUpperX += dArmRUpperX * castW;
    armRUpperY += dArmRUpperY * castW;
    armRUpperZ += dArmRUpperZ * castW;
    armRElbowX += dArmRElbowX * castW;
    armRElbowZ += dArmRElbowZ * castW;
    armRWristX += dArmRWristX * castW;
    armRWristZ += dArmRWristZ * castW;
    staffPitch += dStaffPitch * castW;
    staffRoll += dStaffRoll * castW;
    staffYaw += dStaffYaw * castW;

    // ---- flight / levitation --------------------------------------------
    // Layered after locomotion, stance, cast and hurt so grounded poses keep
    // their authored shape. Everything scales with the smoothed blend.
    const fw = this.flightW;
    if (fw > 0.001) {
      const bank = this.flightBank;
      const fpitch = this.flightPitch;
      const hover = Math.sin(t * 1.9);

      // The body lifts clear of the ground; hips lead the torso forward.
      hipY += (0.075 + 0.012 * hover) * fw;
      hipZ -= 0.01 * fw;
      hipPitch += (0.05 + fpitch * 0.18) * fw;
      hipYaw += (-bank * 0.1 + 0.018 * Math.sin(t * 1.31)) * fw;
      hipRoll += (bank * 0.58 + 0.012 * Math.sin(t * 1.07 + 0.6)) * fw;

      torsoPitch += (0.12 + fpitch * 0.3) * fw;
      torsoYaw += (bank * 0.05 + 0.012 * Math.sin(t * 1.12 + 1.2)) * fw;
      torsoRoll += bank * 0.14 * fw;

      chestPitch += (0.22 + fpitch * 0.34) * fw;
      chestYaw += (bank * 0.08 - 0.01 * Math.sin(t * 0.93)) * fw;
      chestRoll += bank * 0.34 * fw;

      // Head counter-pitches up and counter-rolls to keep the horizon level.
      neckPitch -= (0.1 + fpitch * 0.16) * fw;
      neckYaw -= bank * 0.04 * fw;
      neckRoll -= bank * 0.1 * fw;
      headPitch -= (0.3 + fpitch * 0.62) * fw;
      headYaw -= bank * 0.03 * fw;
      headRoll -= bank * 0.45 * fw;

      // Shoulders open; both arms sweep back and out into a glide.
      clavLZ += (0.11 + 0.015 * Math.sin(t * 1.4)) * fw;
      clavRZ -= (0.1 + 0.015 * Math.sin(t * 1.5 + 1)) * fw;

      armLUpperX += (0.58 + 0.06 * Math.sin(t * 1.6)) * fw;
      armLUpperY += 0.05 * fw;
      armLUpperZ += (0.3 + bank * 0.1) * fw;
      armLElbowX -= 0.16 * fw;
      armLWristX += 0.1 * fw;

      // Staff arm trails less so the grip and staff silhouette stay readable.
      armRUpperX += (0.34 + 0.04 * Math.sin(t * 1.5 + 0.8)) * fw;
      armRUpperY -= 0.03 * fw;
      armRUpperZ -= (0.24 + bank * 0.08) * fw;
      armRElbowX -= 0.08 * fw;
      armRWristX += 0.05 * fw;

      staffPitch += (0.1 + fpitch * 0.1) * fw;
      staffRoll += bank * 0.12 * fw;
    }

    // Spin group (nova pirouette).
    if (this.castKind === 'nova') {
      this.castSpin = dSpin;
    } else {
      this.castSpin = 0;
    }
    this.spin.rotation.y = this.castSpin;

    // ---- jump and dash overlays (#11) ------------------------------------
    // Airborne: the gait fades, knees tuck on the way up and reach for the
    // ground on the way down. Dash: a low forward lunge with arms swept back.
    const air = this.airW;
    const rise = this.airRise;
    const lunge = this.lungeW;
    let airFootLZ = 0;
    let airFootLY = 0;
    let airFootRZ = 0;
    let airFootRY = 0;
    if (air > 0.001) {
      const tuck = air * (0.55 + 0.45 * Math.max(0, rise));
      const reach = air * Math.max(0, -rise);
      airFootLZ = 0.16 * tuck - 0.04 * reach;
      airFootLY = 0.2 * tuck + 0.02 * reach;
      airFootRZ = -0.12 * tuck + 0.06 * reach;
      airFootRY = 0.1 * tuck + 0.03 * reach;
      torsoPitch += 0.06 * air - 0.05 * reach;
      chestPitch += 0.04 * air;
      headPitch -= 0.05 * air;
      armLUpperX -= 0.22 * tuck;
      armLUpperZ += 0.32 * air;
      armLElbowX -= 0.2 * air;
      armRUpperZ -= 0.14 * air;
      clavLZ += 0.05 * air;
      clavRZ -= 0.04 * air;
    }
    if (lunge > 0.001) {
      hipY -= 0.11 * lunge;
      hipPitch += 0.12 * lunge;
      torsoPitch += 0.26 * lunge;
      chestPitch += 0.12 * lunge;
      headPitch -= 0.26 * lunge;
      neckPitch -= 0.08 * lunge;
      armLUpperX += 0.75 * lunge;
      armLUpperZ += 0.16 * lunge;
      armLElbowX += 0.12 * lunge;
      armRUpperX += 0.45 * lunge;
      armRUpperZ -= 0.1 * lunge;
      staffPitch += 0.35 * lunge;
      airFootLZ += 0.36 * lunge;
      airFootRZ -= 0.5 * lunge;
      airFootRY += 0.08 * lunge;
    }

    // ---- leg IK ----------------------------------------------------------
    const stride = lerp(0.92, 1.6, run);
    const amp = move * (1 - 0.85 * air) * (1 - lunge);
    const lift = (0.06 + 0.09 * run) * move;
    this.computeFootCycle(phase / TAU, stride, lift, this.footData, 0);
    this.computeFootCycle((phase / TAU + 0.5) % 1, stride, lift, this.footData, 3);

    const idleFootLZ = 0.024;
    const idleFootRZ = -0.018;
    // Flight legs trail back together with soft knees; the spread closes.
    const legSpread = stanceWidth * (1 - 0.82 * fw);
    const legLiftL = (0.135 + 0.012 * Math.sin(t * 1.8)) * fw;
    const legLiftR = (0.12 + 0.01 * Math.sin(t * 1.8 + 1.6)) * fw;
    const legTrailL = (0.225 + 0.012 * Math.sin(t * 1.45)) * fw;
    const legTrailR = (0.19 + 0.01 * Math.sin(t * 1.45 + 1.1)) * fw;
    const footLZ = idleFootLZ * (1 - amp) + this.footData[0] * amp + dFootLZ * castW + stanceFootLZ - legTrailL + airFootLZ;
    const footLY = ANKLE_Y + this.footData[1] * amp + dFootLY * castW + legLiftL + airFootLY;
    const footLPitch = this.footData[2] * amp + dFootLPitch * castW + 0.28 * fw;
    const footRZ = idleFootRZ * (1 - amp) + this.footData[3] * amp + dFootRZ * castW + stanceFootRZ - legTrailR + airFootRZ;
    const footRY = ANKLE_Y + this.footData[4] * amp + dFootRY * castW + legLiftR + airFootRY;
    const footRPitch = this.footData[5] * amp + dFootRPitch * castW + 0.24 * fw;

    const hipWorldY = hipY - 0.012;
    solveTwoBone(this.thighL, this.kneeL, this.ankleL, hipWorldY, footLZ, footLY, THIGH_LEN, SHIN_LEN, footLPitch);
    solveTwoBone(this.thighR, this.kneeR, this.ankleR, hipWorldY, footRZ, footRY, THIGH_LEN, SHIN_LEN, footRPitch);
    const legBank = hipRoll * (1 - 0.45 * fw);
    this.thighL.rotation.z = legSpread - legBank;
    this.thighR.rotation.z = -legSpread - legBank;
    this.thighL.rotation.y = -hipYaw;
    this.thighR.rotation.y = -hipYaw;
    this.ankleL.rotation.y = 0.035;
    this.ankleR.rotation.y = -0.035;
    this.ankleL.rotation.z = -this.thighL.rotation.z;
    this.ankleR.rotation.z = -this.thighR.rotation.z;

    // ---- apply -----------------------------------------------------------
    this.hips.position.set(hipX, hipY, hipZ);
    this.hips.rotation.set(hipPitch, hipYaw, hipRoll);
    this.torso.rotation.set(torsoPitch, torsoYaw, torsoRoll);
    this.chest.rotation.set(chestPitch, chestYaw, chestRoll);
    this.chest.scale.set(1, 1 + 0.005 * breath * idle, 1);
    this.neck.rotation.set(neckPitch, neckYaw, neckRoll);
    this.head.rotation.set(headPitch, headYaw, headRoll);

    this.clavicleL.rotation.z = clavLZ;
    this.clavicleR.rotation.z = clavRZ;
    this.upperArmL.rotation.set(armLUpperX, armLUpperY, armLUpperZ);
    this.elbowL.rotation.set(armLElbowX, 0, armLElbowZ);
    this.wristL.rotation.set(armLWristX, 0, armLWristZ);
    this.upperArmR.rotation.set(armRUpperX, armRUpperY, armRUpperZ);
    this.elbowR.rotation.set(armRElbowX, 0, armRElbowZ);
    this.wristR.rotation.set(armRWristX, 0, armRWristZ);

    // Hold each weapon at its authored world pitch despite the arm chain.
    const armRx = this.clavicleR.rotation.x + this.upperArmR.rotation.x + this.elbowR.rotation.x + this.wristR.rotation.x;
    const armRy = this.upperArmR.rotation.y + this.elbowR.rotation.y + this.wristR.rotation.y;
    const armRz = this.clavicleR.rotation.z + this.upperArmR.rotation.z + this.elbowR.rotation.z + this.wristR.rotation.z;
    this.staff.rotation.set(staffPitch - armRx, staffYaw - armRy, staffRoll - armRz);
    this.sword.rotation.set(staffPitch + 0.1 - armRx, staffYaw - armRy, staffRoll - 0.04 - armRz);

    const armLx = this.clavicleL.rotation.x + this.upperArmL.rotation.x + this.elbowL.rotation.x + this.wristL.rotation.x;
    const armLy = this.upperArmL.rotation.y + this.elbowL.rotation.y + this.wristL.rotation.y;
    const armLz = this.clavicleL.rotation.z + this.upperArmL.rotation.z + this.elbowL.rotation.z + this.wristL.rotation.z;
    const bowPitch = 0.04 + 0.012 * Math.sin(t * 0.52) + run * 0.06 + move * 0.02 - 0.08 * bowDraw;
    const bowRoll = 0.34 + 0.025 * Math.sin(t * 0.44) - run * 0.03 + 0.14 * bowDraw;
    const bowYaw = 0.14 + 0.02 * Math.sin(t * 0.31) + 0.12 * bowDraw;
    this.rangerBow.rotation.set(bowPitch - armLx, bowYaw - armLy, bowRoll - armLz);
    this.warriorShieldFace.rotation.set(-armLx + 0.12, -armLy * 0.35, -armLz * 0.6);

    // Draw hand IK: lock the right wrist to the cheek anchor at full draw,
    // then carry it back to the ribs through the loose.
    const rangerBolt = this.activeClass === 'ranger' && this.castKind === 'bolt';
    const drawArmW = rangerBolt
      ? smoothstep(0.04, 0.22, this.castTime) * (1 - smoothstep(0.66, 0.78, this.castTime))
      : 0;
    const drawRelease = rangerBolt ? smoothstep(0.44, 0.54, this.castTime) : 0;
    if (drawArmW > 0.001) {
      this.root.updateMatrixWorld(true);
      this.poseRangerDrawArm(drawArmW, drawRelease);
    }

    const drawing =
      rangerBolt && bowDraw > 0.14 && this.castTime < 0.46;
    this.rangerArrow.visible = drawing;
    this.rangerDrawString.visible = drawing;
    this.rangerString.visible = !drawing;
    if (drawing) {
      this.root.updateMatrixWorld(true);
      this.updateRangerDrawRig();
    }

    // Eye blink / determined squint.
    const eyeY = clamp(1 - 0.92 * this.blinkAmount - castW * 0.11, 0.06, 1);
    for (const eye of this.eyeGroups) eye.scale.y = eyeY;
    const browLift = castW * 0.05 - h * 0.1;
    for (let i = 0; i < this.browGroups.length; i++) {
      const s = i === 0 ? 1 : -1;
      this.browGroups[i].rotation.z = s * (0.012 + browLift);
    }

    // Braid secondary.
    if (this.braidGroup) {
      this.braidGroup.rotation.x = damp(this.braidGroup.rotation.x, 0.04 + this.hairLift * 0.32, 4, 1 / 60);
      this.braidGroup.rotation.z = damp(this.braidGroup.rotation.z, this.braidSwingZ, 4, 1 / 60);
    }

    this.spellGlow = clamp(spell * castW + castW * 0.08, 0, 1.15);
    this.palmIntensity = clamp(palm * castW, 0, 1);
    this.evaluateEffects(0);
  }

  private computeFootCycle(u: number, stride: number, lift: number, out: Float32Array, offset: number): void {
    const stance = 0.62;
    if (u < stance) {
      const st = u / stance;
      out[offset] = lerp(stride * 0.5, stride * -0.5, st);
      out[offset + 1] = 0;
      out[offset + 2] = st > 0.82 ? (st - 0.82) * 0.55 : 0;
    } else {
      const sw = (u - stance) / (1 - stance);
      const e = sw * sw * (3 - 2 * sw);
      out[offset] = lerp(stride * -0.5, stride * 0.5, e);
      out[offset + 1] = Math.sin(Math.PI * sw) * lift;
      out[offset + 2] = Math.sin(Math.PI * sw) * 0.16;
    }
  }

  // =========================================================================
  // Secondary motion: hair, cape, skirt
  // =========================================================================

  private updateSecondary(dt: number, elapsed: number): void {
    const speedN = clamp(this.speedSmoothed / 4.5, 0, 1);
    const castFlare = this.castW * (this.castKind === 'nova' ? 1 : 0.32);
    const flight = this.flightW;
    const flightBank = this.flightBank * flight;
    const sway = Math.sin(elapsed * 0.5) * 0.012;

    const hairTarget =
      0.16 * speedN +
      0.16 * this.runW +
      castFlare * 0.18 +
      this.hurtW * 0.1 +
      flight * (0.32 + 0.24 * speedN);
    const hairLeanTarget =
      clamp(-this.turnRate * 0.16, -0.55, 0.55) +
      castFlare * 0.12 * Math.sin(elapsed * 2.1) +
      flightBank * 0.45;
    this.hairLift = damp(this.hairLift, hairTarget, 4.4, dt);
    this.hairLean = damp(this.hairLean, hairLeanTarget, 4.0, dt);

    const capeTarget =
      0.04 +
      speedN * 0.3 +
      this.runW * 0.16 +
      castFlare * 0.62 +
      this.hurtW * 0.18 +
      flight * (0.45 + 0.35 * speedN);
    const capeLeanTarget =
      clamp(-this.turnRate * 0.075, -0.5, 0.5) +
      sway +
      castFlare * 0.1 * Math.sin(elapsed * 1.8) +
      flightBank * 0.5;
    this.capeLift = damp(this.capeLift, capeTarget, 3.1, dt);
    this.capeLean = damp(this.capeLean, capeLeanTarget, 3.0, dt);
    this.capePhase += dt * (1.4 + speedN * 2.8 + castFlare * 2.5 + flight * (2.2 + speedN * 2.4));

    this.braidSwingZ =
      clamp(-this.turnRate * 0.09, -0.5, 0.5) +
      Math.sin(elapsed * 0.8) * 0.025 +
      flightBank * 0.22;

    // Hair chains.
    const flutterBase = 0.25 + speedN * 1.5 + castFlare * 0.7 + flight * (0.8 + speedN * 0.8);
    for (const c of this.hairChains) {
      for (let i = 0; i < c.joints.length; i++) {
        const w = (0.26 + i * 0.2) * c.response;
        const fl = Math.sin(elapsed * (1.05 + c.phase * 0.055) + c.phase + i * 0.9);
        const fl2 = Math.sin(elapsed * 0.77 + c.phase * 1.7 + i * 1.2);
        const targetX =
          c.baseX[i] +
          this.hairLift * w +
          fl * c.flutter * flutterBase * (0.45 + i * 0.2) +
          this.hurtW * 0.05 * (i + 1);
        const targetZ =
          c.baseZ[i] +
          this.hairLean * w +
          fl2 * c.flutter * 0.45 * flutterBase;
        const stiffness = c.stiffness / (1 + i * 0.4);
        c.curX[i] = damp(c.curX[i], targetX, stiffness, dt);
        c.curZ[i] = damp(c.curZ[i], targetZ, stiffness, dt);
        c.joints[i].rotation.x = c.curX[i];
        c.joints[i].rotation.z = c.curZ[i];
      }
    }

    // Cape root and cloth vertices.
    this.capeRoot.rotation.set(
      0.028 + this.capeLift + 0.012 * Math.sin(elapsed * 1.1),
      0.02 * Math.sin(elapsed * 0.37 + 0.4) + this.capeLean * 0.15,
      this.capeLean,
    );
    for (let i = 0; i < this.capeSheets.length; i++) {
      const sheet = this.capeSheets[i];
      if (sheet.variant !== this.activeClass) continue;
      this.updateCapeSheet(sheet, elapsed);
    }

    // Skirt panels (mage only).
    if (this.activeClass === 'mage') {
      for (const p of this.skirtPanels) {
        const walkSway = Math.sin(this.walkPhase + p.phase) * 0.06 * this.moveW;
        const idleSway = Math.sin(elapsed * 1.1 + p.phase) * 0.012;
        const lift =
          0.012 +
          0.11 * speedN +
          castFlare * 0.2 +
          this.hurtW * 0.06 +
          Math.max(0, Math.sin(elapsed * 2.0 + p.phase)) * 0.008 * (0.4 + speedN) +
          flight * (0.17 + 0.1 * speedN) +
          Math.max(0, Math.sin(elapsed * 3.1 + p.phase)) * 0.03 * flight;
        const targetRootX = (lift + walkSway + idleSway) * p.response;
        const targetRootZ =
          clamp(-this.turnRate * 0.055, -0.35, 0.35) * p.response +
          Math.sin(elapsed * 0.8 + p.phase * 1.3) * 0.01 +
          flightBank * 0.14 * p.response;
        p.curRootX = damp(p.curRootX, targetRootX, 5.2, dt);
        p.curRootZ = damp(p.curRootZ, targetRootZ, 4.4, dt);
        const targetTipX =
          p.curRootX * 0.75 +
          Math.sin(elapsed * 2.2 + p.phase) * 0.016 * (0.3 + speedN) +
          Math.sin(elapsed * 3.4 + p.phase + 0.4) * 0.03 * flight;
        const targetTipZ = p.curRootZ * 0.8 + Math.sin(elapsed * 1.7 + p.phase + 0.7) * 0.018;
        p.curTipX = damp(p.curTipX, targetTipX, 4.2, dt);
        p.curTipZ = damp(p.curTipZ, targetTipZ, 3.8, dt);
        p.root.rotation.x = p.curRootX;
        p.root.rotation.z = p.curRootZ;
        p.tip.rotation.x = p.curTipX;
        p.tip.rotation.z = p.curTipZ;
      }
    }

    // Staff shard orbit & effects need a dt-advanced phase.
    this.shardPhase += dt * (0.8 + this.spellGlow * 2.8);
    this.orbPulse = 0.5 + 0.5 * Math.sin(elapsed * 1.7);
    this.evaluateEffects(dt);
  }

  private updateCapeSheet(sheet: CapeSheet, elapsed: number): void {
    const geo = sheet.mesh.geometry;
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    const base = sheet.base;
    const colsV = sheet.cols + 1;
    const speedN = clamp(this.speedSmoothed / 4.5, 0, 1);
    const flight = this.flightW;
    const ripple = 0.009 + speedN * 0.014 + this.castW * 0.01 + flight * (0.01 + speedN * 0.014);
    const flare = this.capeLift * 0.11 + flight * 0.03;
    for (let i = 0; i < pos.length / 3; i++) {
      const r = Math.floor(i / colsV);
      const c = i % colsV;
      const u = c / sheet.cols;
      const un = u * 2 - 1;
      const t = r / sheet.rows;
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];
      const wave =
        Math.sin(this.capePhase + un * 5.4 - t * 3.6) * ripple * t +
        Math.sin(this.capePhase * 0.63 + un * 11.0 + t * 2.1) * ripple * 0.45 * t;
      const z = bz - flare * t * t + wave;
      const x = bx + Math.sin(this.capePhase * 0.8 + t * 4.1 + un * 2.2) * ripple * 2.2 * t;
      pos[i * 3] = x;
      pos[i * 3 + 1] = by;
      pos[i * 3 + 2] = z;
    }
    // Allocation-free grid normals, oriented toward the camera (-Z).
    for (let r = 0; r <= sheet.rows; r++) {
      const rp = r > 0 ? r - 1 : r;
      const rn = r < sheet.rows ? r + 1 : r;
      for (let c = 0; c <= sheet.cols; c++) {
        const cp = c > 0 ? c - 1 : c;
        const cn = c < sheet.cols ? c + 1 : c;
        const i = r * colsV + c;
        const ix0 = rp * colsV + c;
        const ix1 = rn * colsV + c;
        const iy0 = r * colsV + cp;
        const iy1 = r * colsV + cn;
        const ax = pos[ix1 * 3] - pos[ix0 * 3];
        const ay = pos[ix1 * 3 + 1] - pos[ix0 * 3 + 1];
        const az = pos[ix1 * 3 + 2] - pos[ix0 * 3 + 2];
        const bx = pos[iy1 * 3] - pos[iy0 * 3];
        const by = pos[iy1 * 3 + 1] - pos[iy0 * 3 + 1];
        const bz = pos[iy1 * 3 + 2] - pos[iy0 * 3 + 2];
        // Facing away from the body (roughly -Z).
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        const len = Math.hypot(nx, ny, nz);
        if (len > 0.00001) {
          nx /= len;
          ny /= len;
          nz /= len;
        } else {
          nz = -1;
        }
        norm.setXYZ(i, nx, ny, nz);
      }
    }
    attr.needsUpdate = true;
    norm.needsUpdate = true;
  }

  private evaluateEffects(dt: number): void {
    const fade = this.alphaApplied;
    const pulse = 0.62 + 0.38 * Math.sin(this.lastElapsed * 1.6) + 0.08 * Math.sin(this.lastElapsed * 4.1);
    const spell = this.spellGlow;
    this.staffCrystalMat.emissiveIntensity = 0.82 + 0.36 * pulse + 2.8 * spell;
    this.staffGlowMat.opacity = (0.07 + 0.055 * pulse + 0.14 * spell) * fade;
    this.staffGlow.scale.setScalar(0.86 + 0.08 * pulse + 0.5 * spell);
    this.staffHalo.rotation.z = 0.25 + this.shardPhase * 0.4;
    this.staffHalo.rotation.x = Math.PI / 2 + 0.2 * Math.sin(this.lastElapsed * 0.7);
    this.staffHalo.scale.setScalar(1 + 0.06 * spell + 0.02 * Math.sin(this.lastElapsed * 2.2));
    this.staffOrb.rotation.y = this.lastElapsed * 0.55;
    this.staffOrb.rotation.x = 0.18 * Math.sin(this.lastElapsed * 0.9);
    const orbPulse = 1 + 0.025 * Math.sin(this.lastElapsed * 1.7) + 0.12 * spell;
    this.staffOrb.scale.set(
      this.orbBaseScale.x * orbPulse,
      this.orbBaseScale.y * orbPulse,
      this.orbBaseScale.z * orbPulse,
    );
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      s.pivot.rotation.y = s.phase + this.shardPhase * (1.0 + (i % 3) * 0.18);
      s.pivot.position.y = Math.sin(this.lastElapsed * 1.7 + s.phase) * 0.008;
      s.mesh.rotation.x = this.lastElapsed * 0.8 + s.phase;
      s.mesh.rotation.z = this.lastElapsed * 0.45 + s.phase;
    }
    const runeOpacity = this.palmIntensity;
    this.palmGlow.visible = runeOpacity > 0.01;
    this.palmRuneMat.opacity = (0.12 + 0.55 * runeOpacity) * fade;
    this.palmGlow.scale.setScalar(0.82 + 0.32 * runeOpacity);
    this.irisMat.emissiveIntensity = 0.24 + spell * 0.9;
    void dt;
  }

  /** Smoothed 0..1 levitation blend (read-only, useful for debugging). */
  get flightWeight(): number {
    return this.flightW;
  }

  /** Number of triangles (useful during art review; not used at runtime). */
  triangleCount(): number {
    let count = 0;
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry;
      const index = geo.getIndex();
      const pos = geo.getAttribute('position');
      if (index) count += index.count / 3;
      else if (pos) count += pos.count / 3;
    });
    return Math.floor(count);
  }
}
