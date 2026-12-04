import * as THREE from 'three';
import { createVfxTextures, VfxTextures } from './vfx/textures';
import { Particle, ParticleField, ShardField } from './vfx/Particles';

/** AURELITH magic palette. */
const SOLAR = 0xffd889;
const AETHER = 0x8ef3e2;
const EMBER = 0xff8f6a;
const WARM_WHITE = 0xfff6dc;
const PALE_GOLD = 0xffe9b0;
const ASH = 0x3a2c2b;
// Deeper body variants used for particle / shard albedo so hues survive ACES
// and additive accumulation. The canonical palette stays on lights and rings.
const SOLAR_BODY = 0xffbf55;
const AETHER_BODY = 0x3fe4ce;
const EMBER_BODY = 0xff7048;
const ARCANE = 0x9a6bff;
const VOID = 0x8a4dff;
const AZURE = 0x4adfff;
const ROSE = 0xff4f83;

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const TRAIL_SEQ = 56;
// The rune annulus occupies ~0.44 of the texture half-width; this makes the
// numeric `from`/`to` in ring calls read as a world radius.
const RING_SCALE = 2.05;

const MAX_RINGS = 36;
const MAX_FLASHES = 48;
const MAX_BOLTS = 4;
const MAX_BEAMS = 3;
const MAX_METEORS = 3;
const MAX_PILLARS = 3;
const MAX_STORMS = 2;
const MAX_LASERS = 6;
const MAX_LIGHTNING = 6;
const MAX_ORBS = 4;
const MAX_CLEAVES = 4;

const FLIGHT_STREAK_COUNT = 48;
const FLIGHT_SEED_STRIDE = 5;
const FLIGHT_HALF_LENGTH = 7.5;
const WARD_CENTER_Y = 0.95;

const _col = new THREE.Color();
const _col2 = new THREE.Color();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _ringEuler = new THREE.Euler();
const FORWARD = new THREE.Vector3(0, 0, 1);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

// Dedicated scratch objects for the persistent flight / ward fields so their
// per-frame updates never allocate and never fight the spell helpers above.
const _fxV = new THREE.Vector3();
const _fxV2 = new THREE.Vector3();
const _fxV3 = new THREE.Vector3();
const _fxQuat = new THREE.Quaternion();
const _fxQuat2 = new THREE.Quaternion();
const _fxMat = new THREE.Matrix4();
const _fxPos = new THREE.Vector3();
const _fxScale = new THREE.Vector3();
const _fxColor = new THREE.Color();
const _fxGold = new THREE.Color();
const AXIS_X = new THREE.Vector3(1, 0, 0);

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function smooth01(x: number): number {
  const v = x < 0 ? 0 : x > 1 ? 1 : x;
  return v * v * (3 - 2 * v);
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

interface RingFx {
  active: boolean;
  delay: number;
  t: number;
  dur: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  from: number;
  to: number;
  aspectX: number;
  aspectY: number;
  spin: number;
  rot: number;
  opacity: number;
  fadeIn: number;
  fadeOut: number;
  quat: THREE.Quaternion;
}

interface FlashFx {
  active: boolean;
  delay: number;
  t: number;
  dur: number;
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  from: number;
  to: number;
  ax: number;
  ay: number;
  spin: number;
  rot: number;
  opacity: number;
  vy: number;
}

interface BoltFx {
  active: boolean;
  t: number;
  flight: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  ctrlX: number;
  ctrlY: number;
  ctrlZ: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  group: THREE.Group;
  trail: THREE.Mesh;
  trailGeo: THREE.BufferGeometry;
  trailPosAttr: THREE.BufferAttribute;
  trailColorAttr: THREE.BufferAttribute;
  trailMat: THREE.MeshBasicMaterial;
  headCore: THREE.Sprite;
  headGlow: THREE.Sprite;
  coreMat: THREE.SpriteMaterial;
  glowMat: THREE.SpriteMaterial;
  positions: Float32Array;
  colors: Float32Array;
  histX: Float32Array;
  histY: Float32Array;
  histZ: Float32Array;
  histWrite: number;
  histCount: number;
  emit: number;
  arrived: boolean;
  base: number;
  alt: number;
  coreScale: number;
  width: number;
}

interface BeamFx {
  active: boolean;
  t: number;
  dur: number;
  group: THREE.Group;
  outerMat: THREE.ShaderMaterial;
  outerPlanes: THREE.Mesh[];
  coreMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  streakMat: THREE.SpriteMaterial;
  streakSprites: THREE.Sprite[];
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  perpX: number;
  perpZ: number;
  len: number;
  width: number;
  base: number;
  alt: number;
  emit: number;
}

interface MeteorFx {
  active: boolean;
  t: number;
  fallDur: number;
  impacted: boolean;
  impactAt: number;
  group: THREE.Group;
  core: THREE.Sprite;
  glow: THREE.Sprite;
  coreMat: THREE.SpriteMaterial;
  glowMat: THREE.SpriteMaterial;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  arcX: number;
  arcZ: number;
  radius: number;
  base: number;
  alt: number;
  emit: number;
  smoke: number;
  coreScale: number;
}

interface PillarFx {
  active: boolean;
  t: number;
  dur: number;
  group: THREE.Group;
  mat: THREE.ShaderMaterial;
  planes: THREE.Mesh[];
  glowMat: THREE.SpriteMaterial;
  glowSprites: THREE.Sprite[];
  height: number;
  radius: number;
  base: number;
  alt: number;
  kind: 'levelUp' | 'waystone';
  emit: number;
  petal: number;
  glyph: number;
}

interface StormFx {
  active: boolean;
  t: number;
  dur: number;
  group: THREE.Group;
  flare: THREE.Sprite;
  flareGlow: THREE.Sprite;
  streak: THREE.Sprite;
  flareMat: THREE.SpriteMaterial;
  glowMat: THREE.SpriteMaterial;
  streakMat: THREE.SpriteMaterial;
  base: number;
  alt: number;
  emit: number;
  smoke: number;
}

interface LaserFx {
  active: boolean;
  t: number;
  dur: number;
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  coreGeo: THREE.BufferGeometry;
  haloGeo: THREE.BufferGeometry;
  charged: boolean;
}

interface LightningFx {
  active: boolean;
  delay: number;
  t: number;
  dur: number;
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  coreGeo: THREE.BufferGeometry;
  haloGeo: THREE.BufferGeometry;
  intensity: number;
}

interface OrbFx {
  active: boolean;
  kind: 'rasengan' | 'void';
  t: number;
  dur: number;
  group: THREE.Group;
  core: THREE.Mesh;
  shell: THREE.Mesh;
  glow: THREE.Sprite;
  halo: THREE.Sprite;
  coreMat: THREE.MeshBasicMaterial;
  shellMat: THREE.MeshBasicMaterial;
  glowMat: THREE.SpriteMaterial;
  haloMat: THREE.SpriteMaterial;
  bands: THREE.Mesh[];
  bandMats: THREE.MeshBasicMaterial[];
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  arcX: number;
  arcY: number;
  arcZ: number;
  radius: number;
  charged: boolean;
  emit: number;
  spin: number;
}

interface CleaveFx {
  active: boolean;
  t: number;
  dur: number;
  group: THREE.Group;
  geo: THREE.BufferGeometry;
  mesh: THREE.Mesh;
  ghost: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  ghostMat: THREE.MeshBasicMaterial;
}

interface ChargeFx {
  group: THREE.Group;
  core: THREE.Sprite;
  glow: THREE.Sprite;
  halo: THREE.Sprite;
  sphere: THREE.Mesh;
  coreMat: THREE.SpriteMaterial;
  glowMat: THREE.SpriteMaterial;
  haloMat: THREE.SpriteMaterial;
  sphereMat: THREE.MeshBasicMaterial;
  rings: THREE.Mesh[];
  ringMats: THREE.MeshBasicMaterial[];
  bands: THREE.Mesh[];
  bandMats: THREE.MeshBasicMaterial[];
  arcGeo: THREE.BufferGeometry;
  arcAttr: THREE.BufferAttribute;
  arcPos: Float32Array;
  arcMat: THREE.LineBasicMaterial;
  arcs: THREE.LineSegments;
}

interface TidalFx {
  group: THREE.Group;
  rings: THREE.Mesh[];
  ringMats: THREE.MeshBasicMaterial[];
  motes: THREE.Sprite[];
  moteMat: THREE.SpriteMaterial;
}

interface WardFx {
  group: THREE.Group;
  dome: THREE.Group;
  sphereGeo: THREE.SphereGeometry;
  shell: THREE.Mesh;
  shellMat: THREE.MeshBasicMaterial;
  rim: THREE.Mesh;
  rimMat: THREE.ShaderMaterial;
  hexes: THREE.LineSegments;
  hexGeo: THREE.BufferGeometry;
  hexMat: THREE.LineBasicMaterial;
  baseRing: THREE.Mesh;
  baseMat: THREE.MeshBasicMaterial;
  runeRing: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  radius: number;
  intensity: number;
}

interface RingOptions {
  color?: number;
  from?: number;
  to?: number;
  duration?: number;
  opacity?: number;
  spin?: number;
  aspectX?: number;
  aspectY?: number;
  delay?: number;
  fadeIn?: number;
  fadeOut?: number;
  lift?: number;
  /** When provided, the ring faces this world-space direction instead of lying flat. */
  normal?: THREE.Vector3;
}

const SHAFT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_VERTEX = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uMid;
  uniform vec3 uEdge;
  uniform vec3 uCore;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec2 vUv;
  void main() {
    float facing = abs(dot(normalize(vNormalV), normalize(vViewV)));
    float radial = pow(max(0.0, 1.0 - facing), 1.8);
    float rim = pow(facing, 3.0);
    float y = vUv.y;
    float ends = smoothstep(0.0, 0.035, y) * (1.0 - smoothstep(0.93, 1.0, y));
    float band = 0.78 + 0.22 * sin(y * 34.0 - uTime * 9.0 + sin(facing * 8.0 + uTime * 1.8) * 1.6);
    float moving = 0.7 + 0.3 * pow(max(0.0, sin(y * 10.0 - uTime * 2.3 + facing * 5.0)), 3.0);
    float body = radial * ends * band * moving;
    float core = pow(1.0 - facing, 13.0) * ends;
    vec3 col = mix(uEdge, uMid, smoothstep(0.0, 0.85, radial));
    col = mix(col, uCore, core);
    col += uEdge * rim * 0.14;
    gl_FragColor = vec4(col * (body * 0.52 + core * 0.62) * uOpacity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const PILLAR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec3 uCore;
  varying vec2 vUv;
  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float radial = max(0.0, 1.0 - across);
    float y = vUv.y;
    float bottom = smoothstep(0.0, 0.035, y);
    float top = 1.0 - smoothstep(0.58, 1.0, y);
    float bands = 0.7 + 0.3 * sin(y * 27.0 - uTime * 2.1 + sin(across * 8.0 + uTime * 0.6) * 2.2);
    float rays = 0.6 + 0.4 * pow(max(0.0, sin(y * 8.0 + uTime * 0.8 + across * 3.0)), 5.0);
    float body = pow(radial, 1.55) * bottom * top * bands * rays;
    float core = pow(radial, 12.0) * bottom * top;
    vec3 col = mix(uLow, uHigh, smoothstep(0.0, 0.85, y));
    col = mix(col, uCore, core);
    gl_FragColor = vec4(col * (body * 0.36 + core * 0.55) * uOpacity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WARD_VERTEX = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const WARD_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  void main() {
    float facing = abs(dot(normalize(vNormalV), normalize(vViewV)));
    float rim = pow(max(0.0, 1.0 - facing), 2.8);
    float shimmer = 0.9 + 0.1 * sin(uTime * 1.7 + vViewV.y * 4.0 + vViewV.x * 2.0);
    vec3 col = uColor * (rim * 1.3 + 0.015) * uOpacity * shimmer;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * SpellVfx — pooled, additive, painterly spellcraft for AURELITH.
 * One root group, five point fields, one instanced debris field, and small
 * pools of rings / flares / projectiles. Everything is lifetime-capped.
 */
export class SpellVfx {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly tex: VfxTextures;
  private readonly ringGeo: THREE.PlaneGeometry;
  private readonly shaftGeo: THREE.PlaneGeometry;
  private readonly beamGeo: THREE.CylinderGeometry;
  private readonly orbGeo: THREE.SphereGeometry;
  private readonly orbBandGeo: THREE.TorusGeometry;

  private readonly glowField: ParticleField;
  private readonly starField: ParticleField;
  private readonly petalField: ParticleField;
  private readonly smokeField: ParticleField;
  private readonly runeField: ParticleField;
  private readonly shardField: ShardField;

  private readonly rings: RingFx[] = [];
  private readonly flashes: FlashFx[] = [];
  private readonly bolts: BoltFx[] = [];
  private readonly beams: BeamFx[] = [];
  private readonly meteors: MeteorFx[] = [];
  private readonly pillars: PillarFx[] = [];
  private readonly storms: StormFx[] = [];
  private readonly lasers: LaserFx[] = [];
  private readonly lightnings: LightningFx[] = [];
  private readonly orbs: OrbFx[] = [];
  private readonly cleaves: CleaveFx[] = [];
  private readonly charge: ChargeFx;
  private readonly tidal: TidalFx;

  private readonly flightStreaks: THREE.InstancedMesh;
  private readonly flightStreakGeo: THREE.BufferGeometry;
  private readonly flightStreakMat: THREE.MeshBasicMaterial;
  private readonly flightSeeds: Float32Array;
  private readonly flightPos = new THREE.Vector3();
  private flightActive = false;
  private flightSpeed = 0;
  private flightBoost = 0;
  private flightDirX = 0;
  private flightDirZ = 1;

  private readonly ward: WardFx;
  private readonly wardPos = new THREE.Vector3();
  private wardActive = false;
  private wardBreaking = false;
  private wardBreakT = 0;
  private wardPulse = 0;
  private wardRune = 0;

  private chargeActive = false;
  private chargeKind: 'rasengan' | 'zoltraak' | 'thunder' = 'rasengan';
  private chargeRadius = 1;
  private chargeRatio = 0.6;
  private chargeMote = 0;
  private tidalActive = false;
  private tidalMote = 0;

  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'SpellVfx';
    scene.add(this.root);

    this.tex = createVfxTextures();
    this.ringGeo = new THREE.PlaneGeometry(1, 1);
    this.shaftGeo = new THREE.PlaneGeometry(1, 1);
    this.shaftGeo.translate(0, 0.5, 0);
    this.beamGeo = new THREE.CylinderGeometry(0.42, 1, 1, 24, 1, true);
    this.beamGeo.translate(0, 0.5, 0);
    this.orbGeo = new THREE.SphereGeometry(1, 20, 14);
    this.orbBandGeo = new THREE.TorusGeometry(1, 0.045, 4, 28);

    this.flightStreakGeo = this.createFlightStreakGeometry();
    this.flightStreakMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.flightStreaks = new THREE.InstancedMesh(this.flightStreakGeo, this.flightStreakMat, FLIGHT_STREAK_COUNT);
    this.flightStreaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flightStreaks.frustumCulled = false;
    this.flightStreaks.renderOrder = 13;
    this.flightStreaks.visible = false;
    this.flightSeeds = new Float32Array(FLIGHT_STREAK_COUNT * FLIGHT_SEED_STRIDE);
    for (let i = 0; i < FLIGHT_STREAK_COUNT; i++) {
      const k = i * FLIGHT_SEED_STRIDE;
      const side = (Math.random() < 0.5 ? -1 : 1) * rand(1.45, 6.1);
      this.flightSeeds[k] = side;
      this.flightSeeds[k + 1] = rand(-0.45, 3.05);
      this.flightSeeds[k + 2] = rand(-FLIGHT_HALF_LENGTH, FLIGHT_HALF_LENGTH);
      this.flightSeeds[k + 3] = rand(0, Math.PI);
      this.flightSeeds[k + 4] = rand(0.65, 1.35);
      _fxPos.set(0, -999, 0);
      _fxQuat.identity();
      _fxScale.set(0, 0, 0);
      _fxMat.compose(_fxPos, _fxQuat, _fxScale);
      this.flightStreaks.setMatrixAt(i, _fxMat);
      this.flightStreaks.setColorAt(i, _fxColor.setRGB(1, 1, 1));
    }
    this.flightStreaks.instanceMatrix.needsUpdate = true;
    if (this.flightStreaks.instanceColor) this.flightStreaks.instanceColor.needsUpdate = true;

    this.glowField = new ParticleField(this.tex.glow, 1000, THREE.AdditiveBlending, 1, true, 20);
    this.starField = new ParticleField(this.tex.star, 450, THREE.AdditiveBlending, 1, true, 21);
    this.petalField = new ParticleField(this.tex.petal, 400, THREE.NormalBlending, 1, true, 20);
    this.smokeField = new ParticleField(this.tex.smoke, 260, THREE.NormalBlending, 1, true, 26);
    this.runeField = new ParticleField(this.tex.glyphs, 96, THREE.AdditiveBlending, 0.5, true, 22);
    this.shardField = new ShardField(150);

    this.charge = this.createChargeFx();
    this.tidal = this.createTidalFx();
    this.ward = this.createWard();

    this.root.add(
      this.glowField.points,
      this.starField.points,
      this.petalField.points,
      this.runeField.points,
      this.smokeField.points,
      this.shardField.mesh,
      this.charge.group,
      this.tidal.group,
      this.flightStreaks,
      this.ward.group,
    );
  }

  update(dt: number, elapsed: number): void {
    if (this.disposed) return;
    const step = clamp(dt, 0, 0.05);
    if (step <= 0) return;

    this.updateRings(step);
    this.updateFlashes(step);
    this.updateBolts(step);
    this.updateBeams(step, elapsed);
    this.updateMeteors(step);
    this.updatePillars(step, elapsed);
    this.updateStorms(step, elapsed);
    this.updateLasers(step);
    this.updateLightning(step);
    this.updateOrbs(step);
    this.updateCleaves(step);
    this.updateChargeOrb(step, elapsed);
    this.updateTidalAura(step, elapsed);
    this.updateFlightStreaks(step, elapsed);
    this.updateWard(step, elapsed);

    this.glowField.update(step);
    this.starField.update(step);
    this.petalField.update(step);
    this.smokeField.update(step);
    this.runeField.update(step);
    this.shardField.update(step);
  }


  // ------------------------------------------------------------------ spells

  bolt(from: THREE.Vector3, to: THREE.Vector3, color = SOLAR, scale = 1): void {
    if (this.disposed) return;
    const b = this.acquireBolt();
    if (!b) {
      this.spawnFlash(to.x, to.y + 0.3, to.z, color, 0.5, 1.6, 0.2, 'star', 1, 1);
      return;
    }

    b.active = true;
    b.t = 0;
    b.fromX = from.x;
    b.fromY = from.y;
    b.fromZ = from.z;
    b.toX = to.x;
    b.toY = to.y;
    b.toZ = to.z;

    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    b.flight = 0.22 + clamp(dist * 0.0022, 0, 0.06);
    const sideLen = Math.sqrt(dx * dx + dz * dz) || 1;
    const sideOff = rand(-1, 1) * dist * 0.1;
    b.ctrlX = (from.x + to.x) * 0.5 + (-dz / sideLen) * sideOff;
    b.ctrlY = (from.y + to.y) * 0.5 + 1.15 + dist * 0.035;
    b.ctrlZ = (from.z + to.z) * 0.5 + (dx / sideLen) * sideOff;

    b.lastX = from.x;
    b.lastY = from.y;
    b.lastZ = from.z;
    b.histWrite = 0;
    b.histCount = 0;
    b.emit = 0;
    b.arrived = false;
    b.base = color;
    b.alt = this.altFor(color);
    const size = clamp(scale, 0.5, 2.4);
    b.coreScale = (0.8 + clamp(dist * 0.016, 0, 0.7)) * size;
    b.width = (0.48 + clamp(dist * 0.022, 0, 0.5)) * size;

    this.pushBoltSample(b, from.x, from.y, from.z);
    b.group.visible = true;
    b.trailGeo.setDrawRange(0, 0);
    b.trailMat.opacity = 1;

    this.setBrightColor(b.coreMat.color, WARM_WHITE, 1.8);
    this.setBrightColor(b.glowMat.color, color, 1.35);
    b.headCore.visible = true;
    b.headGlow.visible = true;
    b.headCore.position.set(from.x, from.y, from.z);
    b.headGlow.position.set(from.x, from.y, from.z);
    b.headCore.scale.setScalar(b.coreScale);
    b.headGlow.scale.setScalar(b.coreScale * 3.6);
    b.coreMat.opacity = 1;
    b.glowMat.opacity = 0.85;

    this.spawnFlash(from.x, from.y, from.z, color, 0.4, 1.2, 0.2, 'glow', 1, 1, 0.55);
  }

  impact(at: THREE.Vector3, color = SOLAR, scale = 1): void {
    if (this.disposed) return;
    const s = clamp(scale, 0.35, 3.5);
    const alt = this.altFor(color);
    const x = at.x;
    const y = at.y;
    const z = at.z;

    this.spawnRing('ring', at, {
      color,
      from: 0.2 * s,
      to: 3.0 * s,
      duration: 0.55,
      opacity: 0.9,
      spin: 0.5,
      fadeIn: 0.05,
      fadeOut: 0.5,
    });
    this.spawnRing('rune', at, {
      color,
      from: 0.25 * s,
      to: 2.1 * s,
      duration: 0.95,
      opacity: 0.7,
      spin: 1.1,
      delay: 0.01,
      fadeIn: 0.08,
      fadeOut: 0.55,
    });
    this.spawnRing('ring', at, {
      color: alt,
      from: 0.05 * s,
      to: 3.6 * s,
      duration: 0.4,
      opacity: 0.45,
      delay: 0.04,
      fadeIn: 0.03,
      fadeOut: 0.6,
    });

    this.spawnFlash(x, y + 0.22 * s, z, color, 1.1 * s, 3.0 * s, 0.28, 'star', 1, 1, 0.95);
    this.spawnFlash(x, y + 0.25 * s, z, WARM_WHITE, 0.5 * s, 1.6 * s, 0.16, 'glow', 1, 1, 0.85);

    this.runeP(x, y + 0.5 * s, z, 0, 0.45 * s, 0, 0.6, 1.7 * s, color, 1.8, rand(-1.2, 1.2));

    const sparks = Math.round(52 * s);
    for (let i = 0; i < sparks; i++) {
      const a = Math.random() * TAU;
      const sp = rand(2.2, 7.0) * s;
      const lift = rand(0.7, 3.6) * s;
      const hex = i % 5 === 0 ? WARM_WHITE : i % 7 === 0 ? alt : color;
      this.sparkP(
        x + Math.cos(a) * 0.1,
        y + rand(0.05, 0.35) * s,
        z + Math.sin(a) * 0.1,
        Math.cos(a) * sp,
        lift,
        Math.sin(a) * sp,
        rand(0.35, 0.95),
        rand(0.09, 0.24) * s,
        0,
        hex,
        rand(1.7, 2.3),
        rand(6.5, 10),
        1.3,
      );
    }

    for (let i = 0; i < Math.round(12 * s); i++) {
      const a = Math.random() * TAU;
      const sp = rand(0.6, 2.4) * s;
      this.sparkP(
        x + Math.cos(a) * 0.15,
        y + rand(0.1, 0.7) * s,
        z + Math.sin(a) * 0.15,
        Math.cos(a) * sp,
        rand(0.5, 1.9),
        Math.sin(a) * sp,
        rand(0.9, 1.9),
        rand(0.12, 0.3) * s,
        rand(0.01, 0.06),
        i % 3 === 0 ? EMBER : color,
        rand(1.4, 1.9),
        1.4,
        0.9,
      );
    }

    for (let i = 0; i < Math.round(12 * s); i++) {
      const a = Math.random() * TAU;
      const sp = rand(3, 8) * s;
      this.starP(
        x,
        y + 0.3 * s,
        z,
        Math.cos(a) * sp,
        rand(1, 5) * s,
        Math.sin(a) * sp,
        rand(0.3, 0.6),
        rand(0.24, 0.52) * s,
        0,
        i % 3 === 0 ? alt : WARM_WHITE,
        2.0,
        2.2,
        1.1,
      );
    }

    for (let i = 0; i < 8; i++) {
      const a = Math.random() * TAU;
      const sp = rand(0.25, 1.1) * s;
      this.smokeP(
        x + Math.cos(a) * 0.3 * s,
        y + rand(0.15, 0.6) * s,
        z + Math.sin(a) * 0.3 * s,
        Math.cos(a) * sp,
        rand(0.4, 1.2),
        Math.sin(a) * sp,
        rand(1.2, 2.2),
        rand(0.4, 0.8) * s,
        rand(1.8, 3.2) * s,
        i % 4 === 0 ? 0x2c2530 : ASH,
        rand(0.16, 0.26),
      );
    }

  }

  /**
   * A conjured rune annulus that hangs in the air in front of the caster.
   * `viewDir` should point back toward the camera so the glyph reads face-on
   * during the brief wind-up; the inner ring counter-spins for depth.
   */
  sigil(at: THREE.Vector3, viewDir: THREE.Vector3, color = SOLAR, scale = 1): void {
    if (this.disposed) return;
    const s = clamp(scale, 0.35, 2.4);
    const alt = this.altFor(color);
    const normal = new THREE.Vector3(viewDir.x, viewDir.y * 0.35, viewDir.z);
    if (normal.lengthSq() < 0.0001) normal.set(0, 0, 1);
    normal.normalize();

    this.spawnRing('rune', at, {
      color,
      from: 0.62 * s,
      to: 1.12 * s,
      duration: 0.7,
      opacity: 0.72,
      spin: 0.9,
      fadeIn: 0.16,
      fadeOut: 0.62,
      normal,
    });
    this.spawnRing('rune', at, {
      color: alt,
      from: 0.38 * s,
      to: 0.74 * s,
      duration: 0.52,
      opacity: 0.55,
      spin: -1.9,
      delay: 0.03,
      fadeIn: 0.12,
      fadeOut: 0.55,
      normal,
    });
    this.spawnRing('ring', at, {
      color: WARM_WHITE,
      from: 0.16 * s,
      to: 1.42 * s,
      duration: 0.34,
      opacity: 0.52,
      spin: 0.2,
      fadeIn: 0.06,
      fadeOut: 0.68,
      normal,
    });
    this.spawnFlash(at.x, at.y, at.z, color, 0.2 * s, 0.72 * s, 0.24, 'star', 1, 1, 0.8, 0.7);
    this.spawnFlash(at.x, at.y, at.z, WARM_WHITE, 0.1 * s, 0.36 * s, 0.16, 'glow', 1, 1, 0.72);

    // Glyphs spiral inward as the spell resolves.
    const right = new THREE.Vector3().crossVectors(normal, UP);
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, normal).normalize();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rand(-0.18, 0.18);
      const radius = rand(0.55, 0.95) * s;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      this.runeP(
        at.x + right.x * cx * radius + up.x * cy * radius,
        at.y + right.y * cx * radius + up.y * cy * radius,
        at.z + right.z * cx * radius + up.z * cy * radius,
        -(right.x * cx + up.x * cy) * rand(1.1, 2.1) * s,
        -(right.y * cx + up.y * cy) * rand(1.1, 2.1) * s,
        -(right.z * cx + up.z * cy) * rand(1.1, 2.1) * s,
        rand(0.34, 0.52),
        rand(0.1, 0.16) * s,
        i % 3 === 0 ? WARM_WHITE : alt,
        1.25,
        rand(-2.4, -0.8),
      );
    }
  }

  /** Camera-facing speed lines: the visual signature of a sudden release. */
  streakBurst(at: THREE.Vector3, color = SOLAR, scale = 1, count = 10): void {
    if (this.disposed) return;
    const s = clamp(scale, 0.3, 3);
    const x = at.x;
    const y = at.y;
    const z = at.z;
    for (let i = 0; i < count; i++) {
      const hex = i % 3 === 0 ? WARM_WHITE : i % 4 === 0 ? this.altFor(color) : color;
      this.spawnFlash(
        x + rand(-0.25, 0.25) * s,
        y + rand(-0.45, 0.6) * s,
        z + rand(-0.25, 0.25) * s,
        hex,
        0.55 * s,
        rand(1.9, 3.8) * s,
        rand(0.14, 0.28),
        'glow',
        rand(4, 7.5),
        rand(0.08, 0.17),
        rand(0.14, 0.32),
        rand(-0.6, 0.6),
        0,
        0,
        rand(0, TAU),
      );
    }
  }

  /** A small running afterimage for Aetherstep. */
  stepTrail(at: THREE.Vector3, color = AETHER): void {
    if (this.disposed) return;
    this.spawnRing('ring', at, {
      color,
      from: 0.24,
      to: 0.95,
      duration: 0.34,
      opacity: 0.32,
      spin: 2.2,
      fadeIn: 0.02,
      fadeOut: 0.7,
      lift: 0.05,
    });
    this.spawnFlash(at.x, at.y + 0.9, at.z, color, 0.18, 0.8, 0.22, 'glow', 0.75, 2.6, 0.4, 0.4);
    for (let i = 0; i < 3; i++) {
      this.starP(
        at.x + rand(-0.4, 0.4),
        at.y + rand(0.1, 1.4),
        at.z + rand(-0.4, 0.4),
        rand(-0.5, 0.5),
        rand(0.2, 1.1),
        rand(-0.5, 0.5),
        rand(0.2, 0.45),
        rand(0.07, 0.14),
        0,
        i === 0 ? WARM_WHITE : color,
        1.8,
        0.4,
        1.2,
      );
    }
  }

  /** A soft ground ring and dust for a jump takeoff or landing. */
  jumpDust(at: THREE.Vector3, color = 0xf0e2c4, scale = 1): void {
    if (this.disposed) return;
    const s = clamp(scale, 0.6, 1.6);
    this.spawnRing('ring', at, {
      color,
      from: 0.22 * s,
      to: 1.15 * s,
      duration: 0.32 + s * 0.09,
      opacity: 0.24,
      spin: -1.8,
      fadeIn: 0.02,
      fadeOut: 0.66,
      lift: 0.035,
      aspectX: 1,
      aspectY: 0.72,
    });
    this.spawnFlash(at.x, at.y + 0.3, at.z, color, 0.24, 1.05 * s, 0.24, 'glow', 1, 0.7, 0.38, 0.3);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rand(-0.35, 0.35);
      const speed = rand(0.9, 2.4) * s;
      this.starP(
        at.x + Math.cos(a) * rand(0.12, 0.5),
        at.y + rand(0.04, 0.28),
        at.z + Math.sin(a) * rand(0.12, 0.5),
        Math.cos(a) * speed,
        rand(0.3, 1.25) * s,
        Math.sin(a) * speed,
        rand(0.22, 0.5),
        rand(0.06, 0.12),
        0,
        i % 3 === 0 ? WARM_WHITE : color,
        rand(1.3, 1.9),
        0.9,
        1.4,
      );
    }
  }

  /**
   * Persistent wind field around a levelling / flying character. The instanced
   * streaks are seeded once; each update only rewrites matrices and colours.
   */
  setFlightStreaks(
    active: boolean,
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    speed: number,
    boost: number,
  ): void {
    if (this.disposed) return;
    this.flightActive = active;
    this.flightPos.copy(position);
    this.flightSpeed = clamp(speed, 0, 90);
    this.flightBoost = clamp(boost, 0, 1.5);
    const len = Math.sqrt(velocity.x * velocity.x + velocity.z * velocity.z);
    if (len > 0.05) {
      this.flightDirX = velocity.x / len;
      this.flightDirZ = velocity.z / len;
    }
    if (!active) this.flightStreaks.visible = false;
  }

  /** Takeoff / boost-entry kick: one soft ring plus a short fan of speed lines. */
  flightBurst(at: THREE.Vector3, color = 0xd8fbff, power = 1): void {
    if (this.disposed) return;
    const p = clamp(power, 0.35, 2.4);
    this.spawnRing('ring', at, {
      color,
      from: 0.25 * p,
      to: 2.5 * p,
      duration: 0.44,
      opacity: 0.36,
      spin: 1.4,
      fadeIn: 0.02,
      fadeOut: 0.72,
      aspectX: 1,
      aspectY: 0.7,
      lift: 0.02,
    });
    this.spawnRing('ring', at, {
      color: WARM_WHITE,
      from: 0.12 * p,
      to: 1.35 * p,
      duration: 0.3,
      opacity: 0.3,
      spin: -2.1,
      fadeIn: 0.02,
      fadeOut: 0.68,
      aspectX: 1,
      aspectY: 0.8,
      lift: 0.03,
    });
    this.spawnFlash(at.x, at.y + 0.16 * p, at.z, color, 0.5 * p, 2.4 * p, 0.28, 'glow', 1, 1, 0.4, 0, 0.25);
    this.streakBurst(_fxV.set(at.x, at.y + 1.0, at.z), color, 1.25 * p, 12);
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * TAU;
      const sp = rand(0.8, 2.4) * p;
      this.starP(
        at.x + Math.cos(a) * rand(0.15, 0.7),
        at.y + rand(0.1, 1.6),
        at.z + Math.sin(a) * rand(0.15, 0.7),
        Math.cos(a) * sp,
        rand(0.3, 1.2),
        Math.sin(a) * sp,
        rand(0.32, 0.65),
        rand(0.05, 0.11),
        0,
        i % 4 === 0 ? PALE_GOLD : color,
        rand(1.2, 1.7),
        0.5,
        1.2,
      );
    }
  }

  /** Grounding puff: a low dust ring and a handful of settling motes. */
  flightLand(at: THREE.Vector3, color = 0xd8f2ff): void {
    if (this.disposed) return;
    this.spawnRing('ring', at, {
      color,
      from: 0.25,
      to: 2.1,
      duration: 0.5,
      opacity: 0.23,
      spin: -1.2,
      fadeIn: 0.02,
      fadeOut: 0.72,
      aspectX: 1,
      aspectY: 0.62,
      lift: 0.02,
    });
    this.spawnRing('ring', at, {
      color: WARM_WHITE,
      from: 0.1,
      to: 1.15,
      duration: 0.36,
      opacity: 0.14,
      spin: 1.8,
      fadeIn: 0.02,
      fadeOut: 0.7,
      aspectX: 1,
      aspectY: 0.7,
      lift: 0.03,
    });
    this.spawnFlash(at.x, at.y + 0.18, at.z, color, 0.34, 1.35, 0.3, 'glow', 1, 0.55, 0.2, 0, 0.08);
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.2, 1.15);
      this.smokeP(
        at.x + Math.cos(a) * rr,
        at.y + rand(0.04, 0.3),
        at.z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.35, 1.15),
        rand(0.15, 0.5),
        Math.sin(a) * rand(0.35, 1.15),
        rand(0.9, 1.7),
        rand(0.4, 0.85),
        rand(1.6, 2.8),
        i % 3 === 0 ? 0x4a4a54 : 0x777a80,
        rand(0.1, 0.16),
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * TAU;
      const sp = rand(0.35, 1.25);
      this.starP(
        at.x + Math.cos(a) * rand(0.2, 0.7),
        at.y + rand(0.12, 0.7),
        at.z + Math.sin(a) * rand(0.2, 0.7),
        Math.cos(a) * sp,
        rand(0.05, 0.45),
        Math.sin(a) * sp,
        rand(0.75, 1.35),
        rand(0.05, 0.1),
        0,
        i % 3 === 0 ? WARM_WHITE : color,
        rand(1.05, 1.45),
        0.65,
        1.4,
      );
    }
  }

  /**
   * Physical destruction feedback: a ground dust ring, settling smoke, a few
   * warm grit sparks and (for real craters) a long-lived scorch decal. This
   * deliberately avoids the bright additive impact burst used by magic.
   */
  destructionBurst(
    at: THREE.Vector3,
    scale = 1,
    dustColor = 0xa88c68,
    accent = 0xd8bd8a,
    earth = false,
    big = false,
  ): void {
    if (this.disposed) return;
    const s = clamp(scale, 0.45, 3.2);
    const count = Math.round((big ? 18 : 9) * s);
    this.spawnRing('ring', at, {
      color: accent,
      from: 0.25 * s,
      to: (big ? 2.6 : 1.8) * s,
      duration: 0.5 + s * 0.08,
      opacity: big ? 0.4 : 0.28,
      spin: -1.4,
      fadeIn: 0.02,
      fadeOut: 0.7,
      lift: 0.03,
      aspectX: 1,
      aspectY: 0.78,
    });
    if (earth) {
      this.spawnRing('scorch', at, {
        from: 0.55 * s,
        to: 1.35 * s,
        duration: 2.6,
        opacity: 0.42,
        fadeIn: 0.02,
        fadeOut: 0.72,
        lift: 0.012,
      });
    }
    this.spawnFlash(at.x, at.y + 0.28 * s, at.z, 0xffe2b8, 0.55 * s, 1.7 * s, 0.24, 'glow', 1, 0.8, 0.24, 0.16);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const speed = rand(0.5, 2.4) * s;
      const radius = rand(0.15, 0.8) * s;
      this.smokeP(
        at.x + Math.cos(a) * radius,
        at.y + rand(0.1, 0.65) * s,
        at.z + Math.sin(a) * radius,
        Math.cos(a) * speed,
        rand(0.5, 2.0) * s,
        Math.sin(a) * speed,
        rand(1.4, 2.9),
        rand(0.5, 1.0) * s,
        rand(1.9, 3.5) * s,
        i % 3 === 0 ? 0x4a3c30 : dustColor,
        rand(0.14, 0.24),
      );
    }
    for (let i = 0; i < Math.round(8 * s); i++) {
      const a = Math.random() * TAU;
      const speed = rand(1.6, 4.6) * s;
      this.starP(
        at.x + Math.cos(a) * 0.15 * s,
        at.y + rand(0.08, 0.4) * s,
        at.z + Math.sin(a) * 0.15 * s,
        Math.cos(a) * speed,
        rand(1.2, 3.8) * s,
        Math.sin(a) * speed,
        rand(0.3, 0.7),
        rand(0.05, 0.12) * s,
        0,
        i % 4 === 0 ? accent : dustColor,
        rand(0.7, 1.3),
        0.9,
        1.2,
      );
    }
  }

  /** Blue and red orbiting motes collapsing toward a point. */
  convergence(at: THREE.Vector3, colorA = AZURE, colorB = ROSE): void {
    if (this.disposed) return;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + rand(-0.2, 0.2);
      const radius = rand(0.5, 1.15);
      const hex = i % 2 === 0 ? colorA : colorB;
      this.starP(
        at.x + Math.cos(a) * radius,
        at.y + rand(-0.25, 0.75),
        at.z + Math.sin(a) * radius,
        -Math.cos(a) * rand(1.6, 3.2),
        rand(0.1, 0.8),
        -Math.sin(a) * rand(1.6, 3.2),
        rand(0.35, 0.62),
        rand(0.1, 0.22),
        0,
        hex,
        rand(1.6, 2.3),
        0.1,
        0.4,
      );
    }
    this.spawnFlash(at.x, at.y, at.z, colorA, 0.35, 1.4, 0.5, 'glow', 1, 1, 0.32, 1.2);
    this.spawnFlash(at.x, at.y, at.z, colorB, 0.35, 1.4, 0.5, 'glow', 1, 1, 0.32, -1.2);
  }

  /** Rasengan's howling sphere; a large, bright bolt with a spiral halo. */
  rasengan(from: THREE.Vector3, to: THREE.Vector3, color = AZURE): void {
    if (this.disposed) return;
    this.spawnRing('rune', from, {
      color,
      from: 0.4,
      to: 1.35,
      duration: 0.6,
      opacity: 0.62,
      spin: 2.2,
      fadeIn: 0.04,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', from, {
      color: WARM_WHITE,
      from: 0.2,
      to: 1.05,
      duration: 0.42,
      opacity: 0.55,
      spin: -1.4,
      fadeIn: 0.02,
      fadeOut: 0.7,
    });
    this.spawnFlash(from.x, from.y, from.z, color, 1.4, 3.6, 0.42, 'star', 1, 1, 0.9, 1.2);
    this.spawnFlash(from.x, from.y, from.z, WARM_WHITE, 0.55, 1.6, 0.24, 'glow', 1, 1, 0.78);
    this.bolt(from, to, color, 2.1);
    this.streakBurst(from, color, 1.2, 9);
  }

  /** Hollow Purple: red and blue collapsed into a violet line. */
  hollowPurple(from: THREE.Vector3, to: THREE.Vector3): void {
    if (this.disposed) return;
    this.spawnFlash(from.x, from.y, from.z, ROSE, 0.9, 2.8, 0.5, 'glow', 1, 1, 0.5, 1.4);
    this.spawnFlash(from.x, from.y, from.z, AZURE, 0.9, 2.8, 0.5, 'glow', 1, 1, 0.5, -1.4);
    this.spawnRing('ring', from, {
      color: ROSE,
      from: 0.2,
      to: 2.0,
      duration: 0.8,
      opacity: 0.52,
      spin: 1.5,
      fadeIn: 0.04,
      fadeOut: 0.65,
    });
    this.spawnRing('ring', from, {
      color: AZURE,
      from: 0.15,
      to: 2.35,
      duration: 0.85,
      opacity: 0.48,
      spin: -1.6,
      fadeIn: 0.04,
      fadeOut: 0.65,
    });
    this.beam(from, to, VOID);
    this.streakBurst(from, ROSE, 1.35, 7);
    this.streakBurst(from, 0x9fd4ff, 1.35, 7);
    this.impact(to, 0xb98cff, 1.45);
    this.nova(to, VOID, 4.6);
  }

  /** A pair of wide crescent waves for Tidal Breathing. */
  waveSlash(at: THREE.Vector3, facing: number, color = 0xa9efff, radius = 9): void {
    if (this.disposed) return;
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    for (let i = 0; i < 3; i++) {
      const offset = radius * (0.22 + i * 0.17);
      const x = at.x + fx * offset;
      const z = at.z + fz * offset;
      this.spawnFlash(
        x,
        at.y + 0.85 + i * 0.16,
        z,
        i === 0 ? WARM_WHITE : color,
        radius * 0.36,
        radius * (0.86 - i * 0.08),
        0.32,
        'ring',
        2.2 - i * 0.2,
        0.15 + i * 0.025,
        0.52,
        0,
        0,
        i * 0.025,
        -0.18 + i * 0.12,
      );
    }
    this.streakBurst(_v.set(at.x + fx * 2.4, at.y + 1.1, at.z + fz * 2.4), color, 1.1, 9);
    for (let i = 0; i < 12; i++) {
      const a = facing + rand(-1.0, 1.0);
      const rr = rand(1.2, radius * 0.9);
      this.starP(
        at.x + Math.sin(a) * rr,
        at.y + rand(0.3, 1.9),
        at.z + Math.cos(a) * rr,
        Math.sin(a) * rand(1.2, 3.4),
        rand(0.4, 2.0),
        Math.cos(a) * rand(1.2, 3.4),
        rand(0.3, 0.65),
        rand(0.1, 0.24),
        0,
        i % 4 === 0 ? WARM_WHITE : color,
        rand(1.4, 2.1),
        0.5,
        0.8,
      );
    }
  }

  /** Compact sword arc for the Sunblade's basic cleave. */
  meleeSlash(at: THREE.Vector3, facing: number, color = 0xffcf83, reach = 4.2): void {
    if (this.disposed) return;
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    for (let i = 0; i < 2; i++) {
      this.spawnFlash(
        at.x + fx * (0.9 + i * 0.75),
        at.y + 0.72 + i * 0.18,
        at.z + fz * (0.9 + i * 0.75),
        i === 0 ? WARM_WHITE : color,
        reach * 0.42,
        reach * (0.86 - i * 0.08),
        0.24,
        'ring',
        1.9,
        0.14,
        0.48,
        0,
        0,
        i * 0.02,
        -0.22 + i * 0.2,
      );
    }
    this.spawnFlash(at.x + fx * 1.4, at.y + 0.9, at.z + fz * 1.4, color, 0.35, 1.3, 0.2, 'star', 1, 1, 0.55, 0.8);
    for (let i = 0; i < 7; i++) {
      const a = facing + rand(-0.72, 0.72);
      const speed = rand(2.2, 5.2);
      this.sparkP(
        at.x + Math.sin(a) * reach * 0.35,
        at.y + rand(0.35, 1.25),
        at.z + Math.cos(a) * reach * 0.35,
        Math.sin(a) * speed,
        rand(0.4, 1.8),
        Math.cos(a) * speed,
        rand(0.18, 0.38),
        rand(0.05, 0.11),
        0,
        i % 3 === 0 ? WARM_WHITE : color,
        rand(1.4, 2.0),
        1.2,
        1.4,
      );
    }
  }

  /** A ground rune that marks where a spell is about to land. */
  targetRune(at: THREE.Vector3, color = SOLAR, radius = 2.2, duration = 0.65): void {
    if (this.disposed) return;
    const r = clamp(radius, 0.8, 6);
    this.spawnRing('rune', at, {
      color,
      from: r * 0.34,
      to: r,
      duration,
      opacity: 0.72,
      spin: 0.7,
      fadeIn: 0.1,
      fadeOut: 0.55,
    });
    this.spawnRing('ring', at, {
      color: WARM_WHITE,
      from: r * 0.08,
      to: r * 1.06,
      duration: duration * 0.65,
      opacity: 0.5,
      spin: 0,
      fadeIn: 0.05,
      fadeOut: 0.7,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rand(-0.2, 0.2);
      this.runeP(
        at.x + Math.cos(a) * r * 0.55,
        at.y + 0.15,
        at.z + Math.sin(a) * r * 0.55,
        Math.cos(a) * rand(0.5, 1.4),
        rand(1.2, 2.6),
        Math.sin(a) * rand(0.5, 1.4),
        rand(0.35, 0.6),
        rand(0.12, 0.2),
        i % 3 === 0 ? WARM_WHITE : color,
        1.35,
        rand(-2, 2),
      );
    }
  }

  /** A player-centred release flourish, used by the beam and dash spells. */
  aetherstep(from: THREE.Vector3, to: THREE.Vector3, color = AETHER): void {
    if (this.disposed) return;
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const f = i / (steps - 1);
      const x = THREE.MathUtils.lerp(from.x, to.x, f);
      const y = THREE.MathUtils.lerp(from.y, to.y, f);
      const z = THREE.MathUtils.lerp(from.z, to.z, f);
      this.spawnRing('ring', _v.set(x, y + 0.08, z), {
        color,
        from: 0.2,
        to: 0.9 + i * 0.06,
        duration: 0.34 + i * 0.03,
        opacity: 0.34,
        spin: 2,
        delay: i * 0.03,
        fadeIn: 0.02,
        fadeOut: 0.7,
      });
      for (let j = 0; j < 3; j++) {
        this.starP(
          x + rand(-0.5, 0.5),
          y + rand(0.2, 1.7),
          z + rand(-0.5, 0.5),
          rand(-0.7, 0.7),
          rand(0.2, 1.6),
          rand(-0.7, 0.7),
          rand(0.24, 0.5),
          rand(0.07, 0.15),
          0,
          j === 0 ? WARM_WHITE : color,
          1.7,
          0.3,
          1.1,
        );
      }
    }
    this.spawnFlash(from.x, from.y + 1.0, from.z, color, 0.4, 1.5, 0.28, 'glow', 0.8, 2.4, 0.6, 0.4);
    this.spawnFlash(to.x, to.y + 1.0, to.z, color, 0.5, 1.9, 0.32, 'glow', 0.8, 2.4, 0.7, 0.4);
    this.streakBurst(_v.set(to.x, to.y + 1.0, to.z), color, 1.1, 8);
  }

  nova(at: THREE.Vector3, color = SOLAR, radius = 4.5): void {
    if (this.disposed) return;
    const r = clamp(radius, 1.4, 9);
    const alt = this.altFor(color);
    const x = at.x;
    const y = at.y;
    const z = at.z;

    this.spawnRing('rune', at, {
      color,
      from: 0.3,
      to: r * 1.15,
      duration: 1.15,
      opacity: 0.9,
      spin: 0.55,
      fadeIn: 0.04,
      fadeOut: 0.55,
    });
    this.spawnRing('rune', at, {
      color: alt,
      from: 0.18,
      to: r * 0.95,
      duration: 0.9,
      opacity: 0.58,
      spin: -1.5,
      delay: 0.07,
      fadeIn: 0.06,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', at, {
      color: WARM_WHITE,
      from: 0.1,
      to: r * 1.45,
      duration: 0.7,
      opacity: 0.9,
      fadeIn: 0.03,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', at, {
      color,
      from: 0.2,
      to: r * 1.85,
      duration: 0.95,
      opacity: 0.4,
      delay: 0.1,
      fadeIn: 0.04,
      fadeOut: 0.7,
    });

    this.spawnFlash(x, y + 0.3, z, color, 1.2, 4.2 + r * 0.2, 0.5, 'star', 1, 1, 0.9);
    this.spawnFlash(x, y + 1.0, z, WARM_WHITE, 1.0, 3.0 + r * 0.15, 0.35, 'glow', 0.75, 2.2, 0.38);
    this.spawnFlash(x, y + 1.2, z, color, 0.9, 2.4 + r * 0.35, 0.95, 'glow', 0.6, 2.0, 0.24);
    this.spawnFlash(x, y + 0.45, z, color, 0.6 + r * 0.25, 2.0 + r * 0.95, 0.8, 'ring', 1, 1, 0.26);
    this.streakBurst(_v.set(x, y + 1.15, z), color, 1.25, 10);

    const shardBase =
      color === SOLAR ? SOLAR_BODY : color === AETHER ? AETHER_BODY : color === EMBER ? EMBER_BODY : color;
    const shardAlt = alt === AETHER ? AETHER_BODY : alt === SOLAR ? SOLAR_BODY : alt;
    const shardCount = clamp(Math.round(15 + r * 3), 18, 42);
    for (let i = 0; i < shardCount; i++) {
      const sh = this.shardField.acquire();
      if (!sh) break;
      const a = (i / shardCount) * TAU + rand(-0.12, 0.12);
      const rr = r * rand(0.5, 1.0);
      sh.x = x + Math.cos(a) * rr;
      sh.y = y + 0.05;
      sh.z = z + Math.sin(a) * rr;
      const sp = rand(1.6, 5.4) * (0.7 + r * 0.08);
      sh.vx = Math.cos(a) * sp;
      sh.vz = Math.sin(a) * sp;
      sh.vy = rand(2.2, 7.2);
      sh.life = rand(1.1, 1.9);
      sh.maxLife = sh.life;
      sh.delay = rand(0, 0.12);
      sh.size = rand(0.32, 0.62) * (0.7 + r * 0.08);
      sh.gravity = 8.5;
      sh.drag = 0.45;
      sh.sx = rand(-9, 9);
      sh.sy = rand(-9, 9);
      sh.sz = rand(-9, 9);
      const hex = i % 6 === 0 ? WARM_WHITE : i % 2 === 0 ? shardAlt : shardBase;
      this.setBrightColor(_col, hex, 0.85);
      sh.cr = _col.r;
      sh.cg = _col.g;
      sh.cb = _col.b;
    }

    const petals = Math.round(22 + r * 1.9);
    for (let i = 0; i < petals; i++) {
      const a = Math.random() * TAU;
      const rr = r * rand(0.15, 0.85);
      const p = this.petalP(
        x + Math.cos(a) * rr,
        y + rand(0.2, 1.4),
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.6, 2.4),
        rand(0.4, 1.7),
        Math.sin(a) * rand(0.6, 2.4),
        rand(1.5, 2.7),
        rand(0.18, 0.4) * (0.8 + r * 0.05),
        rand(0.08, 0.22),
        i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? alt : 0xbdf7ff,
        rand(1.2, 1.8),
        0.3,
        0.32,
      );
      if (p) {
        p.orbit = rand(-0.9, 0.9);
        p.cx = x;
        p.cz = z;
      }
    }

    for (let i = 0; i < 78; i++) {
      const a = Math.random() * TAU;
      const sp = rand(1.2, 6.5) * (0.7 + r * 0.05);
      this.sparkP(
        x + Math.cos(a) * rand(0.1, r * 0.25),
        y + rand(0.05, 0.7),
        z + Math.sin(a) * rand(0.1, r * 0.25),
        Math.cos(a) * sp,
        rand(0.6, 3.8),
        Math.sin(a) * sp,
        rand(0.5, 1.4),
        rand(0.09, 0.24),
        rand(0, 0.04),
        i % 6 === 0 ? WARM_WHITE : i % 2 === 0 ? alt : color,
        rand(1.5, 2.1),
        4.5,
        0.9,
      );
    }

    for (let i = 0; i < 32; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.2, 1.2);
      this.starP(
        x + Math.cos(a) * rr,
        y + rand(0.4, 2.2),
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.5, 2.0),
        rand(0.6, 2.8),
        Math.sin(a) * rand(0.5, 2.0),
        rand(0.6, 1.5),
        rand(0.18, 0.42),
        0,
        i % 4 === 0 ? alt : i % 3 === 0 ? color : WARM_WHITE,
        rand(1.7, 2.2),
        1.2,
        0.5,
      );
    }

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.35;
      const rr = r * 0.64;
      this.runeP(
        x + Math.cos(a) * rr,
        y + 0.55,
        z + Math.sin(a) * rr,
        Math.cos(a) * 0.2,
        0.35,
        Math.sin(a) * 0.2,
        0.95,
        0.9 + r * 0.08,
        i % 2 === 0 ? color : alt,
        1.7,
        rand(-0.8, 0.8),
      );
    }

    for (let i = 0; i < 12; i++) {
      const a = Math.random() * TAU;
      this.smokeP(
        x + Math.cos(a) * r * rand(0.3, 0.9),
        y + rand(0.2, 1.2),
        z + Math.sin(a) * r * rand(0.3, 0.9),
        Math.cos(a) * rand(0.4, 1.8),
        rand(0.3, 1.2),
        Math.sin(a) * rand(0.4, 1.8),
        rand(1.4, 2.6),
        rand(0.6, 1.2),
        rand(1.8, 3.2),
        i % 3 === 0 ? 0x2d2732 : ASH,
        rand(0.14, 0.22),
      );
    }
  }

  beam(from: THREE.Vector3, to: THREE.Vector3, color = SOLAR): void {
    if (this.disposed) return;
    const b = this.acquireBeam();
    if (!b) {
      this.spawnFlash(to.x, to.y + 0.4, to.z, color, 1.2, 3.2, 0.35, 'star', 1, 1, 0.9);
      return;
    }

    _v.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const len = _v.length();
    if (len < 0.02) return;
    _v.normalize();

    b.active = true;
    b.t = 0;
    b.dur = 1.1;
    b.fromX = from.x;
    b.fromY = from.y;
    b.fromZ = from.z;
    b.toX = to.x;
    b.toY = to.y;
    b.toZ = to.z;
    b.len = len;
    b.base = color;
    b.alt = this.altFor(color);
    b.width = 0.34 + clamp(len * 0.007, 0, 0.3);
    b.emit = 0;

    _v2.set(-_v.z, 0, _v.x);
    if (_v2.lengthSq() < 0.0001) _v2.set(1, 0, 0);
    _v2.normalize();
    b.perpX = _v2.x;
    b.perpZ = _v2.z;

    b.group.position.copy(from);
    b.group.quaternion.setFromUnitVectors(UP, _v);
    b.group.visible = true;

    for (const mesh of b.outerPlanes) {
      mesh.scale.set(b.width, len, b.width);
    }
    b.core.scale.set(b.width * 0.3, len, b.width * 0.3);
    b.coreMat.opacity = 0;

    _col.setHex(color);
    _col2.setHex(this.altFor(color));
    b.outerMat.uniforms.uMid.value.copy(_col);
    b.outerMat.uniforms.uEdge.value.copy(_col2);
    b.outerMat.uniforms.uCore.value.setRGB(1.0, 0.94, 0.82);
    b.outerMat.uniforms.uOpacity.value = 0;
    b.outerMat.uniforms.uTime.value = 0;

    this.setBrightColor(b.streakMat.color, color, 1.3);
    b.streakMat.opacity = 0;
    for (let i = 0; i < b.streakSprites.length; i++) {
      const f = 0.24 + i * 0.16;
      const sp = b.streakSprites[i];
      sp.position.set(0, len * f, 0);
      sp.scale.set(b.width * (2.2 + i * 0.5), b.width * (0.42 + i * 0.09), 1);
    }

    // A staff-cast beam usually ends at chest height rather than at the
    // ground. If the endpoints are roughly level, project the rune/scorch down
    // by a character's torso height so they read as ground marks; if the caller
    // passed an already-grounded endpoint, leave it where it is.
    const groundDrop = Math.abs(to.y - from.y) < 1.2 ? 1.15 : 0;
    _v3.set(to.x, to.y - groundDrop, to.z);
    this.spawnRing('rune', _v3, {
      color: b.alt,
      from: 0.2,
      to: 2.2,
      duration: 0.9,
      opacity: 0.6,
      spin: 1.3,
      fadeIn: 0.05,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', _v3, {
      color,
      from: 0.1,
      to: 3.1,
      duration: 0.55,
      opacity: 0.85,
      fadeIn: 0.03,
      fadeOut: 0.65,
    });
    this.spawnRing('scorch', _v3, {
      color: 0xffffff,
      from: 0.7,
      to: 1.3,
      duration: 2.2,
      opacity: 0.4,
      fadeIn: 0.03,
      fadeOut: 0.75,
      lift: 0.014,
    });
    this.spawnFlash(to.x, to.y + 0.35, to.z, color, 0.8, 2.8, 0.4, 'star', 1, 1, 0.9);
    this.spawnFlash(to.x, to.y + 0.3, to.z, WARM_WHITE, 0.5, 1.8, 0.2, 'glow', 1, 1, 0.8, 0, 0, 0.06);
    this.spawnFlash(from.x, from.y, from.z, color, 0.5, 1.4, 0.22, 'glow', 1, 1, 0.5);
    this.streakBurst(_v.set(from.x, from.y, from.z), color, 1.1, 6);
    this.streakBurst(_v.set(to.x, to.y, to.z), color, 1.25, 8);
  }

  meteor(at: THREE.Vector3, radius: number, color = EMBER): void {
    if (this.disposed) return;
    const m = this.acquireMeteor();
    const r = clamp(radius, 1.2, 10);
    if (!m) {
      this.spawnFlash(at.x, at.y + 1.0, at.z, color, 2.0, 6.0, 0.5, 'star', 1, 1, 0.9);
      this.impact(at, color, 1.8);
      return;
    }

    m.active = true;
    m.t = 0;
    m.fallDur = 0.85;
    m.impacted = false;
    m.impactAt = 0;
    m.base = color;
    m.alt = this.altFor(color);
    m.radius = r;
    m.targetX = at.x;
    m.targetY = at.y;
    m.targetZ = at.z;
    const lean = r * 1.6 + 2.5;
    m.startX = at.x + rand(-lean, lean);
    m.startY = at.y + 11 + r * 1.2;
    m.startZ = at.z + rand(-lean, lean);
    m.arcX = rand(-1, 1) * r * 0.6;
    m.arcZ = rand(-1, 1) * r * 0.6;
    m.emit = 0;
    m.smoke = 0;
    m.coreScale = 0.7 + r * 0.085;
    m.group.position.set(m.startX, m.startY, m.startZ);
    m.group.visible = true;
    m.core.visible = true;
    m.glow.visible = true;
    m.core.scale.setScalar(m.coreScale);
    m.glow.scale.setScalar(m.coreScale * 2.4);
    this.setBrightColor(m.coreMat.color, WARM_WHITE, 1.8);
    this.setBrightColor(m.glowMat.color, color, 1.4);
    m.coreMat.opacity = 1;
    m.glowMat.opacity = 0.52;
  }

  heal(at: THREE.Vector3): void {
    if (this.disposed) return;
    const x = at.x;
    const y = at.y;
    const z = at.z;
    const gold = SOLAR;
    const teal = AETHER;

    this.spawnRing('rune', at, {
      color: gold,
      from: 0.25,
      to: 2.4,
      duration: 2.3,
      opacity: 0.72,
      spin: 0.35,
      fadeIn: 0.12,
      fadeOut: 0.6,
    });
    this.spawnRing('rune', at, {
      color: teal,
      from: 0.15,
      to: 1.7,
      duration: 1.9,
      opacity: 0.45,
      spin: -0.6,
      delay: 0.12,
      fadeIn: 0.1,
      fadeOut: 0.65,
    });
    this.spawnRing('ring', at, {
      color: teal,
      from: 0.2,
      to: 2.8,
      duration: 1.6,
      opacity: 0.55,
      spin: -0.55,
      delay: 0.1,
      fadeIn: 0.1,
      fadeOut: 0.65,
    });
    this.spawnFlash(x, y + 0.15, z, teal, 0.8, 2.4, 0.8, 'glow', 1, 1, 0.45);
    this.spawnFlash(x, y + 1.7, z, gold, 1.1, 3.4, 2.1, 'glow', 0.55, 2.8, 0.38, 0, 0.5);
    this.runeP(x, y + 0.65, z, 0, 0.3, 0, 1.1, 1.3, teal, 1.7, 0.5);

    for (let i = 0; i < 72; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.35, 1.7);
      const delay = rand(0, 1.1);
      const hex = i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? gold : teal;
      const p = this.sparkP(
        x + Math.cos(a) * rr,
        y + 0.08,
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.2, 1.0),
        rand(1.5, 3.0),
        Math.sin(a) * rand(0.2, 1.0),
        rand(1.6, 2.8),
        rand(0.16, 0.34),
        rand(0.02, 0.08),
        hex,
        rand(1.5, 2.1),
        0.05,
        0.4,
      );
      if (p) {
        p.delay = delay;
        p.orbit = (i % 2 === 0 ? 1 : -1) * rand(1.6, 3.6);
        p.cx = x;
        p.cz = z;
        p.pulse = rand(0.1, 0.28);
        p.pulseFreq = rand(9, 18);
      }
    }

    for (let i = 0; i < 22; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.15, 1.3);
      const p = this.starP(
        x + Math.cos(a) * rr,
        y + 0.1,
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.1, 0.7),
        rand(1.4, 3.2),
        Math.sin(a) * rand(0.1, 0.7),
        rand(1.3, 2.4),
        rand(0.22, 0.45),
        0,
        i % 3 === 0 ? teal : WARM_WHITE,
        rand(1.7, 2.3),
        0,
        0.3,
      );
      if (p) {
        p.delay = rand(0.05, 0.95);
        p.orbit = rand(-2.0, 2.0);
        p.cx = x;
        p.cz = z;
      }
    }

    for (let i = 0; i < 16; i++) {
      const a = Math.random() * TAU;
      const p = this.petalP(
        x + Math.cos(a) * rand(0.3, 1.5),
        y + rand(0.1, 0.8),
        z + Math.sin(a) * rand(0.3, 1.5),
        Math.cos(a) * rand(0.1, 0.6),
        rand(0.6, 1.5),
        Math.sin(a) * rand(0.1, 0.6),
        rand(1.8, 3.0),
        rand(0.25, 0.5),
        rand(0.08, 0.2),
        i % 2 === 0 ? teal : gold,
        rand(1.1, 1.6),
        0.12,
        0.35,
      );
      if (p) {
        p.delay = rand(0, 0.8);
        p.orbit = rand(-0.9, 0.9);
        p.cx = x;
        p.cz = z;
      }
    }

    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.4, 1.4);
      const p = this.sparkP(
        x + Math.cos(a) * rr,
        y + rand(0.3, 1.2),
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.1, 0.5),
        rand(0.8, 1.8),
        Math.sin(a) * rand(0.1, 0.5),
        rand(1.4, 2.4),
        rand(0.25, 0.5),
        rand(0.05, 0.15),
        i % 2 === 0 ? teal : gold,
        rand(0.9, 1.3),
        0,
        0.2,
      );
      if (p) {
        p.delay = rand(0.1, 0.8);
        p.orbit = rand(-1.2, 1.2);
        p.cx = x;
        p.cz = z;
      }
    }

    for (let i = 0; i < 9; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.4, 1.0);
      const p = this.starP(
        x + Math.cos(a) * rr,
        y + rand(1.0, 2.8),
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.1, 0.5),
        rand(0.9, 2.0),
        Math.sin(a) * rand(0.1, 0.5),
        rand(1.5, 2.5),
        rand(0.28, 0.5),
        0,
        i % 2 === 0 ? teal : WARM_WHITE,
        rand(1.4, 1.9),
        0,
        0.25,
      );
      if (p) {
        p.delay = rand(0.2, 0.9);
        p.orbit = rand(-1.6, 1.6);
        p.cx = x;
        p.cz = z;
      }
    }
  }

  enemyDeath(at: THREE.Vector3, color = AETHER): void {
    if (this.disposed) return;
    const alt = this.altFor(color);
    const x = at.x;
    const y = at.y;
    const z = at.z;

    this.spawnRing('rune', at, {
      color,
      from: 0.22,
      to: 3.2,
      duration: 1.4,
      opacity: 0.72,
      spin: 0.75,
      fadeIn: 0.05,
      fadeOut: 0.6,
    });
    this.spawnRing('rune', at, {
      color: alt,
      from: 0.12,
      to: 2.4,
      duration: 1.1,
      opacity: 0.45,
      spin: -1.1,
      delay: 0.08,
      fadeIn: 0.04,
      fadeOut: 0.65,
    });
    this.spawnRing('ring', at, {
      color: alt,
      from: 0.1,
      to: 2.8,
      duration: 0.9,
      opacity: 0.55,
      fadeIn: 0.03,
      fadeOut: 0.6,
    });
    this.spawnFlash(x, y + 0.8, z, color, 0.8, 3.0, 0.6, 'star', 1, 1, 0.75);
    this.spawnFlash(x, y + 1.2, z, color, 0.5, 2.2, 1.3, 'glow', 0.55, 2.2, 0.25, 0, 0.5);

    const deathBase = color === AETHER ? AETHER_BODY : color;
    const deathAlt = alt === SOLAR ? SOLAR_BODY : alt;
    for (let i = 0; i < 26; i++) {
      const sh = this.shardField.acquire();
      if (!sh) break;
      const a = Math.random() * TAU;
      const rr = rand(0, 0.6);
      sh.x = x + Math.cos(a) * rr;
      sh.y = y + rand(0.25, 1.8);
      sh.z = z + Math.sin(a) * rr;
      sh.vx = Math.cos(a) * rand(0.5, 3.2);
      sh.vz = Math.sin(a) * rand(0.5, 3.2);
      sh.vy = rand(0.7, 3.6);
      sh.life = rand(1.0, 2.0);
      sh.maxLife = sh.life;
      sh.delay = rand(0, 0.25);
      sh.size = rand(0.3, 0.72);
      sh.gravity = 3.2;
      sh.drag = 0.7;
      sh.sx = rand(-7, 7);
      sh.sy = rand(-7, 7);
      sh.sz = rand(-7, 7);
      this.setBrightColor(_col, i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? deathBase : deathAlt, 0.8);
      sh.cr = _col.r;
      sh.cg = _col.g;
      sh.cb = _col.b;
    }

    for (let i = 0; i < 34; i++) {
      const a = Math.random() * TAU;
      const p = this.petalP(
        x + Math.cos(a) * rand(0, 0.7),
        y + rand(0.5, 1.9),
        z + Math.sin(a) * rand(0, 0.7),
        Math.cos(a) * rand(0.3, 1.9),
        rand(0.4, 1.9),
        Math.sin(a) * rand(0.3, 1.9),
        rand(1.6, 3.0),
        rand(0.3, 0.65),
        rand(0.08, 0.28),
        i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? color : alt,
        rand(1.2, 1.7),
        0.3,
        0.4,
      );
      if (p) {
        p.orbit = rand(-1.1, 1.1);
        p.cx = x;
        p.cz = z;
        p.delay = rand(0, 0.25);
      }
    }

    for (let i = 0; i < 48; i++) {
      const a = Math.random() * TAU;
      const p = this.sparkP(
        x + Math.cos(a) * rand(0, 0.9),
        y + rand(0.4, 1.9),
        z + Math.sin(a) * rand(0, 0.9),
        Math.cos(a) * rand(0.1, 0.9),
        rand(0.3, 1.6),
        Math.sin(a) * rand(0.1, 0.9),
        rand(1.0, 2.2),
        rand(0.1, 0.28),
        0,
        i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? color : alt,
        rand(1.4, 2.1),
        -0.1,
        0.35,
      );
      if (p) {
        p.orbit = rand(-0.8, 0.8);
        p.cx = x;
        p.cz = z;
        p.delay = rand(0, 0.5);
      }
    }

    for (let i = 0; i < 16; i++) {
      const a = Math.random() * TAU;
      this.smokeP(
        x + Math.cos(a) * rand(0.1, 0.9),
        y + rand(0.5, 1.7),
        z + Math.sin(a) * rand(0.1, 0.9),
        Math.cos(a) * rand(0.15, 0.9),
        rand(0.5, 1.7),
        Math.sin(a) * rand(0.15, 0.9),
        rand(1.4, 2.6),
        rand(0.4, 0.75),
        rand(1.5, 2.7),
        i % 3 === 0 ? 0x2c2632 : ASH,
        rand(0.14, 0.24),
      );
    }

    this.runeP(x, y + 1.0, z, 0, 0.4, 0, 0.8, 1.1, color, 1.8, rand(-0.7, 0.7));
  }

  levelUp(at: THREE.Vector3): void {
    this.spawnPillar('levelUp', at);
  }

  /**
   * Fire every effect once at a hidden point (#4) so the boot warm-up
   * compiles each lazily-created material before play. Callers compile the
   * scene right after, then let the effects expire out of sight.
   */
  rehearse(at: THREE.Vector3): void {
    const a = at.clone();
    const b = at.clone().add(new THREE.Vector3(0, 0, 6));
    const view = new THREE.Vector3(0, 0, 1);
    this.bolt(a, b);
    this.impact(a);
    this.sigil(a, view);
    this.streakBurst(a);
    this.stepTrail(a);
    this.jumpDust(a);
    this.flightBurst(a);
    this.flightLand(a);
    this.convergence(a);
    this.rasengan(a, b);
    this.hollowPurple(a, b);
    this.waveSlash(a, 0);
    this.meleeSlash(a, 0);
    this.targetRune(a);
    this.aetherstep(a, b);
    this.nova(a);
    this.beam(a, b);
    this.meteor(a, 3);
    this.heal(a);
    this.enemyDeath(a);
    this.levelUp(a);
    this.rasenganOrb(a, b, 1, true);
    this.hollowPurpleOrb(a, b, 1);
    this.lightning(a, b);
    this.chainLightning([a, b, a.clone().add(new THREE.Vector3(4, 0, 0))]);
    this.cleaveSlash([a, b]);
    this.setWard(true, a);
    this.wardImpact(a, 3);
    this.setTidalAura(true, a);
    for (let i = 0; i < 11; i++) this.tidalForm(i, a, 0, 4);
  }

  /** Stop the persistent rehearsal effects (ward, tidal aura). */
  endRehearsal(): void {
    this.setWard(false, null);
    this.setTidalAura(false);
  }

  waystone(at: THREE.Vector3): void {
    this.spawnPillar('waystone', at);
  }

  crownAwaken(at: THREE.Vector3): void {
    this.spawnStorm(at);
  }

  // --------------------------------------------------------- arcane additions

  /**
   * Persistent charge orb held at the staff / hand. The group and all of its
   * children are created once; per-frame updates only touch transforms,
   * colours and opacity. Passing `null` hides the whole group.
   */
  setChargeOrb(
    kind: 'rasengan' | 'zoltraak' | 'thunder',
    position: THREE.Vector3 | null,
    radius: number,
    ratio: number,
  ): void {
    if (this.disposed) return;
    const c = this.charge;

    if (!position) {
      this.chargeActive = false;
      c.group.visible = false;
      return;
    }

    const kin = kind === 'rasengan' ? clamp(radius, 0.35, 3.2) : kind === 'thunder' ? clamp(radius, 0.25, 2.2) : clamp(radius, 0.15, 1.1);
    const amount = clamp(ratio, 0, 1);
    const changed = !this.chargeActive || this.chargeKind !== kind;

    this.chargeActive = true;
    this.chargeKind = kind;
    this.chargeRadius = kin;
    this.chargeRatio = amount;
    if (changed) this.chargeMote = 0;

    c.group.position.copy(position);
    c.group.visible = true;
    if (changed) this.applyChargeLook(c, kind);
  }

  /** A thin, piercing arcane ray rather than the wide Solar Lance beam. */
  arcaneLaser(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: number,
    width = 0.32,
    curve = 0,
    charged = false,
  ): void {
    if (this.disposed) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.05) {
      this.spawnFlash(to.x, to.y, to.z, color, 0.4, 1.3, 0.2, 'star', 1, 1, 0.8);
      return;
    }
    if (this.lasers.length >= MAX_LASERS) {
      this.spawnFlash(to.x, to.y, to.z, color, 0.6, 1.8, 0.22, 'star', 1, 1, 0.85);
      this.spawnFlash(from.x, from.y, from.z, color, 0.35, 1.2, 0.18, 'glow', 1, 1, 0.65);
      return;
    }

    const w = clamp(width, 0.05, 1.4) * (charged ? 0.68 : 1);
    const haloR = w * 0.5;
    const coreR = w * 0.11;
    const segments = Math.max(10, Math.min(40, Math.ceil(len / 1.2)));

    let path: THREE.Curve<THREE.Vector3>;
    if (Math.abs(curve) > 0.001) {
      _v2.set(-dz, 0, dx);
      if (_v2.lengthSq() < 0.0001) _v2.set(1, 0, 0);
      else _v2.normalize();
      const mid = new THREE.Vector3(
        (from.x + to.x) * 0.5 + _v2.x * curve * 2,
        (from.y + to.y) * 0.5,
        (from.z + to.z) * 0.5 + _v2.z * curve * 2,
      );
      path = new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone());
    } else {
      path = new THREE.LineCurve3(from.clone(), to.clone());
    }

    const haloGeo = new THREE.TubeGeometry(path, segments, haloR, 5, false);
    const coreGeo = new THREE.TubeGeometry(path, segments, coreR, 5, false);

    const haloMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.setBrightColor(haloMat.color, color, charged ? 1.6 : 1.35);

    const coreMat = new THREE.MeshBasicMaterial({
      color: WARM_WHITE,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
    this.setBrightColor(coreMat.color, WARM_WHITE, charged ? 2.4 : 2.0);

    const group = new THREE.Group();
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.renderOrder = 20;
    halo.frustumCulled = false;
    group.add(halo);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.renderOrder = 21;
    core.frustumCulled = false;
    group.add(core);
    this.root.add(group);

    this.lasers.push({
      active: true,
      t: 0,
      dur: charged ? 0.34 : 0.24,
      group,
      core,
      halo,
      coreMat,
      haloMat,
      coreGeo,
      haloGeo,
      charged,
    });

    _v.set(dx / len, dy / len, dz / len);
    this.spawnFlash(from.x, from.y, from.z, color, charged ? 1.2 : 0.7, charged ? 3.2 : 1.8, 0.24, 'star', 1, 1, 0.9);
    this.spawnFlash(from.x, from.y, from.z, WARM_WHITE, 0.28, 0.95, 0.16, 'glow', 1, 1, 0.8);
    this.spawnRing('ring', from, {
      color,
      from: 0.08,
      to: charged ? 1.05 : 0.7,
      duration: 0.3,
      opacity: 0.75,
      spin: 1.8,
      fadeIn: 0.02,
      fadeOut: 0.72,
      normal: _v,
    });
    this.spawnFlash(to.x, to.y, to.z, color, charged ? 1.4 : 0.7, charged ? 3.2 : 1.7, 0.3, 'star', 1, 1, 0.92);
    this.spawnFlash(to.x, to.y, to.z, WARM_WHITE, 0.25, 0.8, 0.2, 'glow', 1, 1, 0.8);
    this.spawnRing('ring', to, {
      color,
      from: 0.1,
      to: charged ? 1.6 : 0.9,
      duration: charged ? 0.5 : 0.36,
      opacity: charged ? 0.9 : 0.78,
      spin: 2.4,
      fadeIn: 0.02,
      fadeOut: 0.7,
      normal: _v,
    });
    this.streakBurst(from, color, charged ? 1.2 : 0.85, charged ? 8 : 5);

    // A few stretched glints inside the ray read as speed streaks without
    // needing another persistent geometry.
    const glints = charged ? 4 : 3;
    for (let i = 0; i < glints; i++) {
      const f = 0.2 + (i / glints) * 0.62;
      this.spawnFlash(
        from.x + dx * f,
        from.y + dy * f,
        from.z + dz * f,
        i === 0 ? WARM_WHITE : color,
        w * 3.2,
        w * 0.45,
        0.16,
        'glow',
        0.3,
        2.5,
        0.5,
        0,
        0,
        i * 0.03,
        rand(-0.6, 0.6),
      );
    }
  }

  /** A visibly travelling rasengan sphere, not a bolt-swap. */
  rasenganOrb(from: THREE.Vector3, to: THREE.Vector3, radius: number, charged: boolean): void {
    this.spawnOrb('rasengan', from, to, radius, charged);
  }

  /** A large, straight-line void sphere with rose / azure rim arcs. */
  hollowPurpleOrb(from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
    this.spawnOrb('void', from, to, radius, false);
  }

  /** Jagged white-blue lightning with forked branches. */
  lightning(from: THREE.Vector3, to: THREE.Vector3, color = 0xbfe9ff, intensity = 1): void {
    this.spawnLightning(from, to, color, intensity, 0);
  }

  /** Chained lightning between consecutive points, staggered by ~55 ms. */
  chainLightning(points: THREE.Vector3[], color = 0xbfe9ff, intensity = 1): void {
    if (this.disposed || points.length < 2) return;
    const count = Math.min(points.length, 16);
    this.spawnFlash(points[0].x, points[0].y, points[0].z, color, 0.32, 1.1, 0.2, 'glow', 1, 1, 0.7);
    for (let i = 1; i < count; i++) {
      const delay = (i - 1) * 0.055;
      this.spawnLightning(points[i - 1], points[i], color, intensity, delay);
      this.spawnFlash(
        points[i].x,
        points[i].y,
        points[i].z,
        color,
        0.26,
        0.9,
        0.22,
        'glow',
        1,
        1,
        0.7,
        0,
        0,
        delay,
      );
    }
  }

  /** A razor-thin world-space cut ribbon that follows the supplied polyline. */
  cleaveSlash(points: THREE.Vector3[], color = 0xffd9ef, width = 0.5): void {
    if (this.disposed || points.length < 2) return;
    if (this.cleaves.length >= MAX_CLEAVES) {
      const last = points[points.length - 1];
      this.spawnFlash(last.x, last.y, last.z, color, 0.7, 2.0, 0.3, 'star', 1, 1, 0.85);
      return;
    }

    const geo = this.buildCleaveGeometry(points, clamp(width, 0.12, 1.4), color);
    if (!geo) return;

    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });

    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 22;
    mesh.frustumCulled = false;
    group.add(mesh);
    const ghost = new THREE.Mesh(geo, ghostMat);
    ghost.renderOrder = 21;
    ghost.frustumCulled = false;
    group.add(ghost);
    this.root.add(group);

    this.cleaves.push({
      active: true,
      t: 0,
      dur: 0.45,
      group,
      geo,
      mesh,
      ghost,
      mat,
      ghostMat,
    });

    const segs = points.length - 1;
    const sparkCount = Math.min(22, 8 + segs * 3);
    for (let i = 0; i < sparkCount; i++) {
      const s = Math.floor(Math.random() * segs);
      const a = points[s];
      const b = points[s + 1];
      const f = Math.random();
      const px = a.x + (b.x - a.x) * f;
      const py = a.y + (b.y - a.y) * f;
      const pz = a.z + (b.z - a.z) * f;
      const hex = i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? color : 0xd04dff;
      this.starP(
        px,
        py,
        pz,
        rand(-2.2, 2.2),
        rand(-0.4, 2.0),
        rand(-2.2, 2.2),
        rand(0.24, 0.55),
        rand(0.08, 0.2),
        0,
        hex,
        rand(1.8, 2.4),
        0.4,
        0.8,
      );
      if (i % 3 === 0) {
        this.sparkP(
          px,
          py,
          pz,
          rand(-1.2, 1.2),
          rand(-0.2, 1.0),
          rand(-1.2, 1.2),
          rand(0.2, 0.42),
          rand(0.05, 0.12),
          0,
          hex,
          rand(1.3, 1.8),
          1.0,
          1.4,
        );
      }
    }

    const first = points[0];
    const last = points[points.length - 1];
    this.spawnFlash(first.x, first.y, first.z, color, 0.3, 1.1, 0.18, 'glow', 1, 1, 0.6);
    this.spawnFlash(last.x, last.y, last.z, color, 0.45, 1.5, 0.24, 'star', 1, 1, 0.8);
  }

  /** Persistent flowing water aura for Tidal Breathing. */
  setTidalAura(active: boolean, position?: THREE.Vector3): void {
    if (this.disposed) return;
    this.tidalActive = active;
    if (position) this.tidal.group.position.copy(position);
    this.tidal.group.visible = active;
  }

  /**
   * Persistent hexagonal defensive ward. Passing `false` or `null` hides it.
   * The dome, rim shader, hex lattice and base rings are all constructed once.
   */
  setWard(active: boolean, position: THREE.Vector3 | null, radius = 3.05, intensity = 1): void {
    if (this.disposed) return;
    if (!active || !position) {
      this.wardActive = false;
      if (!this.wardBreaking) this.ward.group.visible = false;
      return;
    }
    if (this.wardBreaking) return;
    this.wardActive = true;
    this.ward.radius = clamp(radius, 2.2, 4.4);
    this.ward.intensity = clamp(intensity, 0.05, 1.6);
    this.wardPos.copy(position);
    this.ward.group.position.copy(position);
    this.ward.baseRing.scale.setScalar(this.ward.radius * 2.02);
    this.ward.runeRing.scale.setScalar(this.ward.radius * 2.22);
    this.ward.group.visible = true;
  }

  /** Localised hit: a tangent ripple, a dome-wide pulse and outward sparks. */
  wardImpact(position: THREE.Vector3, radius: number, heavy = false): void {
    if (this.disposed) return;
    if (!this.wardActive && !this.wardBreaking) return;
    const r = clamp(radius, 0.25, 2.6);
    this.wardPulse = Math.min(1.6, this.wardPulse + (heavy ? 1.0 : 0.45));

    const cy = this.wardPos.y + WARD_CENTER_Y;
    const wardRadius = this.ward.radius;
    let dx = position.x - this.wardPos.x;
    let dy = position.y - cy;
    let dz = position.z - this.wardPos.z;
    let len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // Gameplay usually hands us the player's feet. Project those onto the dome
    // so the ripple always reads on the shell instead of at the ground origin.
    if (len < wardRadius * 0.55) {
      const horiz = Math.sqrt(dx * dx + dz * dz);
      const a = horiz > 0.08 ? Math.atan2(dz, dx) + rand(-0.55, 0.55) : Math.random() * TAU;
      const elev = rand(0.12, 0.62);
      const ring = Math.sqrt(Math.max(0, 1 - elev * elev));
      dx = Math.cos(a) * ring;
      dy = elev;
      dz = Math.sin(a) * ring;
      len = 1;
    }
    dx /= len;
    dy /= len;
    dz /= len;
    _fxV.set(dx, dy, dz);
    const sx = this.wardPos.x + dx * wardRadius * 0.97;
    const sy = cy + dy * wardRadius * 0.97;
    const sz = this.wardPos.z + dz * wardRadius * 0.97;
    _fxPos.set(sx, sy, sz);

    this.spawnRing('ring', _fxPos, {
      color: 0xd8fbff,
      from: 0.1 * r,
      to: (0.85 + this.wardPulse * 0.35) * r,
      duration: heavy ? 0.46 : 0.34,
      opacity: heavy ? 0.78 : 0.55,
      spin: 2.1,
      fadeIn: 0.02,
      fadeOut: 0.7,
      normal: _fxV,
    });
    if (heavy) {
      this.spawnRing('rune', _fxPos, {
        color: 0xbdf7ff,
        from: 0.18 * r,
        to: 1.35 * r,
        duration: 0.55,
        opacity: 0.42,
        spin: -1.7,
        delay: 0.03,
        fadeIn: 0.03,
        fadeOut: 0.7,
        normal: _fxV,
      });
    }
    this.spawnFlash(
      sx,
      sy,
      sz,
      0xeaffff,
      0.3 * r,
      1.25 * r,
      0.2,
      'star',
      1,
      1,
      0.75,
    );

    _fxV2.set(0, 1, 0);
    if (Math.abs(_fxV.y) > 0.92) _fxV2.set(1, 0, 0);
    _fxV3.crossVectors(_fxV, _fxV2).normalize();
    _fxV2.crossVectors(_fxV3, _fxV).normalize();
    const count = heavy ? 20 : 9;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spread = Math.cos(a) * _fxV3.x + Math.sin(a) * _fxV2.x;
      const up = Math.cos(a) * _fxV3.y + Math.sin(a) * _fxV2.y;
      const sideZ = Math.cos(a) * _fxV3.z + Math.sin(a) * _fxV2.z;
      const sp = rand(1.8, 5.4) * (heavy ? 1.25 : 1);
      this.starP(
        sx + _fxV.x * 0.08,
        sy + _fxV.y * 0.08,
        sz + _fxV.z * 0.08,
        (_fxV.x * 1.15 + spread) * sp,
        (_fxV.y * 1.15 + up) * sp + rand(0.2, 1.0),
        (_fxV.z * 1.15 + sideZ) * sp,
        rand(0.28, 0.6),
        rand(0.05, 0.12) * (heavy ? 1.25 : 1),
        0,
        i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? 0xbdf7ff : AZURE,
        rand(1.5, 2.1),
        0.6,
        0.8,
      );
    }
  }

  /**
   * Cyan-white dome shatter. The persistent shell flashes brighter, expands,
   * then hides; shards and sparks reuse the existing pools.
   */
  wardBreak(position: THREE.Vector3): void {
    if (this.disposed) return;
    const radius = this.ward.radius;
    this.wardPos.copy(position);
    this.ward.group.position.copy(position);
    this.wardBreaking = true;
    this.wardBreakT = 0;
    this.wardActive = true;
    this.wardPulse = 1.5;
    this.ward.group.visible = true;

    const cy = position.y + WARD_CENTER_Y;
    this.spawnRing('ring', position, {
      color: 0xd8fbff,
      from: radius * 0.4,
      to: radius * 1.8,
      duration: 0.62,
      opacity: 0.55,
      spin: -1.1,
      fadeIn: 0.02,
      fadeOut: 0.75,
    });
    this.spawnRing('ring', _fxV.set(position.x, cy, position.z), {
      color: 0xbfe9ff,
      from: radius * 0.25,
      to: radius * 1.5,
      duration: 0.5,
      opacity: 0.42,
      spin: 1.6,
      fadeIn: 0.02,
      fadeOut: 0.72,
    });
    this.spawnRing('rune', position, {
      color: 0x8ef3e2,
      from: radius * 0.5,
      to: radius * 1.25,
      duration: 0.7,
      opacity: 0.3,
      spin: 0.55,
      fadeIn: 0.03,
      fadeOut: 0.7,
    });
    this.spawnFlash(position.x, cy, position.z, 0xeaffff, radius * 0.8, radius * 2.4, 0.36, 'glow', 1, 1, 0.48);
    this.spawnFlash(position.x, cy, position.z, 0xd8fbff, radius * 0.45, radius * 1.7, 0.24, 'star', 1, 1, 0.75);
    this.streakBurst(_fxV.set(position.x, cy, position.z), 0xbdf7ff, 1.6, 14);

    const fragments = 24;
    for (let i = 0; i < fragments; i++) {
      const sh = this.shardField.acquire();
      if (!sh) break;
      const theta = Math.random() * TAU;
      const yy = rand(-1, 1);
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const dx = Math.cos(theta) * rr;
      const dy = yy;
      const dz = Math.sin(theta) * rr;
      sh.x = position.x + dx * radius * 0.9;
      sh.y = cy + dy * radius * 0.9;
      sh.z = position.z + dz * radius * 0.9;
      const sp = rand(1.8, 5.0);
      sh.vx = dx * sp;
      sh.vy = dy * sp + rand(0.4, 2.0);
      sh.vz = dz * sp;
      sh.life = rand(1.1, 2.0);
      sh.maxLife = sh.life;
      sh.delay = rand(0, 0.08);
      sh.size = rand(0.24, 0.52);
      sh.gravity = 8.5;
      sh.drag = 0.45;
      sh.sx = rand(-9, 9);
      sh.sy = rand(-9, 9);
      sh.sz = rand(-9, 9);
      this.setBrightColor(_col, i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? 0xbdf7ff : AZURE, 0.9);
      sh.cr = _col.r;
      sh.cg = _col.g;
      sh.cb = _col.b;
    }

    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU;
      const yy = rand(-0.85, 1);
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const sp = rand(2.5, 7.5);
      this.starP(
        position.x + Math.cos(a) * rr * radius * 0.7,
        cy + yy * radius * 0.7,
        position.z + Math.sin(a) * rr * radius * 0.7,
        Math.cos(a) * rr * sp,
        yy * sp + rand(0.3, 1.6),
        Math.sin(a) * rr * sp,
        rand(0.4, 0.95),
        rand(0.07, 0.16),
        0,
        i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? 0xbdf7ff : AZURE,
        rand(1.5, 2.1),
        1.4,
        0.9,
      );
    }
  }

  /** The eleven Water Breathing forms, composed from the existing pools. */
  tidalForm(index: number, at: THREE.Vector3, facing: number, radius: number): void {
    if (this.disposed) return;
    const form = clamp(Math.floor(index), 0, 10);
    const r = clamp(radius, 1.2, 18);
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    const water = 0x9fefff;
    const deep = 0x4cc9f0;
    const white = 0xeaffff;
    const mercy = 0x9ff5d8;

    switch (form) {
      case 0: {
        this.spawnRing('ring', _v.set(at.x + fx * r * 0.34, at.y + 1.05, at.z + fz * r * 0.34), {
          color: water,
          from: r * 0.16,
          to: r * 0.95,
          duration: 0.4,
          opacity: 0.9,
          spin: 1.3,
          aspectX: 1.35,
          aspectY: 0.32,
          fadeIn: 0.02,
          fadeOut: 0.7,
          normal: _v2.set(fx, 0, fz),
        });
        this.spawnFlash(
          at.x + fx * r * 0.5,
          at.y + 0.85,
          at.z + fz * r * 0.5,
          white,
          r * 0.42,
          r * 1.15,
          0.32,
          'ring',
          1.8,
          0.22,
          0.62,
          0,
          0,
        );
        for (let i = 0; i < 15; i++) {
          const spread = (i / 14 - 0.5) * 1.7;
          const a = facing + spread;
          const rr = r * rand(0.3, 1.0);
          this.starP(
            at.x + Math.sin(a) * rr,
            at.y + rand(0.35, 1.5),
            at.z + Math.cos(a) * rr,
            Math.sin(a) * rand(1.5, 3.8),
            rand(0.3, 1.7),
            Math.cos(a) * rand(1.5, 3.8),
            rand(0.32, 0.62),
            rand(0.12, 0.28),
            0,
            i % 4 === 0 ? WARM_WHITE : water,
            1.8,
            0.4,
            0.7,
          );
        }
        return;
      }
      case 1: {
        const cx = at.x + fx * r * 0.32;
        const cz = at.z + fz * r * 0.32;
        for (let i = 0; i < 3; i++) {
          this.spawnRing('ring', _v.set(cx, at.y + 1.1, cz), {
            color: i === 0 ? white : i === 1 ? water : deep,
            from: r * 0.12,
            to: r * (0.52 + i * 0.16),
            duration: 0.48 + i * 0.08,
            delay: i * 0.04,
            opacity: 0.72 - i * 0.14,
            spin: i === 1 ? -2.5 : 2.1,
            aspectX: 1,
            aspectY: 1,
            fadeIn: 0.02,
            fadeOut: 0.7,
            normal: _v2.set(fx, 0, fz),
          });
        }
        this.spawnFlash(cx, at.y + 1.1, cz, white, 0.35, 1.5, 0.24, 'star', 1, 1, 0.7);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU;
          const rr = r * rand(0.4, 0.72);
          const sideX = fz;
          const sideZ = -fx;
          const px = cx + sideX * Math.cos(a) * rr;
          const py = at.y + 1.1 + Math.sin(a) * rr;
          const pz = cz + sideZ * Math.cos(a) * rr;
          this.starP(
            px,
            py,
            pz,
            -sideX * Math.sin(a) * rand(2.0, 4.2),
            Math.cos(a) * rand(2.0, 4.2),
            -sideZ * Math.sin(a) * rand(2.0, 4.2),
            rand(0.3, 0.6),
            rand(0.1, 0.22),
            0,
            i % 3 === 0 ? white : water,
            1.8,
            0.2,
            0.4,
          );
        }
        return;
      }
      case 2: {
        for (let i = 0; i < 3; i++) {
          const dist = r * (0.2 + i * 0.2);
          const sway = Math.sin(i * 1.7 + 1.1) * r * 0.17;
          const px = at.x + fx * dist - fz * sway;
          const pz = at.z + fz * dist + fx * sway;
          this.spawnFlash(
            px,
            at.y + 0.9 + i * 0.12,
            pz,
            i === 0 ? white : water,
            r * 0.24,
            r * 0.7,
            0.3,
            'ring',
            1.5,
            0.2,
            0.55,
            i % 2 === 0 ? 1.4 : -1.4,
            0,
            i * 0.065,
            0.3,
          );
          this.spawnRing('ring', _v.set(px, at.y + 0.95 + i * 0.1, pz), {
            color: i === 0 ? white : deep,
            from: r * 0.05,
            to: r * 0.28,
            duration: 0.34,
            delay: i * 0.065,
            opacity: 0.5 - i * 0.1,
            spin: 2.2,
            fadeIn: 0.02,
            fadeOut: 0.65,
            normal: _v2.set(fx, 0, fz),
          });
        }
        for (let i = 0; i < 16; i++) {
          const f = i / 15;
          const dist = r * (0.15 + f * 0.62);
          const sway = Math.sin(f * 5.2 + 1.1) * r * 0.17;
          this.starP(
            at.x + fx * dist - fz * sway,
            at.y + 0.65 + Math.sin(f * 3.1) * 1.1,
            at.z + fz * dist + fx * sway,
            fx * rand(1.0, 2.8) - fz * rand(-0.6, 0.6),
            rand(0.2, 1.2),
            fz * rand(1.0, 2.8) + fx * rand(-0.6, 0.6),
            rand(0.28, 0.55),
            rand(0.08, 0.18),
            0,
            i % 4 === 0 ? white : water,
            1.7,
            0.2,
            0.4,
          );
        }
        return;
      }
      case 3: {
        for (let i = 0; i < 4; i++) {
          const dist = r * (0.12 + i * 0.17);
          this.spawnFlash(
            at.x + fx * dist,
            at.y + 0.95 + i * 0.06,
            at.z + fz * dist,
            i === 0 ? white : water,
            r * 0.16,
            r * 0.62,
            0.22,
            'ring',
            0.26,
            1.25,
            0.68,
            i % 2 === 0 ? 1.8 : -1.8,
            0,
            i * 0.035,
            0.2,
          );
          for (let j = 0; j < 5; j++) {
            const a = facing + rand(-0.55, 0.55);
            const sp = rand(2.4, 5.5);
            this.starP(
              at.x + fx * dist,
              at.y + rand(0.55, 1.6),
              at.z + fz * dist,
              Math.sin(a) * sp,
              rand(0.2, 1.4),
              Math.cos(a) * sp,
              rand(0.18, 0.4),
              rand(0.06, 0.14),
              0,
              j % 3 === 0 ? deep : water,
              1.7,
              0.3,
              0.6,
            );
          }
        }
        this.spawnRing('ring', _v.set(at.x + fx * r * 0.55, at.y + 0.4, at.z + fz * r * 0.55), {
          color: deep,
          from: r * 0.15,
          to: r * 0.65,
          duration: 0.48,
          opacity: 0.4,
          spin: 1.5,
          fadeIn: 0.03,
          fadeOut: 0.7,
        });
        return;
      }
      case 4: {
        this.spawnRing('rune', at, {
          color: mercy,
          from: r * 0.18,
          to: r * 0.8,
          duration: 1.4,
          opacity: 0.42,
          spin: 0.35,
          fadeIn: 0.12,
          fadeOut: 0.65,
        });
        this.spawnRing('ring', at, {
          color: 0xc9ffe8,
          from: r * 0.08,
          to: r * 0.55,
          duration: 1.1,
          opacity: 0.32,
          spin: -0.5,
          fadeIn: 0.1,
          fadeOut: 0.7,
        });
        this.spawnFlash(at.x, at.y + 2.1, at.z, 0xbfffe2, 0.9, 2.6, 1.8, 'glow', 0.8, 1.8, 0.28, 0, -0.15);
        for (let i = 0; i < 28; i++) {
          const a = Math.random() * TAU;
          const rr = r * Math.sqrt(Math.random()) * 0.82;
          const p = this.starP(
            at.x + Math.cos(a) * rr,
            at.y + rand(2.4, 6.2),
            at.z + Math.sin(a) * rr,
            rand(-0.25, 0.25),
            -rand(1.4, 3.2),
            rand(-0.25, 0.25),
            rand(1.1, 1.8),
            rand(0.07, 0.16),
            rand(0.05, 0.14),
            i % 5 === 0 ? white : i % 2 === 0 ? 0xd8fff0 : mercy,
            1.55,
            3.6,
            0.12,
          );
          if (p) p.delay = rand(0, 0.5);
        }
        return;
      }
      case 5: {
        for (let i = 0; i < 3; i++) {
          this.spawnRing('ring', at, {
            color: i === 0 ? white : i === 1 ? water : deep,
            from: r * (0.12 + i * 0.08),
            to: r * (1.05 - i * 0.12),
            duration: 0.9 + i * 0.2,
            delay: i * 0.07,
            opacity: 0.52 - i * 0.1,
            spin: i % 2 === 0 ? 0.9 : -1.4,
            fadeIn: 0.04,
            fadeOut: 0.65,
          });
        }
        this.spawnFlash(at.x, at.y + 0.5, at.z, water, r * 0.16, r * 0.45, 0.5, 'glow', 1, 1, 0.42);
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * TAU + rand(-0.15, 0.15);
          const rr = r * rand(0.55, 1.0);
          const p = this.starP(
            at.x + Math.cos(a) * rr,
            at.y + rand(0.15, 0.8),
            at.z + Math.sin(a) * rr,
            -Math.cos(a) * rand(0.9, 2.0),
            rand(0.1, 0.5),
            -Math.sin(a) * rand(0.9, 2.0),
            rand(0.65, 1.15),
            rand(0.09, 0.2),
            0,
            i % 4 === 0 ? white : water,
            1.7,
            0.1,
            0.2,
          );
          if (p) {
            p.orbit = (i % 2 === 0 ? 1 : -1) * rand(1.5, 2.8);
            p.cx = at.x;
            p.cz = at.z;
          }
        }
        return;
      }
      case 6: {
        for (let i = 0; i < 6; i++) {
          this.spawnFlash(
            at.x + fx * r * (0.08 + i * 0.11),
            at.y + 0.95,
            at.z + fz * r * (0.08 + i * 0.11),
            i === 0 ? white : water,
            r * (0.035 + i * 0.008),
            r * (0.08 + i * 0.014),
            0.18,
            'glow',
            0.22,
            0.5,
            0.58,
            0,
            0,
            i * 0.012,
          );
        }
        const tipX = at.x + fx * r * 0.78;
        const tipZ = at.z + fz * r * 0.78;
        this.spawnRing('ring', _v.set(tipX, at.y + 0.95, tipZ), {
          color: white,
          from: r * 0.035,
          to: r * 0.22,
          duration: 0.32,
          opacity: 0.8,
          spin: 3.4,
          fadeIn: 0.02,
          fadeOut: 0.7,
          normal: _v2.set(fx, 0, fz),
        });
        this.spawnRing('ring', _v.set(tipX, at.y + 0.95, tipZ), {
          color: water,
          from: r * 0.06,
          to: r * 0.34,
          duration: 0.42,
          delay: 0.05,
          opacity: 0.55,
          spin: -2.1,
          fadeIn: 0.03,
          fadeOut: 0.7,
          normal: _v2.set(fx, 0, fz),
        });
        this.spawnFlash(tipX, at.y + 0.95, tipZ, white, 0.22, 0.9, 0.22, 'star', 1, 1, 0.85);
        for (let i = 0; i < 14; i++) {
          const a = facing + rand(-0.08, 0.08);
          const sp = rand(5, 10);
          this.starP(
            at.x + fx * 0.3,
            at.y + rand(0.7, 1.2),
            at.z + fz * 0.3,
            Math.sin(a) * sp,
            rand(-0.2, 0.3),
            Math.cos(a) * sp,
            rand(0.24, 0.5),
            rand(0.05, 0.12),
            0,
            i % 4 === 0 ? white : water,
            1.9,
            0.1,
            0.25,
          );
        }
        return;
      }
      case 7: {
        this.spawnFlash(at.x, at.y + 3.2, at.z, water, r * 0.24, r * 0.68, 0.7, 'glow', 0.32, 2.9, 0.34, 0, -0.1);
        for (let i = 0; i < 3; i++) {
          this.spawnRing('ring', at, {
            color: i === 0 ? white : i === 1 ? water : deep,
            from: r * (0.1 + i * 0.06),
            to: r * (0.95 - i * 0.15),
            duration: 0.55 + i * 0.18,
            delay: i * 0.05,
            opacity: 0.62 - i * 0.12,
            spin: i % 2 === 0 ? 1.4 : -1.8,
            fadeIn: 0.03,
            fadeOut: 0.7,
          });
        }
        this.spawnFlash(at.x, at.y + 0.4, at.z, white, 0.6, 2.1, 0.3, 'star', 1, 1, 0.8);
        for (let i = 0; i < 24; i++) {
          const a = Math.random() * TAU;
          const rr = r * Math.sqrt(Math.random()) * 0.35;
          const p = this.starP(
            at.x + Math.cos(a) * rr,
            at.y + rand(3.2, 7.2),
            at.z + Math.sin(a) * rr,
            rand(-0.3, 0.3),
            -rand(1.8, 4.0),
            rand(-0.3, 0.3),
            rand(0.9, 1.5),
            rand(0.08, 0.18),
            rand(0.03, 0.1),
            i % 4 === 0 ? white : water,
            1.6,
            6.5,
            0.1,
          );
          if (p) p.delay = rand(0, 0.35);
        }
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * TAU;
          const sp = rand(2.2, 5.5);
          this.starP(
            at.x + Math.cos(a) * 0.3,
            at.y + 0.2,
            at.z + Math.sin(a) * 0.3,
            Math.cos(a) * sp,
            rand(1.0, 3.4),
            Math.sin(a) * sp,
            rand(0.3, 0.65),
            rand(0.08, 0.18),
            0,
            i % 3 === 0 ? white : water,
            1.7,
            4.5,
            0.8,
          );
        }
        return;
      }
      case 8: {
        this.spawnRing('ring', at, {
          color: water,
          from: r * 0.12,
          to: r * 0.78,
          duration: 0.5,
          opacity: 0.5,
          spin: 2.6,
          fadeIn: 0.02,
          fadeOut: 0.72,
        });
        this.spawnFlash(at.x + fx * r * 0.2, at.y + 1.0, at.z + fz * r * 0.2, white, 0.4, 1.5, 0.25, 'star', 1, 1, 0.7);
        this.streakBurst(_v.set(at.x + fx * r * 0.25, at.y + 1.1, at.z + fz * r * 0.25), water, 1.4, 12);
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * TAU;
          const sp = rand(3.0, 8.0);
          this.starP(
            at.x + Math.cos(a) * rand(0.2, r * 0.3),
            at.y + rand(0.25, 2.0),
            at.z + Math.sin(a) * rand(0.2, r * 0.3),
            Math.cos(a) * sp,
            rand(0.2, 2.6),
            Math.sin(a) * sp,
            rand(0.25, 0.6),
            rand(0.08, 0.2),
            0,
            i % 5 === 0 ? white : i % 2 === 0 ? water : deep,
            1.75,
            1.6,
            0.35,
          );
        }
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * TAU;
          this.sparkP(
            at.x,
            at.y + rand(0.4, 1.4),
            at.z,
            Math.cos(a) * rand(2.0, 5.0),
            rand(0.5, 2.0),
            Math.sin(a) * rand(2.0, 5.0),
            rand(0.18, 0.4),
            rand(0.04, 0.1),
            0,
            water,
            rand(1.2, 1.7),
            1.0,
            1.2,
          );
        }
        return;
      }
      case 9: {
        const cx = at.x + fx * r * 0.28;
        const cz = at.z + fz * r * 0.28;
        const cy = at.y + 1.2;
        this.spawnRing('ring', _v.set(cx, cy, cz), {
          color: water,
          from: r * 0.15,
          to: r * 1.05,
          duration: 1.05,
          opacity: 0.72,
          spin: 2.2,
          aspectX: 1,
          aspectY: 0.9,
          fadeIn: 0.04,
          fadeOut: 0.6,
          normal: _v2.set(fx, 0, fz),
        });
        this.spawnRing('ring', at, {
          color: deep,
          from: r * 0.25,
          to: r * 1.28,
          duration: 1.2,
          delay: 0.08,
          opacity: 0.4,
          spin: -1.6,
          fadeIn: 0.05,
          fadeOut: 0.65,
        });
        this.spawnRing('ring', _v.set(cx, cy, cz), {
          color: white,
          from: r * 0.08,
          to: r * 0.55,
          duration: 0.7,
          delay: 0.04,
          opacity: 0.55,
          spin: -2.8,
          fadeIn: 0.03,
          fadeOut: 0.65,
          normal: _v2.set(fx, 0, fz),
        });
        this.spawnFlash(cx, cy, cz, white, 0.45, 2.1, 0.7, 'star', 1, 1, 0.9);
        this.spawnFlash(cx, cy, cz, water, 0.8, 3.0, 1.1, 'glow', 1, 1, 0.35);
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * TAU;
          const rr = r * rand(0.3, 0.85);
          const p = this.starP(
            cx + Math.cos(a) * rr,
            cy + Math.sin(a * 1.4) * rr * 0.5,
            cz + Math.sin(a) * rr,
            -Math.sin(a) * rand(2.0, 4.5),
            rand(0.2, 1.4),
            Math.cos(a) * rand(2.0, 4.5),
            rand(0.5, 0.95),
            rand(0.1, 0.22),
            0,
            i % 4 === 0 ? white : i % 2 === 0 ? water : deep,
            1.8,
            0.2,
            0.3,
          );
          if (p) {
            p.orbit = rand(1.6, 3.2);
            p.cx = cx;
            p.cz = cz;
            p.delay = rand(0, 0.2);
          }
        }
        return;
      }
      case 10: {
        this.spawnRing('ring', at, {
          color: 0xd8fbff,
          from: r * 0.82,
          to: r * 0.98,
          duration: 0.85,
          opacity: 0.62,
          spin: 0,
          aspectX: 1.1,
          aspectY: 1,
          fadeIn: 0.06,
          fadeOut: 0.78,
        });
        this.spawnFlash(at.x, at.y + 0.12, at.z, 0xc9f6ff, r * 0.4, r * 1.05, 0.6, 'ring', 1.25, 0.9, 0.35);
        this.spawnRing('ring', at, {
          color: white,
          from: r * 0.08,
          to: r * 1.16,
          duration: 0.5,
          delay: 0.42,
          opacity: 0.82,
          spin: 1.2,
          fadeIn: 0.02,
          fadeOut: 0.72,
        });
        this.spawnFlash(at.x, at.y + 0.35, at.z, white, 0.3, 1.5, 0.3, 'star', 1, 1, 0.85, 0, 0, 0.42);
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * TAU + rand(-0.04, 0.04);
          const p = this.starP(
            at.x + Math.cos(a) * r * 0.1,
            at.y + 0.3,
            at.z + Math.sin(a) * r * 0.1,
            Math.cos(a) * rand(2.4, 5.5),
            rand(0.2, 1.2),
            Math.sin(a) * rand(2.4, 5.5),
            rand(0.55, 0.95),
            rand(0.08, 0.18),
            0,
            i % 5 === 0 ? white : water,
            1.65,
            2.4,
            0.35,
          );
          if (p) p.delay = 0.42;
        }
        return;
      }
      default:
        return;
    }
  }

  // ------------------------------------------------------- new effect internals

  private createChargeFx(): ChargeFx {
    const group = new THREE.Group();
    group.name = 'ChargeOrb';
    group.visible = false;
    this.root.add(group);

    const coreMat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const core = new THREE.Sprite(coreMat);
    core.renderOrder = 28;
    group.add(core);

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.renderOrder = 27;
    group.add(glow);

    const haloMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.renderOrder = 26;
    group.add(halo);

    const sphereMat = new THREE.MeshBasicMaterial({
      color: AZURE,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const sphere = new THREE.Mesh(this.orbGeo, sphereMat);
    sphere.frustumCulled = false;
    sphere.renderOrder = 23;
    group.add(sphere);

    const rings: THREE.Mesh[] = [];
    const ringMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.tex.ring,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
        fog: false,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 25 + i;
      group.add(mesh);
      rings.push(mesh);
      ringMats.push(mat);
    }

    const bands: THREE.Mesh[] = [];
    const bandMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
        fog: false,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.orbBandGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 24;
      group.add(mesh);
      bands.push(mesh);
      bandMats.push(mat);
    }

    // Four small lightning arcs: 4 arcs * 5 segments * 2 endpoints.
    const arcPos = new Float32Array(4 * 5 * 2 * 3);
    const arcAttr = new THREE.BufferAttribute(arcPos, 3).setUsage(THREE.DynamicDrawUsage);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', arcAttr);
    const arcMat = new THREE.LineBasicMaterial({
      color: 0xfff2b0,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const arcs = new THREE.LineSegments(arcGeo, arcMat);
    arcs.visible = false;
    arcs.frustumCulled = false;
    arcs.renderOrder = 29;
    group.add(arcs);

    return {
      group,
      core,
      glow,
      halo,
      sphere,
      coreMat,
      glowMat,
      haloMat,
      sphereMat,
      rings,
      ringMats,
      bands,
      bandMats,
      arcGeo,
      arcAttr,
      arcPos,
      arcMat,
      arcs,
    };
  }

  private applyChargeLook(c: ChargeFx, kind: 'rasengan' | 'zoltraak' | 'thunder'): void {
    if (kind === 'rasengan') {
      this.setBrightColor(c.coreMat.color, 0xd8fbff, 1.5);
      this.setBrightColor(c.glowMat.color, AZURE, 0.95);
      this.setBrightColor(c.haloMat.color, 0x4db7e8, 0.8);
      this.setBrightColor(c.sphereMat.color, 0x3cc8ff, 0.85);
      for (let i = 0; i < c.ringMats.length; i++) {
        this.setBrightColor(c.ringMats[i].color, i === 0 ? 0x9ff4ff : WARM_WHITE, 0.95);
        c.rings[i].visible = true;
      }
      for (let i = 0; i < c.bandMats.length; i++) {
        this.setBrightColor(c.bandMats[i].color, i === 0 ? AZURE : 0xbdf7ff, 1.0);
        c.bands[i].visible = true;
      }
      c.arcs.visible = false;
    } else if (kind === 'zoltraak') {
      this.setBrightColor(c.coreMat.color, 0xf2e8ff, 2.3);
      this.setBrightColor(c.glowMat.color, 0xc9b6ff, 1.4);
      this.setBrightColor(c.haloMat.color, 0xa98bff, 1.0);
      this.setBrightColor(c.sphereMat.color, 0xd8c8ff, 0.9);
      this.setBrightColor(c.ringMats[0].color, 0xd8c8ff, 1.0);
      c.rings[0].visible = true;
      c.rings[1].visible = false;
      c.bands[0].visible = false;
      c.bands[1].visible = false;
      c.arcs.visible = false;
    } else {
      this.setBrightColor(c.coreMat.color, WARM_WHITE, 2.3);
      this.setBrightColor(c.glowMat.color, 0xffd87a, 1.5);
      this.setBrightColor(c.haloMat.color, 0xffe6a3, 1.0);
      this.setBrightColor(c.sphereMat.color, 0xffe08a, 1.1);
      this.setBrightColor(c.ringMats[0].color, 0xffedb0, 1.15);
      this.setBrightColor(c.ringMats[1].color, 0xfff6d8, 1.0);
      c.rings[0].visible = true;
      c.rings[1].visible = true;
      this.setBrightColor(c.bandMats[0].color, 0xffe08a, 1.1);
      c.bands[0].visible = true;
      c.bands[1].visible = false;
      this.setBrightColor(c.arcMat.color, 0xfff2b0, 1.2);
      c.arcs.visible = true;
    }
  }

  private updateChargeOrb(dt: number, elapsed: number): void {
    const c = this.charge;
    if (!this.chargeActive) {
      if (c.group.visible) c.group.visible = false;
      return;
    }
    c.group.visible = true;
    const r = this.chargeRadius;
    const ratio = this.chargeRatio;
    const t = elapsed;
    const pulse = 1 + 0.07 * Math.sin(t * 7.4) + 0.025 * Math.sin(t * 19.1);
    const kind = this.chargeKind;

    if (kind === 'rasengan') {
      c.core.scale.setScalar(r * 0.82 * pulse);
      c.glow.scale.setScalar(r * (1.85 + ratio * 0.5) * pulse);
      c.halo.scale.setScalar(r * (2.9 + ratio * 0.7));
      c.sphere.scale.setScalar(r * 0.82);
      c.sphereMat.opacity = 0.36 + ratio * 0.12;
      c.coreMat.opacity = 0.82;
      c.glowMat.opacity = 0.34 + ratio * 0.12;
      c.haloMat.opacity = 0.1 + ratio * 0.1;
      for (let i = 0; i < c.rings.length; i++) {
        const ring = c.rings[i];
        ring.rotation.set(
          Math.PI / 2 + Math.sin(t * (0.8 + i * 0.16) + i) * 0.7,
          i * 1.5 + t * (0.5 + i * 0.22),
          Math.cos(t * (0.7 + i * 0.1) + i) * 0.5,
        );
        ring.scale.setScalar(r * (1.25 + i * 0.38) * (1 + ratio * 0.2));
        c.ringMats[i].opacity = (0.26 - i * 0.08) * (0.75 + ratio * 0.3);
      }
      for (let i = 0; i < c.bands.length; i++) {
        const band = c.bands[i];
        band.rotation.set(
          t * (1.1 + i * 0.42) + i * 1.2,
          t * (0.9 - i * 0.17) + i,
          t * (1.4 + i * 0.22),
        );
        band.scale.setScalar(r * (1.35 + i * 0.3));
        c.bandMats[i].opacity = (0.45 - i * 0.13) * (0.7 + ratio * 0.4);
      }
    } else if (kind === 'zoltraak') {
      c.core.scale.setScalar(r * 0.8 * pulse);
      c.glow.scale.setScalar(r * 1.8);
      c.halo.scale.set(r * 0.42, r * 8.2, 1);
      c.sphere.scale.setScalar(r * 0.42);
      c.sphereMat.opacity = 0.4;
      c.coreMat.opacity = 1;
      c.glowMat.opacity = 0.5;
      c.haloMat.opacity = 0.35;
      const ring = c.rings[0];
      ring.rotation.set(Math.PI / 2 + Math.sin(t * 1.3) * 0.22, t * 1.4, t * 0.35);
      ring.scale.setScalar(r * 2.2);
      c.ringMats[0].opacity = 0.32;
      c.bands[0].visible = false;
      c.bands[1].visible = false;
    } else {
      c.core.scale.setScalar(r * 1.05 * pulse);
      c.glow.scale.setScalar(r * (3.4 + ratio) * (1 + 0.1 * Math.sin(t * 23)));
      c.halo.scale.setScalar(r * (5.4 + ratio * 1.5));
      c.sphere.scale.setScalar(r * 0.8);
      c.sphereMat.opacity = 0.2 + ratio * 0.12;
      c.coreMat.opacity = 1;
      c.glowMat.opacity = 0.55 + ratio * 0.2;
      c.haloMat.opacity = 0.16 + ratio * 0.16;
      for (let i = 0; i < c.rings.length; i++) {
        const ring = c.rings[i];
        ring.rotation.set(
          Math.PI / 2 + Math.sin(t * (1.1 + i) + i) * 0.9,
          t * (1.4 + i * 0.6),
          t * (0.8 + i * 0.4),
        );
        ring.scale.setScalar(r * (2.0 + i * 0.8));
        c.ringMats[i].opacity = i === 0 ? 0.42 : 0.2;
      }
      c.bands[0].rotation.set(t * 2.1, t * 1.6, t * 2.8);
      c.bands[0].scale.setScalar(r * 1.55);
      c.bandMats[0].opacity = 0.35;

      const arcPos = c.arcPos;
      let k = 0;
      for (let a = 0; a < 4; a++) {
        const base = (a / 4) * TAU + t * (1.2 + a * 0.13);
        let px = Math.cos(base) * r * 1.08;
        let py = Math.sin(base * 1.7 + t * 2) * r * 0.5;
        let pz = Math.sin(base) * r * 1.08;
        for (let s = 1; s <= 5; s++) {
          const ang = base + s * 0.5 + Math.sin(t * 9 + a * 3 + s) * 0.18;
          const rad = r * (1.02 + 0.34 * Math.sin(t * 12 + s * 2 + a));
          const nx = Math.cos(ang) * rad;
          const ny = Math.sin(ang * 1.4 + t * 4 + s) * rad * 0.45;
          const nz = Math.sin(ang) * rad;
          arcPos[k++] = px;
          arcPos[k++] = py;
          arcPos[k++] = pz;
          arcPos[k++] = nx;
          arcPos[k++] = ny;
          arcPos[k++] = nz;
          px = nx;
          py = ny;
          pz = nz;
        }
      }
      c.arcAttr.needsUpdate = true;
      c.arcMat.opacity = 0.65 + 0.25 * Math.sin(t * 27);
    }

    this.chargeMote += dt;
    const interval = kind === 'rasengan' ? 0.09 : kind === 'thunder' ? 0.12 : 0.18;
    if (this.chargeMote >= interval) {
      this.chargeMote %= interval;
      const count = kind === 'rasengan' && ratio > 0.7 ? 2 : 1;
      const origin = c.group.position;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const rr = r * rand(1.0, 1.65);
        const hex = kind === 'rasengan' ? (i === 0 ? WARM_WHITE : AZURE) : kind === 'zoltraak' ? 0xd8c8ff : 0xffedb0;
        this.starP(
          origin.x + Math.cos(a) * rr,
          origin.y + rand(-0.4, 0.75) * r,
          origin.z + Math.sin(a) * rr,
          Math.cos(a) * rand(0.15, 0.65),
          rand(0.25, 1.0),
          Math.sin(a) * rand(0.15, 0.65),
          rand(0.25, 0.55),
          rand(0.05, 0.12) * (0.7 + r * 0.18),
          0,
          hex,
          rand(1.5, 2.1),
          0.05,
          0.35,
        );
      }
    }
  }

  private createTidalFx(): TidalFx {
    const group = new THREE.Group();
    group.name = 'TidalAura';
    group.visible = false;
    this.root.add(group);

    const rings: THREE.Mesh[] = [];
    const ringMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.tex.ring,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
        fog: false,
        opacity: 0,
      });
      this.setBrightColor(mat.color, i === 0 ? 0x9fefff : 0x6fd8ff, 0.9);
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 16;
      group.add(mesh);
      rings.push(mesh);
      ringMats.push(mat);
    }

    const moteMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0.32,
    });
    this.setBrightColor(moteMat.color, 0x9fefff, 1.15);
    const motes: THREE.Sprite[] = [];
    for (let i = 0; i < 6; i++) {
      const mote = new THREE.Sprite(moteMat);
      mote.scale.setScalar(0.22);
      mote.renderOrder = 17;
      group.add(mote);
      motes.push(mote);
    }

    return { group, rings, ringMats, motes, moteMat };
  }

  private updateTidalAura(dt: number, elapsed: number): void {
    const t = this.tidal;
    if (!this.tidalActive) {
      if (t.group.visible) t.group.visible = false;
      return;
    }
    t.group.visible = true;
    const ringA = t.rings[0];
    const ringB = t.rings[1];
    ringA.rotation.set(-Math.PI / 2 + 0.24 + Math.sin(elapsed * 0.4) * 0.2, 0, elapsed * 0.28);
    ringA.scale.setScalar(2.7 + Math.sin(elapsed * 0.65) * 0.14);
    ringB.rotation.set(-Math.PI / 2 - 0.34, elapsed * 0.2, -elapsed * 0.22);
    ringB.scale.setScalar(3.25 + Math.cos(elapsed * 0.52) * 0.16);
    t.ringMats[0].opacity = 0.3 + 0.08 * Math.sin(elapsed * 1.3);
    t.ringMats[1].opacity = 0.22 + 0.06 * Math.sin(elapsed * 1.1 + 2);

    for (let i = 0; i < t.motes.length; i++) {
      const a = elapsed * (0.36 + i * 0.045) + (i / t.motes.length) * TAU;
      const rr = 0.95 + (i % 2) * 0.55;
      t.motes[i].position.set(
        Math.cos(a) * rr,
        0.38 + Math.sin(elapsed * 0.8 + i * 1.3) * 0.34,
        Math.sin(a) * rr,
      );
      t.motes[i].scale.setScalar(0.18 + 0.06 * Math.sin(elapsed * 2.1 + i));
    }

    this.tidalMote += dt;
    if (this.tidalMote > 0.24) {
      this.tidalMote = 0;
      const a = Math.random() * TAU;
      const rr = 1.1 + Math.random() * 0.75;
      this.starP(
        t.group.position.x + Math.cos(a) * rr,
        t.group.position.y + rand(0.1, 0.9),
        t.group.position.z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.15, 0.55),
        rand(0.25, 0.9),
        Math.sin(a) * rand(0.15, 0.55),
        rand(0.35, 0.7),
        rand(0.05, 0.11),
        0,
        Math.random() < 0.3 ? WARM_WHITE : 0x9fefff,
        rand(1.4, 1.9),
        0.03,
        0.3,
      );
    }
  }

  private createFlightStreakGeometry(): THREE.BufferGeometry {
    // Two crossed tapered diamonds share one long X axis. The crossed ribbons
    // keep a sliver visible from almost any camera angle while still reading as
    // a single thin line. Vertex colours fade the tips to black for additive.
    const positions: number[] = [];
    const colors: number[] = [];
    const addTri = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      ba: number, bb: number, bc: number,
    ): void => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      colors.push(ba, ba, ba, bb * 0.92, bb * 0.98, bb, bc, bc, bc);
    };
    // Ribbon in XY.
    addTri(-0.5, 0, 0, 0, 0.5, 0, 0.5, 0, 0, 0.03, 1, 0.03);
    addTri(-0.5, 0, 0, 0.5, 0, 0, 0, -0.5, 0, 0.03, 0.03, 1);
    // Ribbon in XZ.
    addTri(-0.5, 0, 0, 0, 0, 0.5, 0.5, 0, 0, 0.03, 0.9, 0.03);
    addTri(-0.5, 0, 0, 0.5, 0, 0, 0, 0, -0.5, 0.03, 0.03, 0.9);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
    return geo;
  }

  private createWardHexGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const hexCount = 42;
    const pushSegment = (a: number[], b: number[], r: number, g: number, bl: number): void => {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      colors.push(r, g, bl, r, g, bl);
    };

    for (let i = 0; i < hexCount; i++) {
      const y = 1 - (i / (hexCount - 1)) * 2;
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * 2.399963229728653;
      const cx = Math.cos(theta) * radial;
      const cy = y;
      const cz = Math.sin(theta) * radial;

      const refX = Math.abs(cy) > 0.94 ? 1 : 0;
      const refY = Math.abs(cy) > 0.94 ? 0 : 1;
      let ux = -cz * refY;
      let uy = cz * refX;
      let uz = cx * refY - cy * refX;
      const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      const vx = cy * uz - cz * uy;
      const vy = cz * ux - cx * uz;
      const vz = cx * uy - cy * ux;

      const angular = 0.255 + (i % 4) * 0.008;
      const ca = Math.cos(angular);
      const sa = Math.sin(angular);
      const phase = (i % 3) * 0.16;
      const bright = (0.62 + 0.38 * ((cy + 1) * 0.5)) * (i % 6 === 0 ? 1.2 : i % 3 === 0 ? 0.92 : 0.75);
      this.setBrightColor(_col, i % 6 === 0 ? 0xf2fbff : 0x8fd8ff, 0.95);

      let firstX = 0;
      let firstY = 0;
      let firstZ = 0;
      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;
      for (let k = 0; k < 6; k++) {
        const a = phase + (k / 6) * TAU;
        const ox = ux * Math.cos(a) + vx * Math.sin(a);
        const oy = uy * Math.cos(a) + vy * Math.sin(a);
        const oz = uz * Math.cos(a) + vz * Math.sin(a);
        const px = cx * ca + ox * sa;
        const py = cy * ca + oy * sa;
        const pz = cz * ca + oz * sa;
        const pl = Math.sqrt(px * px + py * py + pz * pz) || 1;
        const nx = px / pl;
        const ny = py / pl;
        const nz = pz / pl;
        const current = [nx, ny, nz];
        if (k === 0) {
          firstX = nx;
          firstY = ny;
          firstZ = nz;
        } else {
          pushSegment([prevX, prevY, prevZ], current, _col.r * bright, _col.g * bright, _col.b * bright);
        }
        prevX = nx;
        prevY = ny;
        prevZ = nz;
      }
      pushSegment([prevX, prevY, prevZ], [firstX, firstY, firstZ], _col.r * bright, _col.g * bright, _col.b * bright);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
    return geo;
  }

  private createWard(): WardFx {
    const group = new THREE.Group();
    group.name = 'DefensiveWard';
    group.visible = false;
    this.root.add(group);

    const dome = new THREE.Group();
    dome.position.y = WARD_CENTER_Y;
    group.add(dome);

    const sphereGeo = new THREE.SphereGeometry(1, 32, 20);

    const shellMat = new THREE.MeshBasicMaterial({
      color: 0x9fdcff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.setBrightColor(shellMat.color, 0x9fdcff, 0.85);
    const shell = new THREE.Mesh(sphereGeo, shellMat);
    shell.frustumCulled = false;
    shell.renderOrder = 12;
    dome.add(shell);

    const rimMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x9fdcff) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: WARD_VERTEX,
      fragmentShader: WARD_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    this.setBrightColor(rimMat.uniforms.uColor.value as THREE.Color, 0xbdf0ff, 1.05);
    const rim = new THREE.Mesh(sphereGeo, rimMat);
    rim.frustumCulled = false;
    rim.renderOrder = 15;
    dome.add(rim);

    const hexGeo = this.createWardHexGeometry();
    const hexMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: true,
      fog: false,
    });
    const hexes = new THREE.LineSegments(hexGeo, hexMat);
    hexes.frustumCulled = false;
    hexes.renderOrder = 16;
    dome.add(hexes);

    const baseMat = new THREE.MeshBasicMaterial({
      map: this.tex.ring,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.setBrightColor(baseMat.color, 0x9fdcff, 1.0);
    const baseRing = new THREE.Mesh(this.ringGeo, baseMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.02;
    baseRing.frustumCulled = false;
    baseRing.renderOrder = 11;
    group.add(baseRing);

    const runeMat = new THREE.MeshBasicMaterial({
      map: this.tex.runeRing,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.setBrightColor(runeMat.color, 0x8ef3e2, 0.85);
    const runeRing = new THREE.Mesh(this.ringGeo, runeMat);
    runeRing.rotation.x = -Math.PI / 2;
    runeRing.position.y = 0.04;
    runeRing.frustumCulled = false;
    runeRing.renderOrder = 10;
    group.add(runeRing);

    return {
      group,
      dome,
      sphereGeo,
      shell,
      shellMat,
      rim,
      rimMat,
      hexes,
      hexGeo,
      hexMat,
      baseRing,
      baseMat,
      runeRing,
      runeMat,
      radius: 3.05,
      intensity: 1,
    };
  }

  private updateFlightStreaks(dt: number, elapsed: number): void {
    if (!this.flightActive) {
      if (this.flightStreaks.visible) this.flightStreaks.visible = false;
      return;
    }
    const vis = smooth01((this.flightSpeed - 2) / 10);
    if (vis <= 0.012) {
      if (this.flightStreaks.visible) this.flightStreaks.visible = false;
      return;
    }
    this.flightStreaks.visible = true;

    const dirX = this.flightDirX;
    const dirZ = this.flightDirZ;
    const rightX = dirZ;
    const rightZ = -dirX;
    const drift = dt * this.flightSpeed * (0.75 + this.flightBoost * 0.3);
    const opacity = Math.min(0.68, 0.52 * vis * (0.8 + this.flightBoost * 0.45));
    this.flightStreakMat.opacity = opacity;
    const lenGain = 0.7 + vis * 0.55 + this.flightBoost * 0.5;
    const widthGain = 1 + this.flightBoost * 0.45;

    for (let i = 0; i < FLIGHT_STREAK_COUNT; i++) {
      const k = i * FLIGHT_SEED_STRIDE;
      let phase = this.flightSeeds[k + 2] - drift;
      if (phase < -FLIGHT_HALF_LENGTH) phase += FLIGHT_HALF_LENGTH * 2;
      else if (phase > FLIGHT_HALF_LENGTH) phase -= FLIGHT_HALF_LENGTH * 2;
      this.flightSeeds[k + 2] = phase;

      const side = this.flightSeeds[k];
      const height = this.flightSeeds[k + 1] + Math.sin(elapsed * 1.1 + i * 1.7) * 0.09;
      const length = (2.3 + this.flightSeeds[k + 4] * 1.9) * lenGain;
      const width = 0.045 * this.flightSeeds[k + 4] * widthGain;

      _fxPos.set(
        this.flightPos.x + rightX * side + dirX * phase,
        this.flightPos.y + height,
        this.flightPos.z + rightZ * side + dirZ * phase,
      );
      _fxV.set(dirX, 0, dirZ);
      _fxQuat.setFromUnitVectors(AXIS_X, _fxV);
      _fxQuat2.setFromAxisAngle(AXIS_X, this.flightSeeds[k + 3]);
      _fxQuat.multiply(_fxQuat2);
      _fxScale.set(length, width, width);
      _fxMat.compose(_fxPos, _fxQuat, _fxScale);
      this.flightStreaks.setMatrixAt(i, _fxMat);

      _fxColor.setHex(i % 6 === 0 ? 0xfff2d0 : i % 3 === 0 ? 0xd8fbff : 0xa9eaff);
      if (this.flightBoost > 0.01 && (Math.abs(side) > 4.0 || i % 7 === 0)) {
        _fxGold.setHex(0xffd88a);
        _fxColor.lerp(_fxGold, Math.min(1, this.flightBoost) * 0.62);
      }
      const gain = 0.82 + this.flightBoost * 0.3;
      _fxColor.multiplyScalar(gain);
      this.flightStreaks.setColorAt(i, _fxColor);
    }

    this.flightStreaks.instanceMatrix.needsUpdate = true;
    if (this.flightStreaks.instanceColor) this.flightStreaks.instanceColor.needsUpdate = true;
  }

  private updateWard(dt: number, elapsed: number): void {
    const w = this.ward;

    if (this.wardBreaking) {
      this.wardBreakT += dt;
      const u = clamp(this.wardBreakT / 0.4, 0, 1);
      const flash = 1 - smooth01(u);
      const grow = 1 + 0.22 * smooth01(u);
      w.group.visible = true;
      w.group.position.copy(this.wardPos);
      w.dome.scale.setScalar(w.radius * grow);
      w.shellMat.opacity = (0.06 + 0.62 * flash) * w.intensity;
      w.rimMat.uniforms.uTime.value = elapsed;
      w.rimMat.uniforms.uOpacity.value = (0.25 + 1.55 * flash) * w.intensity;
      w.hexMat.opacity = Math.min(1, (0.55 + 0.45 * flash) * w.intensity);
      w.baseMat.opacity = 0.32 * flash * w.intensity;
      w.runeMat.opacity = 0.24 * flash * w.intensity;
      w.hexes.rotation.set(Math.sin(elapsed * 0.21) * 0.07, elapsed * 0.15 + this.wardBreakT * 1.6, 0);
      w.baseRing.scale.setScalar(w.radius * 2.02);
      w.runeRing.scale.setScalar(w.radius * 2.22);
      if (u >= 1) {
        this.wardBreaking = false;
        this.wardBreakT = 0;
        this.wardActive = false;
        this.wardPulse = 0;
        w.group.visible = false;
      }
      return;
    }

    if (!this.wardActive) {
      if (w.group.visible) w.group.visible = false;
      return;
    }

    w.group.visible = true;
    w.group.position.copy(this.wardPos);
    this.wardPulse = Math.max(0, this.wardPulse - dt * 2.6);
    const pulse = this.wardPulse;
    const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.6);
    w.dome.scale.setScalar(w.radius * (1 + 0.006 * breathe + 0.022 * pulse));
    w.shellMat.opacity = (0.015 + 0.009 * breathe + 0.05 * pulse) * w.intensity;
    w.rimMat.uniforms.uTime.value = elapsed;
    w.rimMat.uniforms.uOpacity.value = (0.17 + 0.04 * breathe + 0.38 * pulse) * w.intensity;
    w.hexMat.opacity = Math.min(1, (0.34 + 0.07 * breathe + 0.34 * pulse) * w.intensity);
    w.baseMat.opacity = (0.15 + 0.035 * breathe + 0.22 * pulse) * w.intensity;
    w.runeMat.opacity = (0.09 + 0.025 * breathe + 0.08 * pulse) * w.intensity;

    w.hexes.rotation.set(Math.sin(elapsed * 0.21) * 0.07, elapsed * 0.15, Math.sin(elapsed * 0.13) * 0.035);
    w.baseRing.rotation.set(-Math.PI / 2, 0, elapsed * 0.07);
    w.runeRing.rotation.set(-Math.PI / 2, 0, -elapsed * 0.11);
    w.baseRing.scale.setScalar(w.radius * 2.02);
    w.runeRing.scale.setScalar(w.radius * 2.22);

    this.wardRune += dt;
    if (this.wardRune > 0.55) {
      this.wardRune = 0;
      const a = Math.random() * TAU;
      const rr = w.radius * 0.72;
      this.runeP(
        this.wardPos.x + Math.cos(a) * rr,
        this.wardPos.y + 0.22,
        this.wardPos.z + Math.sin(a) * rr,
        Math.cos(a) * 0.08,
        rand(0.16, 0.4),
        Math.sin(a) * 0.08,
        rand(0.85, 1.35),
        rand(0.24, 0.38),
        Math.random() < 0.4 ? WARM_WHITE : AETHER,
        1.3,
        rand(-0.6, 0.6),
      );
    }
  }

  private updateLasers(dt: number): void {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      if (!l.active) {
        this.removeLaser(i);
        continue;
      }
      l.t += dt;
      const u = clamp(l.t / l.dur, 0, 1);
      const env = smooth01(u / 0.06) * (1 - smooth01((u - 0.3) / 0.7));
      const flicker = 0.88 + 0.12 * Math.sin(l.t * 100 + i);
      l.coreMat.opacity = env * flicker;
      l.haloMat.opacity = env * (l.charged ? 0.62 : 0.42) * flicker;
      if (u >= 1) {
        l.active = false;
        this.removeLaser(i);
      }
    }
  }

  private removeLaser(index: number): void {
    const l = this.lasers[index];
    if (!l) return;
    this.root.remove(l.group);
    l.coreGeo.dispose();
    l.haloGeo.dispose();
    l.coreMat.dispose();
    l.haloMat.dispose();
    this.lasers.splice(index, 1);
  }

  private spawnLightning(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: number,
    intensity: number,
    delay: number,
  ): void {
    if (this.disposed) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.05) {
      this.spawnFlash(to.x, to.y, to.z, color, 0.4, 1.4, 0.22, 'star', 1, 1, 0.8);
      return;
    }
    if (this.lightnings.length >= MAX_LIGHTNING) {
      this.spawnFlash(to.x, to.y, to.z, color, 0.55, 1.7, 0.22, 'star', 1, 1, 0.85);
      return;
    }

    const power = clamp(intensity, 0.35, 3);
    const path = this.buildLightningLines(from, to);
    const coreW = 0.035 + power * 0.022;
    const haloW = 0.12 + power * 0.095;
    const coreGeo = this.buildRibbonGeometry(path.lines, coreW);
    const haloGeo = this.buildRibbonGeometry(path.lines, haloW);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf4fbff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
    this.setBrightColor(coreMat.color, 0xf4fbff, 1.9);
    const haloMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.setBrightColor(haloMat.color, color, 1.35);

    const group = new THREE.Group();
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.renderOrder = 20;
    halo.frustumCulled = false;
    group.add(halo);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.renderOrder = 22;
    core.frustumCulled = false;
    group.add(core);
    this.root.add(group);

    this.lightnings.push({
      active: true,
      delay,
      t: 0,
      dur: 0.26 + power * 0.055,
      group,
      core,
      halo,
      coreMat,
      haloMat,
      coreGeo,
      haloGeo,
      intensity: power,
    });

    _v.set(dx / len, dy / len, dz / len);
    this.spawnFlash(from.x, from.y, from.z, color, 0.35 + power * 0.3, 1.4 + power * 0.7, 0.2, 'star', 1, 1, 0.9, 0, 0, delay);
    this.spawnFlash(from.x, from.y, from.z, WARM_WHITE, 0.18, 0.8, 0.15, 'glow', 1, 1, 0.75, 0, 0, delay);
    this.spawnFlash(
      from.x + dx * 0.5,
      from.y + dy * 0.5,
      from.z + dz * 0.5,
      color,
      0.35 + power * 0.2,
      1.2 + power * 0.5,
      0.2,
      'glow',
      0.6,
      1.8,
      0.3,
      0,
      0,
      delay + 0.04,
    );
    this.spawnFlash(to.x, to.y, to.z, color, 0.5 + power * 0.25, 1.7 + power * 0.6, 0.24, 'star', 1, 1, 0.9, 0, 0, delay + 0.03);
    this.spawnRing('ring', to, {
      color,
      from: 0.08 * power,
      to: (0.55 + power * 0.18) * 1.6,
      duration: 0.34,
      delay: delay + 0.03,
      opacity: 0.82,
      spin: 2.6,
      fadeIn: 0.02,
      fadeOut: 0.68,
      normal: _v,
    });

    for (let i = 0; i < path.tips.length; i++) {
      const tip = path.tips[i];
      this.spawnFlash(tip.x, tip.y, tip.z, color, 0.2 + power * 0.16, 0.8 + power * 0.35, 0.16, 'glow', 1, 1, 0.6, 0, 0, delay + 0.03 + i * 0.012);
    }
  }

  private buildLightningLines(
    from: THREE.Vector3,
    to: THREE.Vector3,
  ): { lines: THREE.Vector3[][]; tips: THREE.Vector3[] } {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist);
    const ref = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(dir, ref).normalize();
    const up = new THREE.Vector3().crossVectors(side, dir).normalize();
    const steps = clamp(Math.round(7 + dist * 0.45), 8, 16);
    const jitter = Math.min(2.0, 0.16 + dist * 0.07);
    const pts: THREE.Vector3[] = [];

    for (let i = 0; i < steps; i++) {
      const f = i / (steps - 1);
      const amp = Math.sin(Math.PI * f) * jitter;
      const p = new THREE.Vector3(
        from.x + dx * f + side.x * rand(-amp, amp) + up.x * rand(-amp, amp) * 0.8,
        from.y + dy * f + side.y * rand(-amp, amp) + up.y * rand(-amp, amp) * 0.8,
        from.z + dz * f + side.z * rand(-amp, amp) + up.z * rand(-amp, amp) * 0.8,
      );
      pts.push(p);
    }

    const lines: THREE.Vector3[][] = [pts];
    const tips: THREE.Vector3[] = [];
    const forks = dist > 4 ? 3 : 2;
    for (let b = 0; b < forks; b++) {
      const idx = clamp(Math.round(steps * (0.22 + b * 0.23)), 1, steps - 2);
      const start = pts[idx].clone();
      const branchDir = dir
        .clone()
        .multiplyScalar(rand(0.3, 0.9))
        .addScaledVector(side, rand(-1.1, 1.1))
        .addScaledVector(up, rand(-0.9, 0.9))
        .normalize();
      const branchLen = Math.min(dist * 0.4, rand(0.7, 3.0));
      const sub = 4;
      const branch: THREE.Vector3[] = [start];
      for (let s = 1; s <= sub; s++) {
        const f = s / sub;
        const amp = jitter * 0.7 * (1 - f);
        branch.push(
          new THREE.Vector3(
            start.x + branchDir.x * branchLen * f + side.x * rand(-amp, amp),
            start.y + branchDir.y * branchLen * f + up.y * rand(-amp, amp),
            start.z + branchDir.z * branchLen * f + side.z * rand(-amp, amp),
          ),
        );
      }
      lines.push(branch);
      tips.push(branch[branch.length - 1]);
    }

    return { lines, tips };
  }

  private buildRibbonGeometry(lines: THREE.Vector3[][], width: number): THREE.BufferGeometry {
    const verts: number[] = [];
    const dir = new THREE.Vector3();
    const ref = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();

    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const p0 = line[i];
        const p1 = line[i + 1];
        dir.subVectors(p1, p0);
        if (dir.lengthSq() < 0.000001) continue;
        dir.normalize();
        if (Math.abs(dir.y) > 0.92) ref.set(1, 0, 0);
        else ref.set(0, 1, 0);
        a.crossVectors(dir, ref);
        if (a.lengthSq() < 0.000001) a.set(1, 0, 0);
        else a.normalize();
        b.crossVectors(dir, a).normalize();

        for (let o = 0; o < 2; o++) {
          const ox = o === 0 ? a.x : b.x;
          const oy = o === 0 ? a.y : b.y;
          const oz = o === 0 ? a.z : b.z;
          const w = width;
          verts.push(
            p0.x - ox * w, p0.y - oy * w, p0.z - oz * w,
            p1.x - ox * w, p1.y - oy * w, p1.z - oz * w,
            p0.x + ox * w, p0.y + oy * w, p0.z + oz * w,
            p1.x - ox * w, p1.y - oy * w, p1.z - oz * w,
            p1.x + ox * w, p1.y + oy * w, p1.z + oz * w,
            p0.x + ox * w, p0.y + oy * w, p0.z + oz * w,
          );
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    return geo;
  }

  private updateLightning(dt: number): void {
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      const l = this.lightnings[i];
      if (!l.active) {
        this.removeLightning(i);
        continue;
      }
      if (l.delay > 0) {
        l.delay -= dt;
        if (l.delay > 0) continue;
      }
      l.t += dt;
      const u = clamp(l.t / l.dur, 0, 1);
      const env = smooth01(l.t / 0.025) * (1 - smooth01((l.t - l.dur * 0.32) / (l.dur * 0.68)));
      const flicker = 0.78 + 0.22 * Math.sin(l.t * 130 + i * 2.7);
      l.coreMat.opacity = env * flicker;
      l.haloMat.opacity = env * (0.38 + l.intensity * 0.13) * flicker;
      if (u >= 1) {
        l.active = false;
        this.removeLightning(i);
      }
    }
  }

  private removeLightning(index: number): void {
    const l = this.lightnings[index];
    if (!l) return;
    this.root.remove(l.group);
    l.coreGeo.dispose();
    l.haloGeo.dispose();
    l.coreMat.dispose();
    l.haloMat.dispose();
    this.lightnings.splice(index, 1);
  }

  private createOrb(): OrbFx {
    const group = new THREE.Group();
    group.visible = false;
    this.root.add(group);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
    });
    const core = new THREE.Mesh(this.orbGeo, coreMat);
    core.frustumCulled = false;
    core.renderOrder = 23;
    group.add(core);

    const shellMat = new THREE.MeshBasicMaterial({
      color: AZURE,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
    });
    const shell = new THREE.Mesh(this.orbGeo, shellMat);
    shell.frustumCulled = false;
    shell.renderOrder = 22;
    group.add(shell);

    const bands: THREE.Mesh[] = [];
    const bandMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: AZURE,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      });
      const band = new THREE.Mesh(this.orbBandGeo, mat);
      band.frustumCulled = false;
      band.renderOrder = 21;
      group.add(band);
      bands.push(band);
      bandMats.push(mat);
    }

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0.55,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.renderOrder = 24;
    group.add(glow);

    const haloMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0.25,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.renderOrder = 20;
    group.add(halo);

    return {
      active: false,
      kind: 'rasengan',
      t: 0,
      dur: 0.34,
      group,
      core,
      shell,
      glow,
      halo,
      coreMat,
      shellMat,
      glowMat,
      haloMat,
      bands,
      bandMats,
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      arcX: 0,
      arcY: 0,
      arcZ: 0,
      radius: 1,
      charged: false,
      emit: 0,
      spin: 0,
    };
  }

  private acquireOrb(): OrbFx | null {
    for (const o of this.orbs) {
      if (!o.active) return o;
    }
    if (this.orbs.length >= MAX_ORBS) return null;
    const o = this.createOrb();
    this.orbs.push(o);
    return o;
  }

  private spawnOrb(
    kind: 'rasengan' | 'void',
    from: THREE.Vector3,
    to: THREE.Vector3,
    radius: number,
    charged: boolean,
  ): void {
    if (this.disposed) return;
    const orb = this.acquireOrb();
    const r = kind === 'rasengan' ? clamp(radius, 0.35, 3.4) : clamp(radius, 1.8, 4.2);
    if (!orb) {
      this.spawnFlash(to.x, to.y, to.z, kind === 'rasengan' ? AZURE : 0xa24dff, r * 0.9, r * 3.2, 0.4, 'star', 1, 1, 0.9);
      return;
    }

    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    orb.active = true;
    orb.kind = kind;
    orb.t = 0;
    orb.dur = kind === 'rasengan' ? clamp(0.28 + dist * 0.004, 0.28, 0.42) : clamp(0.55 + dist * 0.004, 0.55, 0.75);
    orb.fromX = from.x;
    orb.fromY = from.y;
    orb.fromZ = from.z;
    orb.toX = to.x;
    orb.toY = to.y;
    orb.toZ = to.z;
    orb.radius = r;
    orb.charged = charged;
    orb.emit = 0;
    orb.spin = rand(-1, 1);
    orb.group.position.copy(from);
    orb.group.scale.setScalar(1);
    orb.group.visible = true;

    if (kind === 'rasengan') {
      const sideLen = Math.sqrt(dx * dx + dz * dz) || 1;
      const sideOff = rand(-1, 1) * Math.min(1.1, dist * 0.032);
      orb.arcX = (-dz / sideLen) * sideOff;
      orb.arcY = rand(0.05, 0.4) * Math.min(1, dist * 0.03);
      orb.arcZ = (dx / sideLen) * sideOff;

      orb.coreMat.blending = THREE.AdditiveBlending;
      orb.coreMat.transparent = true;
      orb.coreMat.depthWrite = false;
      orb.coreMat.needsUpdate = true;
      this.setBrightColor(orb.coreMat.color, 0xd8fbff, 1.5);
      orb.coreMat.opacity = 0.92;
      orb.core.scale.setScalar(r * 0.72);

      orb.shellMat.blending = THREE.AdditiveBlending;
      orb.shellMat.transparent = true;
      orb.shellMat.depthWrite = false;
      orb.shellMat.needsUpdate = true;
      this.setBrightColor(orb.shellMat.color, 0x4fd4ff, 1.05);
      orb.shellMat.opacity = 0.34;
      orb.shell.scale.setScalar(r * 0.94);

      this.setBrightColor(orb.glowMat.color, AZURE, 1.05);
      this.setBrightColor(orb.haloMat.color, 0x8bdcff, 0.8);
      orb.glow.scale.setScalar(r * (charged ? 2.1 : 1.7));
      orb.halo.scale.setScalar(r * (charged ? 3.2 : 2.6));
      orb.glowMat.opacity = 0.36;
      orb.haloMat.opacity = charged ? 0.18 : 0.12;

      const colors = [AZURE, WARM_WHITE, 0x8feeff];
      for (let i = 0; i < orb.bands.length; i++) {
        this.setBrightColor(orb.bandMats[i].color, colors[i], i === 1 ? 1.08 : 0.95);
        orb.bandMats[i].opacity = i === 1 ? 0.4 : 0.3;
        orb.bands[i].visible = true;
        orb.bands[i].scale.setScalar(r * (1.0 + i * 0.055));
        orb.bands[i].rotation.set(i * 1.1, i * 1.7, i * 2.1);
      }
    } else {
      orb.arcX = 0;
      orb.arcY = 0;
      orb.arcZ = 0;

      orb.coreMat.blending = THREE.NormalBlending;
      orb.coreMat.transparent = false;
      orb.coreMat.depthWrite = true;
      orb.coreMat.needsUpdate = true;
      orb.coreMat.color.setHex(0x0b0318);
      orb.coreMat.opacity = 1;
      orb.core.scale.setScalar(r * 0.94);

      orb.shellMat.blending = THREE.AdditiveBlending;
      orb.shellMat.transparent = true;
      orb.shellMat.depthWrite = false;
      orb.shellMat.needsUpdate = true;
      this.setBrightColor(orb.shellMat.color, 0x7c3bff, 1.35);
      orb.shellMat.opacity = 0.5;
      orb.shell.scale.setScalar(r * 1.02);

      this.setBrightColor(orb.glowMat.color, 0xa24dff, 1.35);
      this.setBrightColor(orb.haloMat.color, 0x8a4dff, 1.0);
      orb.glow.scale.setScalar(r * 5.2);
      orb.halo.scale.setScalar(r * 8.4);
      orb.glowMat.opacity = 0.5;
      orb.haloMat.opacity = 0.3;

      const colors = [ROSE, AZURE, 0x9a4dff];
      for (let i = 0; i < orb.bands.length; i++) {
        this.setBrightColor(orb.bandMats[i].color, colors[i], 1.3);
        orb.bandMats[i].opacity = i === 2 ? 0.34 : 0.58;
        orb.bands[i].visible = true;
        orb.bands[i].scale.setScalar(r * (1.04 + i * 0.045));
        orb.bands[i].rotation.set(i * 1.2, i * 1.5, i * 2.4);
      }
    }

    _v.set(dx / (dist || 1), dy / (dist || 1), dz / (dist || 1));
    this.spawnFlash(from.x, from.y, from.z, kind === 'rasengan' ? AZURE : 0xa24dff, r * 0.5, r * 1.8, 0.24, 'glow', 1, 1, 0.55);
    this.spawnRing('ring', from, {
      color: kind === 'rasengan' ? AZURE : VOID,
      from: r * 0.08,
      to: r * 0.75,
      duration: 0.34,
      opacity: 0.55,
      spin: 2.0,
      fadeIn: 0.02,
      fadeOut: 0.7,
      normal: _v,
    });
    if (kind === 'rasengan' && charged) this.streakBurst(from, AZURE, 1.2, 7);
  }

  private updateOrbs(dt: number): void {
    for (const orb of this.orbs) {
      if (!orb.active) continue;
      orb.t += dt;
      const u = clamp(orb.t / orb.dur, 0, 1);
      const travel = orb.kind === 'void' ? u : 1 - (1 - u) * (1 - u);
      const arc = Math.sin(Math.PI * u);
      const x = orb.fromX + (orb.toX - orb.fromX) * travel + orb.arcX * arc;
      const y = orb.fromY + (orb.toY - orb.fromY) * travel + orb.arcY * arc;
      const z = orb.fromZ + (orb.toZ - orb.fromZ) * travel + orb.arcZ * arc;
      orb.group.position.set(x, y, z);

      const grow = smooth01(u / 0.08);
      const fade = 1 - smooth01((u - 0.93) / 0.07);
      const pulse = orb.kind === 'rasengan' ? 1 + 0.04 * Math.sin(orb.t * 48) : 1 + 0.025 * Math.sin(orb.t * 27);
      orb.group.scale.setScalar(grow * fade * pulse);

      for (let i = 0; i < orb.bands.length; i++) {
        const band = orb.bands[i];
        if (orb.kind === 'rasengan') {
          band.rotation.set(
            orb.t * (2.5 + i * 0.5) + i * 1.1,
            orb.t * (1.9 - i * 0.22) + i * 1.7,
            orb.t * (3.1 + i * 0.35) + i * 2.1,
          );
        } else {
          band.rotation.set(
            i * 1.2 + orb.t * (0.55 + i * 0.18),
            i * 1.5 + orb.spin * orb.t * 0.6,
            i * 2.4 + orb.t * (1.1 - i * 0.15),
          );
        }
      }
      orb.glowMat.rotation = orb.t * (orb.kind === 'void' ? 0.9 : 1.8);
      orb.haloMat.rotation = orb.t * (orb.kind === 'void' ? -0.6 : -1.3);

      orb.emit += dt;
      const interval = orb.kind === 'void' ? 0.014 : 0.02;
      if (orb.emit > interval) {
        orb.emit %= interval;
        if (orb.kind === 'rasengan') {
          for (let i = 0; i < 2; i++) {
            this.starP(
              x + rand(-0.35, 0.35) * orb.radius,
              y + rand(-0.35, 0.35) * orb.radius,
              z + rand(-0.35, 0.35) * orb.radius,
              rand(-1.4, 1.4) - (orb.toX - orb.fromX) * 0.15,
              rand(-0.4, 1.2),
              rand(-1.4, 1.4) - (orb.toZ - orb.fromZ) * 0.15,
              rand(0.2, 0.45),
              rand(0.08, 0.2) * (0.7 + orb.radius * 0.2),
              0,
              i === 0 ? WARM_WHITE : AZURE,
              rand(1.7, 2.3),
              0.1,
              0.5,
            );
          }
        } else {
          this.smokeP(
            x + rand(-0.6, 0.6) * orb.radius,
            y + rand(-0.6, 0.6) * orb.radius,
            z + rand(-0.6, 0.6) * orb.radius,
            rand(-0.5, 0.5),
            rand(-0.3, 0.7),
            rand(-0.5, 0.5),
            rand(0.35, 0.75),
            rand(0.6, 1.2) * orb.radius * 0.35,
            rand(1.8, 3.0) * orb.radius * 0.35,
            Math.random() < 0.5 ? 0x1b0526 : 0x2a0b3d,
            rand(0.1, 0.18),
          );
          this.starP(
            x + rand(-0.85, 0.85) * orb.radius,
            y + rand(-0.85, 0.85) * orb.radius,
            z + rand(-0.85, 0.85) * orb.radius,
            rand(-1.0, 1.0),
            rand(-0.4, 1.0),
            rand(-1.0, 1.0),
            rand(0.2, 0.5),
            rand(0.1, 0.22) * (0.8 + orb.radius * 0.2),
            0,
            Math.random() < 0.25 ? ROSE : Math.random() < 0.5 ? AZURE : VOID,
            rand(1.5, 2.2),
            0.1,
            0.4,
          );
        }
      }

      if (u >= 1) {
        this.orbImpact(orb);
        orb.active = false;
        orb.group.visible = false;
      }
    }
  }

  private orbImpact(orb: OrbFx): void {
    const x = orb.toX;
    const y = orb.toY;
    const z = orb.toZ;
    const r = orb.radius;
    const charged = orb.charged;

    if (orb.kind === 'rasengan') {
      this.spawnFlash(x, y, z, AZURE, 0.9 + r * 0.3, 2.4 + r * 1.1, 0.24, 'star', 1, 1, 0.95);
      this.spawnFlash(x, y, z, WARM_WHITE, 0.4 + r * 0.25, 1.5 + r * 0.7, 0.2, 'glow', 1, 1, 0.9);
      this.spawnFlash(x, y, z, AZURE, 0.8 + r * 0.3, 2.2 + r * 1.0, 0.5, 'ring', 1.1, 1.1, 0.35);
      this.spawnRing('ring', _v.set(x, y, z), {
        color: AZURE,
        from: 0.1 + r * 0.08,
        to: 1.1 + r * 0.85,
        duration: 0.5,
        opacity: 0.85,
        spin: 1.8,
        fadeIn: 0.02,
        fadeOut: 0.68,
      });
      this.spawnRing('rune', _v.set(x, y, z), {
        color: charged ? WARM_WHITE : 0xbdf7ff,
        from: 0.15,
        to: 0.9 + r * 0.55,
        duration: 0.62,
        opacity: 0.55,
        spin: -2.2,
        delay: 0.04,
        fadeIn: 0.03,
        fadeOut: 0.65,
      });
      if (charged) {
        this.spawnRing('ring', _v.set(x, y, z), {
          color: WARM_WHITE,
          from: 0.2,
          to: 2.1 + r * 1.2,
          duration: 0.7,
          opacity: 0.55,
          spin: -1.2,
          delay: 0.06,
          fadeIn: 0.03,
          fadeOut: 0.7,
        });
      }
      this.streakBurst(_v.set(x, y, z), AZURE, 1.1 + r * 0.18, charged ? 12 : 8);
    } else {
      this.spawnRing('ring', _v.set(x, y, z), {
        color: 0x8a4dff,
        from: r * 2.6,
        to: r * 0.18,
        duration: 0.42,
        opacity: 0.95,
        spin: 2.2,
        fadeIn: 0.02,
        fadeOut: 0.5,
      });
      this.spawnRing('ring', _v.set(x, y, z), {
        color: 0xc76bff,
        from: r * 0.1,
        to: r * 2.2,
        duration: 0.72,
        opacity: 0.68,
        spin: -1.5,
        delay: 0.06,
        fadeIn: 0.04,
        fadeOut: 0.7,
      });
      this.spawnRing('rune', _v.set(x, y, z), {
        color: ROSE,
        from: r * 0.4,
        to: r * 1.8,
        duration: 0.8,
        opacity: 0.55,
        spin: 0.8,
        delay: 0.03,
        fadeIn: 0.04,
        fadeOut: 0.68,
      });
      this.spawnFlash(x, y, z, 0xb96bff, r * 1.2, r * 4.4, 0.6, 'star', 1, 1, 0.95);
      this.spawnFlash(x, y, z, WARM_WHITE, r * 0.4, r * 1.6, 0.28, 'glow', 1, 1, 0.85);
      this.spawnFlash(x, y, z, 0x6f2bff, r * 1.0, r * 3.6, 0.9, 'glow', 1, 1, 0.36);
      this.spawnFlash(x, y, z, ROSE, r * 0.6, r * 2.0, 0.5, 'glow', 1.1, 1.1, 0.28);
      this.spawnFlash(x, y, z, AZURE, r * 0.6, r * 2.0, 0.5, 'glow', 1.1, 1.1, 0.28);
      this.streakBurst(_v.set(x, y, z), 0xa24dff, 1.6, 14);
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * TAU;
        const sp = rand(2.0, 8.0);
        this.starP(
          x + Math.cos(a) * r * 0.2,
          y + rand(-0.6, 0.9) * r * 0.4,
          z + Math.sin(a) * r * 0.2,
          Math.cos(a) * sp,
          rand(0.3, 4.0),
          Math.sin(a) * sp,
          rand(0.35, 0.8),
          rand(0.1, 0.24),
          0,
          i % 5 === 0 ? WARM_WHITE : i % 3 === 0 ? ROSE : i % 2 === 0 ? AZURE : VOID,
          rand(1.7, 2.4),
          1.2,
          0.9,
        );
      }
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * TAU;
        this.smokeP(
          x + Math.cos(a) * r * rand(0.2, 0.8),
          y + rand(-0.3, 0.9) * r * 0.4,
          z + Math.sin(a) * r * rand(0.2, 0.8),
          Math.cos(a) * rand(0.5, 2.0),
          rand(0.4, 1.8),
          Math.sin(a) * rand(0.5, 2.0),
          rand(0.7, 1.4),
          rand(0.8, 1.6),
          rand(2.2, 4.0),
          i % 3 === 0 ? 0x1b0526 : 0x2a0b3d,
          rand(0.14, 0.24),
        );
      }
    }
  }

  private buildCleaveGeometry(points: THREE.Vector3[], width: number, color: number): THREE.BufferGeometry | null {
    const verts: number[] = [];
    const cols: number[] = [];
    _col.setHex(color);
    _col2.setHex(0xd04dff);
    const auraR = (_col.r * 0.35 + _col2.r * 0.65) * 1.15;
    const auraG = (_col.g * 0.35 + _col2.g * 0.65) * 1.15;
    const auraB = (_col.b * 0.35 + _col2.b * 0.65) * 1.15;

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dz = p1.z - p0.z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 0.0001) continue;
      const dxn = dx / len;
      const dyn = dy / len;
      const dzn = dz / len;

      const refX = Math.abs(dyn) > 0.92 ? 1 : 0;
      const refY = Math.abs(dyn) > 0.92 ? 0 : 1;
      let ax = dyn * 0 - dzn * refY;
      let ay = dzn * refX - dxn * 0;
      let az = dxn * refY - dyn * refX;
      const alen = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      ax /= alen;
      ay /= alen;
      az /= alen;
      const bx = dyn * az - dzn * ay;
      const by = dzn * ax - dxn * az;
      const bz = dxn * ay - dyn * ax;

      const pushQuad = (ox: number, oy: number, oz: number, w: number, cr: number, cg: number, cb: number): void => {
        verts.push(
          p0.x - ox * w, p0.y - oy * w, p0.z - oz * w,
          p1.x - ox * w, p1.y - oy * w, p1.z - oz * w,
          p0.x + ox * w, p0.y + oy * w, p0.z + oz * w,
          p1.x - ox * w, p1.y - oy * w, p1.z - oz * w,
          p1.x + ox * w, p1.y + oy * w, p1.z + oz * w,
          p0.x + ox * w, p0.y + oy * w, p0.z + oz * w,
        );
        for (let v = 0; v < 6; v++) cols.push(cr, cg, cb);
      };

      pushQuad(ax, ay, az, width, auraR, auraG, auraB);
      pushQuad(bx, by, bz, width, auraR, auraG, auraB);
      pushQuad(ax, ay, az, width * 0.22, 1.9, 1.9, 1.9);
      pushQuad(bx, by, bz, width * 0.22, 1.9, 1.9, 1.9);
    }

    if (verts.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols), 3));
    geo.computeBoundingSphere();
    return geo;
  }

  private updateCleaves(dt: number): void {
    for (let i = this.cleaves.length - 1; i >= 0; i--) {
      const c = this.cleaves[i];
      if (!c.active) {
        this.removeCleave(i);
        continue;
      }
      c.t += dt;
      const u = clamp(c.t / c.dur, 0, 1);
      const wound = smooth01(u / 0.06);
      const fade = 1 - smooth01((u - 0.28) / 0.72);
      c.mat.opacity = wound * fade;
      const ghost = smooth01((u - 0.06) / 0.2) * (1 - smooth01((u - 0.18) / 0.82));
      c.ghostMat.opacity = ghost * 0.26;
      if (u >= 1) {
        c.active = false;
        this.removeCleave(i);
      }
    }
  }

  private removeCleave(index: number): void {
    const c = this.cleaves[index];
    if (!c) return;
    this.root.remove(c.group);
    c.geo.dispose();
    c.mat.dispose();
    c.ghostMat.dispose();
    this.cleaves.splice(index, 1);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.sprite.visible = false;
    }
    for (const b of this.bolts) {
      b.active = false;
      b.group.visible = false;
      b.trailGeo.dispose();
    }
    for (const b of this.beams) {
      b.active = false;
      b.group.visible = false;
    }
    for (const m of this.meteors) {
      m.active = false;
      m.group.visible = false;
    }
    for (const p of this.pillars) {
      p.active = false;
      p.group.visible = false;
    }
    for (const s of this.storms) {
      s.active = false;
      s.group.visible = false;
    }
    this.chargeActive = false;
    this.charge.group.visible = false;
    this.tidalActive = false;
    this.tidal.group.visible = false;
    this.flightActive = false;
    this.flightStreaks.visible = false;
    this.wardActive = false;
    this.wardBreaking = false;
    this.ward.group.visible = false;
    for (const o of this.orbs) {
      o.active = false;
      o.group.visible = false;
    }
    for (const l of this.lasers) {
      l.active = false;
      l.coreGeo.dispose();
      l.haloGeo.dispose();
    }
    for (const l of this.lightnings) {
      l.active = false;
      l.coreGeo.dispose();
      l.haloGeo.dispose();
    }
    for (const c of this.cleaves) {
      c.active = false;
      c.geo.dispose();
    }
    this.charge.arcGeo.dispose();
    this.orbGeo.dispose();
    this.orbBandGeo.dispose();
    this.flightStreakGeo.dispose();
    this.flightStreaks.dispose();
    this.ward.sphereGeo.dispose();
    this.ward.hexGeo.dispose();

    const materials = new Set<THREE.Material>();
    this.root.traverse((obj) => {
      const withMaterial = obj as unknown as { material?: THREE.Material | THREE.Material[] };
      const mat = withMaterial.material;
      if (Array.isArray(mat)) {
        for (const m of mat) materials.add(m);
      } else if (mat) {
        materials.add(mat);
      }
    });
    for (const m of materials) m.dispose();

    this.glowField.dispose();
    this.starField.dispose();
    this.petalField.dispose();
    this.smokeField.dispose();
    this.runeField.dispose();
    this.shardField.dispose();

    this.ringGeo.dispose();
    this.shaftGeo.dispose();
    this.beamGeo.dispose();
    this.tex.dispose();

    this.scene.remove(this.root);
    this.root.clear();
    this.rings.length = 0;
    this.flashes.length = 0;
    this.bolts.length = 0;
    this.beams.length = 0;
    this.meteors.length = 0;
    this.pillars.length = 0;
    this.storms.length = 0;
    this.lasers.length = 0;
    this.lightnings.length = 0;
    this.orbs.length = 0;
    this.cleaves.length = 0;
  }

  // --------------------------------------------------------------- particles

  private sparkP(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    hex: number,
    brightness: number,
    gravity: number,
    drag: number,
  ): Particle | null {
    const p = this.glowField.acquire();
    if (!p) return null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size0 = size0;
    p.size1 = size1;
    p.gravity = gravity;
    p.drag = drag;
    p.fadeIn = 0.03;
    p.fadeOut = 0.4;
    this.tintParticle(p, hex, brightness);
    return p;
  }

  private starP(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    hex: number,
    brightness: number,
    gravity: number,
    drag: number,
  ): Particle | null {
    const p = this.starField.acquire();
    if (!p) return null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size0 = size0;
    p.size1 = size1;
    p.gravity = gravity;
    p.drag = drag;
    p.fadeIn = 0.02;
    p.fadeOut = 0.45;
    p.spin = rand(-2.5, 2.5);
    this.tintParticle(p, hex, brightness);
    return p;
  }

  private petalP(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    hex: number,
    brightness: number,
    gravity: number,
    drag: number,
  ): Particle | null {
    const p = this.petalField.acquire();
    if (!p) return null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size0 = size0;
    p.size1 = size1;
    p.gravity = gravity;
    p.drag = drag;
    p.fadeIn = 0.1;
    p.fadeOut = 0.55;
    p.angle = rand(0, TAU);
    p.spin = rand(-3, 3);
    p.pulse = 0.1;
    p.pulseFreq = rand(5, 9);
    this.tintParticle(p, hex, brightness);
    return p;
  }

  private smokeP(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    hex: number,
    alpha: number,
  ): Particle | null {
    const p = this.smokeField.acquire();
    if (!p) return null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size0 = size0;
    p.size1 = size1;
    p.alpha = alpha;
    p.gravity = -0.12;
    p.drag = 0.5;
    p.fadeIn = 0.15;
    p.fadeOut = 0.6;
    p.angle = rand(0, TAU);
    p.spin = rand(-0.8, 0.8);
    this.tintParticle(p, hex, 1);
    return p;
  }

  private runeP(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    hex: number,
    brightness: number,
    spin: number,
  ): Particle | null {
    const p = this.runeField.acquire();
    if (!p) return null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size0 = size;
    p.size1 = size * 1.08;
    p.fadeIn = 0.06;
    p.fadeOut = 0.5;
    p.spin = spin;
    p.angle = rand(0, TAU);
    const glyph = Math.floor(Math.random() * 4);
    p.uvx = (glyph % 2) * 0.5;
    p.uvy = glyph < 2 ? 0.5 : 0;
    this.tintParticle(p, hex, brightness);
    return p;
  }

  private tintParticle(p: Particle, hex: number, brightness: number): void {
    let tint = hex;
    if (hex === SOLAR || hex === PALE_GOLD) tint = SOLAR_BODY;
    else if (hex === AETHER) tint = AETHER_BODY;
    else if (hex === EMBER) tint = EMBER_BODY;
    _col.setHex(tint);
    // Keeping most albedo below ~1.6 preserves hue under ACES; hot cores come
    // from the white centre of the sprite texture instead.
    const b = brightness * 0.58;
    p.r = _col.r * b;
    p.g = _col.g * b;
    p.b = _col.b * b;
  }

  private altFor(hex: number): number {
    const r = (hex >> 16) & 255;
    const g = (hex >> 8) & 255;
    const b = hex & 255;
    if (r > 200 && g > 150 && b < 195) return AETHER_BODY;
    if (b > 215 && r > 120 && g < 185) return 0xff9ecb;
    if (g > 180 && b > 160) return 0xbdf7ff;
    if (r > 200) return SOLAR_BODY;
    return SOLAR_BODY;
  }

  private setBrightColor(target: THREE.Color, hex: number, amount: number): void {
    _col.setHex(hex);
    target.setRGB(_col.r * amount, _col.g * amount, _col.b * amount);
  }

  // ------------------------------------------------------------------ rings

  private createRing(): RingFx {
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex.ring,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 14;
    this.root.add(mesh);
    return {
      active: false,
      delay: 0,
      t: 0,
      dur: 1,
      mesh,
      mat,
      from: 0.2,
      to: 1,
      aspectX: 1,
      aspectY: 1,
      spin: 0,
      rot: 0,
      opacity: 0.8,
      fadeIn: 0.06,
      fadeOut: 0.55,
      quat: new THREE.Quaternion(),
    };
  }

  private acquireRing(): RingFx | null {
    for (const r of this.rings) {
      if (!r.active) return r;
    }
    if (this.rings.length >= MAX_RINGS) return null;
    const r = this.createRing();
    this.rings.push(r);
    return r;
  }

  private spawnRing(kind: 'rune' | 'ring' | 'scorch', at: THREE.Vector3, opts: RingOptions = {}): void {
    const r = this.acquireRing();
    if (!r) return;
    r.active = true;
    r.delay = opts.delay ?? 0;
    r.t = 0;
    r.dur = opts.duration ?? 0.9;
    r.from = (opts.from ?? 0.2) * RING_SCALE;
    r.to = (opts.to ?? 1) * RING_SCALE;
    r.aspectX = opts.aspectX ?? 1;
    r.aspectY = opts.aspectY ?? 1;
    r.spin = opts.spin ?? 0;
    r.rot = rand(0, TAU);
    r.opacity = opts.opacity ?? 0.8;
    r.fadeIn = opts.fadeIn ?? 0.06;
    r.fadeOut = opts.fadeOut ?? 0.55;
    r.mesh.position.set(at.x, at.y + (opts.lift ?? 0.03), at.z);
    if (opts.normal && opts.normal.lengthSq() > 0.0001) {
      r.quat.setFromUnitVectors(FORWARD, _v3.copy(opts.normal).normalize());
      r.mesh.position.set(at.x, at.y, at.z);
    } else {
      _ringEuler.set(-Math.PI / 2, 0, 0);
      r.quat.setFromEuler(_ringEuler);
    }
    r.mesh.quaternion.copy(r.quat);
    r.mesh.scale.set(r.from * r.aspectX, r.from * r.aspectY, 1);
    r.mesh.visible = true;
    r.mat.map = kind === 'rune' ? this.tex.runeRing : kind === 'scorch' ? this.tex.scorch : this.tex.ring;
    r.mat.blending = kind === 'scorch' ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (kind === 'scorch') {
      r.mat.color.setRGB(1, 1, 1);
      r.mesh.renderOrder = 9;
    } else {
      this.setBrightColor(r.mat.color, opts.color ?? SOLAR, 0.95);
      r.mesh.renderOrder = 14;
    }
    r.mat.opacity = 0;
  }

  private updateRings(dt: number): void {
    for (const r of this.rings) {
      if (!r.active) continue;
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.t += dt;
      const u = clamp(r.t / r.dur, 0, 1);
      const e = 1 - (1 - u) * (1 - u);
      const scale = r.from + (r.to - r.from) * e;
      r.mesh.scale.set(scale * r.aspectX, scale * r.aspectY, 1);
      _quat.setFromAxisAngle(AXIS_Z, r.rot + r.spin * r.t);
      r.mesh.quaternion.copy(r.quat).multiply(_quat);
      const aIn = r.fadeIn > 0 ? smooth01(u / r.fadeIn) : 1;
      const aOut = r.fadeOut > 0 ? 1 - smooth01((u - (1 - r.fadeOut)) / r.fadeOut) : 1;
      r.mat.opacity = r.opacity * aIn * aOut;
      if (u >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
  }

  // ----------------------------------------------------------------- flashes

  private createFlash(): FlashFx {
    const mat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 24;
    this.root.add(sprite);
    return {
      active: false,
      delay: 0,
      t: 0,
      dur: 0.3,
      sprite,
      mat,
      from: 1,
      to: 2,
      ax: 1,
      ay: 1,
      spin: 0,
      rot: 0,
      opacity: 1,
      vy: 0,
    };
  }

  private acquireFlash(): FlashFx | null {
    for (const f of this.flashes) {
      if (!f.active) return f;
    }
    if (this.flashes.length >= MAX_FLASHES) return null;
    const f = this.createFlash();
    this.flashes.push(f);
    return f;
  }

  private spawnFlash(
    x: number,
    y: number,
    z: number,
    color: number,
    from: number,
    to: number,
    dur: number,
    map: 'star' | 'glow' | 'ring' = 'star',
    ax = 1,
    ay = 1,
    opacity = 1,
    spin = 0,
    vy = 0,
    delay = 0,
    rotation = rand(-0.35, 0.35),
  ): void {
    const f = this.acquireFlash();
    if (!f) return;
    f.active = true;
    f.delay = delay;
    f.t = 0;
    f.dur = dur;
    f.from = from;
    f.to = to;
    f.ax = ax;
    f.ay = ay;
    f.opacity = opacity;
    f.spin = spin;
    f.rot = rotation;
    f.vy = vy;
    f.sprite.position.set(x, y, z);
    f.sprite.scale.set(from * ax, from * ay, 1);
    f.sprite.visible = true;
    f.mat.map = map === 'glow' ? this.tex.glow : map === 'ring' ? this.tex.ring : this.tex.star;
    f.mat.rotation = f.rot;
    this.setBrightColor(f.mat.color, color, 1.18);
    f.mat.opacity = 0;
  }

  private updateFlashes(dt: number): void {
    for (const f of this.flashes) {
      if (!f.active) continue;
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1);
      const e = 1 - (1 - u) * (1 - u);
      const scale = f.from + (f.to - f.from) * e;
      f.sprite.scale.set(scale * f.ax, scale * f.ay, 1);
      f.sprite.position.y += f.vy * dt;
      f.mat.rotation = f.rot + f.spin * f.t;
      f.mat.opacity = f.opacity * (1 - smooth01((u - 0.22) / 0.78));
      if (u >= 1) {
        f.active = false;
        f.sprite.visible = false;
      }
    }
  }

  // ------------------------------------------------------------------- bolts

  private createBolt(): BoltFx {
    const group = new THREE.Group();
    group.visible = false;
    this.root.add(group);

    const trailGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(TRAIL_SEQ * 4 * 3);
    const colors = new Float32Array(TRAIL_SEQ * 4 * 3);
    const indices = new Uint16Array((TRAIL_SEQ - 1) * 12);
    for (let i = 0; i < TRAIL_SEQ - 1; i++) {
      const a = i * 4;
      const k = i * 12;
      indices[k] = a;
      indices[k + 1] = a + 1;
      indices[k + 2] = a + 4;
      indices[k + 3] = a + 1;
      indices[k + 4] = a + 5;
      indices[k + 5] = a + 4;
      indices[k + 6] = a + 2;
      indices[k + 7] = a + 3;
      indices[k + 8] = a + 6;
      indices[k + 9] = a + 3;
      indices[k + 10] = a + 7;
      indices[k + 11] = a + 6;
    }
    const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
    trailGeo.setAttribute('position', posAttr);
    trailGeo.setAttribute('color', colAttr);
    trailGeo.setIndex(new THREE.BufferAttribute(indices, 1));
    trailGeo.setDrawRange(0, 0);

    const trailMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.frustumCulled = false;
    trail.renderOrder = 20;
    group.add(trail);

    const coreMat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 1,
    });
    const headCore = new THREE.Sprite(coreMat);
    headCore.renderOrder = 23;
    group.add(headCore);

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0.8,
    });
    const headGlow = new THREE.Sprite(glowMat);
    headGlow.renderOrder = 22;
    group.add(headGlow);

    return {
      active: false,
      t: 0,
      flight: 0.25,
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      ctrlX: 0,
      ctrlY: 0,
      ctrlZ: 0,
      lastX: 0,
      lastY: 0,
      lastZ: 0,
      group,
      trail,
      trailGeo,
      trailPosAttr: posAttr,
      trailColorAttr: colAttr,
      trailMat,
      headCore,
      headGlow,
      coreMat,
      glowMat,
      positions,
      colors,
      histX: new Float32Array(TRAIL_SEQ),
      histY: new Float32Array(TRAIL_SEQ),
      histZ: new Float32Array(TRAIL_SEQ),
      histWrite: 0,
      histCount: 0,
      emit: 0,
      arrived: false,
      base: SOLAR,
      alt: AETHER,
      coreScale: 0.6,
      width: 0.2,
    };
  }

  private acquireBolt(): BoltFx | null {
    for (const b of this.bolts) {
      if (!b.active) return b;
    }
    if (this.bolts.length >= MAX_BOLTS) return null;
    const b = this.createBolt();
    this.bolts.push(b);
    return b;
  }

  private pushBoltSample(b: BoltFx, x: number, y: number, z: number): void {
    const i = b.histWrite;
    b.histX[i] = x;
    b.histY[i] = y;
    b.histZ[i] = z;
    b.histWrite = (i + 1) % TRAIL_SEQ;
    if (b.histCount < TRAIL_SEQ) b.histCount++;
  }

  private updateBolts(dt: number): void {
    for (const b of this.bolts) {
      if (!b.active) continue;
      b.t += dt;

      let targetX = b.toX;
      let targetY = b.toY;
      let targetZ = b.toZ;

      const rawU = Math.min(1, b.t / b.flight);
      if (!b.arrived) {
        const u = 1 - (1 - rawU) * (1 - rawU);
        const iu = 1 - u;
        targetX = iu * iu * b.fromX + 2 * iu * u * b.ctrlX + u * u * b.toX;
        targetY = iu * iu * b.fromY + 2 * iu * u * b.ctrlY + u * u * b.toY;
        targetZ = iu * iu * b.fromZ + 2 * iu * u * b.ctrlZ + u * u * b.toZ;

        const dx = targetX - b.lastX;
        const dy = targetY - b.lastY;
        const dz = targetZ - b.lastZ;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > 0.0001) {
          const steps = clamp(Math.ceil(dist / 0.65), 1, 6);
          for (let s = 1; s <= steps; s++) {
            const f = s / steps;
            this.pushBoltSample(b, b.lastX + dx * f, b.lastY + dy * f, b.lastZ + dz * f);
          }
          b.lastX = targetX;
          b.lastY = targetY;
          b.lastZ = targetZ;
        }

        if (rawU < 1) {
          b.emit += dt;
          if (b.emit > 0.012) {
            b.emit = 0;
            // A dense spark tail guarantees the comet reads even when the
            // ribbon happens to be edge-on to the camera.
            for (let i = 0; i < 4; i++) {
              const f = Math.random();
              const px = b.lastX + dx * f + rand(-0.36, 0.36);
              const py = b.lastY + dy * f + rand(-0.36, 0.36);
              const pz = b.lastZ + dz * f + rand(-0.36, 0.36);
              const hex = i === 0 && Math.random() < 0.5 ? WARM_WHITE : Math.random() < 0.35 ? b.alt : b.base;
              this.starP(
                px,
                py,
                pz,
                rand(-0.55, 0.55),
                rand(-0.25, 0.8),
                rand(-0.55, 0.55),
                rand(0.35, 0.7),
                rand(0.26, 0.48),
                0,
                hex,
                rand(1.8, 2.3),
                0.35,
                0.7,
              );
              if (i === 0) {
                this.sparkP(
                  px,
                  py,
                  pz,
                  rand(-0.35, 0.35),
                  rand(-0.2, 0.5),
                  rand(-0.35, 0.35),
                  rand(0.35, 0.65),
                  rand(0.5, 0.8),
                  0,
                  hex,
                  rand(0.9, 1.2),
                  0.2,
                  0.5,
                );
              }
            }
          }
        }

        if (rawU >= 1) {
          b.arrived = true;
          this.spawnFlash(b.toX, b.toY + 0.1, b.toZ, b.base, 0.7, 1.9, 0.22, 'star', 1, 1, 0.9);
          this.spawnFlash(b.toX, b.toY + 0.1, b.toZ, b.alt, 0.9, 2.4, 0.35, 'glow', 1, 1, 0.55);
          this.runeP(b.toX, b.toY + 0.35, b.toZ, 0, 0.3, 0, 0.38, 0.85, b.base, 1.7, 0.5);
          for (let i = 0; i < 9; i++) {
            const a = Math.random() * TAU;
            const sp = rand(1.0, 3.8);
            this.starP(
              b.toX,
              b.toY + 0.2,
              b.toZ,
              Math.cos(a) * sp,
              rand(0.4, 2.6),
              Math.sin(a) * sp,
              rand(0.3, 0.65),
              rand(0.16, 0.34),
              0,
              i % 2 === 0 ? b.alt : WARM_WHITE,
              rand(1.9, 2.5),
              2.0,
              1.1,
            );
          }
          b.headCore.visible = false;
          b.headGlow.visible = false;
        }
      }

      if (!b.arrived) {
        b.headCore.position.set(targetX, targetY, targetZ);
        b.headGlow.position.set(targetX, targetY, targetZ);
        const pulse = 1 + 0.1 * Math.sin(b.t * 55);
        b.headCore.scale.setScalar(b.coreScale * pulse);
        b.headGlow.scale.setScalar(b.coreScale * 2.6 * pulse);
        b.coreMat.rotation = b.t * 2;
        b.coreMat.opacity = 1;
        b.glowMat.opacity = 0.75;
      }

      const fade = b.arrived || b.t > b.flight ? Math.max(0, 1 - Math.max(0, b.t - b.flight) / 0.32) : 1;
      this.buildBoltTrail(b, fade);
      b.headCore.visible = !b.arrived && fade > 0;
      b.headGlow.visible = !b.arrived && fade > 0;

      if (b.t > b.flight + 0.34) {
        b.active = false;
        b.group.visible = false;
        b.trailGeo.setDrawRange(0, 0);
      }
    }
  }

  private buildBoltTrail(b: BoltFx, fade: number): void {
    const n = b.histCount;
    if (n < 2 || fade <= 0) {
      b.trailGeo.setDrawRange(0, 0);
      return;
    }

    const start = (b.histWrite - n + TRAIL_SEQ) % TRAIL_SEQ;
    const pos = b.positions;
    const col = b.colors;
    _col.setHex(b.base);
    _col2.setHex(WARM_WHITE);

    for (let i = 0; i < n; i++) {
      const idx = (start + i) % TRAIL_SEQ;
      const prev = (start + (i > 0 ? i - 1 : 0)) % TRAIL_SEQ;
      const next = (start + (i < n - 1 ? i + 1 : n - 1)) % TRAIL_SEQ;
      const x = b.histX[idx];
      const y = b.histY[idx];
      const z = b.histZ[idx];
      _v.set(b.histX[next] - b.histX[prev], b.histY[next] - b.histY[prev], b.histZ[next] - b.histZ[prev]);
      if (_v.lengthSq() < 0.000001) _v.set(0, 1, 0);
      else _v.normalize();
      if (Math.abs(_v.y) > 0.93) _v2.set(1, 0, 0);
      else _v2.set(0, 1, 0);
      _v3.crossVectors(_v, _v2);
      if (_v3.lengthSq() < 0.000001) _v3.set(1, 0, 0);
      else _v3.normalize();
      _v2.crossVectors(_v, _v3).normalize();

      const tw = i * 0.26 + b.t * 7;
      const ct = Math.cos(tw);
      const st = Math.sin(tw);
      const sideX = _v3.x * ct + _v2.x * st;
      const sideY = _v3.y * ct + _v2.y * st;
      const sideZ = _v3.z * ct + _v2.z * st;
      // A second ribbon at 90 degrees keeps the comet legible from any angle.
      const side2X = -_v3.x * st + _v2.x * ct;
      const side2Y = -_v3.y * st + _v2.y * ct;
      const side2Z = -_v3.z * st + _v2.z * ct;
      const u = i / (n - 1);
      const taper = (0.16 + 0.84 * Math.pow(u, 0.62)) * (0.82 + 0.18 * Math.sin(i * 1.2 + b.t * 17));
      const w = b.width * taper * 0.5;
      const w2 = b.width * taper * 0.34;
      const k = i * 12;
      pos[k] = x - sideX * w;
      pos[k + 1] = y - sideY * w;
      pos[k + 2] = z - sideZ * w;
      pos[k + 3] = x + sideX * w;
      pos[k + 4] = y + sideY * w;
      pos[k + 5] = z + sideZ * w;
      pos[k + 6] = x - side2X * w2;
      pos[k + 7] = y - side2Y * w2;
      pos[k + 8] = z - side2Z * w2;
      pos[k + 9] = x + side2X * w2;
      pos[k + 10] = y + side2Y * w2;
      pos[k + 11] = z + side2Z * w2;

      _col.lerp(_col2, u * u * u * 0.9);
      const bright = (0.12 + 0.88 * Math.pow(u, 1.35)) * fade * 1.25;
      for (let j = 0; j < 4; j++) {
        col[k + j * 3] = _col.r * bright;
        col[k + j * 3 + 1] = _col.g * bright;
        col[k + j * 3 + 2] = _col.b * bright;
      }
    }

    b.trailGeo.setDrawRange(0, (n - 1) * 12);
    b.trailPosAttr.needsUpdate = true;
    b.trailColorAttr.needsUpdate = true;
  }

  // ------------------------------------------------------------------- beams

  private makeBeamMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uMid: { value: new THREE.Color(SOLAR) },
        uEdge: { value: new THREE.Color(AETHER) },
        uCore: { value: new THREE.Color(1, 0.96, 0.86) },
      },
      vertexShader: BEAM_VERTEX,
      fragmentShader: BEAM_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
  }

  private createBeam(): BeamFx {
    const group = new THREE.Group();
    group.visible = false;
    this.root.add(group);

    const outerMat = this.makeBeamMaterial();
    const outerPlanes: THREE.Mesh[] = [];
    const outer = new THREE.Mesh(this.beamGeo, outerMat);
    outer.renderOrder = 21;
    outer.frustumCulled = false;
    group.add(outer);
    outerPlanes.push(outer);

    const coreMat = new THREE.MeshBasicMaterial({
      color: WARM_WHITE,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      opacity: 0,
    });
    const core = new THREE.Mesh(this.beamGeo, coreMat);
    core.renderOrder = 22;
    core.frustumCulled = false;
    group.add(core);

    const streakMat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const streakSprites: THREE.Sprite[] = [];
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(streakMat);
      sp.renderOrder = 23;
      group.add(sp);
      streakSprites.push(sp);
    }

    return {
      active: false,
      t: 0,
      dur: 1.1,
      group,
      outerMat,
      outerPlanes,
      coreMat,
      core,
      streakMat,
      streakSprites,
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      perpX: 1,
      perpZ: 0,
      len: 1,
      width: 0.4,
      base: SOLAR,
      alt: AETHER,
      emit: 0,
    };
  }

  private acquireBeam(): BeamFx | null {
    for (const b of this.beams) {
      if (!b.active) return b;
    }
    if (this.beams.length >= MAX_BEAMS) return null;
    const b = this.createBeam();
    this.beams.push(b);
    return b;
  }

  private updateBeams(dt: number, elapsed: number): void {
    for (const b of this.beams) {
      if (!b.active) continue;
      b.t += dt;
      const u = clamp(b.t / b.dur, 0, 1);
      const opacity = smooth01(u / 0.09) * (1 - smooth01((u - 0.55) / 0.45));
      const grow = 0.72 + 0.28 * smooth01(u / 0.12);
      for (const mesh of b.outerPlanes) {
        mesh.scale.set(b.width * grow, b.len, b.width * grow);
      }
      b.core.scale.set(b.width * grow * 0.3, b.len, b.width * grow * 0.3);
      b.coreMat.opacity = opacity * 0.72;
      b.outerMat.uniforms.uTime.value = elapsed;
      b.outerMat.uniforms.uOpacity.value = opacity;
      b.streakMat.opacity = opacity * 0.78;
      for (let i = 0; i < b.streakSprites.length; i++) {
        const sp = b.streakSprites[i];
        const travel = (elapsed * 1.15 + i / b.streakSprites.length) % 1;
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 8 + i * 2.2);
        sp.position.y = b.len * (0.08 + travel * 0.84);
        sp.position.x = Math.sin(elapsed * 3.4 + i * 1.7) * b.width * 0.5;
        sp.scale.set(
          b.width * (2.4 + i * 0.42) * pulse,
          b.width * (0.34 + i * 0.07) * pulse,
          1,
        );
      }

      b.emit += dt;
      if (b.emit > 0.033) {
        b.emit = 0;
        const f = Math.random();
        const px = b.fromX + (b.toX - b.fromX) * f + b.perpX * rand(-b.width, b.width);
        const py = b.fromY + (b.toY - b.fromY) * f + rand(-b.width * 0.7, b.width * 0.7);
        const pz = b.fromZ + (b.toZ - b.fromZ) * f + b.perpZ * rand(-b.width, b.width);
        const hex = Math.random() < 0.3 ? b.alt : Math.random() < 0.25 ? WARM_WHITE : b.base;
        this.starP(
          px,
          py,
          pz,
          b.perpX * rand(-1.4, 1.4),
          rand(0.2, 1.4),
          b.perpZ * rand(-1.4, 1.4),
          rand(0.25, 0.6),
          rand(0.06, 0.17),
          0,
          hex,
          rand(1.8, 2.7),
          0.5,
          0.8,
        );
        if (Math.random() < 0.6) {
          this.sparkP(
            px,
            py,
            pz,
            b.perpX * rand(-1.0, 1.0),
            rand(0.2, 1.2),
            b.perpZ * rand(-1.0, 1.0),
            rand(0.3, 0.7),
            rand(0.04, 0.11),
            0,
            hex,
            rand(1.4, 2.2),
            1.0,
            1.0,
          );
        }
      }

      if (u >= 1) {
        b.active = false;
        b.group.visible = false;
        b.streakMat.opacity = 0;
      }
    }
  }

  // ----------------------------------------------------------------- meteors

  private createMeteor(): MeteorFx {
    const group = new THREE.Group();
    group.visible = false;
    this.root.add(group);

    const coreMat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 1,
    });
    const core = new THREE.Sprite(coreMat);
    core.renderOrder = 24;
    group.add(core);

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0.75,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.renderOrder = 23;
    group.add(glow);

    return {
      active: false,
      t: 0,
      fallDur: 0.72,
      impacted: false,
      impactAt: 0,
      group,
      core,
      glow,
      coreMat,
      glowMat,
      startX: 0,
      startY: 0,
      startZ: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      arcX: 0,
      arcZ: 0,
      radius: 4,
      base: EMBER,
      alt: SOLAR,
      emit: 0,
      smoke: 0,
      coreScale: 1,
    };
  }

  private acquireMeteor(): MeteorFx | null {
    for (const m of this.meteors) {
      if (!m.active) return m;
    }
    if (this.meteors.length >= MAX_METEORS) return null;
    const m = this.createMeteor();
    this.meteors.push(m);
    return m;
  }

  private updateMeteors(dt: number): void {
    for (const m of this.meteors) {
      if (!m.active) continue;
      m.t += dt;

      if (!m.impacted) {
        const u = clamp(m.t / m.fallDur, 0, 1);
        const e = u * u;
        const arc = Math.sin(Math.PI * u);
        const x = m.startX + (m.targetX - m.startX) * e + m.arcX * arc;
        const y = m.startY + (m.targetY - m.startY) * e;
        const z = m.startZ + (m.targetZ - m.startZ) * e + m.arcZ * arc;
        m.group.position.set(x, y, z);
        const pulse = 1 + 0.06 * Math.sin(m.t * 43);
        m.core.scale.setScalar(m.coreScale * pulse);
        m.glow.scale.setScalar(m.coreScale * 2.4 * pulse);
        m.coreMat.rotation = m.t * 1.5;

        m.emit += dt;
        if (m.emit > 0.01) {
          m.emit = 0;
          const trailHex = Math.random() < 0.32 ? WARM_WHITE : Math.random() < 0.4 ? m.alt : m.base;
          this.starP(
            x + rand(-0.22, 0.22),
            y + rand(-0.22, 0.22),
            z + rand(-0.22, 0.22),
            rand(-0.6, 0.6),
            rand(-0.2, 0.8),
            rand(-0.6, 0.6),
            rand(0.35, 0.8),
            rand(0.26, 0.52),
            0,
            trailHex,
            rand(1.9, 2.5),
            0.3,
            0.6,
          );
          this.sparkP(
            x + rand(-0.3, 0.3),
            y + rand(-0.3, 0.3),
            z + rand(-0.3, 0.3),
            rand(-0.4, 0.4),
            rand(-0.1, 0.6),
            rand(-0.4, 0.4),
            rand(0.3, 0.7),
            rand(0.4, 0.7),
            0,
            trailHex,
            rand(0.8, 1.2),
            0.2,
            0.5,
          );
        }
        m.smoke += dt;
        if (m.smoke > 0.045) {
          m.smoke = 0;
          this.smokeP(
            x + rand(-0.3, 0.3),
            y + rand(-0.3, 0.3),
            z + rand(-0.3, 0.3),
            rand(-0.5, 0.5),
            rand(0.1, 0.9),
            rand(-0.5, 0.5),
            rand(1.0, 1.9),
            rand(0.7, 1.3),
            rand(2.0, 3.6),
            Math.random() < 0.25 ? 0x49322c : ASH,
            rand(0.16, 0.24),
          );
          this.sparkP(
            x + rand(-0.4, 0.4),
            y + rand(-0.4, 0.4),
            z + rand(-0.4, 0.4),
            rand(-0.8, 0.8),
            rand(-0.2, 1.0),
            rand(-0.8, 0.8),
            rand(0.5, 1.1),
            rand(0.06, 0.16),
            0,
            Math.random() < 0.5 ? m.base : EMBER,
            rand(1.4, 2.2),
            0.5,
            0.8,
          );
        }

        if (u >= 1) {
          m.impacted = true;
          m.impactAt = m.t;
          m.core.visible = false;
          m.glow.visible = false;
          this.meteorBurst(m);
        }
      } else if (m.t > m.impactAt + 3.2) {
        m.active = false;
        m.group.visible = false;
      }
    }
  }

  private meteorBurst(m: MeteorFx): void {
    const x = m.targetX;
    const y = m.targetY;
    const z = m.targetZ;
    const r = m.radius;
    const alt = m.alt;

    this.spawnFlash(x, y + 0.5, z, m.base, 1.6, 5.5 + r * 0.6, 0.55, 'star', 1, 1, 0.95);
    this.spawnFlash(x, y + 0.7, z, WARM_WHITE, 1.0, 3.6, 0.3, 'glow', 1, 1, 0.85);
    this.spawnFlash(x, y + 0.8, z, m.base, 1.0 + r * 0.3, 2.4 + r * 0.55, 0.7, 'glow', 1.15, 1.15, 0.32);
    _v.set(x, y, z);
    this.spawnRing('rune', _v, {
      color: m.base,
      from: 0.4,
      to: r * 1.25,
      duration: 1.3,
      opacity: 0.9,
      spin: 0.8,
      fadeIn: 0.04,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', _v, {
      color: alt,
      from: 0.15,
      to: r * 1.7,
      duration: 0.8,
      opacity: 0.8,
      fadeIn: 0.02,
      fadeOut: 0.65,
    });
    this.spawnRing('ring', _v, {
      color: m.base,
      from: 0.2,
      to: r * 2.1,
      duration: 1.1,
      opacity: 0.4,
      delay: 0.1,
      fadeIn: 0.03,
      fadeOut: 0.7,
    });
    this.spawnRing('scorch', _v, {
      color: 0xffffff,
      from: r * 0.55,
      to: r * 1.15,
      duration: 2.6,
      opacity: 0.55,
      fadeIn: 0.02,
      fadeOut: 0.7,
      lift: 0.014,
    });
    this.runeP(x, y + 0.9, z, 0, 0.5, 0, 0.7, 1.5, m.base, 2.1, rand(-1, 1));

    const shardBase = m.base === EMBER ? EMBER_BODY : m.base;
    const shardAlt = m.alt === SOLAR ? SOLAR_BODY : m.alt;
    const shardCount = clamp(Math.round(22 + r * 2), 24, 48);
    for (let i = 0; i < shardCount; i++) {
      const sh = this.shardField.acquire();
      if (!sh) break;
      const a = Math.random() * TAU;
      const rr = rand(0, r * 0.4);
      sh.x = x + Math.cos(a) * rr;
      sh.y = y + 0.1;
      sh.z = z + Math.sin(a) * rr;
      const sp = rand(3, 9) * (0.7 + r * 0.06);
      sh.vx = Math.cos(a) * sp;
      sh.vz = Math.sin(a) * sp;
      sh.vy = rand(4, 11);
      sh.life = rand(1.2, 2.1);
      sh.maxLife = sh.life;
      sh.delay = rand(0, 0.1);
      sh.size = rand(0.4, 0.85) * (0.7 + r * 0.06);
      sh.gravity = 11;
      sh.drag = 0.35;
      sh.sx = rand(-11, 11);
      sh.sy = rand(-11, 11);
      sh.sz = rand(-11, 11);
      this.setBrightColor(_col, i % 5 === 0 ? WARM_WHITE : i % 3 === 0 ? shardAlt : shardBase, 0.85);
      sh.cr = _col.r;
      sh.cg = _col.g;
      sh.cb = _col.b;
    }

    for (let i = 0; i < 110; i++) {
      const a = Math.random() * TAU;
      const sp = rand(2, 10) * (0.7 + r * 0.04);
      this.sparkP(
        x + Math.cos(a) * rand(0, 0.6),
        y + rand(0.1, 0.8),
        z + Math.sin(a) * rand(0, 0.6),
        Math.cos(a) * sp,
        rand(1, 7),
        Math.sin(a) * sp,
        rand(0.5, 1.5),
        rand(0.06, 0.2),
        0,
        i % 6 === 0 ? WARM_WHITE : i % 3 === 0 ? alt : m.base,
        rand(1.6, 2.6),
        rand(6, 12),
        0.9,
      );
    }

    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU;
      this.smokeP(
        x + Math.cos(a) * rand(0.2, r * 0.7),
        y + rand(0.2, 1.4),
        z + Math.sin(a) * rand(0.2, r * 0.7),
        Math.cos(a) * rand(0.4, 2.2),
        rand(0.7, 2.0),
        Math.sin(a) * rand(0.4, 2.2),
        rand(1.6, 3.0),
        rand(0.7, 1.4),
        rand(2.2, 4.0),
        i % 4 === 0 ? 0x3f2a24 : ASH,
        rand(0.12, 0.22),
      );
    }
  }

  // ---------------------------------------------------------------- pillars

  private makePillarMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uLow: { value: new THREE.Color(SOLAR) },
        uHigh: { value: new THREE.Color(AETHER) },
        uCore: { value: new THREE.Color(1, 0.97, 0.88) },
      },
      vertexShader: SHAFT_VERTEX,
      fragmentShader: PILLAR_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
  }

  private createPillar(): PillarFx {
    const group = new THREE.Group();
    group.visible = false;
    this.root.add(group);

    const mat = this.makePillarMaterial();
    const planes: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const plane = new THREE.Mesh(this.shaftGeo, mat);
      plane.rotation.y = (i / 3) * Math.PI + (i === 2 ? 0.4 : 0);
      plane.renderOrder = 20 + i;
      plane.frustumCulled = false;
      group.add(plane);
      planes.push(plane);
    }

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const glowSprites: THREE.Sprite[] = [];
    for (let i = 0; i < 2; i++) {
      const sp = new THREE.Sprite(glowMat);
      sp.renderOrder = 19;
      group.add(sp);
      glowSprites.push(sp);
    }

    return {
      active: false,
      t: 0,
      dur: 2,
      group,
      mat,
      planes,
      glowMat,
      glowSprites,
      height: 8,
      radius: 1,
      base: SOLAR,
      alt: AETHER,
      kind: 'levelUp',
      emit: 0,
      petal: 0,
      glyph: 0,
    };
  }

  private acquirePillar(): PillarFx | null {
    for (const p of this.pillars) {
      if (!p.active) return p;
    }
    if (this.pillars.length >= MAX_PILLARS) return null;
    const p = this.createPillar();
    this.pillars.push(p);
    return p;
  }

  private spawnPillar(kind: 'levelUp' | 'waystone', at: THREE.Vector3): void {
    if (this.disposed) return;
    const p = this.acquirePillar();
    if (!p) {
      this.spawnFlash(at.x, at.y + 1, at.z, SOLAR, 1.2, 4, 0.7, 'glow', 0.6, 2, 0.6);
      return;
    }

    const isWaystone = kind === 'waystone';
    const base = SOLAR;
    const alt = isWaystone ? AETHER : PALE_GOLD;
    p.active = true;
    p.t = 0;
    p.dur = isWaystone ? 3.3 : 2.05;
    p.kind = kind;
    p.height = isWaystone ? 25 : 8.5;
    p.radius = isWaystone ? 2.4 : 0.85;
    p.base = base;
    p.alt = alt;
    p.emit = 0;
    p.petal = 0;
    p.glyph = 0;
    p.group.position.set(at.x, at.y, at.z);
    p.group.visible = true;

    for (let i = 0; i < p.planes.length; i++) {
      const w = i === 2 ? p.radius * 1.0 : p.radius * 2.2;
      p.planes[i].scale.set(w, p.height, 1);
    }
    p.planes[0].rotation.y = rand(0, TAU);
    p.planes[1].rotation.y = p.planes[0].rotation.y + Math.PI / 2;
    p.planes[2].rotation.y = p.planes[0].rotation.y + Math.PI / 4;

    _col.setHex(base);
    _col2.setHex(alt);
    p.mat.uniforms.uLow.value.copy(_col);
    p.mat.uniforms.uHigh.value.copy(_col2);
    p.mat.uniforms.uCore.value.setRGB(1, 0.97, 0.88);
    p.mat.uniforms.uOpacity.value = 0;
    p.mat.uniforms.uTime.value = 0;

    p.glowSprites[0].position.set(0, p.height * 0.23, 0);
    p.glowSprites[0].scale.set(p.radius * 3.8, p.height * 0.5, 1);
    p.glowSprites[1].position.set(0, p.height * 0.62, 0);
    p.glowSprites[1].scale.set(p.radius * 4.6, p.height * 0.55, 1);
    this.setBrightColor(p.glowMat.color, base, 1.0);
    p.glowMat.opacity = 0;

    this.spawnFlash(at.x, at.y + 0.4, at.z, base, 0.8, isWaystone ? 4.5 : 2.4, 0.5, 'star', 1, 1, 0.9);
    this.spawnFlash(at.x, at.y + 0.25, at.z, alt, 0.3, isWaystone ? 5.5 : 2.8, 1.0, 'ring', 1, 1, 0.5);

    if (isWaystone) {
      this.spawnRing('rune', at, {
        color: base,
        from: 1.2,
        to: 5.6,
        duration: 3.1,
        opacity: 0.8,
        spin: 0.28,
        fadeIn: 0.05,
        fadeOut: 0.6,
      });
      this.spawnRing('rune', at, {
        color: alt,
        from: 0.5,
        to: 4.0,
        duration: 2.8,
        opacity: 0.55,
        spin: -0.45,
        delay: 0.12,
        fadeIn: 0.06,
        fadeOut: 0.65,
      });
      this.spawnRing('rune', at, {
        color: PALE_GOLD,
        from: 0.3,
        to: 7.2,
        duration: 3.3,
        opacity: 0.35,
        spin: 0.14,
        delay: 0.25,
        fadeIn: 0.08,
        fadeOut: 0.7,
      });
      this.spawnRing('ring', at, {
        color: WARM_WHITE,
        from: 0.2,
        to: 7.6,
        duration: 1.3,
        opacity: 0.75,
        fadeIn: 0.03,
        fadeOut: 0.7,
      });
      this.spawnRing('ring', at, {
        color: base,
        from: 0.1,
        to: 9.5,
        duration: 1.8,
        opacity: 0.35,
        delay: 0.18,
        fadeIn: 0.04,
        fadeOut: 0.7,
      });

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.2;
        const rr = rand(1.2, 2.7);
        this.runeP(
          at.x + Math.cos(a) * rr,
          at.y + 0.4,
          at.z + Math.sin(a) * rr,
          Math.cos(a) * 0.1,
          0.35,
          Math.sin(a) * 0.1,
          rand(1.6, 2.4),
          rand(0.9, 1.5),
          i % 2 === 0 ? base : alt,
          1.7,
          rand(-0.5, 0.5),
        );
      }

      for (let i = 0; i < 18; i++) {
        const a = Math.random() * TAU;
        const rr = rand(0.4, 2.6);
        const pte = this.petalP(
          at.x + Math.cos(a) * rr,
          at.y + rand(0.2, 2.4),
          at.z + Math.sin(a) * rr,
          rand(-0.4, 0.4),
          rand(0.5, 1.4),
          rand(-0.4, 0.4),
          rand(2.0, 3.3),
          rand(0.3, 0.6),
          rand(0.08, 0.2),
          i % 3 === 0 ? alt : i % 2 === 0 ? base : WARM_WHITE,
          rand(1.1, 1.6),
          0.15,
          0.3,
        );
        if (pte) {
          pte.orbit = rand(-0.4, 0.4);
          pte.cx = at.x;
          pte.cz = at.z;
          pte.delay = rand(0, 1.4);
        }
      }

      this.spawnFlash(at.x, at.y + 8.5, at.z, base, 1.2, 3.2, 1.7, 'star', 0.7, 2.6, 0.4, 0, 0.2, 0.3);
    } else {
      this.spawnRing('rune', at, {
        color: base,
        from: 0.25,
        to: 2.3,
        duration: 1.35,
        opacity: 0.9,
        spin: 0.9,
        fadeIn: 0.04,
        fadeOut: 0.6,
      });
      this.spawnRing('ring', at, {
        color: alt,
        from: 0.15,
        to: 3.0,
        duration: 0.75,
        opacity: 0.75,
        fadeIn: 0.03,
        fadeOut: 0.65,
      });

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        this.runeP(
          at.x + Math.cos(a) * 1.55,
          at.y + 0.3,
          at.z + Math.sin(a) * 1.55,
          Math.cos(a) * 0.2,
          0.55,
          Math.sin(a) * 0.2,
          1.9,
          rand(0.9, 1.35),
          i % 2 === 0 ? base : alt,
          1.65,
          rand(-0.8, 0.8),
        );
      }

      this.spawnFlash(at.x, at.y + 6.0, at.z, WARM_WHITE, 0.5, 1.8, 1.1, 'star', 1, 1, 0.4, 0, 0.2, 0.25);
    }
  }

  private updatePillars(dt: number, elapsed: number): void {
    for (const p of this.pillars) {
      if (!p.active) continue;
      p.t += dt;
      const u = clamp(p.t / p.dur, 0, 1);
      const opacity = smooth01(u / 0.09) * (1 - smooth01((u - 0.58) / 0.42));
      p.mat.uniforms.uTime.value = elapsed;
      p.mat.uniforms.uOpacity.value = opacity;
      p.glowMat.opacity = opacity * 0.14;

      p.emit += dt;
      if (p.emit > (p.kind === 'waystone' ? 0.04 : 0.06)) {
        p.emit = 0;
        const count = p.kind === 'waystone' ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const a = Math.random() * TAU;
          const rr = p.radius * rand(0.1, 1.5);
          const hex = Math.random() < 0.4 ? p.alt : Math.random() < 0.25 ? WARM_WHITE : p.base;
          const pp = this.starP(
            p.group.position.x + Math.cos(a) * rr,
            p.group.position.y + rand(0.05, 0.5),
            p.group.position.z + Math.sin(a) * rr,
            Math.cos(a) * rand(0.1, 0.7),
            rand(p.kind === 'waystone' ? 1.4 : 0.8, p.kind === 'waystone' ? 4.6 : 2.6),
            Math.sin(a) * rand(0.1, 0.7),
            rand(0.9, 1.9),
            rand(0.15, 0.34),
            0,
            hex,
            rand(1.6, 2.1),
            0,
            0.3,
          );
          if (pp) {
            pp.orbit = rand(-0.4, 0.4);
            pp.cx = p.group.position.x;
            pp.cz = p.group.position.z;
          }
        }
      }

      if (p.kind === 'waystone') {
        p.petal += dt;
        if (p.petal > 0.11) {
          p.petal = 0;
          const a = Math.random() * TAU;
          const rr = p.radius * rand(0.6, 2.6);
          const pte = this.petalP(
            p.group.position.x + Math.cos(a) * rr,
            p.group.position.y + rand(0.1, 1.4),
            p.group.position.z + Math.sin(a) * rr,
            Math.cos(a) * rand(0.1, 0.6),
            rand(0.4, 1.2),
            Math.sin(a) * rand(0.1, 0.6),
            rand(1.8, 3.2),
            rand(0.3, 0.6),
            rand(0.08, 0.2),
            Math.random() < 0.35 ? WARM_WHITE : Math.random() < 0.5 ? p.alt : p.base,
            rand(1.0, 1.5),
            0.1,
            0.3,
          );
          if (pte) {
            pte.orbit = rand(-0.5, 0.5);
            pte.cx = p.group.position.x;
            pte.cz = p.group.position.z;
          }
        }

        p.glyph += dt;
        if (p.glyph > 0.42 && u < 0.72) {
          p.glyph = 0;
          const a = Math.random() * TAU;
          const rr = p.radius * rand(1.5, 2.6);
          this.runeP(
            p.group.position.x + Math.cos(a) * rr,
            p.group.position.y + rand(0.4, 1.4),
            p.group.position.z + Math.sin(a) * rr,
            Math.cos(a) * 0.2,
            0.35,
            Math.sin(a) * 0.2,
            1.3,
            rand(0.8, 1.3),
            Math.random() < 0.5 ? p.alt : p.base,
            1.6,
            rand(-0.5, 0.5),
          );
        }
      }

      if (u >= 1) {
        p.active = false;
        p.group.visible = false;
      }
    }
  }

  // ----------------------------------------------------------------- storms

  private createStorm(): StormFx {
    const group = new THREE.Group();
    group.visible = false;
    this.root.add(group);

    const flareMat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const flare = new THREE.Sprite(flareMat);
    flare.renderOrder = 24;
    group.add(flare);

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const flareGlow = new THREE.Sprite(glowMat);
    flareGlow.renderOrder = 22;
    group.add(flareGlow);

    const streakMat = new THREE.SpriteMaterial({
      map: this.tex.star,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      opacity: 0,
    });
    const streak = new THREE.Sprite(streakMat);
    streak.renderOrder = 23;
    group.add(streak);

    return {
      active: false,
      t: 0,
      dur: 4.2,
      group,
      flare,
      flareGlow,
      streak,
      flareMat,
      glowMat,
      streakMat,
      base: EMBER,
      alt: SOLAR,
      emit: 0,
      smoke: 0,
    };
  }

  private acquireStorm(): StormFx | null {
    for (const s of this.storms) {
      if (!s.active) return s;
    }
    if (this.storms.length >= MAX_STORMS) return null;
    const s = this.createStorm();
    this.storms.push(s);
    return s;
  }

  private spawnStorm(at: THREE.Vector3): void {
    if (this.disposed) return;
    const s = this.acquireStorm();
    if (!s) {
      this.spawnFlash(at.x, at.y + 4, at.z, EMBER, 3, 10, 1.2, 'star', 1, 1, 0.7);
      return;
    }
    s.active = true;
    s.t = 0;
    s.dur = 4.2;
    s.group.position.set(at.x, at.y, at.z);
    s.group.visible = true;
    s.base = EMBER;
    s.alt = SOLAR;
    s.emit = 0;
    s.smoke = 0;

    s.flare.position.set(0, 7.2, 0);
    s.flareGlow.position.set(0, 7.0, 0);
    s.streak.position.set(0, 8.2, 0);
    s.flare.scale.setScalar(3);
    s.flareGlow.scale.setScalar(8);
    s.streak.scale.set(6, 21, 1);
    s.flareMat.rotation = 0.2;
    this.setBrightColor(s.flareMat.color, SOLAR, 1.2);
    this.setBrightColor(s.glowMat.color, EMBER, 1.0);
    this.setBrightColor(s.streakMat.color, SOLAR, 0.95);
    s.flareMat.opacity = 0;
    s.glowMat.opacity = 0;
    s.streakMat.opacity = 0;

    this.spawnRing('rune', at, {
      color: EMBER,
      from: 1.2,
      to: 15,
      duration: 2.2,
      opacity: 0.8,
      spin: 0.22,
      fadeIn: 0.06,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', at, {
      color: SOLAR,
      from: 0.6,
      to: 19,
      duration: 1.5,
      opacity: 0.65,
      fadeIn: 0.03,
      fadeOut: 0.7,
    });
    this.spawnRing('rune', at, {
      color: SOLAR,
      from: 0.8,
      to: 11,
      duration: 2.8,
      opacity: 0.55,
      spin: -0.16,
      delay: 0.3,
      fadeIn: 0.06,
      fadeOut: 0.7,
    });
    this.spawnRing('scorch', at, {
      color: 0xffffff,
      from: 2.2,
      to: 4.4,
      duration: 4.0,
      opacity: 0.45,
      fadeIn: 0.05,
      fadeOut: 0.7,
      lift: 0.012,
    });
    this.spawnFlash(at.x, at.y + 5, at.z, EMBER, 2.5, 10, 1.6, 'glow', 1, 1, 0.55, 0, 0.1);
    this.spawnFlash(at.x, at.y + 8, at.z, SOLAR, 1.0, 3.0, 2.0, 'ring', 1, 1, 0.3, 0.1);

    for (let i = 0; i < 22; i++) {
      const a = Math.random() * TAU;
      const rr = rand(1.5, 7.5);
      const p = this.glowP(
        at.x + Math.cos(a) * rr,
        at.y + rand(0.2, 1.4),
        at.z + Math.sin(a) * rr,
        -Math.sin(a) * rand(1.5, 3.5),
        rand(1.0, 2.8),
        Math.cos(a) * rand(1.5, 3.5),
        rand(1.8, 3.0),
        rand(0.25, 0.55),
        rand(0.02, 0.1),
        i % 3 === 0 ? SOLAR : EMBER,
        rand(1.1, 1.6),
        -0.1,
        0.3,
      );
      if (p) {
        p.orbit = rand(-0.5, 0.5);
        p.cx = at.x;
        p.cz = at.z;
        p.delay = rand(0, 0.9);
      }
    }
  }

  private updateStorms(dt: number, elapsed: number): void {
    for (const s of this.storms) {
      if (!s.active) continue;
      s.t += dt;
      const u = clamp(s.t / s.dur, 0, 1);
      const env = smooth01(u / 0.1) * (1 - smooth01((u - 0.62) / 0.38));
      const flareGrow = 3 + 10 * smooth01(u / 0.35);
      s.flare.scale.setScalar(flareGrow);
      s.flareGlow.scale.setScalar(8 + 18 * smooth01(u / 0.3));
      s.flareMat.rotation = 0.2 + elapsed * 0.035;
      s.flareMat.opacity = env * 0.55;
      s.glowMat.opacity = env * 0.3;
      s.streakMat.opacity = env * 0.18;

      s.emit += dt;
      if (s.emit > 0.018 && u < 0.9) {
        s.emit = 0;
        const n = 3;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const rr = 2 + Math.pow(Math.random(), 1.7) * 16;
          const px = s.group.position.x + Math.cos(a) * rr;
          const pz = s.group.position.z + Math.sin(a) * rr;
          const py = s.group.position.y + rand(0.2, 6);
          const tangent = rand(2.0, 5.0) * (Math.random() < 0.5 ? -1 : 1);
          const hex = i % 3 === 0 ? s.alt : i % 4 === 0 ? WARM_WHITE : s.base;
          const p = this.glowP(
            px,
            py,
            pz,
            -Math.sin(a) * tangent,
            rand(0.3, 1.8),
            Math.cos(a) * tangent,
            rand(1.5, 3.0),
            rand(0.1, 0.3),
            0,
            hex,
            rand(1.3, 1.9),
            -0.12,
            0.25,
          );
          if (p) {
            p.orbit = rand(-0.45, 0.45);
            p.cx = s.group.position.x;
            p.cz = s.group.position.z;
          }
          if (Math.random() < 0.3) {
            this.starP(
              px,
              py,
              pz,
              -Math.sin(a) * tangent * 0.5,
              rand(0.6, 1.9),
              Math.cos(a) * tangent * 0.5,
              rand(0.5, 1.2),
              rand(0.16, 0.32),
              0,
              hex,
              rand(1.6, 2.2),
              0.3,
              0.4,
            );
          }
        }
      }

      s.smoke += dt;
      if (s.smoke > 0.08 && u < 0.9) {
        s.smoke = 0;
        const a = Math.random() * TAU;
        const rr = rand(2, 14);
        this.smokeP(
          s.group.position.x + Math.cos(a) * rr,
          s.group.position.y + rand(0.2, 3.2),
          s.group.position.z + Math.sin(a) * rr,
          Math.cos(a) * rand(0.2, 1.2),
          rand(0.5, 1.6),
          Math.sin(a) * rand(0.2, 1.2),
          rand(1.8, 3.4),
          rand(0.9, 1.8),
          rand(2.4, 4.6),
          Math.random() < 0.35 ? 0x2b2026 : ASH,
          rand(0.16, 0.24),
        );
      }

      if (u >= 1) {
        s.active = false;
        s.group.visible = false;
      }
    }
  }

  /** A glow particle; same field as sparkP but semantically for embers. */
  private glowP(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    hex: number,
    brightness: number,
    gravity: number,
    drag: number,
  ): Particle | null {
    return this.sparkP(x, y, z, vx, vy, vz, life, size0, size1, hex, brightness, gravity, drag);
  }
}
