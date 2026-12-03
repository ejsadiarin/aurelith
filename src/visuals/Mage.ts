/**
 * Seraphine, the Dawnsworn — a hand-built procedural heroine for AURELITH.
 *
 * Origin at the feet, facing +Z, ~1.75 m tall. Every surface is authored from
 * primitives and custom BufferGeometry. Animation is entirely procedural:
 * loco IK, layered cloth and hair chains, a cast state machine and soft
 * exponential dampening. No per-frame allocations in the hot path.
 */
import * as THREE from 'three';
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
  toon,
  tubeGeometry,
  wrapAngle,
  type FadeEntry,
} from './characters/ProceduralKit';

export interface MageMotion {
  speed: number;
  casting: null | 'bolt' | 'nova' | 'beam' | 'heal';
  hurt: boolean;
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
}

interface OrbitShard {
  pivot: THREE.Object3D;
  mesh: THREE.Object3D;
  phase: number;
  height: number;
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
  private readonly hips: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly chest: THREE.Group;
  private readonly neck: THREE.Group;
  private readonly head: THREE.Group;
  private readonly clavicleL: THREE.Group;
  private readonly clavicleR: THREE.Group;
  private readonly upperArmL: THREE.Group;
  private readonly upperArmR: THREE.Group;
  private readonly elbowL: THREE.Group;
  private readonly elbowR: THREE.Group;
  private readonly wristL: THREE.Group;
  private readonly wristR: THREE.Group;
  private readonly thighL: THREE.Group;
  private readonly thighR: THREE.Group;
  private readonly kneeL: THREE.Group;
  private readonly kneeR: THREE.Group;
  private readonly ankleL: THREE.Group;
  private readonly ankleR: THREE.Group;
  private readonly capeRoot: THREE.Group;
  private readonly staff: THREE.Group;
  private readonly staffGrip: THREE.Group;
  private palmGlow!: THREE.Group;
  private staffGlow!: THREE.Mesh;
  private staffHalo!: THREE.Mesh;
  private orbMesh!: THREE.Mesh;
  private readonly shards: OrbitShard[] = [];
  private readonly capeSheets: CapeSheet[] = [];
  private readonly hairChains: HairChain[] = [];
  private readonly hairBones: THREE.Bone[] = [];
  private hairSkinPositions: number[] = [];
  private hairSkinNormals: number[] = [];
  private hairSkinColors: number[] = [];
  private hairSkinTriangles: number[] = [];
  private hairSkinBoneIndex: number[] = [];
  private hairSkinBoneWeight: number[] = [];
  private hairSkinned: THREE.SkinnedMesh | null = null;
  private readonly skirtPanels: SkirtPanel[] = [];
  private readonly eyeGroups: THREE.Group[] = [];
  private readonly browGroups: THREE.Group[] = [];
  private braidGroup: THREE.Group | null = null;

  private readonly hairMatColors: [THREE.Color, THREE.Color][] = [
    [new THREE.Color(0xe7cf98), new THREE.Color(0xbe8c43)],
    [new THREE.Color(0xd9bc7c), new THREE.Color(0xa97732)],
    [new THREE.Color(0xf2e2b6), new THREE.Color(0xd2a75b)],
    [new THREE.Color(0xba9a66), new THREE.Color(0x825c2c)],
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
    this.spin.name = 'seraphine-spin';
    this.root.add(this.spin);

    this.hips = new THREE.Group();
    this.hips.position.set(0, HIP_Y, 0);
    this.spin.add(this.hips);

    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.11, 0);
    this.hips.add(this.torso);

    this.chest = new THREE.Group();
    this.chest.position.set(0, 0.275, 0);
    this.torso.add(this.chest);

    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.15, 0);
    this.chest.add(this.neck);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.065, 0);
    this.neck.add(this.head);

    this.clavicleL = new THREE.Group();
    this.clavicleL.position.set(0.158, 0.085, 0);
    this.chest.add(this.clavicleL);
    this.clavicleR = new THREE.Group();
    this.clavicleR.position.set(-0.158, 0.085, 0);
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

    this.thighL = new THREE.Group();
    this.thighL.position.set(0.093, -0.012, 0);
    this.hips.add(this.thighL);
    this.thighR = new THREE.Group();
    this.thighR.position.set(-0.093, -0.012, 0);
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

    this.handAnchor.position.set(0, -0.07, 0.038);
    this.wristL.add(this.handAnchor);

    this.buildTorso();
    this.buildPelvisAndSkirt();
    this.buildLegs();
    this.buildArms();
    this.buildHead();
    this.buildHair();
    this.buildCape();
    this.buildStaff();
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
    for (const sheet of this.capeSheets) protectedMeshes.add(sheet.mesh);
    for (const shard of this.shards) protectedMeshes.add(shard.mesh as THREE.Mesh);
    this.root.userData.mergeStats = mergeStaticMeshes(this.root, protectedMeshes);
    // Hair shadows throw long stripe artefacts across the face at gameplay
    // shadow-map resolution. Hair still receives light and casts no shadow.
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material === this.mats.hair) mesh.castShadow = false;
    });

    this.fadeEntries = collectFadeEntries(this.root);

    this.setFacing(0, true);
    this.evaluatePose();
    scene.add(this.root);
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
    };
  }

  // =========================================================================
  // Torso — corset, sculpted bustier, standing collar, back lacing
  // =========================================================================

  private buildTorso(): void {
    const m = this.mats;

    // Fitted dark corset shell, waist → underbust.
    addMesh(
      this.torso,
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
    addMesh(this.chest, this.buildBustier(), m.plumLight);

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
      this.chest,
      tubeGeometry(topPoints, 0.0045, 80, 5, true),
      m.gold,
      false,
    );

    // Underbust band.
    addMesh(
      this.chest,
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
      addMesh(this.torso, tubeGeometry(pts, 0.0028, 8, 4, false), m.gold, false);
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
      this.torso.add(eyelet);
      const eyelet2 = new THREE.Mesh(new THREE.TorusGeometry(0.0065, 0.0015, 4, 10), m.gold);
      eyelet2.position.copy(pr);
      eyelet2.rotation.y = Math.PI;
      this.torso.add(eyelet2);
    }
    for (let i = 0; i < laceYs.length - 1; i++) {
      const a = i % 2 === 0 ? lacePtsL[i] : lacePtsR[i];
      const b = i % 2 === 0 ? lacePtsR[i + 1] : lacePtsL[i + 1];
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      mid.z -= 0.006;
      addMesh(this.torso, tubeGeometry([a, mid, b], 0.0022, 10, 4, false), m.gold, false);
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
    addMesh(this.chest, collarGeo, m.plumLight);

    // Collar gold rim.
    const collarRim: THREE.Vector3[] = [];
    for (let c = 0; c <= collarSegs; c++) {
      const u = c / collarSegs;
      const theta = lerp(Math.PI * 0.44, Math.PI * 1.56, u);
      const topY = 0.25 + 0.035 * Math.sin(theta) - 0.02 * Math.abs(u - 0.5) * 2;
      collarRim.push(new THREE.Vector3(Math.sin(theta) * 0.145, topY, Math.cos(theta) * 0.108));
    }
    addMesh(this.chest, tubeGeometry(collarRim, 0.0028, 40, 4, false), m.gold, false);

    // Choker and pendant.
    const choker = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0032, 4, 18), m.gold);
    choker.rotation.x = Math.PI / 2;
    choker.scale.z = 0.86;
    choker.position.y = -0.006;
    this.neck.add(choker);
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), m.aether);
    drop.scale.set(0.75, 1.4, 0.75);
    drop.position.set(0, -0.03, 0.035);
    this.neck.add(drop);

    // A fitted high-front yoke with a deep V fills the chest.
    this.buildChestYoke();

    // Left shoulder mantle: layered cloth over the cape's anchor.
    this.buildShoulderMantle();

    // Sun brooch and fine chains across the décolletage.
    const brooch = new THREE.Group();
    brooch.position.set(0, 0.004, 0.112);
    this.chest.add(brooch);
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
    addMesh(this.chest, tubeGeometry(chainA, 0.0021, 22, 4, false), m.gold, false);
    const chainB = [
      new THREE.Vector3(-0.06, 0.125, 0.078),
      new THREE.Vector3(-0.04, 0.075, 0.102),
      new THREE.Vector3(-0.012, 0.03, 0.112),
      new THREE.Vector3(0.0, 0.004, 0.114),
    ];
    addMesh(this.chest, tubeGeometry(chainB, 0.0021, 20, 4, false), m.gold, false);
    const chainC = [
      new THREE.Vector3(0.0, 0.145, 0.052),
      new THREE.Vector3(0.0, 0.1, 0.09),
      new THREE.Vector3(0.0, 0.05, 0.108),
      new THREE.Vector3(0.0, 0.021, 0.114),
    ];
    addMesh(this.chest, tubeGeometry(chainC, 0.0016, 16, 4, false), m.gold, false);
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
    addMesh(this.chest, geo, m.plumLight);

    addMesh(this.chest, tubeGeometry(topEdge, 0.0026, 40, 4, false), m.gold, false);
    addMesh(this.chest, tubeGeometry(leftEdge, 0.0015, 18, 3, false), m.gold, false);
    addMesh(this.chest, tubeGeometry(rightEdge, 0.0015, 18, 3, false), m.gold, false);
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
      addMesh(this.chest, tubeGeometry(pts, 0.0013, 16, 3, false), m.gold, false);
    }
    // A small sun clasp at the V point.
    const vY = 0.07;
    const rr = sample(vY);
    const sun = new THREE.Group();
    sun.position.set(0, vY + 0.008, rr.rz + 0.008);
    this.chest.add(sun);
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
    const group = new THREE.Group();
    group.position.set(0.148, 0.09, 0);
    this.chest.add(group);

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
    this.chest.add(clasp);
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
      this.hips,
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
      this.hips,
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
      this.hips,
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
      this.hips,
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
    addMesh(this.hips, underGeo, m.wineDeep);
    addMesh(this.hips, tubeGeometry(underRim, 0.0028, 40, 4, false), m.goldCloth, false);

    // A short asymmetric wine drape over the left hip and back.
    const peplumAngles = [0.35, 1.15, 1.9];
    for (const angle of peplumAngles) {
      const g = new THREE.Group();
      g.position.set(Math.sin(angle) * 0.108, 0.03, Math.cos(angle) * 0.097);
      g.rotation.y = angle;
      g.rotation.x = 0.05;
      this.hips.add(g);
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
      this.hips.add(root);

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
    this.hips.add(drape);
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
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;
    this.hips.add(group);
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
    for (let k = 0; k < 2; k++) {
      const pts = [
        new THREE.Vector3(0.108, 0.036, 0.045 - k * 0.03),
        new THREE.Vector3(0.14, -0.03, 0.05 - k * 0.02),
        new THREE.Vector3(0.125, -0.1, 0.06 - k * 0.015),
        new THREE.Vector3(0.1, -0.145, 0.055),
      ];
      addMesh(this.hips, tubeGeometry(pts, 0.0026, 20, 4, false), m.gold, false);
      const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), m.goldBright);
      charm.position.copy(pts[3]);
      charm.scale.y = 1.5;
      this.hips.add(charm);
    }
  }

  // =========================================================================
  // Legs and boots
  // =========================================================================

  private buildLegs(): void {
    const m = this.mats;
    for (const s of [1, -1] as const) {
      const thigh = s === 1 ? this.thighL : this.thighR;
      const knee = s === 1 ? this.kneeL : this.kneeR;
      const ankle = s === 1 ? this.ankleL : this.ankleR;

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
        knee,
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
        knee,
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
        knee,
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
        knee.add(strap);
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.006), m.gold);
        buckle.position.set(s * -0.068, yy, 0.018);
        knee.add(buckle);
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
      const toeCap = addMesh(ankle, new THREE.SphereGeometry(0.05, 10, 6), m.gold, false);
      toeCap.scale.set(0.8, 0.38, 1.3);
      toeCap.position.set(0, -0.066, 0.155);
      // Wine ribbon at the cuff (only left, a small asymmetry).
      if (s === 1) {
        const ribbon = addMesh(
          knee,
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
        this.thighR.add(strap);
        const strapGold = new THREE.Mesh(new THREE.TorusGeometry(0.0675, 0.0018, 3, 16), m.gold);
        strapGold.rotation.x = Math.PI / 2;
        strapGold.position.set(0, -0.255, 0);
        strapGold.scale.z = 0.94;
        this.thighR.add(strapGold);
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.008), m.gold);
        buckle.position.set(-0.064, -0.26, 0.012);
        this.thighR.add(buckle);
        const charm = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.026, 4), m.goldBright);
        charm.position.set(-0.072, -0.3, 0.012);
        charm.rotation.x = Math.PI;
        this.thighR.add(charm);
      }
    }
  }

  // =========================================================================
  // Arms and hands
  // =========================================================================

  private buildArms(): void {
    const m = this.mats;

    // Left arm: bare skin, gold arm ring, leather bracer.
    this.buildUpperArm(this.upperArmL, this.elbowL, false);
    this.buildForearm(this.elbowL, this.wristL, false);
    this.buildHand(this.wristL, 1, false);

    // Right arm: fitted sleeve, armoured elbow, dark glove.
    this.buildUpperArm(this.upperArmR, this.elbowR, true);
    this.buildForearm(this.elbowR, this.wristR, true);
    this.buildHand(this.wristR, -1, true);

    // Left shoulder is soft and skin; the mantle covers the cape side.
  }

  private buildUpperArm(arm: THREE.Group, elbow: THREE.Group, sleeved: boolean): void {
    const m = this.mats;
    const mat = sleeved ? m.plum : m.skin;
    addMesh(arm, limbGeometry(UPPER_ARM, sleeved ? 0.046 : 0.042, sleeved ? 0.035 : 0.032, 10, 3, 0.003), mat);
    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), mat);
    shoulderBall.scale.set(1, 0.94, 1);
    shoulderBall.castShadow = true;
    arm.add(shoulderBall);
    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.034, 9, 7), mat);
    elbowBall.castShadow = true;
    elbow.add(elbowBall);

    if (!sleeved) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0042, 4, 16), m.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.12;
      arm.add(ring);
      // A tiny hanging sun charm on the outer arm.
      const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), m.goldBright);
      charm.position.set(0.036, -0.135, 0.002);
      arm.add(charm);
    } else {
      // Gold seam down the outside of the sleeve.
      const pts = [
        new THREE.Vector3(0.038, -0.025, 0.006),
        new THREE.Vector3(0.04, -0.11, 0.004),
        new THREE.Vector3(0.035, -0.24, 0.002),
      ];
      addMesh(arm, tubeGeometry(pts, 0.0022, 10, 4, false), m.gold, false);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.004, 4, 16), m.gold);
      band.rotation.x = Math.PI / 2;
      band.position.y = -0.065;
      arm.add(band);
    }
    // Elbow ornament on the staff arm.
    if (sleeved) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), m.gold);
      cap.scale.set(1.05, 0.7, 0.8);
      cap.position.set(0, 0.005, -0.025);
      cap.castShadow = false;
      elbow.add(cap);
    }
  }

  private buildForearm(elbow: THREE.Group, wrist: THREE.Group, sleeved: boolean): void {
    const m = this.mats;
    const under = sleeved ? m.plum : m.skin;
    addMesh(elbow, limbGeometry(FOREARM, 0.033, 0.023, 10, 3), under);

    // Bracer.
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
      sleeved ? m.leather : m.leatherLight,
    );
    // Gold bracer rims.
    for (const yy of [-0.238, -0.085]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.0032, 3, 14), m.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = yy;
      elbow.add(ring);
    }
    // Bracer gold vein.
    const pts = [
      new THREE.Vector3(0.026, -0.09, 0.005),
      new THREE.Vector3(0.03, -0.16, 0.0),
      new THREE.Vector3(0.026, -0.235, 0.004),
    ];
    addMesh(elbow, tubeGeometry(pts, 0.0018, 10, 4, false), m.gold, false);

    // Wrist cuff.
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.003, 3, 14), m.gold);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.005;
    wrist.add(cuff);
  }

  private buildHand(wrist: THREE.Group, side: 1 | -1, gloved: boolean): void {
    const m = this.mats;
    const mat = gloved ? m.glove : m.skin;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat);
    palm.scale.set(0.95, 1.35, 0.72);
    palm.position.set(0, -0.048, 0.012);
    palm.castShadow = true;
    wrist.add(palm);
    const knuckles = new THREE.Mesh(new THREE.SphereGeometry(0.025, 9, 6), mat);
    knuckles.scale.set(1.1, 0.55, 0.9);
    knuckles.position.set(0, -0.075, 0.017);
    wrist.add(knuckles);

    const xs = [-0.019, -0.0065, 0.0065, 0.019];
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, 0.024, 2, 5), mat);
      const curl = gloved ? -0.85 : -0.28 - i * 0.02;
      finger.position.set(xs[i], -0.091 - Math.abs(curl) * 0.012, 0.021 + (gloved ? 0.008 : 0.002));
      finger.rotation.x = curl;
      finger.castShadow = false;
      wrist.add(finger);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 4), mat);
      tip.position.set(xs[i], -0.108 - Math.abs(curl) * 0.017, 0.028 + Math.abs(curl) * 0.013);
      wrist.add(tip);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.024, 2, 5), mat);
    thumb.position.set(side * 0.028, -0.072, 0.032);
    thumb.rotation.set(-0.6, 0, side * 0.8);
    wrist.add(thumb);

    if (!gloved) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0062, 0.0012, 3, 8), m.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0.0065, -0.095, 0.021);
      wrist.add(ring);
    }
  }

  // =========================================================================
  // Head, face, circlet
  // =========================================================================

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
        // Cheek warmth.
        const chx = Math.abs(x) - 0.052;
        const chy = y - 0.038;
        const cheek = Math.exp(-(chx * chx) / 0.00115 - (chy * chy) / 0.00105) * 0.22 * front;
        col.lerp(blush, cheek);
        // Soft sockets, warmed rather than grey.
        const ex = Math.abs(x) - 0.041;
        const ey = y - 0.085;
        const socket = Math.exp(-(ex * ex) / 0.00075 - (ey * ey) / 0.00035) * 0.09;
        col.lerp(shade, socket);
        col.lerp(blush, Math.exp(-(ex * ex) / 0.001 - (ey * ey) / 0.0005) * 0.04);
        // Forehead / central facial light.
        const browLight = Math.exp(-(x * x) / 0.0032 - (y - 0.138) * (y - 0.138) / 0.005) * 0.07 * front;
        col.lerp(light, browLight);
        const noseLight = Math.exp(-(x * x) / 0.00018 - (y - 0.063) * (y - 0.063) / 0.0014) * 0.06 * front;
        col.lerp(light, noseLight);
        // Jaw and lower cheek shade.
        const jaw = (1 - smoothstep(0.0, 0.045, y)) * smoothstep(0.022, 0.07, Math.abs(x)) * 0.12;
        col.lerp(shade, jaw);
        // Warmth at the nose tip and chin.
        const tip = Math.exp(-(x * x) / 0.00016 - (y - 0.046) * (y - 0.046) / 0.00035) * 0.08;
        col.lerp(blush, tip * front);
      } else if (kind === 'neck') {
        const front = smoothstep(-0.01, 0.028, z);
        const underJaw = smoothstep(0.015, 0.07, y) * 0.11;
        col.lerp(shade, underJaw);
        col.lerp(light, smoothstep(0.0, 0.05, y) * front * 0.05);
        col.lerp(cool, (1 - front) * 0.07);
      } else if (kind === 'ear') {
        col.lerp(blush, 0.09);
        col.lerp(shade, 0.05);
      } else if (kind === 'lid') {
        col.lerp(shade, 0.12);
        col.lerp(blush, 0.04);
      } else {
        col.lerp(light, 0.02);
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  private buildHead(): void {
    const m = this.mats;

    const headGeo = this.revolveRings(
      [
        { y: -0.012, rx: 0.032, rz: 0.05, cz: 0.004 },
        { y: 0.002, rx: 0.047, rz: 0.066, cz: 0.005 },
        { y: 0.018, rx: 0.062, rz: 0.08, cz: 0.005 },
        { y: 0.036, rx: 0.077, rz: 0.088, cz: 0.004 },
        { y: 0.056, rx: 0.088, rz: 0.096, cz: 0.003 },
        { y: 0.077, rx: 0.0955, rz: 0.1025, cz: 0.002 },
        { y: 0.1, rx: 0.1, rz: 0.104 },
        { y: 0.125, rx: 0.0985, rz: 0.1015 },
        { y: 0.152, rx: 0.09, rz: 0.094 },
        { y: 0.177, rx: 0.074, rz: 0.081 },
        { y: 0.197, rx: 0.05, rz: 0.057 },
        { y: 0.208, rx: 0.021, rz: 0.026 },
      ],
      30,
      false,
      true,
    );
    this.paintFaceGeometry(headGeo, 'head');
    addMesh(this.head, headGeo, m.faceSkin);

    // Elegant pointed ears.
    for (const s of [1, -1] as const) {
      const earGeo = new THREE.SphereGeometry(0.019, 10, 7);
      earGeo.scale(0.58, 1.22, 0.78);
      earGeo.translate(s * 0.099, 0.072, -0.003);
      const rotate = new THREE.Matrix4().makeRotationZ(s * 0.1);
      earGeo.applyMatrix4(rotate);
      this.paintFaceGeometry(earGeo, 'ear');
      addMesh(this.head, earGeo, m.faceSkin);
      const tipGeo = new THREE.ConeGeometry(0.007, 0.024, 5);
      tipGeo.translate(s * 0.103, 0.093, -0.004);
      tipGeo.applyMatrix4(new THREE.Matrix4().makeRotationZ(-s * 0.23));
      this.paintFaceGeometry(tipGeo, 'ear');
      addMesh(this.head, tipGeo, m.faceSkin);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 7, 5), m.skinShade);
      inner.scale.set(0.42, 1.0, 0.45);
      inner.position.set(s * 0.101, 0.072, 0.005);
      this.head.add(inner);
    }

    // Eyes — almond apertures with a calm, slightly hooded upper lid.
    const eyeZ = 0.0995;
    for (const s of [1, -1] as const) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(s * 0.0375, 0.079, eyeZ);
      eyeGroup.rotation.set(0, s * 0.18, s * 0.045);
      this.head.add(eyeGroup);
      this.eyeGroups.push(eyeGroup);

      const liner = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9), m.pupil);
      liner.scale.set(0.0205, 0.0092, 0.0044);
      eyeGroup.add(liner);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9), m.sclera);
      sclera.scale.set(0.0164, 0.0074, 0.004);
      sclera.position.z = 0.0036;
      eyeGroup.add(sclera);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m.iris);
      iris.scale.set(0.0066, 0.0074, 0.0031);
      iris.position.set(0, 0.0001, 0.0070);
      eyeGroup.add(iris);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), m.pupil);
      pupil.scale.set(0.0024, 0.0038, 0.0016);
      pupil.position.set(0, 0.0001, 0.0090);
      eyeGroup.add(pupil);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0017, 6, 5), m.eyeGlint);
      glint.position.set(-0.0017, 0.0024, 0.0104);
      eyeGroup.add(glint);

      // A narrow upper lid in the socket's own shade.
      const lidGeo = new THREE.SphereGeometry(1, 12, 7);
      lidGeo.scale(0.0215, 0.0062, 0.0052);
      lidGeo.translate(0, 0.0116, 0.0060);
      this.paintFaceGeometry(lidGeo, 'lid');
      addMesh(eyeGroup, lidGeo, m.faceSkin, false);

      // Upper lash line with a small outer wing, mirrored for each eye.
      const lashPts = [
        new THREE.Vector3(-0.0186, 0.0021, 0.0096),
        new THREE.Vector3(-0.0055, 0.0076, 0.0114),
        new THREE.Vector3(0.0115, 0.0076, 0.0104),
        new THREE.Vector3(0.0205, 0.0056, 0.0089),
        new THREE.Vector3(0.0245, 0.0068, 0.0074),
      ];
      for (const p of lashPts) p.x *= s;
      const lash = addMesh(eyeGroup, tubeGeometry(lashPts, 0.00115, 12, 4, false), m.pupil, false);
      lash.castShadow = false;
      const lowerLashPts = [
        new THREE.Vector3(0.0035, -0.0066, 0.0086),
        new THREE.Vector3(0.0125, -0.0069, 0.0080),
        new THREE.Vector3(0.0195, -0.0039, 0.0070),
      ];
      for (const p of lowerLashPts) p.x *= s;
      const lowerLash = addMesh(eyeGroup, tubeGeometry(lowerLashPts, 0.0005, 8, 3, false), m.brow, false);
      lowerLash.castShadow = false;

      // Eyebrow: low, confident, with a restrained arch, mirrored.
      const brow = new THREE.Group();
      brow.position.set(s * 0.0395, 0.1032, 0.1005);
      brow.rotation.y = s * 0.16;
      this.head.add(brow);
      this.browGroups.push(brow);
      const browPts = [
        new THREE.Vector3(-0.022, 0.0003, 0),
        new THREE.Vector3(-0.006, 0.0031, 0.0026),
        new THREE.Vector3(0.012, 0.0031, 0.0018),
        new THREE.Vector3(0.026, 0.0009, -0.0004),
      ];
      for (const p of browPts) p.x *= s;
      addMesh(brow, tubeGeometry(browPts, 0.0022, 12, 4, false), m.brow, false);
    }

    // Nose — soft bridge, rounded tip and subtle wings.
    const bridgeGeo = new THREE.SphereGeometry(0.009, 9, 8);
    bridgeGeo.scale(0.6, 1.9, 0.78);
    bridgeGeo.translate(0, 0.06, 0.1022);
    this.paintFaceGeometry(bridgeGeo, 'simple');
    addMesh(this.head, bridgeGeo, m.faceSkin);
    const noseGeo = new THREE.SphereGeometry(0.0084, 9, 7);
    noseGeo.scale(0.92, 0.64, 0.88);
    noseGeo.translate(0, 0.0465, 0.1085);
    this.paintFaceGeometry(noseGeo, 'simple');
    addMesh(this.head, noseGeo, m.faceSkin);
    for (const s of [1, -1] as const) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 7, 5), m.skinShade);
      wing.scale.set(1.05, 0.42, 0.6);
      wing.position.set(s * 0.0078, 0.0435, 0.105);
      this.head.add(wing);
    }

    // Mouth — closed, gently smiling, two-tone lips with a soft seam.
    const mouth = new THREE.Group();
    mouth.position.set(0, 0.027, 0.1045);
    this.head.add(mouth);
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), m.lipLight);
    lowerLip.scale.set(1.7, 0.55, 0.6);
    lowerLip.position.set(0, -0.0038, 0.0018);
    mouth.add(lowerLip);
    for (const s of [1, -1] as const) {
      const upperLobe = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 9, 6), m.lip);
      upperLobe.scale.set(1.45, 0.44, 0.56);
      upperLobe.position.set(s * 0.005, 0.0007, 0.0016);
      upperLobe.rotation.z = -s * 0.12;
      mouth.add(upperLobe);
      const corner = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 6, 4), m.lip);
      corner.scale.set(1.7, 0.48, 0.45);
      corner.position.set(s * 0.0132, 0.0014, 0.001);
      mouth.add(corner);
    }
    const seamPts = [
      new THREE.Vector3(-0.0138, 0.0026, 0.0040),
      new THREE.Vector3(-0.005, -0.0009, 0.0056),
      new THREE.Vector3(0.005, -0.0009, 0.0056),
      new THREE.Vector3(0.0138, 0.003, 0.0040),
    ];
    const seam = addMesh(mouth, tubeGeometry(seamPts, 0.0007, 10, 3, false), m.wineDeep, false);
    seam.castShadow = false;
    // Philtrum shade.
    const philtrum = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 4), m.skinShade);
    philtrum.scale.set(0.3, 1.0, 0.22);
    philtrum.position.set(0, 0.008, 0.103);
    this.head.add(philtrum);

    // Earrings and a tiny ear cuff.
    for (const s of [1, -1] as const) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0016, 3, 12), m.gold);
      hoop.position.set(s * 0.103, 0.051, 0.008);
      hoop.rotation.y = Math.PI / 2;
      this.head.add(hoop);
      const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.0062, 0), m.aether);
      drop.scale.set(0.65, 1.5, 0.65);
      drop.position.set(s * 0.104, 0.030, 0.010);
      this.head.add(drop);
      if (s === 1) {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0012, 3, 10, Math.PI * 1.3), m.goldBright);
        cuff.position.set(s * 0.100, 0.083, 0.002);
        cuff.rotation.x = Math.PI / 2;
        cuff.rotation.z = 0.3;
        this.head.add(cuff);
      }
    }

    // Circlet resting on the hairline.
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.119, 0.003, 4, 36), m.goldBright);
    circlet.rotation.x = Math.PI / 2;
    circlet.position.y = 0.158;
    circlet.scale.z = 0.93;
    this.head.add(circlet);
    const circletGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.0115, 0), m.aether);
    circletGem.scale.set(0.75, 1.55, 0.5);
    circletGem.position.set(0, 0.168, 0.111);
    this.head.add(circletGem);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.033, 3), m.goldBright);
    crest.position.set(0, 0.188, 0.106);
    crest.rotation.x = 0.22;
    this.head.add(crest);
    for (const s of [1, -1] as const) {
      for (let i = 0; i < 2; i++) {
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.003, 0.017, 3), m.gold);
        const a = s * (0.5 + i * 0.3);
        pin.position.set(Math.sin(a) * 0.115, 0.165, Math.cos(a) * 0.108);
        pin.rotation.z = -a;
        this.head.add(pin);
      }
    }
  }

  // =========================================================================
  // Hair: cap, braid, long layered chains, fringe, loose strands
  // =========================================================================

  private buildHair(): void {
    const m = this.mats;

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
        anchor: new THREE.Vector3(c.x, 0.211, c.z),
        lengths: [0.09, 0.1, 0.08],
        width: c.w,
        tipScale: 0.18,
        restX: 1.12,
        restZ: c.rz,
        bendX: [0, -0.3, -0.42],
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
        anchor: new THREE.Vector3(c.x, 0.206, c.z),
        lengths: [0.1, 0.1, 0.075],
        width: 0.086,
        tipScale: 0.16,
        restX: 0.95,
        restZ: c.rz,
        bendX: [0, -0.32, -0.38],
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
      { x: -0.102, fan: -0.18, len: 0.55, w: 0.105, phase: 1.3 },
      { x: -0.036, fan: -0.05, len: 0.61, w: 0.115, phase: 2.7 },
      { x: 0.036, fan: 0.05, len: 0.6, w: 0.115, phase: 3.6 },
      { x: 0.102, fan: 0.18, len: 0.54, w: 0.105, phase: 4.1 },
    ];
    for (let i = 0; i < under.length; i++) {
      const c = under[i];
      this.addHairChain({
        anchor: new THREE.Vector3(c.x, 0.122, -0.11),
        lengths: [c.len * 0.35, c.len * 0.34, c.len * 0.31],
        width: c.w,
        tipScale: 0.3,
        restX: 0.15,
        restZ: c.fan,
        bendX: [0, 0.06, -0.025],
        bendZ: [0, c.fan * 0.7, c.fan * 0.45],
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

    // Main long locks: a full, overlapping fall of hair.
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
      { x: -0.11, y: 0.142, z: -0.084, lengths: [0.22, 0.21, 0.19], w: 0.086, pal: 1, fan: -0.2, phase: 0.4, bendX: [0, -0.02, 0.05] },
      { x: -0.082, y: 0.15, z: -0.098, lengths: [0.25, 0.24, 0.21], w: 0.098, pal: 0, fan: -0.13, phase: 1.0, bendX: [0, 0.02, 0.05] },
      { x: -0.052, y: 0.158, z: -0.108, lengths: [0.27, 0.26, 0.23], w: 0.102, pal: 2, fan: -0.06, phase: 1.7, bendX: [0, 0.035, 0.045] },
      { x: -0.018, y: 0.162, z: -0.112, lengths: [0.29, 0.28, 0.25], w: 0.098, pal: 0, fan: -0.02, phase: 2.4, bendX: [0, 0.04, 0.03] },
      { x: 0.018, y: 0.162, z: -0.112, lengths: [0.28, 0.27, 0.25], w: 0.1, pal: 2, fan: 0.03, phase: 3.1, bendX: [0, 0.03, 0.045] },
      { x: 0.052, y: 0.157, z: -0.106, lengths: [0.26, 0.25, 0.22], w: 0.1, pal: 1, fan: 0.08, phase: 3.8, bendX: [0, 0.025, 0.04] },
      { x: 0.083, y: 0.149, z: -0.095, lengths: [0.24, 0.23, 0.2], w: 0.09, pal: 2, fan: 0.15, phase: 4.5, bendX: [0, 0.0, 0.04] },
      { x: 0.111, y: 0.138, z: -0.078, lengths: [0.21, 0.2, 0.18], w: 0.08, pal: 0, fan: 0.22, phase: 5.2, bendX: [0, -0.02, 0.04] },
    ];
    for (let i = 0; i < mains.length; i++) {
      const b = mains[i];
      const chain = this.addHairChain({
        anchor: new THREE.Vector3(b.x, b.y, b.z),
        lengths: b.lengths,
        width: b.w,
        tipScale: 0.12,
        restX: 0.07,
        restZ: b.fan,
        bendX: b.bendX,
        bendZ: [0, b.fan * 0.45, b.fan * 0.8],
        palette: b.pal,
        phase: b.phase,
        flutter: 0.016,
        stiffness: 7.2,
        response: 1,
        ridge: -0.006,
        curveZ: -0.014,
        columns: 4,
        rows: 3,
      });
      if (i === 2 || i === 5) {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(b.w * 0.38, 0.0028, 3, 10), m.gold);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = -0.12;
        chain.joints[1].add(cuff);
      }
      if (i === 3) {
        const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.0062, 0), m.goldBright);
        bead.position.y = -b.lengths[2] + 0.006;
        chain.joints[2].add(bead);
      }
    }

    // Short over-layer locks that sit over the main fall and catch highlights.
    const over: Array<{ x: number; z: number; lengths: number[]; w: number; fan: number; pal: number; phase: number }> = [
      { x: -0.074, z: -0.122, lengths: [0.17, 0.16, 0.14], w: 0.082, fan: -0.16, pal: 2, phase: 0.7 },
      { x: -0.006, z: -0.13, lengths: [0.2, 0.18, 0.16], w: 0.09, fan: 0.03, pal: 0, phase: 2.1 },
      { x: 0.066, z: -0.124, lengths: [0.17, 0.16, 0.14], w: 0.08, fan: 0.17, pal: 2, phase: 4.6 },
    ];
    for (const o of over) {
      this.addHairChain({
        anchor: new THREE.Vector3(o.x, 0.158, o.z),
        lengths: o.lengths,
        width: o.w,
        tipScale: 0.16,
        restX: 0.16,
        restZ: o.fan,
        bendX: [0, 0.02, 0.03],
        bendZ: [0, o.fan * 0.4, o.fan * 0.6],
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
      { x: -0.032, z: -0.124, lengths: [0.21, 0.2, 0.18], w: 0.018, fan: -0.07, phase: 1.5 },
      { x: 0.04, z: -0.123, lengths: [0.21, 0.2, 0.18], w: 0.018, fan: 0.08, phase: 3.4 },
    ];
    for (let i = 0; i < highlights.length; i++) {
      const h = highlights[i];
      this.addHairChain({
        anchor: new THREE.Vector3(h.x, 0.132, h.z),
        lengths: h.lengths,
        width: h.w,
        tipScale: 0.08,
        restX: 0.14,
        restZ: h.fan,
        bendX: [0, 0.02, 0.0],
        bendZ: [0, h.fan * 0.3, h.fan * 0.5],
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

    // Face-framing temple locks, two layers per side.
    for (const s of [1, -1] as const) {
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.101, 0.148, 0.026),
        lengths: [0.15, 0.14, 0.12],
        width: 0.046,
        tipScale: 0.08,
        restX: -0.06,
        restZ: s * 0.1,
        bendX: [0, -0.02, 0.0],
        bendZ: [0, s * 0.04, s * 0.04],
        palette: s === 1 ? 2 : 0,
        phase: 0.7 + s * 0.3,
        flutter: 0.015,
        stiffness: 7,
        response: 1.15,
        ridge: 0.002,
        curveZ: 0.014,
        columns: 3,
        rows: 3,
      });
      this.addHairChain({
        anchor: new THREE.Vector3(s * 0.098, 0.132, -0.038),
        lengths: [0.18, 0.17, 0.15],
        width: 0.058,
        tipScale: 0.12,
        restX: 0.1,
        restZ: s * 0.15,
        bendX: [0, 0.02, 0.0],
        bendZ: [0, s * 0.04, s * 0.05],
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
    }

    // Fringe: wider, layered, side-swept locks.
    const fringe: Array<{
      x: number;
      y: number;
      z: number;
      segs: number[];
      w: number;
      rx: number;
      rz: number;
      bendX: number[];
      bendZ: number[];
      pal: number;
      phase: number;
      cols: number;
    }> = [
      { x: -0.005, y: 0.188, z: 0.078, segs: [0.042, 0.035, 0.028], w: 0.062, rx: -0.42, rz: 0.1, bendX: [0, -0.01, 0.02], bendZ: [0, 0.06, 0.04], pal: 2, phase: 2.2, cols: 3 },
      { x: -0.072, y: 0.184, z: 0.072, segs: [0.035, 0.03, 0.025], w: 0.052, rx: -0.35, rz: -0.22, bendX: [0, -0.03, 0.02], bendZ: [0, -0.04, -0.02], pal: 3, phase: 1.1, cols: 3 },
      { x: -0.028, y: 0.188, z: 0.075, segs: [0.04, 0.033, 0.027], w: 0.06, rx: -0.4, rz: 0.18, bendX: [0, -0.02, 0.02], bendZ: [0, 0.08, 0.05], pal: 1, phase: 1.9, cols: 3 },
      { x: 0.014, y: 0.187, z: 0.074, segs: [0.04, 0.035, 0.028], w: 0.055, rx: -0.38, rz: 0.35, bendX: [0, -0.01, 0.02], bendZ: [0, 0.1, 0.06], pal: 2, phase: 2.6, cols: 3 },
      { x: 0.06, y: 0.18, z: 0.065, segs: [0.04, 0.035, 0.028], w: 0.046, rx: -0.3, rz: 0.44, bendX: [0, 0.0, 0.02], bendZ: [0, 0.09, 0.05], pal: 1, phase: 3.3, cols: 3 },
      { x: -0.03, y: 0.2, z: 0.075, segs: [0.05, 0.045, 0.035], w: 0.062, rx: -0.9, rz: 0.42, bendX: [0, 0.3, 0.2], bendZ: [0, 0.2, 0.14], pal: 2, phase: 0.2, cols: 4 },
      { x: -0.015, y: 0.201, z: 0.072, segs: [0.055, 0.048, 0.038], w: 0.056, rx: -0.88, rz: 0.28, bendX: [0, 0.28, 0.18], bendZ: [0, 0.16, 0.11], pal: 1, phase: 0.8, cols: 4 },
      { x: 0.008, y: 0.199, z: 0.069, segs: [0.05, 0.045, 0.035], w: 0.05, rx: -0.84, rz: 0.45, bendX: [0, 0.24, 0.15], bendZ: [0, 0.14, 0.1], pal: 2, phase: 2.9, cols: 3 },
      { x: -0.05, y: 0.194, z: 0.064, segs: [0.055, 0.05, 0.04], w: 0.052, rx: -0.65, rz: -0.32, bendX: [0, 0.18, 0.11], bendZ: [0, -0.1, -0.07], pal: 0, phase: 1.5, cols: 3 },
      { x: 0.035, y: 0.196, z: 0.06, segs: [0.05, 0.045, 0.038], w: 0.045, rx: -0.58, rz: 0.4, bendX: [0, 0.15, 0.1], bendZ: [0, 0.11, 0.07], pal: 2, phase: 2.4, cols: 3 },
      { x: -0.075, y: 0.187, z: 0.045, segs: [0.05, 0.045, 0.038], w: 0.038, rx: -0.4, rz: -0.36, bendX: [0, 0.1, 0.06], bendZ: [0, -0.07, -0.05], pal: 3, phase: 3.2, cols: 3 },
      { x: 0.06, y: 0.189, z: 0.047, segs: [0.05, 0.045, 0.038], w: 0.038, rx: -0.36, rz: 0.4, bendX: [0, 0.08, 0.05], bendZ: [0, 0.07, 0.04], pal: 0, phase: 4.0, cols: 3 },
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
        palette: f.pal,
        phase: f.phase,
        flutter: 0.011,
        stiffness: 9,
        response: 0.7,
        ridge: 0.004,
        curveZ: 0.016,
        columns: f.cols,
        rows: 3,
      });
    }

    // Side braid, built as three twisted strands with gold cuffs.
    this.buildBraid();
    // A coiled half-up knot gives the crown a rounded, styled silhouette.
    this.buildHairKnot();
    this.finalizeHairMesh();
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
    const radial = opts.width >= 0.075 ? 6 : 5;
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
      const thickness = Math.max(0.0022, width * lerp(0.44, 0.26, t));
      const centreZ = opts.curveZ * t * t;
      const y = opts.anchor.y - distance;
      this.tmpColor.copy(topColor).lerp(tipColor, Math.min(1, t * 1.06));
      const rootShade = lerp(0.74, 1, smoothstep(0, 0.14, t));
      const strandPhase = opts.phase * 1.7;
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * TAU;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        const lobe = 1 + 0.04 * Math.sin(a * 3 + strandPhase + t * 2.6);
        positions.push(
          opts.anchor.x + sa * width * 0.5 * lobe,
          y,
          opts.anchor.z + centreZ + ca * thickness * 0.5 * lobe,
        );
        const edge =
          (0.93 + 0.1 * ca + 0.04 * Math.sin(a * 3 + strandPhase + t * 19)) * rootShade;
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
    positions.push(opts.anchor.x, opts.anchor.y - total, opts.anchor.z + opts.curveZ);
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
    const cols = 18;
    const rows = 16;

    // Outer wine sheet: a diagonal half-cape that leaves the right back free.
    const outer = this.createCapeSheet(cols, rows, false, true);
    const outerMesh = new THREE.Mesh(outer.geometry, m.cape);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    this.capeRoot.add(outerMesh);
    this.capeSheets.push({ mesh: outerMesh, base: outer.base, cols: outer.cols, rows: outer.rows });

    // Gold piping — border faces only, expanded just beyond the wine edge.
    const border = this.createCapeSheet(cols, rows, true, false);
    const borderMesh = new THREE.Mesh(border.geometry, m.goldCloth);
    borderMesh.castShadow = false;
    borderMesh.receiveShadow = true;
    this.capeRoot.add(borderMesh);
    this.capeSheets.push({ mesh: borderMesh, base: border.base, cols: border.cols, rows: border.rows });

    // A single gold chain linking the cape to the shoulder clasp.
    const link = [
      new THREE.Vector3(0.1, 0.02, -0.03),
      new THREE.Vector3(0.115, -0.02, -0.045),
      new THREE.Vector3(0.128, -0.06, -0.06),
    ];
    addMesh(this.capeRoot, tubeGeometry(link, 0.0024, 10, 4, false), m.gold, false);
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

    // Crystal orb.
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), m.aether);
    crystal.scale.set(0.82, 1.9, 0.82);
    crystal.position.set(0, 1.155, 0);
    crystal.castShadow = false;
    this.staff.add(crystal);
    crystal.name = 'staffOrb';
    this.orbMesh = crystal;
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), m.aetherGlowSoft);
    inner.position.copy(crystal.position);
    inner.scale.set(0.7, 1.8, 0.7);
    this.staff.add(inner);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), m.aetherGlow);
    glow.position.copy(crystal.position);
    glow.scale.set(0.95, 1.3, 0.95);
    glow.castShadow = false;
    this.staff.add(glow);
    this.staffGlow = glow;

    // Halo ring around the crystal.
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0026, 4, 24), m.goldBright);
    halo.position.copy(crystal.position);
    halo.rotation.x = Math.PI / 2;
    halo.rotation.z = 0.25;
    halo.castShadow = false;
    this.staff.add(halo);
    this.staffHalo = halo;
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.002, 3, 20), m.aetherGlowSoft);
    halo2.position.copy(crystal.position);
    halo2.rotation.y = Math.PI / 2;
    halo2.rotation.x = 0.4;
    this.staff.add(halo2);

    // Orbiting shards.
    const shardGroup = new THREE.Group();
    shardGroup.position.copy(crystal.position);
    this.staff.add(shardGroup);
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

    // A little gold cage bridge under the crystal.
    const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.003, 3, 16, Math.PI), m.gold);
    bridge.position.set(0, 1.045, 0);
    bridge.rotation.z = Math.PI;
    this.staff.add(bridge);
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

    // Locomotion weights.
    this.speedSmoothed = damp(this.speedSmoothed, Math.max(0, motion.speed), 10, dt);
    const speed = this.speedSmoothed;
    this.moveW = damp(this.moveW, clamp(speed / 1.35, 0, 1), 8, dt);
    this.runW = damp(this.runW, clamp((speed - 2.5) / 2.3, 0, 1), 5.5, dt);

    const stride = lerp(0.92, 1.6, this.runW);
    if (speed > 0.035) {
      this.walkPhase = (this.walkPhase + dt * TAU * 0.62 * speed / stride) % TAU;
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

    // ---- base locomotion -------------------------------------------------
    let hipX =
      idle * (0.016 * Math.sin(t * 0.48) + 0.005 * Math.sin(t * 0.21)) +
      move * 0.016 * Math.sin(phase + 0.35) +
      run * 0.006 * Math.sin(phase + 0.2);
    let hipY =
      HIP_Y +
      idle * 0.002 * breath -
      move * (0.008 + 0.01 * run) +
      move * (0.012 + 0.026 * run) * Math.cos(2 * phase + Math.PI);
    let hipZ = move * 0.008;
    const turnBank = clamp(this.turnRate * 0.016, -0.09, 0.09);
    let hipYaw = move * 0.08 * Math.sin(phase) + idle * 0.018 * Math.sin(t * 0.31);
    let hipRoll =
      idle * 0.018 * Math.sin(t * 0.47 + 0.5) +
      move * 0.022 * Math.sin(phase + 0.4) +
      turnBank;
    let hipPitch = move * 0.015 + run * 0.04;
    let torsoYaw = move * 0.042 * Math.sin(phase - 0.08) + idle * 0.012 * Math.sin(t * 0.27 + 1.1);
    let torsoPitch = move * 0.03 + run * 0.075 + breath * 0.007 * idle;
    let torsoRoll = -hipRoll * 0.3 + idle * 0.008 * Math.sin(t * 0.42 + 1.3) + move * 0.008 * Math.sin(phase + 1);
    let chestYaw = move * -0.118 * Math.sin(phase - 0.16) + idle * 0.016 * Math.sin(t * 0.22);
    let chestPitch = move * 0.018 + run * 0.095 + breath * (0.012 * idle + 0.006);
    let chestRoll = -hipRoll * 0.34 + idle * 0.007 * Math.sin(t * 0.4 + 2) - turnBank * 0.25;
    let neckYaw = -chestYaw * 0.28;
    let neckPitch = -chestPitch * 0.22 + breath2 * 0.008;
    let neckRoll = -chestRoll * 0.3;
    let headYaw = -chestYaw * 0.55 - torsoYaw * 0.25 + this.lookYaw;
    let headPitch = -chestPitch * 0.55 - torsoPitch * 0.2 + this.lookPitch + breath2 * 0.006;
    let headRoll =
      -chestRoll * 0.3 +
      idle * (0.009 * Math.sin(t * 0.37 + 0.4) + 0.006 * Math.sin(t * 0.17 + 1.8));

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

    if (this.castKind !== null && castW > 0.001) {
      const ct = this.castTime;
      if (this.castKind === 'bolt') {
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

    // Spin group (nova pirouette).
    if (this.castKind === 'nova') {
      this.castSpin = dSpin;
    } else {
      this.castSpin = 0;
    }
    this.spin.rotation.y = this.castSpin;

    // ---- leg IK ----------------------------------------------------------
    const stride = lerp(0.92, 1.6, run);
    const amp = move;
    const lift = (0.06 + 0.09 * run) * move;
    this.computeFootCycle(phase / TAU, stride, lift, this.footData, 0);
    this.computeFootCycle((phase / TAU + 0.5) % 1, stride, lift, this.footData, 3);

    const idleFootLZ = 0.024;
    const idleFootRZ = -0.018;
    const footLZ = idleFootLZ * (1 - amp) + this.footData[0] * amp + dFootLZ * castW;
    const footLY = ANKLE_Y + this.footData[1] * amp + dFootLY * castW;
    const footLPitch = this.footData[2] * amp + dFootLPitch * castW;
    const footRZ = idleFootRZ * (1 - amp) + this.footData[3] * amp + dFootRZ * castW;
    const footRY = ANKLE_Y + this.footData[4] * amp + dFootRY * castW;
    const footRPitch = this.footData[5] * amp + dFootRPitch * castW;

    const hipWorldY = hipY - 0.012;
    solveTwoBone(this.thighL, this.kneeL, this.ankleL, hipWorldY, footLZ, footLY, THIGH_LEN, SHIN_LEN, footLPitch);
    solveTwoBone(this.thighR, this.kneeR, this.ankleR, hipWorldY, footRZ, footRY, THIGH_LEN, SHIN_LEN, footRPitch);
    this.thighL.rotation.z = 0.016 - hipRoll;
    this.thighR.rotation.z = -0.016 - hipRoll;
    this.thighL.rotation.y = -hipYaw;
    this.thighR.rotation.y = -hipYaw;
    this.ankleL.rotation.y = 0.035;
    this.ankleR.rotation.y = -0.035;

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

    // Keep the staff close to the authored world pitch despite the arm chain.
    const armRx = this.clavicleR.rotation.x + this.upperArmR.rotation.x + this.elbowR.rotation.x + this.wristR.rotation.x;
    const armRy = this.upperArmR.rotation.y + this.elbowR.rotation.y + this.wristR.rotation.y;
    const armRz = this.clavicleR.rotation.z + this.upperArmR.rotation.z + this.elbowR.rotation.z + this.wristR.rotation.z;
    this.staff.rotation.set(staffPitch - armRx, staffYaw - armRy, staffRoll - armRz);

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
    const sway = Math.sin(elapsed * 0.5) * 0.012;

    const hairTarget = 0.16 * speedN + 0.16 * this.runW + castFlare * 0.18 + this.hurtW * 0.1;
    const hairLeanTarget = clamp(-this.turnRate * 0.16, -0.55, 0.55) + castFlare * 0.12 * Math.sin(elapsed * 2.1);
    this.hairLift = damp(this.hairLift, hairTarget, 4.4, dt);
    this.hairLean = damp(this.hairLean, hairLeanTarget, 4.0, dt);

    const capeTarget = 0.04 + speedN * 0.3 + this.runW * 0.16 + castFlare * 0.62 + this.hurtW * 0.18;
    const capeLeanTarget = clamp(-this.turnRate * 0.075, -0.5, 0.5) + sway + castFlare * 0.1 * Math.sin(elapsed * 1.8);
    this.capeLift = damp(this.capeLift, capeTarget, 3.1, dt);
    this.capeLean = damp(this.capeLean, capeLeanTarget, 3.0, dt);
    this.capePhase += dt * (1.4 + speedN * 2.8 + castFlare * 2.5);

    this.braidSwingZ = clamp(-this.turnRate * 0.09, -0.5, 0.5) + Math.sin(elapsed * 0.8) * 0.025;

    // Hair chains.
    const flutterBase = 0.25 + speedN * 1.5 + castFlare * 0.7;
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
      this.updateCapeSheet(this.capeSheets[i], elapsed);
    }

    // Skirt panels.
    for (const p of this.skirtPanels) {
      const walkSway = Math.sin(this.walkPhase + p.phase) * 0.06 * this.moveW;
      const idleSway = Math.sin(elapsed * 1.1 + p.phase) * 0.012;
      const lift =
        0.012 +
        0.11 * speedN +
        castFlare * 0.2 +
        this.hurtW * 0.06 +
        Math.max(0, Math.sin(elapsed * 2.0 + p.phase)) * 0.008 * (0.4 + speedN);
      const targetRootX = (lift + walkSway + idleSway) * p.response;
      const targetRootZ =
        clamp(-this.turnRate * 0.055, -0.35, 0.35) * p.response +
        Math.sin(elapsed * 0.8 + p.phase * 1.3) * 0.01;
      p.curRootX = damp(p.curRootX, targetRootX, 5.2, dt);
      p.curRootZ = damp(p.curRootZ, targetRootZ, 4.4, dt);
      const targetTipX = p.curRootX * 0.75 + Math.sin(elapsed * 2.2 + p.phase) * 0.016 * (0.3 + speedN);
      const targetTipZ = p.curRootZ * 0.8 + Math.sin(elapsed * 1.7 + p.phase + 0.7) * 0.018;
      p.curTipX = damp(p.curTipX, targetTipX, 4.2, dt);
      p.curTipZ = damp(p.curTipZ, targetTipZ, 3.8, dt);
      p.root.rotation.x = p.curRootX;
      p.root.rotation.z = p.curRootZ;
      p.tip.rotation.x = p.curTipX;
      p.tip.rotation.z = p.curTipZ;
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
    const ripple = 0.009 + speedN * 0.014 + this.castW * 0.01;
    const flare = this.capeLift * 0.11;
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
    this.staffOrb.scale.set(0.82, 1.9, 0.82);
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
