/**
 * AURELITH enemies — three hand-authored procedural models:
 *   • wisp   — a broken gilded lantern-spirit with a teal flame and ribbons
 *   • golem  — a mossy ancient stone guardian with a molten chest core
 *   • warden — a 5.8 m crowned, antlered tree/stone boss
 *
 * The class owns only its visuals. AI, movement and facing belong to the game.
 * Models face +Z, roots sit at the ground (the wisp hovers above it).
 */
import * as THREE from 'three';
import {
  TAU,
  addMesh,
  clamp,
  collectFadeEntries,
  createToonGradient,
  damp,
  hash01,
  lerp,
  limbGeometry,
  mergeStaticMeshes,
  ribbonGeometry,
  smoothstep,
  solveTwoBone,
  toon,
  tubeGeometry,
  type FadeEntry,
} from './characters/ProceduralKit';

/** The six Hollow kinds (#14): wisp, golem and warden are procedural; husk and archer are skinned KayKit skeletons; the flyer is procedural. */
export type EnemyKind = 'wisp' | 'golem' | 'warden' | 'husk' | 'archer' | 'flyer';

/** v2 visual state (#14): what the AI is doing, for the model to show. */
export type EnemyVisualState = 'idle' | 'move' | 'windup' | 'attack' | 'recover' | 'stagger' | 'airborne' | 'knockdown' | 'spawn' | 'dead';

export interface EnemyMotion {
  moving: boolean;
  speed: number;
  state?: EnemyVisualState;
  /** Seconds in `state`. */
  stateTime?: number;
  /** Length of the current windup (s), so a strike can land on time. */
  windup?: number;
  /** Walking backwards (archer kiting). */
  backward?: boolean;
  /** Stunned: how much it reels (0–1). */
  dizzy?: number;
  /** Camera distance, for animation LOD. */
  distance?: number;
}

interface EnemyMats {
  stoneLight: THREE.MeshToonMaterial;
  stone: THREE.MeshToonMaterial;
  stoneDark: THREE.MeshToonMaterial;
  stoneVoid: THREE.MeshToonMaterial;
  moss: THREE.MeshToonMaterial;
  mossDark: THREE.MeshToonMaterial;
  bark: THREE.MeshToonMaterial;
  barkDark: THREE.MeshToonMaterial;
  bone: THREE.MeshToonMaterial;
  cloth: THREE.MeshToonMaterial;
  gold: THREE.MeshStandardMaterial;
  goldDim: THREE.MeshStandardMaterial;
  goldCloth: THREE.MeshStandardMaterial;
  ember: THREE.MeshStandardMaterial;
  emberGlow: THREE.MeshBasicMaterial;
  teal: THREE.MeshStandardMaterial;
  tealGlow: THREE.MeshBasicMaterial;
  tealSoft: THREE.MeshBasicMaterial;
  pale: THREE.MeshToonMaterial;
  eye: THREE.MeshBasicMaterial;
}

interface FlashMat {
  mat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseIntensity: number;
}

interface DeathFragment {
  mesh: THREE.Mesh;
  sx: number;
  sy: number;
  sz: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  rx: number;
  ry: number;
  rz: number;
}

interface ClothChain {
  joints: THREE.Group[];
  baseX: number[];
  baseZ: number[];
  phase: number;
  flutter: number;
  response: number;
}

interface OrbitShard {
  pivot: THREE.Object3D;
  mesh: THREE.Object3D;
  phase: number;
  y: number;
}

interface WispParts {
  float: THREE.Group;
  core: THREE.Mesh;
  coreInner: THREE.Mesh;
  glow: THREE.Mesh;
  cage: THREE.Group;
  finial: THREE.Object3D;
  ribbons: ClothChain[];
  petals: OrbitShard[];
  petalOrbit: THREE.Group;
  embers: THREE.Mesh[];
  emberPhases: number[];
}

interface GolemParts {
  body: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  shoulders: THREE.Group[];
  upperArms: THREE.Group[];
  elbows: THREE.Group[];
  thighs: THREE.Group[];
  knees: THREE.Group[];
  ankles: THREE.Group[];
  core: THREE.Mesh;
  coreGlow: THREE.Mesh;
  mossSway: THREE.Object3D[];
}

interface WardenParts {
  body: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  shoulders: THREE.Group[];
  upperArms: THREE.Group[];
  elbows: THREE.Group[];
  thighs: THREE.Group[];
  knees: THREE.Group[];
  ankles: THREE.Group[];
  core: THREE.Mesh;
  coreGlow: THREE.Mesh;
  crown: THREE.Group;
  crownShards: OrbitShard[];
  banners: ClothChain[];
  antlers: THREE.Object3D;
}

const WHITE = new THREE.Color(0xffffff);

/**
 * Fraction of the gait cycle a foot is planted. While planted it travels one
 * stride backward, so the cycle rate must be FOOT_STANCE · speed / stride for
 * the feet not to slide (#11 C).
 */
const FOOT_STANCE = 0.64;

export class EnemyModel {
  private static instances = 0;
  readonly root = new THREE.Group();
  readonly height: number;

  private readonly kind: EnemyKind;
  private readonly scene: THREE.Scene;
  private readonly gradient: THREE.DataTexture;
  private readonly mats: EnemyMats;
  private readonly visual: THREE.Group;
  private readonly fadeEntries: FadeEntry[];
  private readonly flashMats: FlashMat[] = [];
  private readonly fragments: DeathFragment[] = [];
  private readonly rockGeo: THREE.BufferGeometry;
  private readonly rockGeoI: THREE.BufferGeometry;
  private readonly shardGeo: THREE.BufferGeometry;

  private wisp: WispParts | null = null;
  private golem: GolemParts | null = null;
  private warden: WardenParts | null = null;

  private walkPhase = 0;
  private moveBlend = 0;
  /** #14: windup raise and strike slam, blended from the AI state. */
  private windupBlend = 0;
  private strikeBlend = 0;
  /** Per-instance idle clock offset and rate so a pack never breathes in lockstep (#11 C). */
  private readonly clockOffset: number;
  private readonly clockRate: number;
  private flashLevel = 0;
  private flashDirty = false;
  private deathActive = false;
  private deathTime = 0;
  private disposed = false;
  private alphaApplied = 1;

  private readonly tmpA = new THREE.Color();
  private readonly tmpB = new THREE.Color();

  constructor(scene: THREE.Scene, kind: EnemyKind) {
    this.scene = scene;
    this.kind = kind;
    this.height = kind === 'wisp' ? 1.12 : kind === 'golem' ? 2.4 : 5.8;
    this.root.name = `enemy-${kind}`;
    const instance = ++EnemyModel.instances;
    this.clockOffset = hash01(instance * 7.13) * 40;
    this.clockRate = 0.9 + hash01(instance * 3.71 + 11) * 0.2;
    this.walkPhase = hash01(instance * 5.31 + 3) * TAU;
    this.gradient = createToonGradient([76, 154, 242]);
    this.mats = this.createMaterials();

    this.rockGeo = faceted(new THREE.DodecahedronGeometry(1, 0));
    this.rockGeoI = faceted(new THREE.IcosahedronGeometry(1, 0));
    this.shardGeo = faceted(new THREE.TetrahedronGeometry(1, 0));

    this.visual = new THREE.Group();
    this.root.add(this.visual);

    if (kind === 'wisp') this.buildWisp();
    else if (kind === 'golem') this.buildGolem();
    else this.buildWarden();

    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        if (!mesh.castShadow && !(mesh.material as THREE.Material).transparent) mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    // Static rocks, moss and gold on the same animated limb can share a draw.
    const protectedMeshes = new Set<THREE.Mesh>();
    for (const fragment of this.fragments) protectedMeshes.add(fragment.mesh);
    if (this.wisp) {
      const w = this.wisp;
      protectedMeshes.add(w.core);
      protectedMeshes.add(w.coreInner);
      protectedMeshes.add(w.glow);
      for (const petal of w.petals) protectedMeshes.add(petal.mesh as THREE.Mesh);
      for (const ember of w.embers) protectedMeshes.add(ember);
    }
    if (this.golem) {
      protectedMeshes.add(this.golem.core);
      protectedMeshes.add(this.golem.coreGlow);
    }
    if (this.warden) {
      protectedMeshes.add(this.warden.core);
      protectedMeshes.add(this.warden.coreGlow);
      for (const shard of this.warden.crownShards) protectedMeshes.add(shard.mesh as THREE.Mesh);
    }
    const mergeStats = mergeStaticMeshes(this.root, protectedMeshes);
    this.root.userData.mergeStats = mergeStats;

    this.fadeEntries = collectFadeEntries(this.root);
    this.collectFlashMaterials();
    scene.add(this.root);
  }

  // =========================================================================
  // Materials
  // =========================================================================

  private createMaterials(): EnemyMats {
    const g = this.gradient;
    const gold = new THREE.MeshStandardMaterial({
      color: 0xd6a95c,
      metalness: 0.4,
      roughness: 0.33,
      emissive: 0x271705,
      emissiveIntensity: 0.3,
    });
    const goldDim = new THREE.MeshStandardMaterial({
      color: 0x8f6c36,
      metalness: 0.45,
      roughness: 0.45,
      emissive: 0x150d03,
      emissiveIntensity: 0.2,
    });
    const goldCloth = new THREE.MeshStandardMaterial({
      color: 0xc9a05a,
      metalness: 0.35,
      roughness: 0.4,
      emissive: 0x1d1104,
      emissiveIntensity: 0.2,
      side: THREE.DoubleSide,
    });
    const ember = new THREE.MeshStandardMaterial({
      color: 0xff9a4a,
      emissive: 0xff3c0e,
      emissiveIntensity: 1.05,
      metalness: 0.1,
      roughness: 0.42,
    });
    const emberGlow = new THREE.MeshBasicMaterial({
      color: 0xff8a4c,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const teal = new THREE.MeshStandardMaterial({
      color: 0x69efdd,
      emissive: 0x0f9e8d,
      emissiveIntensity: 0.85,
      metalness: 0.05,
      roughness: 0.22,
      transparent: true,
      opacity: 0.94,
    });
    const tealGlow = new THREE.MeshBasicMaterial({
      color: 0x89f7e6,
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const tealSoft = new THREE.MeshBasicMaterial({
      color: 0xa7f8ea,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    return {
      stoneLight: toon(g, 0x9a978b),
      stone: toon(g, 0x74756c),
      stoneDark: toon(g, 0x4c5963),
      stoneVoid: toon(g, 0x30363a),
      moss: toon(g, 0x5b8049),
      mossDark: toon(g, 0x3e5e35),
      bark: toon(g, 0x514436),
      barkDark: toon(g, 0x342d26),
      bone: toon(g, 0xd8ccb0),
      cloth: toon(g, 0xffffff, { vertexColors: true, side: THREE.DoubleSide }),
      gold,
      goldDim,
      goldCloth,
      ember,
      emberGlow,
      teal,
      tealGlow,
      tealSoft,
      pale: toon(g, 0xf5ecd6),
      eye: new THREE.MeshBasicMaterial({ color: 0xffd48a, toneMapped: false }),
    };
  }

  private collectFlashMaterials(): void {
    const seen = new Set<THREE.Material>();
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of list) {
        if (seen.has(m)) continue;
        seen.add(m);
        if (m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshStandardMaterial) {
          this.flashMats.push({
            mat: m,
            baseEmissive: m.emissive.clone(),
            baseIntensity: m.emissiveIntensity,
          });
        }
      }
    });
  }

  // =========================================================================
  // Shared helpers
  // =========================================================================

  private rock(
    parent: THREE.Object3D,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    lowPoly = false,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(lowPoly ? this.rockGeoI : this.rockGeo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private glow(
    parent: THREE.Object3D,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }

  private tube(
    parent: THREE.Object3D,
    material: THREE.Material,
    points: THREE.Vector3[],
    radius: number,
    tubular = 20,
    radial = 4,
    cast = false,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(tubeGeometry(points, radius, tubular, radial, false), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private taperedTube(
    parent: THREE.Object3D,
    material: THREE.Material,
    points: THREE.Vector3[],
    radiusStart: number,
    radiusEnd: number,
    tubular = 14,
    radial = 4,
    cast = false,
  ): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
    const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const ring = radial + 1;
    const center = new THREE.Vector3();
    for (let i = 0; i <= tubular; i++) {
      const t = i / tubular;
      curve.getPointAt(t, center);
      const r = lerp(radiusStart, radiusEnd, t);
      for (let j = 0; j < ring; j++) {
        const idx = i * ring + j;
        pos.setXYZ(
          idx,
          center.x + (pos.getX(idx) - center.x) * r,
          center.y + (pos.getY(idx) - center.y) * r,
          center.z + (pos.getZ(idx) - center.z) * r,
        );
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private clothChain(
    parent: THREE.Object3D,
    start: THREE.Vector3,
    lengths: number[],
    widths: number[],
    colorTop: THREE.Color,
    colorBottom: THREE.Color,
    material: THREE.Material,
    baseX: number[],
    baseZ: number[],
    phase: number,
    flutter = 0.03,
  ): ClothChain {
    const joints: THREE.Group[] = [];
    let cur = parent;
    for (let i = 0; i < lengths.length; i++) {
      const j = new THREE.Group();
      if (i === 0) j.position.copy(start);
      else j.position.y = -lengths[i - 1];
      cur.add(j);
      joints.push(j);
      const t0 = i / lengths.length;
      const t1 = (i + 1) / lengths.length;
      this.tmpA.copy(colorTop).lerp(colorBottom, t0 * 0.9);
      this.tmpB.copy(colorTop).lerp(colorBottom, Math.min(1, t1 * 1.05));
      const geo = ribbonGeometry({
        length: lengths[i],
        widthTop: widths[i],
        widthBottom: widths[i + 1] ?? widths[i] * 0.9,
        rows: 3,
        columns: 2,
        curveZ: 0.026,
        bulge: 0.055,
        colorTop: this.tmpA.clone(),
        colorBottom: this.tmpB.clone(),
        edgeShade: 0.1,
      });
      addMesh(j, geo, material);
      cur = j;
    }
    return { joints, baseX, baseZ, phase, flutter, response: 1 };
  }

  private addFragments(
    count: number,
    centerY: number,
    spreadX: number,
    spreadY: number,
    materials: THREE.Material[],
    size: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const h1 = hash01(i * 12.113 + 1.7);
      const h2 = hash01(i * 3.771 + 9.2);
      const h3 = hash01(i * 8.917 + 4.4);
      const material = materials[i % materials.length];
      const mesh = new THREE.Mesh(i % 3 === 0 ? this.shardGeo : this.rockGeoI, material);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.visible = false;
      const sx = (h1 * 2 - 1) * spreadX;
      const sy = centerY + (h2 * 2 - 1) * spreadY;
      const sz = (h3 * 2 - 1) * spreadX * 0.7;
      const s = size * (0.55 + h1 * 0.9);
      mesh.scale.set(s, s * (0.7 + h2 * 0.8), s);
      mesh.position.set(sx, sy, sz);
      this.root.add(mesh);
      this.fragments.push({
        mesh,
        sx,
        sy,
        sz,
        vx: (h1 * 2 - 1) * 1.2 + 0.2,
        vy: 1.0 + h2 * 1.6,
        vz: (h3 * 2 - 1) * 1.2 + 0.3,
        spinX: (h1 - 0.5) * 9,
        spinY: (h2 - 0.5) * 9,
        spinZ: (h3 - 0.5) * 9,
        rx: h1 * TAU,
        ry: h2 * TAU,
        rz: h3 * TAU,
      });
    }
  }

  private applyFlash(): void {
    const t = this.flashLevel;
    for (const f of this.flashMats) {
      if (t > 0.002) {
        f.mat.emissive.copy(f.baseEmissive).lerp(WHITE, t * 0.78);
        f.mat.emissiveIntensity = f.baseIntensity + t * 1.8;
      } else {
        f.mat.emissive.copy(f.baseEmissive);
        f.mat.emissiveIntensity = f.baseIntensity;
      }
    }
  }

  private updateCloth(chain: ClothChain, elapsed: number, trail: number, lean: number, dt: number): void {
    const count = chain.joints.length;
    for (let i = 0; i < count; i++) {
      const w = (i + 1) * chain.response;
      const flutter = Math.sin(elapsed * (1.25 + i * 0.12) + chain.phase + i * 0.8) * chain.flutter * w;
      const targetX = chain.baseX[i] + trail * w + flutter;
      const targetZ = chain.baseZ[i] + lean * w + Math.sin(elapsed * 0.81 + chain.phase * 1.4 + i) * chain.flutter * 0.55 * w;
      const k = 5.5 / (1 + i * 0.4);
      chain.joints[i].rotation.x = damp(chain.joints[i].rotation.x, targetX, k, dt);
      chain.joints[i].rotation.z = damp(chain.joints[i].rotation.z, targetZ, k, dt);
    }
  }

  // =========================================================================
  // Wisp
  // =========================================================================

  private buildWisp(): void {
    const m = this.mats;
    const float = new THREE.Group();
    float.position.y = 0.62;
    this.visual.add(float);

    const core = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.001, 0),
          new THREE.Vector2(0.065, 0.045),
          new THREE.Vector2(0.115, 0.13),
          new THREE.Vector2(0.13, 0.22),
          new THREE.Vector2(0.095, 0.33),
          new THREE.Vector2(0.045, 0.41),
          new THREE.Vector2(0.001, 0.46),
        ],
        12,
      ),
      m.teal,
    );
    core.position.y = -0.12;
    core.castShadow = false;
    float.add(core);
    const coreInner = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.001, 0),
          new THREE.Vector2(0.035, 0.03),
          new THREE.Vector2(0.055, 0.11),
          new THREE.Vector2(0.045, 0.2),
          new THREE.Vector2(0.001, 0.26),
        ],
        10,
      ),
      m.tealSoft,
    );
    coreInner.position.y = -0.07;
    coreInner.castShadow = false;
    float.add(coreInner);
    const glow = this.glow(float, m.tealGlow, 0, 0.1, 0, 0.17, 0.22, 0.17);
    const glow2 = this.glow(float, m.tealGlow, 0, 0.08, 0, 0.29, 0.35, 0.29);
    (glow2.material as THREE.MeshBasicMaterial).opacity = 0.045;

    // Broken gilded cage.
    const cage = new THREE.Group();
    float.add(cage);
    const bottomRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.011, 4, 22, Math.PI * 1.62), m.gold);
    bottomRing.rotation.x = Math.PI / 2;
    bottomRing.rotation.z = 0.4;
    bottomRing.position.y = -0.26;
    bottomRing.castShadow = true;
    cage.add(bottomRing);
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.009, 4, 18, Math.PI * 1.4), m.gold);
    topRing.rotation.x = Math.PI / 2;
    topRing.rotation.z = -0.6;
    topRing.position.y = 0.27;
    topRing.castShadow = true;
    cage.add(topRing);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.25;
      const topA = a - 0.3;
      const h = i === 4 ? 0.15 : i === 1 ? 0.22 : 0.27;
      const pts = [
        new THREE.Vector3(Math.cos(a) * 0.18, -0.26, Math.sin(a) * 0.18),
        new THREE.Vector3(Math.cos(a) * 0.255, -0.08, Math.sin(a) * 0.255),
        new THREE.Vector3(Math.cos(a) * 0.23, 0.1, Math.sin(a) * 0.23),
        new THREE.Vector3(Math.cos(topA) * 0.13, h, Math.sin(topA) * 0.13),
      ];
      if (i === 1) pts.splice(2, 1, new THREE.Vector3(Math.cos(a) * 0.25, 0.07, Math.sin(a) * 0.25));
      this.tube(cage, m.gold, pts, 0.008, 14, 4, true);
    }
    // A fine gilded spiral wraps the flame, binding it to the lantern.
    const spiralPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const a = t * TAU * 1.6;
      spiralPts.push(
        new THREE.Vector3(
          Math.cos(a) * (0.175 - 0.02 * t),
          -0.2 + t * 0.38,
          Math.sin(a) * (0.175 - 0.02 * t),
        ),
      );
    }
    this.tube(cage, m.goldDim, spiralPts, 0.0045, 56, 3, false);
    // A little broken finial.
    const finial = new THREE.Group();
    finial.position.set(0.04, 0.27, 0.01);
    finial.rotation.z = -0.5;
    cage.add(finial);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.14, 5), m.gold);
    spike.position.y = 0.08;
    spike.castShadow = true;
    finial.add(spike);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.007, 4, 14, Math.PI), m.gold);
    hook.position.y = 0.17;
    hook.rotation.z = 0.4;
    finial.add(hook);
    // Little gold leaves on the cage.
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.5;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.09, 4), m.goldDim);
      leaf.position.set(Math.cos(a) * 0.22, 0.06 + i * 0.03, Math.sin(a) * 0.22);
      leaf.rotation.z = a + Math.PI / 2;
      leaf.rotation.x = 0.2;
      leaf.castShadow = true;
      cage.add(leaf);
    }

    // Ribbons falling from the cage — long, tapered and asymmetric.
    const ribbons: ClothChain[] = [];
    const ribbonTop = new THREE.Color(0x8af5e6);
    const ribbonBottom = new THREE.Color(0x0f6664);
    const ribbonSpecs: Array<{ a: number; lengths: number[]; widths: number[]; phase: number; lean: number; curl: number }> = [
      { a: 0.55, lengths: [0.22, 0.2, 0.22], widths: [0.078, 0.058, 0.034, 0.012], phase: 0.8, lean: 1, curl: 0.5 },
      { a: 1.75, lengths: [0.16, 0.15, 0.17], widths: [0.06, 0.045, 0.028, 0.01], phase: 2.6, lean: 0.8, curl: 0.38 },
      { a: 2.95, lengths: [0.24, 0.22, 0.24], widths: [0.085, 0.062, 0.036, 0.014], phase: 4.4, lean: 1.15, curl: 0.55 },
      { a: 4.35, lengths: [0.14, 0.13, 0.15], widths: [0.052, 0.04, 0.024, 0.009], phase: 1.7, lean: 0.7, curl: 0.32 },
      { a: 5.4, lengths: [0.2, 0.18, 0.2], widths: [0.07, 0.052, 0.03, 0.012], phase: 3.3, lean: 0.95, curl: 0.45 },
    ];
    for (let i = 0; i < ribbonSpecs.length; i++) {
      const spec = ribbonSpecs[i];
      const a = spec.a;
      const start = new THREE.Vector3(Math.cos(a) * 0.2, -0.24, Math.sin(a) * 0.2);
      const chain = this.clothChain(
        float,
        start,
        spec.lengths,
        spec.widths,
        ribbonTop,
        ribbonBottom,
        m.cloth,
        [spec.curl, spec.curl * 0.68, spec.curl * 0.5],
        [Math.cos(a) * spec.curl * 1.2, Math.cos(a) * spec.curl * 0.85, Math.cos(a) * spec.curl * 0.6],
        0.8 + i * 1.5,
        0.06,
      );
      ribbons.push(chain);
      if (i === 0 || i === 2 || i === 4) {
        const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), m.gold);
        bead.position.y = -spec.lengths[spec.lengths.length - 1] + 0.01;
        chain.joints[chain.joints.length - 1].add(bead);
      }
    }

    // Orbiting petal shards.
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.quadraticCurveTo(0.04, 0.03, 0.055, 0.09);
    petalShape.quadraticCurveTo(0.02, 0.075, 0, 0.055);
    petalShape.quadraticCurveTo(-0.02, 0.075, -0.055, 0.09);
    petalShape.quadraticCurveTo(-0.04, 0.03, 0, 0);
    const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      curveSegments: 6,
    });
    const petalOrbit = new THREE.Group();
    float.add(petalOrbit);
    // A still crown of gold petals around the lantern's shoulder.
    const halo = new THREE.Group();
    halo.position.y = 0.21;
    cage.add(halo);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.2;
      const petal = new THREE.Mesh(petalGeo, m.gold);
      petal.position.set(Math.cos(a) * 0.255, 0, Math.sin(a) * 0.255);
      petal.rotation.order = 'YXZ';
      petal.rotation.set(Math.PI / 2 - 0.38, Math.PI / 2 - a, 0);
      petal.scale.setScalar(0.5);
      petal.castShadow = false;
      halo.add(petal);
    }
    const haloRim = new THREE.Mesh(new THREE.TorusGeometry(0.258, 0.004, 3, 26), m.goldDim);
    haloRim.rotation.x = Math.PI / 2;
    haloRim.castShadow = false;
    halo.add(haloRim);
    const petals: OrbitShard[] = [];
    for (let i = 0; i < 8; i++) {
      const pivot = new THREE.Object3D();
      const a = (i / 8) * TAU;
      pivot.rotation.y = a;
      petalOrbit.add(pivot);
      const mesh = new THREE.Mesh(petalGeo, i % 3 === 0 ? m.gold : m.teal);
      const radius = 0.3 + (i % 3) * 0.05;
      mesh.position.set(radius, (i - 3.5) * 0.027, 0);
      mesh.scale.setScalar(0.75 + (i % 3) * 0.22);
      mesh.rotation.x = 0.5 + (i % 2) * 0.4;
      mesh.rotation.z = i * 0.7;
      mesh.castShadow = false;
      pivot.add(mesh);
      petals.push({ pivot, mesh, phase: a, y: (i - 3.5) * 0.027 });
    }

    // Tiny motes around the spirit.
    const embers: THREE.Mesh[] = [];
    const emberPhases: number[] = [];
    for (let i = 0; i < 5; i++) {
      const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.008 + (i % 2) * 0.004, 0), m.tealSoft);
      mote.castShadow = false;
      float.add(mote);
      embers.push(mote);
      emberPhases.push((i / 5) * TAU);
    }

    this.wisp = {
      float,
      core,
      coreInner,
      glow,
      cage,
      finial,
      ribbons,
      petals,
      petalOrbit,
      embers,
      emberPhases,
    };

    this.addFragments(14, 0.58, 0.3, 0.32, [m.gold, m.teal, m.pale, m.goldDim], 0.055);
  }

  private updateWisp(dt: number, elapsed: number, motion: EnemyMotion): void {
    const w = this.wisp!;
    const speed = Math.max(0, motion.speed);
    const move = this.moveBlend;
    const bob = Math.sin(elapsed * 1.7) * 0.055 + Math.sin(elapsed * 0.83 + 1.2) * 0.02;
    w.float.position.y = 0.62 + bob;
    w.float.position.x = Math.sin(elapsed * 0.37) * 0.025;
    w.float.position.z = Math.sin(elapsed * 0.29 + 0.6) * 0.018;
    w.float.rotation.x = damp(w.float.rotation.x, 0.03 + move * 0.06 + Math.sin(elapsed * 0.9) * 0.015, 3, dt);
    w.float.rotation.z = Math.sin(elapsed * 0.71) * 0.035;
    w.float.rotation.y = Math.sin(elapsed * 0.24) * 0.08;
    w.cage.rotation.y = elapsed * 0.22 + Math.sin(elapsed * 0.4) * 0.06;
    w.finial.rotation.z = -0.5 + Math.sin(elapsed * 0.8) * 0.08;
    // #14: the windup swells the flame; the bolt release snaps it back.
    const flicker = (0.92 + 0.08 * Math.sin(elapsed * 6.4) + 0.035 * Math.sin(elapsed * 13.1)) * (1 + this.windupBlend * 0.55);
    w.core.scale.set(flicker, (0.97 + 0.06 * Math.sin(elapsed * 5.1)) * (1 + this.windupBlend * 0.7), flicker);
    w.coreInner.scale.set(1 + 0.05 * Math.sin(elapsed * 7.3), 1 + 0.08 * Math.sin(elapsed * 4.8), 1);
    w.glow.scale.set(0.23 + 0.018 * Math.sin(elapsed * 2.1), 0.3 + 0.025 * Math.sin(elapsed * 3.0), 0.23);
    (w.glow.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.03 * Math.sin(elapsed * 2.2) + move * 0.02;
    w.petalOrbit.rotation.y = elapsed * 0.38;
    for (let i = 0; i < w.petals.length; i++) {
      const p = w.petals[i];
      p.pivot.position.y = Math.sin(elapsed * 1.4 + p.phase) * 0.028;
      p.mesh.rotation.z += dt * (0.5 + i * 0.06);
      p.mesh.rotation.x = 0.45 + Math.sin(elapsed * 0.9 + p.phase) * 0.2;
    }
    for (let i = 0; i < w.embers.length; i++) {
      const a = elapsed * (0.5 + i * 0.11) + w.emberPhases[i];
      w.embers[i].position.set(Math.cos(a) * (0.24 + i * 0.025), 0.1 + Math.sin(elapsed * 1.3 + i) * 0.14, Math.sin(a) * (0.24 + i * 0.025));
      w.embers[i].rotation.y = a;
    }
    const trail = move * 0.14 + Math.min(1, speed / 3) * 0.16;
    for (let i = 0; i < w.ribbons.length; i++) {
      this.updateCloth(w.ribbons[i], elapsed, trail, w.float.rotation.z * 1.5 + 0.05, dt);
    }
    // Core flare in the first instant of a death is handled by the death timer.
  }

  // =========================================================================
  // Golem
  // =========================================================================

  private buildGolem(): void {
    const m = this.mats;
    const body = new THREE.Group();
    this.visual.add(body);

    const hips = new THREE.Group();
    hips.position.set(0, 1.15, 0);
    body.add(hips);

    // Pelvis boulders.
    this.rock(hips, m.stoneDark, 0, 0.0, 0, 0.31, 0.22, 0.24, 0.2, 0.4, 0.1);
    this.rock(hips, m.stone, -0.2, 0.02, 0.02, 0.19, 0.18, 0.2, 0.3, 0.2, -0.1);
    this.rock(hips, m.stone, 0.2, 0.0, 0.02, 0.19, 0.18, 0.2, -0.2, 0.5, 0.1);
    this.rock(hips, m.moss, -0.23, 0.1, -0.08, 0.1, 0.035, 0.09, 0.4, 0.3, 0, true);

    const torso = new THREE.Group();
    torso.position.set(0, 0.1, 0);
    hips.add(torso);
    // Belly / lower trunk.
    this.rock(torso, m.stoneDark, 0, 0.28, 0, 0.4, 0.34, 0.28, 0.12, 0.25, 0.04);
    this.rock(torso, m.stone, -0.22, 0.36, 0.03, 0.28, 0.27, 0.23, 0.2, 0.4, 0.1);
    this.rock(torso, m.stone, 0.22, 0.35, 0.02, 0.27, 0.26, 0.23, -0.1, 0.7, -0.06);
    this.rock(torso, m.stoneLight, 0.02, 0.52, 0.1, 0.36, 0.3, 0.25, 0.2, 0.3, 0.05);
    this.rock(torso, m.stoneDark, -0.1, 0.5, -0.12, 0.26, 0.3, 0.2, -0.15, 0.2, 0.1);
    this.rock(torso, m.stone, 0.22, 0.52, -0.1, 0.24, 0.26, 0.2, 0.15, 0.6, -0.1);
    this.rock(torso, m.stoneLight, -0.03, 0.68, 0.02, 0.25, 0.22, 0.2, 0.2, 0.4, 0.1);
    this.rock(torso, m.moss, -0.25, 0.55, 0.08, 0.12, 0.04, 0.12, 0.4, 0.7, 0.1, true);
    this.rock(torso, m.moss, 0.18, 0.32, -0.15, 0.14, 0.04, 0.1, -0.2, 0.3, 0.2, true);

    // Deep stone socket with a cracked molten heart.
    const socket = new THREE.Mesh(new THREE.CircleGeometry(0.25, 12), m.stoneVoid);
    socket.position.set(0, 0.43, 0.19);
    torso.add(socket);
    const socketRim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.06, 4, 14), m.stoneVoid);
    socketRim.position.set(0, 0.43, 0.225);
    socketRim.scale.y = 1.1;
    socketRim.castShadow = true;
    torso.add(socketRim);
    const socketGold = new THREE.Mesh(new THREE.TorusGeometry(0.263, 0.009, 3, 16), m.goldDim);
    socketGold.position.set(0, 0.43, 0.247);
    socketGold.scale.y = 1.1;
    torso.add(socketGold);
    const core = this.glow(torso, m.ember, 0, 0.43, 0.3, 0.135, 0.2, 0.09);
    const coreGlow = this.glow(torso, m.emberGlow, 0, 0.43, 0.29, 0.27, 0.35, 0.16);
    const hot = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), m.eye);
    hot.position.set(0, 0.43, 0.315);
    hot.scale.set(0.05, 0.085, 0.03);
    hot.castShadow = false;
    torso.add(hot);
    // A charred stone ribcage breaks the core into furnace cracks.
    this.rock(torso, m.stoneVoid, 0, 0.555, 0.325, 0.21, 0.055, 0.05, 0.1, 0.2, 0.12);
    this.rock(torso, m.stoneVoid, 0, 0.305, 0.325, 0.185, 0.052, 0.045, 0.1, 0.4, -0.1);
    this.rock(torso, m.stoneVoid, -0.155, 0.43, 0.33, 0.06, 0.15, 0.045, 0.1, 0.3, 0.3);
    this.rock(torso, m.stoneVoid, 0.16, 0.43, 0.33, 0.055, 0.14, 0.04, 0.1, 0.3, -0.28);
    this.rock(torso, m.stoneDark, 0.02, 0.43, 0.338, 0.035, 0.085, 0.025, 0.2, 0.2, 0.1);
    // Stone plates framing the core.
    this.rock(torso, m.stoneDark, -0.3, 0.5, 0.22, 0.16, 0.18, 0.09, 0.2, 0.5, -0.15);
    this.rock(torso, m.stone, 0.29, 0.46, 0.21, 0.15, 0.19, 0.08, -0.1, 0.6, 0.1);
    this.rock(torso, m.stone, 0.0, 0.7, 0.2, 0.23, 0.12, 0.09, 0.3, 0.1, 0.05);
    this.rock(torso, m.stoneVoid, 0.0, 0.23, 0.23, 0.18, 0.1, 0.07, 0.2, 0.2, 0.1);
    // A hunched, mossy back.
    this.rock(torso, m.stoneDark, 0.03, 0.56, -0.25, 0.39, 0.3, 0.2, 0.1, 0.3, 0.05);
    this.rock(torso, m.moss, -0.02, 0.69, -0.28, 0.3, 0.055, 0.15, 0.2, 0.4, 0.1, true);
    this.rock(torso, m.moss, -0.2, 0.48, -0.24, 0.15, 0.045, 0.1, 0.2, 0.5, 0.1, true);
    // Ember cracks.
    for (const crack of [
      [
        new THREE.Vector3(-0.1, 0.44, 0.34),
        new THREE.Vector3(-0.24, 0.52, 0.31),
        new THREE.Vector3(-0.36, 0.6, 0.18),
      ],
      [
        new THREE.Vector3(0.11, 0.42, 0.34),
        new THREE.Vector3(0.23, 0.34, 0.31),
        new THREE.Vector3(0.34, 0.24, 0.17),
      ],
      [
        new THREE.Vector3(0.0, 0.64, 0.31),
        new THREE.Vector3(0.06, 0.72, 0.23),
        new THREE.Vector3(0.16, 0.8, 0.09),
      ],
      [
        new THREE.Vector3(-0.04, 0.28, 0.32),
        new THREE.Vector3(-0.12, 0.18, 0.26),
        new THREE.Vector3(-0.22, 0.1, 0.13),
      ],
      [
        new THREE.Vector3(0.18, 0.52, 0.29),
        new THREE.Vector3(0.3, 0.58, 0.22),
        new THREE.Vector3(0.4, 0.62, 0.1),
      ],
    ]) {
      this.tube(torso, m.ember, crack, 0.013, 8, 4, false);
    }
    // Hanging ivy on the hump.
    for (const s of [-1, 1] as const) {
      const vine = [
        new THREE.Vector3(s * 0.22, 0.75, -0.24),
        new THREE.Vector3(s * 0.3, 0.6, -0.28),
        new THREE.Vector3(s * 0.28, 0.45, -0.24),
        new THREE.Vector3(s * 0.34, 0.32, -0.18),
      ];
      this.tube(torso, m.mossDark, vine, 0.012, 16, 4, false);
      for (let i = 0; i < 3; i++) {
        const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.035, 3), m.moss);
        leaf.position.set(s * (0.3 + (i % 2) * 0.03), 0.62 - i * 0.12, -0.3);
        leaf.rotation.set(0.5, s * (0.5 + i), i * 0.8);
        leaf.castShadow = false;
        torso.add(leaf);
      }
    }

    const chest = new THREE.Group();
    chest.position.set(0, 0.55, 0);
    torso.add(chest);
    // Broad chest and shoulder plates.
    this.rock(chest, m.stone, -0.25, 0.11, 0.02, 0.28, 0.3, 0.24, 0.1, 0.2, 0.2);
    this.rock(chest, m.stoneDark, 0.24, 0.1, 0.0, 0.27, 0.28, 0.24, -0.1, 0.6, -0.1);
    this.rock(chest, m.stoneLight, 0.0, 0.18, 0.1, 0.24, 0.2, 0.2, 0.1, 0.3, 0.05);
    this.rock(chest, m.moss, -0.3, 0.24, -0.02, 0.16, 0.05, 0.16, 0.2, 0.4, 0.15, true);
    this.rock(chest, m.moss, 0.3, 0.2, -0.05, 0.12, 0.04, 0.13, -0.2, 0.7, -0.1, true);
    // Gold ornament on the chest.
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.07, 8), m.goldDim);
    disc.position.set(0.0, 0.16, 0.2);
    disc.rotation.x = -0.1;
    chest.add(disc);
    const discRim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 3, 8), m.gold);
    discRim.position.copy(disc.position);
    discRim.position.z += 0.006;
    chest.add(discRim);

    // Head, proud between the shoulders.
    const head = new THREE.Group();
    head.position.set(0, 0.42, 0.14);
    head.scale.setScalar(1.16);
    chest.add(head);
    this.rock(head, m.stone, 0, 0.02, 0, 0.19, 0.2, 0.17, 0.1, 0.2, 0.1);
    this.rock(head, m.stoneDark, 0, 0.09, 0.11, 0.2, 0.11, 0.12, 0.2, 0.1, 0.05);
    this.rock(head, m.stoneDark, 0, -0.11, 0.07, 0.16, 0.1, 0.12, 0.1, 0.2, 0.1);
    this.rock(head, m.mossDark, 0.0, 0.23, -0.04, 0.15, 0.045, 0.12, 0.2, 0.4, 0.1, true);
    this.rock(head, m.moss, -0.08, 0.235, -0.02, 0.08, 0.035, 0.08, 0.2, 0.4, 0.1, true);
    // Dark eye sockets.
    for (const s of [1, -1] as const) {
      this.rock(head, m.stoneVoid, s * 0.07, 0.015, 0.155, 0.085, 0.05, 0.02, 0.1, s * 0.1, 0.1);
    }
    // Small stone crown spurs.
    for (let i = 0; i < 3; i++) {
      const spur = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18 + (i % 2) * 0.07, 4), m.stoneDark);
      spur.position.set((i - 1) * 0.09, 0.26, -0.02);
      spur.rotation.z = (i - 1) * 0.25;
      spur.castShadow = true;
      head.add(spur);
    }
    // Gold eye slits.
    for (const s of [1, -1] as const) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.024, 0.012), m.eye);
      eye.position.set(s * 0.07, 0.0, 0.168);
      eye.rotation.z = -s * 0.12;
      eye.rotation.y = s * 0.15;
      head.add(eye);
      const emberEye = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 0.01), m.ember);
      emberEye.position.set(s * 0.07, 0.0, 0.174);
      emberEye.rotation.z = -s * 0.12;
      emberEye.rotation.y = s * 0.15;
      head.add(emberEye);
    }
    const brow = this.rock(head, m.stoneVoid, 0, 0.08, 0.16, 0.22, 0.05, 0.065, 0.1, 0.1, 0.1);
    // A moss jaw.
    this.rock(head, m.stoneDark, 0, -0.18, 0.09, 0.14, 0.055, 0.1, 0.1, 0.2, 0.1);

    // Shoulders and arms.
    const shoulders: THREE.Group[] = [];
    const upperArms: THREE.Group[] = [];
    const elbows: THREE.Group[] = [];
    for (const s of [1, -1] as const) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.46, 0.06, 0);
      chest.add(shoulder);
      shoulders.push(shoulder);
      this.rock(shoulder, m.stone, 0, 0.02, 0, 0.3, 0.27, 0.28, s * 0.1, s * 0.2, s * 0.15);
      this.rock(shoulder, m.stoneDark, s * 0.14, 0.06, -0.05, 0.18, 0.16, 0.18, 0.2, s * 0.6, -s * 0.1);
      this.rock(shoulder, m.moss, s * 0.02, 0.18, -0.02, 0.19, 0.05, 0.17, 0.2, s * 0.3, 0.1, true);
      this.rock(shoulder, m.mossDark, s * 0.12, 0.12, -0.12, 0.12, 0.04, 0.1, 0.2, s * 0.4, 0.1, true);
      // A little gold seam on the shoulder.
      this.tube(
        shoulder,
        m.goldDim,
        [
          new THREE.Vector3(s * 0.04, 0.12, 0.16),
          new THREE.Vector3(s * 0.09, 0.06, 0.2),
          new THREE.Vector3(s * 0.12, -0.01, 0.17),
        ],
        0.006,
        6,
        3,
        false,
      );

      const upperArm = new THREE.Group();
      shoulder.add(upperArm);
      upperArms.push(upperArm);
      this.rock(upperArm, m.stoneDark, 0, -0.18, 0, 0.15, 0.27, 0.16, 0.1, s * 0.3, 0.1);
      this.rock(upperArm, m.stone, s * 0.04, -0.3, 0.03, 0.14, 0.2, 0.15, -0.1, s * 0.7, -0.05);
      this.rock(upperArm, m.moss, s * 0.03, -0.23, -0.1, 0.09, 0.03, 0.08, 0.2, s * 0.4, 0.2, true);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.48, 0);
      upperArm.add(elbow);
      elbows.push(elbow);
      this.rock(elbow, m.stoneLight, 0, 0, 0, 0.16, 0.16, 0.16, 0.2, 0.4, 0.1);
      // Oversized forearm.
      this.rock(elbow, m.stoneDark, 0, -0.26, 0.02, 0.21, 0.37, 0.21, 0.1, s * 0.2, 0.06);
      this.rock(elbow, m.stone, s * 0.06, -0.4, 0.05, 0.17, 0.25, 0.18, -0.15, s * 0.5, -0.05);
      this.rock(elbow, m.stoneLight, -s * 0.05, -0.52, 0.02, 0.15, 0.2, 0.16, 0.2, s * 0.8, 0.1);
      this.rock(elbow, m.moss, s * 0.08, -0.25, -0.14, 0.1, 0.035, 0.1, 0.2, s * 0.2, 0.2, true);
      // Wrist / fist.
      const fist = new THREE.Group();
      fist.position.set(0, -0.62, 0);
      elbow.add(fist);
      this.rock(fist, m.stone, 0, -0.06, 0.03, 0.2, 0.17, 0.19, 0.2, s * 0.3, 0.1);
      for (let f = 0; f < 3; f++) {
        this.rock(fist, m.stoneDark, (f - 1) * 0.09, -0.18, 0.1, 0.06, 0.09, 0.08, 0.5, 0.2, 0.1);
      }
      this.rock(fist, m.moss, s * 0.07, -0.02, -0.1, 0.08, 0.025, 0.07, 0.3, 0.3, 0.1, true);
    }

    // Legs.
    const thighs: THREE.Group[] = [];
    const knees: THREE.Group[] = [];
    const ankles: THREE.Group[] = [];
    for (const s of [1, -1] as const) {
      const thigh = new THREE.Group();
      thigh.position.set(s * 0.2, -0.03, 0);
      hips.add(thigh);
      thighs.push(thigh);
      this.rock(thigh, m.stoneDark, 0, -0.25, 0, 0.23, 0.3, 0.22, 0.1, s * 0.3, 0.05);
      this.rock(thigh, m.stone, s * 0.02, -0.4, 0.03, 0.19, 0.22, 0.18, -0.1, s * 0.6, 0.1);
      this.rock(thigh, m.moss, 0, -0.22, -0.15, 0.11, 0.035, 0.09, 0.2, s * 0.2, 0.1, true);
      const knee = new THREE.Group();
      knee.position.y = -0.5;
      thigh.add(knee);
      knees.push(knee);
      this.rock(knee, m.stoneLight, 0, 0.02, 0.04, 0.19, 0.16, 0.18, 0.2, 0.4, 0.1);
      this.rock(knee, m.stone, 0, -0.27, 0, 0.21, 0.32, 0.2, 0.1, s * 0.2, 0.05);
      this.rock(knee, m.stoneDark, s * 0.04, -0.41, 0.04, 0.18, 0.22, 0.17, -0.15, s * 0.5, 0.1);
      this.rock(knee, m.moss, s * 0.07, -0.23, -0.13, 0.1, 0.035, 0.09, 0.2, s * 0.3, 0.1, true);
      const ankle = new THREE.Group();
      ankle.position.y = -0.55;
      knee.add(ankle);
      ankles.push(ankle);
      this.rock(ankle, m.stoneDark, 0, -0.02, 0.08, 0.22, 0.1, 0.3, 0.1, s * 0.2, 0.05);
      for (let t = 0; t < 3; t++) {
        this.rock(ankle, m.stone, (t - 1) * 0.11, -0.06, 0.28, 0.08, 0.07, 0.12, 0.2, 0, 0);
      }
      this.rock(ankle, m.moss, s * 0.08, 0.02, 0.02, 0.1, 0.025, 0.1, 0.3, s * 0.4, 0.1, true);
    }

    // Ivy winding over the left shoulder and torso.
    const ivyPts = [
      new THREE.Vector3(0.3, 0.38, 0.16),
      new THREE.Vector3(0.47, 0.47, 0.13),
      new THREE.Vector3(0.58, 0.58, 0.02),
      new THREE.Vector3(0.49, 0.7, -0.05),
      new THREE.Vector3(0.3, 0.78, -0.02),
    ];
    this.tube(torso, m.mossDark, ivyPts, 0.012, 24, 4, true);
    for (let i = 0; i < 6; i++) {
      const t = 0.1 + i * 0.15;
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.035, 3), m.moss);
      const p = ivyPts[Math.min(ivyPts.length - 1, Math.floor(t * ivyPts.length))];
      leaf.position.set(p.x + (i % 2 ? 0.04 : -0.03), p.y + 0.03, p.z + 0.03);
      leaf.rotation.set(0.5, i * 1.1, i * 0.7);
      leaf.castShadow = false;
      torso.add(leaf);
    }
    // Tiny flowers in the moss.
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.4;
      this.rock(torso, m.pale, Math.cos(a) * 0.22, 0.57 + (i % 2) * 0.03, Math.sin(a) * 0.12, 0.018, 0.012, 0.018, 0, 0, 0, true);
    }

    this.golem = {
      body,
      hips,
      torso,
      chest,
      head,
      shoulders,
      upperArms,
      elbows,
      thighs,
      knees,
      ankles,
      core,
      coreGlow,
      mossSway: [torso, chest],
    };

    this.addFragments(16, 1.55, 0.5, 0.55, [m.stone, m.stoneDark, m.moss, m.gold], 0.09);
  }

  private updateGolem(dt: number, elapsed: number, motion: EnemyMotion): void {
    const g = this.golem!;
    const speed = Math.max(0, motion.speed);
    const moving = motion.moving || speed > 0.05;
    const move = this.moveBlend;
    const stride = 0.58;
    if (moving) this.walkPhase = (this.walkPhase + (dt * TAU * FOOT_STANCE * speed) / stride) % TAU;
    const phase = this.walkPhase;
    const breath = Math.sin(elapsed * 0.95);
    const tauntCycle = (elapsed % 11.5) / 11.5;
    const taunt = Math.max(smoothstep(0.08, 0.19, tauntCycle) * (1 - smoothstep(0.42, 0.58, tauntCycle)), this.windupBlend);
    const slam = this.strikeBlend;

    const hipBob = move * (0.018 + 0.04 * Math.sin(phase * 2 + Math.PI * 0.5)) + breath * 0.006;
    const hipY = 1.15 + hipBob;
    const hipX = move * 0.035 * Math.sin(phase + 0.3);
    const hipYaw = move * 0.1 * Math.sin(phase);
    g.hips.position.set(hipX, hipY, 0);
    g.hips.rotation.set(0.02 + move * 0.03, hipYaw, move * 0.025 * Math.sin(phase + 0.6));

    const torsoYaw = -hipYaw * 0.35 + breath * 0.006;
    const torsoPitch = move * 0.03 + taunt * -0.05;
    g.torso.rotation.set(torsoPitch, torsoYaw, move * -0.02 * Math.sin(phase + 0.5));
    g.torso.scale.set(1 + breath * 0.006, 1 + breath * 0.008, 1 + breath * 0.004);
    g.chest.rotation.set(move * 0.05 + taunt * -0.08 - this.windupBlend * 0.18 + slam * 0.35, -torsoYaw * 0.7, -hipYaw * 0.1);
    g.head.rotation.set(
      -0.03 + breath * 0.015 - taunt * 0.18,
      Math.sin(elapsed * 0.27) * 0.13 * (1 - move * 0.7),
      taunt * 0.05,
    );

    // Shoulders and heavy arms.
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const swing = Math.sin(phase + (i === 0 ? 0 : Math.PI)) * move;
      g.upperArms[i].rotation.x = 0.08 + swing * 0.19 - taunt * 0.25 - this.windupBlend * 1.9 + slam * 2.2;
      g.upperArms[i].rotation.z = s * (-0.05 - taunt * 0.18);
      g.elbows[i].rotation.x = -0.16 - Math.max(0, -swing) * 0.12 - taunt * 0.08;
      g.shoulders[i].rotation.z = s * (0.02 + taunt * 0.08 + breath * 0.006);
    }

    // Foot IK — planted, heavy, with a small lift.
    const footData = this.footCycleData;
    this.footCycle(phase / TAU, stride, 0.07, footData, 0);
    this.footCycle(((phase / TAU) + 0.5) % 1, stride, 0.07, footData, 3);
    const hipWorldY = hipY - 0.03;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const off = i * 3;
      const footZ = (i === 0 ? 0.02 : -0.02) * (1 - move) + footData[off] * move;
      const footY = 0.12 + footData[off + 1] * move;
      solveTwoBone(g.thighs[i], g.knees[i], g.ankles[i], hipWorldY, footZ, footY, 0.5, 0.55, footData[off + 2] * move);
      g.thighs[i].rotation.z = s * 0.05 + s * hipX * 0.25;
      g.ankles[i].rotation.y = s * 0.04;
    }

    // Core pulse and moss sway.
    const pulse = 0.85 + 0.15 * Math.sin(elapsed * 1.8) + 0.05 * Math.sin(elapsed * 4.7);
    g.core.scale.set(0.135 * pulse + taunt * 0.02, 0.2 * pulse + taunt * 0.03, 0.09 * pulse);
    (g.coreGlow.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.05 * Math.sin(elapsed * 2.3) + taunt * 0.1;
    g.coreGlow.scale.set(0.27 + taunt * 0.05, 0.35 + taunt * 0.06, 0.16);
    const eyePulse = 0.75 + 0.25 * Math.sin(elapsed * 2.4);
    (g.core.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.25 + eyePulse * 0.35 + taunt * 0.5;
  }

  // =========================================================================
  // Warden
  // =========================================================================

  private buildWarden(): void {
    const m = this.mats;
    const body = new THREE.Group();
    this.visual.add(body);
    const hips = new THREE.Group();
    hips.position.set(0, 2.25, 0);
    body.add(hips);

    // Root-knot pelvis, broad enough to carry the mass above it.
    this.rock(hips, m.barkDark, 0, 0.05, 0, 0.46, 0.3, 0.36, 0.2, 0.3, 0.1);
    this.rock(hips, m.stoneDark, -0.28, 0.08, 0.05, 0.24, 0.22, 0.26, 0.2, 0.4, 0.2);
    this.rock(hips, m.stoneDark, 0.27, 0.02, -0.02, 0.26, 0.24, 0.24, -0.1, 0.2, 0.1);
    this.rock(hips, m.stone, -0.38, -0.06, 0.02, 0.17, 0.2, 0.2, 0.2, 0.3, 0.1);
    this.rock(hips, m.stone, 0.38, -0.08, -0.02, 0.18, 0.2, 0.2, -0.2, 0.3, 0.1);
    this.rock(hips, m.moss, -0.33, 0.18, -0.15, 0.16, 0.045, 0.12, 0.2, 0.3, 0.2, true);

    const torso = new THREE.Group();
    torso.position.set(0, 0.15, 0);
    hips.add(torso);

    // Tapered trunk, heavy at the base and broad through the chest.
    addMesh(
      torso,
      limbGeometryUp(
        [
          { y: 0.0, rx: 0.33, rz: 0.27 },
          { y: 0.4, rx: 0.38, rz: 0.3 },
          { y: 0.8, rx: 0.45, rz: 0.34 },
          { y: 1.15, rx: 0.54, rz: 0.4 },
          { y: 1.35, rx: 0.61, rz: 0.45 },
        ],
        10,
      ),
      m.bark,
    );
    this.rock(torso, m.barkDark, 0, 0.32, 0.15, 0.36, 0.3, 0.2, 0.1, 0.2, 0.1);
    this.rock(torso, m.bark, -0.23, 0.7, 0.16, 0.29, 0.32, 0.2, 0.2, 0.4, 0.1);
    this.rock(torso, m.barkDark, 0.23, 0.55, -0.13, 0.27, 0.33, 0.2, -0.1, 0.3, 0.1);
    this.rock(torso, m.moss, -0.32, 0.72, -0.09, 0.17, 0.045, 0.13, 0.1, 0.3, 0.1, true);
    this.rock(torso, m.moss, 0.3, 0.94, -0.04, 0.12, 0.04, 0.1, 0.1, 0.3, 0.1, true);
    // Stone ribs across the trunk.
    for (let i = 0; i < 4; i++) {
      const y = 0.45 + i * 0.23;
      this.rock(torso, i % 2 ? m.stone : m.stoneDark, 0, y, 0.2, 0.38 + i * 0.035, 0.12, 0.1, 0.05, 0.2 + i, 0.05);
    }
    // Hanging leaf-cloth from the waist, layered and torn.
    const waistCloth = new THREE.Group();
    waistCloth.position.set(0, 0.1, 0.02);
    hips.add(waistCloth);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4;
      addMesh(
        waistCloth,
        ribbonGeometry({
          length: 1.05 + (i % 3) * 0.18,
          widthTop: 0.11,
          widthBottom: 0.17 + (i % 2) * 0.04,
          rows: 4,
          columns: 2,
          ridge: 0.02,
          curveZ: 0.06,
          colorTop: new THREE.Color(0x647754),
          colorBottom: new THREE.Color(0x273a2b),
        }),
        m.cloth,
      ).rotation.y = a;
    }

    const chest = new THREE.Group();
    chest.position.set(0, 1.35, 0);
    torso.add(chest);
    // Chest ribcage / stone slab armor.
    this.rock(chest, m.stoneDark, -0.25, 0.12, 0.05, 0.34, 0.36, 0.26, 0.1, 0.3, 0.15);
    this.rock(chest, m.stoneDark, 0.25, 0.1, 0.04, 0.33, 0.35, 0.26, -0.1, 0.4, -0.1);
    this.rock(chest, m.stone, 0.0, 0.26, 0.12, 0.28, 0.24, 0.22, 0.2, 0.2, 0.05);
    this.rock(chest, m.barkDark, 0.0, -0.15, 0.08, 0.36, 0.22, 0.24, 0.1, 0.2, 0.1);
    // Broad stone pauldron slabs that widen the chest silhouette.
    this.rock(chest, m.stone, -0.52, 0.08, 0.08, 0.28, 0.32, 0.2, 0.1, 0.5, 0.22);
    this.rock(chest, m.stone, 0.53, 0.06, 0.06, 0.27, 0.31, 0.19, -0.1, 0.4, -0.18);
    this.rock(chest, m.bark, -0.46, -0.16, 0.02, 0.2, 0.3, 0.17, 0.2, 0.3, 0.15);
    this.rock(chest, m.bark, 0.46, -0.18, 0.0, 0.19, 0.29, 0.16, -0.2, 0.4, -0.12);
    this.rock(chest, m.moss, -0.4, 0.34, -0.11, 0.2, 0.05, 0.17, 0.2, 0.5, 0.1, true);
    this.rock(chest, m.moss, 0.38, 0.28, -0.13, 0.18, 0.045, 0.15, -0.1, 0.3, -0.1, true);
    // Ember core cavity in a dark stone socket.
    const voidBack = new THREE.Mesh(new THREE.CircleGeometry(0.24, 10), m.stoneVoid);
    voidBack.position.set(0, 0.03, 0.31);
    chest.add(voidBack);
    const voidRim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.05, 4, 12), m.stoneVoid);
    voidRim.position.set(0, 0.03, 0.34);
    voidRim.scale.y = 1.02;
    chest.add(voidRim);
    const voidGold = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.008, 3, 14), m.goldDim);
    voidGold.position.set(0, 0.03, 0.35);
    chest.add(voidGold);
    const core = this.glow(chest, m.ember, 0, 0.03, 0.345, 0.145, 0.24, 0.09);
    const coreGlow = this.glow(chest, m.emberGlow, 0, 0.03, 0.33, 0.28, 0.37, 0.16);
    this.rock(chest, m.stoneVoid, 0, 0.19, 0.375, 0.19, 0.055, 0.045, 0.1, 0.3, 0.1);
    this.rock(chest, m.stoneVoid, 0, -0.14, 0.375, 0.16, 0.05, 0.04, 0.1, 0.3, -0.1);
    this.rock(chest, m.stoneVoid, -0.125, 0.03, 0.38, 0.05, 0.12, 0.035, 0.1, 0.2, 0.2);
    this.rock(chest, m.stoneVoid, 0.13, 0.03, 0.38, 0.05, 0.12, 0.035, 0.1, 0.2, -0.2);
    this.rock(chest, m.stoneVoid, 0.0, 0.05, 0.385, 0.03, 0.08, 0.025, 0.1, 0.2, 0.1);
    this.rock(chest, m.stoneLight, -0.24, 0.1, 0.32, 0.14, 0.2, 0.07, 0.2, 0.4, -0.1);
    this.rock(chest, m.stoneLight, 0.24, 0.08, 0.32, 0.13, 0.2, 0.07, -0.1, 0.4, 0.1);
    this.rock(chest, m.stone, 0, 0.34, 0.28, 0.2, 0.11, 0.07, 0.2, 0.1, 0.05);
    this.rock(chest, m.stoneVoid, 0, -0.28, 0.29, 0.17, 0.12, 0.07, 0.1, 0.1, 0.1);
    // Ember cracks across the chest and down the trunk.
    for (const crack of [
      [
        new THREE.Vector3(-0.13, 0.04, 0.34),
        new THREE.Vector3(-0.28, 0.16, 0.31),
        new THREE.Vector3(-0.4, 0.26, 0.16),
        new THREE.Vector3(-0.46, 0.34, 0.02),
      ],
      [
        new THREE.Vector3(0.13, 0.0, 0.34),
        new THREE.Vector3(0.28, -0.08, 0.3),
        new THREE.Vector3(0.4, -0.18, 0.17),
      ],
      [
        new THREE.Vector3(0.02, 0.28, 0.32),
        new THREE.Vector3(0.08, 0.4, 0.25),
        new THREE.Vector3(0.05, 0.52, 0.12),
      ],
      [
        new THREE.Vector3(-0.05, -0.28, 0.32),
        new THREE.Vector3(-0.12, -0.42, 0.25),
        new THREE.Vector3(-0.08, -0.56, 0.12),
      ],
    ]) {
      this.tube(chest, m.ember, crack, 0.014, 10, 4, false);
    }

    // Head and antlers.
    const head = new THREE.Group();
    head.position.set(0, 0.7, 0.08);
    head.scale.setScalar(1.32);
    chest.add(head);
    this.rock(head, m.barkDark, 0, 0.02, 0.0, 0.24, 0.29, 0.22, 0.1, 0.2, 0.1);
    this.rock(head, m.stone, 0, 0.1, 0.13, 0.23, 0.18, 0.16, 0.2, 0.2, 0.05);
    this.rock(head, m.bark, 0, -0.14, 0.06, 0.19, 0.13, 0.16, 0.1, 0.1, 0.1);
    this.rock(head, m.moss, 0, 0.27, -0.03, 0.17, 0.05, 0.14, 0.2, 0.4, 0.1, true);
    // Hollow ember eyes with deep shadowed sockets.
    for (const s of [1, -1] as const) {
      this.rock(head, m.stoneVoid, s * 0.088, 0.03, 0.17, 0.11, 0.08, 0.06, 0.1, s * 0.12, s * 0.1);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.014), m.eye);
      eye.position.set(s * 0.088, 0.03, 0.236);
      eye.rotation.z = -s * 0.18;
      eye.rotation.y = s * 0.14;
      head.add(eye);
      const emberEye = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.02, 0.012), m.ember);
      emberEye.position.set(s * 0.088, 0.03, 0.243);
      emberEye.rotation.z = -s * 0.18;
      emberEye.rotation.y = s * 0.14;
      head.add(emberEye);
      this.tube(
        head,
        m.goldDim,
        [
          new THREE.Vector3(s * 0.12, 0.065, 0.18),
          new THREE.Vector3(s * 0.17, 0.03, 0.16),
          new THREE.Vector3(s * 0.18, -0.04, 0.13),
        ],
        0.004,
        6,
        3,
        false,
      );
    }
    // A heavy brow ridge and jagged jaw.
    this.rock(head, m.stoneVoid, 0, 0.125, 0.195, 0.23, 0.045, 0.06, 0.1, 0.1, 0.1);
    this.rock(head, m.barkDark, 0, -0.22, 0.13, 0.16, 0.07, 0.09, 0.2, 0.2, 0.1);
    this.rock(head, m.stoneDark, 0, -0.27, 0.05, 0.14, 0.06, 0.1, 0.1, 0.3, 0.1);

    // Antlers — four thick, curving branches with restrained forks.
    const antlers = new THREE.Group();
    head.add(antlers);
    const antlerPaths: THREE.Vector3[][] = [
      [new THREE.Vector3(-0.11, 0.16, 0.01), new THREE.Vector3(-0.33, 0.44, -0.02), new THREE.Vector3(-0.47, 0.7, -0.08), new THREE.Vector3(-0.42, 0.94, 0.02)],
      [new THREE.Vector3(-0.06, 0.2, 0.06), new THREE.Vector3(-0.17, 0.48, 0.12), new THREE.Vector3(-0.22, 0.78, 0.18), new THREE.Vector3(-0.12, 1.02, 0.2)],
      [new THREE.Vector3(0.11, 0.16, 0.01), new THREE.Vector3(0.33, 0.44, -0.02), new THREE.Vector3(0.47, 0.7, -0.08), new THREE.Vector3(0.42, 0.94, 0.02)],
      [new THREE.Vector3(0.06, 0.2, 0.06), new THREE.Vector3(0.17, 0.48, 0.12), new THREE.Vector3(0.22, 0.78, 0.18), new THREE.Vector3(0.12, 1.02, 0.2)],
    ];
    for (let i = 0; i < antlerPaths.length; i++) {
      const path = antlerPaths[i];
      this.taperedTube(antlers, m.bone, path, 0.075, 0.015, 16, 5, true);
      // One outward fork and one fine inner tine per antler.
      const s = path[0].x < 0 ? -1 : 1;
      const base = path[1];
      const tip = path[path.length - 1];
      const forkA = [
        base,
        new THREE.Vector3(base.x + s * 0.18, base.y + 0.22, base.z + 0.02),
        new THREE.Vector3(base.x + s * 0.27, base.y + 0.42, base.z + 0.06),
      ];
      const forkB = [
        path[2],
        new THREE.Vector3(tip.x + s * 0.1, tip.y - 0.02, tip.z + 0.14),
        new THREE.Vector3(tip.x + s * 0.12, tip.y + 0.16, tip.z + 0.2),
      ];
      this.taperedTube(antlers, m.bone, forkA, 0.042, 0.01, 10, 4, false);
      this.taperedTube(antlers, m.bone, forkB, 0.03, 0.008, 8, 4, false);
      const goldBand = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.011, 3, 12), m.goldDim);
      goldBand.position.copy(base);
      goldBand.rotation.set(0.5, 0.4, 0.2);
      antlers.add(goldBand);
    }
    // Moss tufts at the antler roots.
    for (const s of [1, -1] as const) {
      this.rock(head, m.moss, s * 0.12, 0.24, 0.02, 0.11, 0.045, 0.1, 0.2, s * 0.4, 0.1, true);
    }
    // Gold crown band and points.
    const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.013, 4, 20), m.gold);
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.y = 0.2;
    head.add(crownBand);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.14 + (i % 2) * 0.06, 4), m.gold);
      point.position.set(Math.cos(a) * 0.27, 0.29, Math.sin(a) * 0.27);
      point.rotation.z = Math.cos(a) * 0.25;
      point.rotation.x = Math.sin(a) * 0.25;
      head.add(point);
    }
    // A broken halo behind the antlers — a crown of light.
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.012, 3, 32, Math.PI * 1.48), m.gold);
    halo.position.set(0, 0.68, -0.46);
    halo.rotation.z = 0.22;
    halo.castShadow = false;
    head.add(halo);
    const haloInner = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.005, 3, 28, Math.PI * 1.32), m.goldDim);
    haloInner.position.set(0, 0.68, -0.43);
    haloInner.rotation.z = -0.35;
    head.add(haloInner);
    for (let i = 0; i < 4; i++) {
      const a = 0.7 + (i / 4) * Math.PI * 1.15;
      const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), m.ember);
      mote.position.set(Math.cos(a) * 0.5, 0.68 + Math.sin(a) * 0.5, -0.42);
      mote.scale.set(0.7, 1.4, 0.7);
      head.add(mote);
    }

    // Floating crown shards.
    const crown = new THREE.Group();
    crown.position.y = 1.0;
    chest.add(crown);
    const crownShards: OrbitShard[] = [];
    for (let i = 0; i < 7; i++) {
      const pivot = new THREE.Object3D();
      const a = (i / 7) * TAU;
      pivot.rotation.y = a;
      crown.add(pivot);
      const shard = new THREE.Mesh(this.shardGeo, i % 3 === 0 ? m.gold : m.stoneDark);
      const s = 0.11 + (i % 3) * 0.04;
      shard.scale.set(s, s * 2.2, s * 0.5);
      shard.position.set(0.78, 0.18 + (i % 2) * 0.14, 0);
      shard.rotation.set(0.3 * i, 0.4 * i, 0.2 * i);
      shard.castShadow = true;
      pivot.add(shard);
      crownShards.push({ pivot, mesh: shard, phase: a, y: 0.18 + (i % 2) * 0.14 });
      if (i % 2 === 0) {
        const emberBit = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), m.ember);
        emberBit.position.set(0.78, 0.18 + (i % 2) * 0.14, 0);
        emberBit.scale.set(0.6, 1.1, 0.6);
        pivot.add(emberBit);
      }
    }

    // Shoulders and immense arms.
    const shoulders: THREE.Group[] = [];
    const upperArms: THREE.Group[] = [];
    const elbows: THREE.Group[] = [];
    for (const s of [1, -1] as const) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 1.02, 0.28, 0);
      chest.add(shoulder);
      shoulders.push(shoulder);
      this.rock(shoulder, m.stoneDark, 0, 0.06, 0, 0.52, 0.36, 0.46, 0.1, s * 0.2, s * 0.12);
      this.rock(shoulder, m.stone, s * 0.2, 0.14, -0.02, 0.33, 0.28, 0.31, 0.2, s * 0.5, -s * 0.1);
      this.rock(shoulder, m.barkDark, s * 0.04, 0.19, 0.18, 0.3, 0.17, 0.25, 0.2, s * 0.2, 0.1);
      this.rock(shoulder, m.moss, s * 0.04, 0.27, -0.03, 0.28, 0.07, 0.24, 0.2, s * 0.4, 0.1, true);
      this.rock(shoulder, m.mossDark, s * 0.15, 0.17, -0.19, 0.15, 0.05, 0.12, 0.2, s * 0.2, 0.1, true);
      // Broken arch spars rising from the pauldrons.
      this.rock(shoulder, m.stone, s * 0.23, 0.42, -0.06, 0.16, 0.36, 0.17, 0.16, s * 0.6, s * 0.22);
      this.rock(shoulder, m.moss, s * 0.22, 0.46, -0.1, 0.1, 0.035, 0.08, 0.2, s * 0.3, 0.1, true);
      this.rock(shoulder, m.goldDim, s * 0.225, 0.56, 0.0, 0.035, 0.13, 0.035, 0, s * 0.3, s * 0.1);
      const upperArm = new THREE.Group();
      shoulder.add(upperArm);
      upperArms.push(upperArm);
      addMesh(upperArm, limbGeometry(1.0, 0.34, 0.26, 8, 4, 0.03), m.barkDark);
      this.rock(upperArm, m.bark, s * 0.05, -0.26, 0.02, 0.31, 0.38, 0.28, 0.1, s * 0.3, 0.1);
      this.rock(upperArm, m.stoneDark, s * 0.08, -0.58, 0.04, 0.28, 0.2, 0.26, 0.2, s * 0.5, 0.1);
      this.rock(upperArm, m.stone, -s * 0.05, -0.16, 0.18, 0.2, 0.2, 0.16, 0.2, s * 0.4, 0.1);
      this.rock(upperArm, m.moss, s * 0.07, -0.36, -0.19, 0.16, 0.05, 0.12, 0.2, s * 0.2, 0.1, true);
      const elbow = new THREE.Group();
      elbow.position.y = -1.0;
      upperArm.add(elbow);
      elbows.push(elbow);
      this.rock(elbow, m.stoneDark, 0, 0.02, 0, 0.32, 0.26, 0.28, 0.2, 0.3, 0.1);
      addMesh(elbow, limbGeometry(1.15, 0.3, 0.21, 8, 4, 0.04), m.barkDark);
      this.rock(elbow, m.bark, 0, -0.34, 0.04, 0.29, 0.38, 0.25, 0.1, s * 0.3, 0.1);
      this.rock(elbow, m.stone, s * 0.06, -0.64, 0.1, 0.3, 0.28, 0.25, 0.2, s * 0.4, 0.1);
      this.rock(elbow, m.stoneDark, s * 0.12, -0.9, 0.02, 0.2, 0.24, 0.19, 0.1, s * 0.6, 0.1);
      this.rock(elbow, m.moss, s * 0.11, -0.4, -0.19, 0.13, 0.045, 0.11, 0.2, s * 0.2, 0.1, true);
      // Root-claw hand.
      const hand = new THREE.Group();
      hand.position.y = -1.18;
      elbow.add(hand);
      this.rock(hand, m.barkDark, 0, -0.06, 0.04, 0.29, 0.2, 0.26, 0.2, s * 0.3, 0.1);
      for (let f = 0; f < 4; f++) {
        const spread = (f - 1.5) * 0.11;
        const clawPts = [
          new THREE.Vector3(spread, -0.14, 0.06),
          new THREE.Vector3(spread * 1.1, -0.34, 0.16),
          new THREE.Vector3(spread * 1.25, -0.52, 0.24),
        ];
        this.taperedTube(hand, m.bone, clawPts, 0.05, 0.008, 8, 4, true);
      }
      this.rock(hand, m.moss, s * 0.1, -0.02, -0.12, 0.1, 0.04, 0.09, 0.2, s * 0.2, 0.1, true);
      if (s === 1) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 4, 14), m.goldDim);
        ring.position.y = -0.08;
        ring.rotation.x = Math.PI / 2;
        ring.castShadow = true;
        hand.add(ring);
      }
    }

    // Legs — trunk pillars with root feet.
    const thighs: THREE.Group[] = [];
    const knees: THREE.Group[] = [];
    const ankles: THREE.Group[] = [];
    for (const s of [1, -1] as const) {
      const thigh = new THREE.Group();
      thigh.position.set(s * 0.44, -0.05, 0);
      hips.add(thigh);
      thighs.push(thigh);
      addMesh(thigh, limbGeometry(1.05, 0.4, 0.28, 8, 4, 0.045), m.barkDark);
      this.rock(thigh, m.bark, s * 0.04, -0.32, 0.05, 0.32, 0.38, 0.27, 0.1, s * 0.3, 0.1);
      this.rock(thigh, m.stoneDark, 0, -0.58, 0.02, 0.32, 0.24, 0.27, 0.2, s * 0.5, 0.1);
      this.rock(thigh, m.moss, s * 0.1, -0.44, -0.19, 0.15, 0.05, 0.12, 0.2, s * 0.2, 0.1, true);
      const knee = new THREE.Group();
      knee.position.y = -1.05;
      thigh.add(knee);
      knees.push(knee);
      addMesh(knee, limbGeometry(1.05, 0.29, 0.2, 8, 4, 0.04), m.barkDark);
      this.rock(knee, m.stoneDark, 0, 0.03, 0.13, 0.32, 0.21, 0.24, 0.2, 0.4, 0.1);
      this.rock(knee, m.bark, 0, -0.35, 0.04, 0.28, 0.38, 0.23, 0.1, s * 0.3, 0.1);
      this.rock(knee, m.stone, 0, -0.66, 0.08, 0.25, 0.24, 0.21, 0.1, s * 0.5, 0.1);
      const ankle = new THREE.Group();
      ankle.position.y = -1.05;
      knee.add(ankle);
      ankles.push(ankle);
      this.rock(ankle, m.barkDark, 0, -0.06, 0.16, 0.35, 0.18, 0.52, 0.1, s * 0.2, 0.05);
      // Root toes.
      for (let t = 0; t < 3; t++) {
        const toePts = [
          new THREE.Vector3((t - 1) * 0.19, -0.08, 0.28),
          new THREE.Vector3((t - 1) * 0.29, -0.16, 0.53),
          new THREE.Vector3((t - 1) * 0.38, -0.17, 0.8),
        ];
        this.tube(ankle, m.barkDark, toePts, 0.082 - t * 0.012, 10, 5, true);
      }
      this.rock(ankle, m.moss, s * 0.13, 0.02, 0.05, 0.14, 0.05, 0.13, 0.2, s * 0.3, 0.1, true);
    }

    // Hanging shoulder banners, 2 per side.
    const banners: ClothChain[] = [];
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const chain = this.clothChain(
        shoulders[i],
        new THREE.Vector3(s * 0.04, -0.04, 0.08),
        [0.86, 0.84],
        [0.3, 0.38, 0.22],
        new THREE.Color(0x758860),
        new THREE.Color(0x2a3d2d),
        m.cloth,
        [0.12, 0.18],
        [s * 0.08, s * 0.12],
        1.3 + i * 2.1,
        0.035,
      );
      banners.push(chain);
      const goldTop = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 4, 18), m.gold);
      goldTop.rotation.x = Math.PI / 2;
      goldTop.position.y = -0.02;
      shoulders[i].add(goldTop);
    }
    // Forearm banners.
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const chain = this.clothChain(
        elbows[i],
        new THREE.Vector3(s * 0.05, -0.55, 0.06),
        [0.66, 0.68],
        [0.18, 0.24, 0.14],
        new THREE.Color(0x5d7051),
        new THREE.Color(0x223528),
        m.cloth,
        [0.12, 0.2],
        [s * 0.1, s * 0.14],
        2.7 + i * 1.7,
        0.04,
      );
      banners.push(chain);
    }
    // Front tabards framing the ember core — two layered strips per side.
    for (const s of [1, -1] as const) {
      for (let k = 0; k < 2; k++) {
        const outer = k === 0;
        const chain = this.clothChain(
          chest,
          new THREE.Vector3(s * (outer ? 0.46 : 0.3), -0.22 - k * 0.04, outer ? 0.3 : 0.34),
          outer ? [0.88, 0.84] : [0.66, 0.62],
          outer ? [0.26, 0.32, 0.18] : [0.16, 0.2, 0.12],
          new THREE.Color(outer ? 0x7d9069 : 0x6b7f5d),
          new THREE.Color(0x283c2b),
          m.cloth,
          [0.02, 0.04],
          [s * 0.06, s * 0.08],
          1.0 + (s > 0 ? 0 : 1.7) + k * 0.8,
          0.05,
        );
        banners.push(chain);
        if (outer) {
          const last = chain.joints[chain.joints.length - 1];
          const hem = addMesh(
            last,
            ribbonGeometry({
              length: 0.02,
              widthTop: 0.33,
              widthBottom: 0.33,
              rows: 1,
              columns: 2,
              ridge: 0.002,
            }),
            m.goldCloth,
            false,
          );
          hem.position.y = -0.84;
        }
      }
      const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), m.goldDim);
      clasp.position.set(s * 0.46, -0.2, 0.32);
      clasp.scale.set(0.8, 1.3, 0.4);
      chest.add(clasp);
    }
    // A broad leaf-cloth mantle down the back.
    const backMantle = this.clothChain(
      chest,
      new THREE.Vector3(0.0, -0.12, -0.26),
      [1.0, 1.05],
      [0.72, 0.82, 0.44],
      new THREE.Color(0x596b4e),
      new THREE.Color(0x22362a),
      m.cloth,
      [0.08, 0.12],
      [0.0, 0.02],
      3.8,
      0.04,
    );
    banners.push(backMantle);
    const mantleEnd = backMantle.joints[backMantle.joints.length - 1];
    const mantleHem = addMesh(
      mantleEnd,
      ribbonGeometry({
        length: 0.025,
        widthTop: 0.44,
        widthBottom: 0.44,
        rows: 1,
        columns: 2,
        ridge: 0.002,
      }),
      m.goldCloth,
      false,
    );
    mantleHem.position.y = -1.05;
    for (const s of [1, -1] as const) {
      const shoulderLeaf = new THREE.Mesh(new THREE.CircleGeometry(0.16, 3), m.mossDark);
      shoulderLeaf.position.set(s * 0.55, -0.02, -0.18);
      shoulderLeaf.rotation.set(0.5, s * 0.4, s * 0.3);
      chest.add(shoulderLeaf);
    }

    // Waist leaf-cloth skirt.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.2;
      const chain = this.clothChain(
        hips,
        new THREE.Vector3(Math.cos(a) * 0.34, 0.02, Math.sin(a) * 0.3),
        [0.5, 0.55],
        [0.22, 0.3, 0.16],
        new THREE.Color(0x647858),
        new THREE.Color(0x22372a),
        m.cloth,
        [0.03, 0.06],
        [Math.cos(a) * 0.05, Math.cos(a) * 0.08],
        2.2 + i * 1.2,
        0.045,
      );
      // Waist cloth joins the other trailing banners.
      banners.push(chain);
    }

    this.warden = {
      body,
      hips,
      torso,
      chest,
      head,
      shoulders,
      upperArms,
      elbows,
      thighs,
      knees,
      ankles,
      core,
      coreGlow,
      crown,
      crownShards,
      banners,
      antlers,
    };

    this.addFragments(18, 3.4, 0.9, 1.1, [m.stone, m.stoneDark, m.gold, m.ember], 0.14);
  }

  private updateWarden(dt: number, elapsed: number, motion: EnemyMotion): void {
    const w = this.warden!;
    const speed = Math.max(0, motion.speed);
    const moving = motion.moving || speed > 0.05;
    const move = this.moveBlend;
    const stride = 1.15;
    if (moving) this.walkPhase = (this.walkPhase + (dt * TAU * FOOT_STANCE * speed) / stride) % TAU;
    const phase = this.walkPhase;
    const breath = Math.sin(elapsed * 0.62);
    const tauntCycle = (elapsed % 14.0) / 14.0;
    const taunt = Math.max(smoothstep(0.1, 0.22, tauntCycle) * (1 - smoothstep(0.4, 0.56, tauntCycle)), this.windupBlend);

    const hipBob = move * (0.045 + 0.065 * Math.cos(phase * 2)) + breath * 0.014;
    const hipY = 2.25 + hipBob;
    const hipX = move * 0.09 * Math.sin(phase + 0.3) + breath * 0.012;
    const hipYaw = move * 0.09 * Math.sin(phase);
    w.hips.position.set(hipX, hipY, 0);
    w.hips.rotation.set(
      0.015 + move * 0.03,
      hipYaw,
      move * 0.03 * Math.sin(phase + 0.6) + breath * 0.004,
    );
    w.torso.rotation.set(
      move * 0.045 - taunt * 0.055,
      -hipYaw * 0.35,
      move * -0.03 * Math.sin(phase + 0.4) - breath * 0.005,
    );
    w.torso.scale.set(1 + breath * 0.01, 1 + breath * 0.013, 1 + breath * 0.006);
    w.chest.rotation.set(
      move * 0.04 - taunt * 0.15 + breath * 0.008,
      -hipYaw * 0.4,
      -hipYaw * 0.1,
    );
    w.head.rotation.set(
      -0.04 + breath * 0.02 - taunt * 0.3,
      Math.sin(elapsed * 0.16) * 0.16 * (1 - move * 0.7) + taunt * Math.sin(elapsed * 1.1) * 0.04,
      taunt * 0.06 + Math.sin(elapsed * 0.23) * 0.03 * (1 - move),
    );
    w.antlers.rotation.z = Math.sin(elapsed * 0.44 + 0.7) * 0.02 + taunt * 0.03;
    w.antlers.rotation.x = Math.sin(elapsed * 0.37) * 0.012 - taunt * 0.04;

    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const swing = Math.sin(phase + (i === 0 ? 0 : Math.PI)) * move;
      w.upperArms[i].rotation.x = 0.04 + swing * 0.2 - taunt * 0.4 - this.windupBlend * 1.5 + this.strikeBlend * 1.9;
      w.upperArms[i].rotation.z = s * (-0.045 - taunt * 0.62);
      w.elbows[i].rotation.x = -0.12 - Math.max(0, -swing) * 0.14 - taunt * 0.05;
      w.shoulders[i].rotation.z = s * (0.012 + taunt * 0.2 + breath * 0.014);
      w.shoulders[i].rotation.x = -0.02 + taunt * 0.08 + breath * 0.01;
    }

    const footData = this.footCycleData;
    this.footCycle(phase / TAU, stride, 0.15, footData, 0);
    this.footCycle(((phase / TAU) + 0.5) % 1, stride, 0.15, footData, 3);
    const hipWorldY = hipY - 0.05;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const off = i * 3;
      const footZ = (i === 0 ? 0.04 : -0.03) * (1 - move) + footData[off] * move;
      const footY = 0.24 + footData[off + 1] * move;
      solveTwoBone(w.thighs[i], w.knees[i], w.ankles[i], hipWorldY, footZ, footY, 1.05, 1.05, footData[off + 2] * move, 1);
      w.thighs[i].rotation.z = s * 0.055 + s * hipX * 0.16;
      w.ankles[i].rotation.y = s * 0.03;
    }

    // Crown shards orbit and flare during a taunt.
    w.crown.rotation.y = elapsed * 0.16;
    w.crown.rotation.z = Math.sin(elapsed * 0.4) * 0.03;
    for (let i = 0; i < w.crownShards.length; i++) {
      const sh = w.crownShards[i];
      sh.pivot.rotation.y = sh.phase + Math.sin(elapsed * 0.35 + i) * 0.12;
      sh.pivot.position.y = Math.sin(elapsed * 0.7 + i * 1.3) * 0.06;
      sh.mesh.rotation.y += dt * (0.35 + (i % 3) * 0.08);
      sh.mesh.rotation.x = 0.3 * i + Math.sin(elapsed * 0.5 + i) * 0.1;
    }

    // Banners trail and wave.
    const trail = move * 0.17 + taunt * 0.08 + Math.min(1, speed / 3) * 0.1;
    const lean = w.hips.rotation.z * 0.8 + Math.sin(elapsed * 0.5) * 0.03;
    for (let i = 0; i < w.banners.length; i++) {
      this.updateCloth(w.banners[i], elapsed, trail, lean, dt);
    }

    const pulse = 0.85 + 0.15 * Math.sin(elapsed * 1.15) + taunt * 0.15;
    w.core.scale.set(0.145 * pulse, 0.24 * pulse, 0.09 * pulse);
    (w.coreGlow.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.05 * Math.sin(elapsed * 1.7) + taunt * 0.1;
    w.coreGlow.scale.set(0.28 + taunt * 0.07, 0.37 + taunt * 0.09, 0.16);
    (w.core.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.25 + taunt * 0.6 + 0.2 * Math.sin(elapsed * 2.1);
  }

  // =========================================================================
  // Loco helpers
  // =========================================================================

  private readonly footCycleData = new Float32Array(6);

  private footCycle(u: number, stride: number, lift: number, out: Float32Array, offset: number): void {
    const stance = FOOT_STANCE;
    if (u < stance) {
      const t = u / stance;
      out[offset] = lerp(stride * 0.5, stride * -0.5, t);
      out[offset + 1] = 0;
      out[offset + 2] = t > 0.8 ? (t - 0.8) * 0.45 : 0;
    } else {
      const t = (u - stance) / (1 - stance);
      const e = t * t * (3 - 2 * t);
      out[offset] = lerp(stride * -0.5, stride * 0.5, e);
      out[offset + 1] = Math.sin(Math.PI * t) * lift;
      out[offset + 2] = Math.sin(Math.PI * t) * 0.12;
    }
  }

  // =========================================================================
  // Public API
  // =========================================================================

  update(dt: number, elapsed: number, motion: EnemyMotion): void {
    if (this.disposed) return;
    dt = clamp(dt, 0, 1 / 20);

    if (this.flashLevel > 0) {
      this.flashLevel = Math.max(0, this.flashLevel - dt * 5.2);
      this.applyFlash();
      if (this.flashLevel === 0) this.flashDirty = false;
    } else if (this.flashDirty) {
      this.flashDirty = false;
      this.applyFlash();
    }

    if (this.deathActive) {
      this.updateDeath(dt);
      return;
    }

    const moving = motion.moving || motion.speed > 0.05;
    this.moveBlend = damp(this.moveBlend, moving ? 1 : 0, 4.5, dt);
    this.windupBlend = damp(this.windupBlend, motion.state === 'windup' ? 1 : 0, motion.state === 'windup' ? 6 : 10, dt);
    this.strikeBlend = damp(this.strikeBlend, motion.state === 'attack' ? 1 : 0, motion.state === 'attack' ? 24 : 5, dt);

    const clock = elapsed * this.clockRate + this.clockOffset;
    if (this.wisp) this.updateWisp(dt, clock, motion);
    else if (this.golem) this.updateGolem(dt, clock, motion);
    else if (this.warden) this.updateWarden(dt, clock, motion);
  }

  flash(): void {
    this.flashLevel = 1;
    this.flashDirty = true;
    this.applyFlash();
  }

  playDeath(dir?: THREE.Vector3): void {
    if (this.deathActive) return;
    this.deathActive = true;
    this.deathTime = 0;
    if (dir) this.deathDir.copy(dir);
    this.root.visible = true;
    this.visual.position.set(0, 0, 0);
    this.visual.scale.set(1, 1, 1);
    for (const e of this.fadeEntries) {
      e.mat.transparent = true;
      e.mat.needsUpdate = true;
      e.mat.depthWrite = false;
    }
    for (const frag of this.fragments) {
      frag.mesh.visible = true;
      frag.mesh.position.set(frag.sx, frag.sy, frag.sz);
      frag.mesh.rotation.set(frag.rx, frag.ry, frag.rz);
    }
    // Show a first, immediate shatter frame.
    this.applyDeathVisual(0);
  }

  private updateDeath(dt: number): void {
    this.deathTime += dt;
    const k = clamp(this.deathTime / 0.8, 0, 1);
    this.applyDeathVisual(k);
    if (k >= 1) {
      this.deathActive = false;
      this.root.visible = false;
    }
  }

  private readonly deathDir = new THREE.Vector3();

  private applyDeathVisual(k: number): void {
    const isWisp = this.kind === 'wisp';
    const alpha = isWisp
      ? 1 - smoothstep(0.18, 0.82, k)
      : 1 - smoothstep(0.42, 1.0, k);
    this.alphaApplied = alpha;
    for (const e of this.fadeEntries) {
      e.mat.opacity = e.opacity * alpha;
    }
    this.visual.position.x = this.deathDir.x * k * 0.8;
    this.visual.position.z = this.deathDir.z * k * 0.8;
    if (isWisp) {
      this.visual.scale.setScalar(1 - 0.35 * k);
      this.visual.position.y = -0.12 * k;
    } else if (this.kind === 'golem') {
      this.visual.scale.set(1 + 0.12 * k, 1 - 0.5 * k, 1 + 0.12 * k);
      this.visual.position.y = -0.06 * k;
    } else {
      this.visual.scale.set(1 + 0.08 * k, 1 - 0.42 * k, 1 + 0.08 * k);
      this.visual.position.y = -0.12 * k;
    }
    const t = k * 0.8;
    for (const f of this.fragments) {
      f.mesh.position.set(
        f.sx + f.vx * t,
        f.sy + f.vy * t - 2.0 * t * t,
        f.sz + f.vz * t,
      );
      f.mesh.rotation.set(f.rx + f.spinX * t, f.ry + f.spinY * t, f.rz + f.spinZ * t);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of list) materials.add(m);
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    this.gradient.dispose();
    if (this.root.parent) this.root.parent.remove(this.root);
    this.scene.remove(this.root);
    this.root.clear();
    this.fragments.length = 0;
    this.wisp = null;
    this.golem = null;
    this.warden = null;
  }

  triangleCount(): number {
    let count = 0;
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const idx = mesh.geometry.getIndex();
      if (idx) count += idx.count / 3;
      else count += mesh.geometry.getAttribute('position').count / 3;
    });
    return Math.floor(count);
  }
}

// ---------------------------------------------------------------------------
// Local geometry helpers
// ---------------------------------------------------------------------------

function faceted(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.computeVertexNormals();
  return g;
}

/** A tapered trunk built from explicit rings, used by the warden. */
function limbGeometryUp(
  rings: Array<{ y: number; rx: number; rz: number }>,
  segments: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * TAU;
      positions.push(Math.sin(a) * r.rx, r.y, Math.cos(a) * r.rz);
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
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
