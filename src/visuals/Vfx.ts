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

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const TRAIL_SEQ = 56;

const MAX_RINGS = 28;
const MAX_FLASHES = 32;
const MAX_BOLTS = 4;
const MAX_BEAMS = 3;
const MAX_METEORS = 3;
const MAX_PILLARS = 3;
const MAX_STORMS = 2;

const _col = new THREE.Color();
const _col2 = new THREE.Color();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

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
  progress: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  headX: number;
  headY: number;
  headZ: number;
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
  coreMat: THREE.ShaderMaterial;
  outerPlanes: THREE.Mesh[];
  corePlanes: THREE.Mesh[];
  streakMat: THREE.SpriteMaterial;
  streakSprites: THREE.Sprite[];
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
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
}

interface FlashOptions {
  map?: 'star' | 'glow' | 'ring';
  ax?: number;
  ay?: number;
  opacity?: number;
  spin?: number;
  vy?: number;
  delay?: number;
}

const SHAFT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uMid;
  uniform vec3 uEdge;
  uniform vec3 uCore;
  varying vec2 vUv;
  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float radial = max(0.0, 1.0 - across);
    float y = vUv.y;
    float ends = smoothstep(0.0, 0.04, y) * (1.0 - smoothstep(0.94, 1.0, y));
    float band = 0.72 + 0.28 * sin(y * 44.0 - uTime * 10.0 + sin(across * 9.0 + uTime * 2.0) * 1.8);
    float moving = 0.58 + 0.42 * pow(max(0.0, sin(y * 12.0 - uTime * 3.1 + across * 4.0)), 3.0);
    float body = pow(radial, 1.65) * ends * band * moving;
    float core = pow(radial, 9.0) * ends;
    vec3 col = mix(uEdge, uMid, smoothstep(0.0, 0.8, radial));
    col = mix(col, uCore, core);
    col += uCore * core * 0.55;
    gl_FragColor = vec4(col * (body * 1.45 + core * 1.9) * uOpacity, 1.0);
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
    float core = pow(radial, 7.0) * bottom * top;
    vec3 col = mix(uLow, uHigh, smoothstep(0.0, 0.85, y));
    col = mix(col, uCore, core);
    gl_FragColor = vec4(col * (body * 1.25 + core * 1.85) * uOpacity, 1.0);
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

  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'SpellVfx';
    scene.add(this.root);

    this.tex = createVfxTextures();
    this.ringGeo = new THREE.PlaneGeometry(1, 1);
    this.shaftGeo = new THREE.PlaneGeometry(1, 1);
    this.shaftGeo.translate(0, 0.5, 0);

    this.glowField = new ParticleField(this.tex.glow, 1000, THREE.AdditiveBlending, 1, true, 20);
    this.starField = new ParticleField(this.tex.star, 450, THREE.AdditiveBlending, 1, true, 21);
    this.petalField = new ParticleField(this.tex.petal, 400, THREE.AdditiveBlending, 1, true, 20);
    this.smokeField = new ParticleField(this.tex.smoke, 260, THREE.NormalBlending, 1, true, 26);
    this.runeField = new ParticleField(this.tex.glyphs, 96, THREE.AdditiveBlending, 0.5, true, 22);
    this.shardField = new ShardField(150);

    this.root.add(
      this.glowField.points,
      this.starField.points,
      this.petalField.points,
      this.runeField.points,
      this.smokeField.points,
      this.shardField.mesh,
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

    this.glowField.update(step);
    this.starField.update(step);
    this.petalField.update(step);
    this.smokeField.update(step);
    this.runeField.update(step);
    this.shardField.update(step);
  }

  // ------------------------------------------------------------------ spells

  bolt(from: THREE.Vector3, to: THREE.Vector3, color = SOLAR): void {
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

    b.progress = 0;
    b.lastX = from.x;
    b.lastY = from.y;
    b.lastZ = from.z;
    b.headX = from.x;
    b.headY = from.y;
    b.headZ = from.z;
    b.histWrite = 0;
    b.histCount = 0;
    b.emit = 0;
    b.arrived = false;
    b.base = color;
    b.alt = this.altFor(color);
    b.coreScale = 0.5 + clamp(dist * 0.008, 0, 0.55);
    b.width = 0.16 + clamp(dist * 0.006, 0, 0.18);

    this.pushBoltSample(b, from.x, from.y, from.z);
    b.group.visible = true;
    b.trailGeo.setDrawRange(0, 0);
    b.trailMat.opacity = 1;

    this.setBrightColor(b.coreMat.color, WARM_WHITE, 2.4);
    this.setBrightColor(b.glowMat.color, color, 1.9);
    b.headCore.visible = true;
    b.headGlow.visible = true;
    b.headCore.position.set(from.x, from.y, from.z);
    b.headGlow.position.set(from.x, from.y, from.z);
    b.headCore.scale.setScalar(b.coreScale);
    b.headGlow.scale.setScalar(b.coreScale * 2.6);
    b.coreMat.opacity = 1;
    b.glowMat.opacity = 0.75;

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
    this.spawnFlash(x, y + 0.35 * s, z, color, 1.4 * s, 3.8 * s, 0.65, 'ring', 1, 1, 0.48);

    this.runeP(x, y + 0.5 * s, z, 0, 0.45 * s, 0, 0.6, 1.35 * s, color, 2.1, rand(-1.2, 1.2));

    const sparks = Math.round(46 * s);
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
        rand(0.05, 0.17) * s,
        0,
        hex,
        rand(1.7, 2.6),
        rand(6.5, 10),
        1.3,
      );
    }

    for (let i = 0; i < Math.round(10 * s); i++) {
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
        rand(0.08, 0.22) * s,
        rand(0.01, 0.06),
        i % 3 === 0 ? EMBER : color,
        rand(1.4, 2.2),
        1.4,
        0.9,
      );
    }

    for (let i = 0; i < Math.round(9 * s); i++) {
      const a = Math.random() * TAU;
      const sp = rand(3, 8) * s;
      this.starP(
        x,
        y + 0.3 * s,
        z,
        Math.cos(a) * sp,
        rand(1, 5) * s,
        Math.sin(a) * sp,
        rand(0.25, 0.55),
        rand(0.16, 0.4) * s,
        0,
        i % 3 === 0 ? alt : WARM_WHITE,
        2.4,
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
        rand(1.4, 2.6) * s,
        i % 4 === 0 ? 0x2c2530 : ASH,
        rand(0.12, 0.22),
      );
    }

    if (s > 1.1) {
      this.spawnRing('scorch', at, {
        color: 0xffffff,
        from: 0.6 * s,
        to: 1.15 * s,
        duration: 2.2,
        opacity: 0.42,
        fadeIn: 0.02,
        fadeOut: 0.75,
        lift: 0.014,
      });
    }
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
    this.spawnFlash(x, y + 0.45, z, color, 0.6 + r * 0.25, 2.0 + r * 0.95, 0.8, 'ring', 1, 1, 0.6);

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
      sh.size = rand(0.35, 0.7) * (0.7 + r * 0.08);
      sh.gravity = 8.5;
      sh.drag = 0.45;
      sh.sx = rand(-9, 9);
      sh.sy = rand(-9, 9);
      sh.sz = rand(-9, 9);
      const hex = i % 6 === 0 ? WARM_WHITE : i % 3 === 0 ? alt : color;
      this.setBrightColor(_col, hex, 2.2);
      sh.cr = _col.r;
      sh.cg = _col.g;
      sh.cb = _col.b;
    }

    const petals = Math.round(20 + r * 2.2);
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
        rand(1.4, 2.5),
        rand(0.2, 0.45) * (0.8 + r * 0.05),
        rand(0.08, 0.25),
        i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? alt : color,
        rand(1.2, 1.9),
        0.35,
        0.35,
      );
      if (p) {
        p.orbit = rand(-0.9, 0.9);
        p.cx = x;
        p.cz = z;
      }
    }

    for (let i = 0; i < 64; i++) {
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
        rand(0.05, 0.18),
        rand(0, 0.03),
        i % 5 === 0 ? WARM_WHITE : i % 3 === 0 ? alt : color,
        rand(1.6, 2.5),
        4.5,
        0.9,
      );
    }

    for (let i = 0; i < 26; i++) {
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
        rand(0.12, 0.32),
        0,
        i % 4 === 0 ? alt : WARM_WHITE,
        rand(1.9, 2.8),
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
        0.85,
        0.7 + r * 0.06,
        i % 2 === 0 ? color : alt,
        2.0,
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
        rand(0.1, 0.18),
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
    b.dirX = _v.x;
    b.dirY = _v.y;
    b.dirZ = _v.z;
    b.len = len;
    b.base = color;
    b.alt = this.altFor(color);
    b.width = 0.32 + clamp(len * 0.007, 0, 0.3);
    b.emit = 0;

    _v2.set(-_v.z, 0, _v.x);
    if (_v2.lengthSq() < 0.0001) _v2.set(1, 0, 0);
    _v2.normalize();
    b.perpX = _v2.x;
    b.perpZ = _v2.z;

    b.group.position.copy(from);
    b.group.quaternion.setFromUnitVectors(UP, _v);
    b.group.visible = true;

    for (const plane of b.outerPlanes) {
      plane.scale.set(b.width * 2.2, len, 1);
    }
    for (const plane of b.corePlanes) {
      plane.scale.set(b.width * 0.72, len, 1);
    }

    _col.setHex(color);
    _col2.setHex(this.altFor(color));
    b.outerMat.uniforms.uMid.value.copy(_col);
    b.outerMat.uniforms.uEdge.value.copy(_col2);
    b.outerMat.uniforms.uCore.value.setRGB(1.0, 0.94, 0.82);
    b.outerMat.uniforms.uOpacity.value = 0;
    b.outerMat.uniforms.uTime.value = 0;

    b.coreMat.uniforms.uMid.value.setRGB(1.0, 0.9, 0.72);
    b.coreMat.uniforms.uEdge.value.copy(_col);
    b.coreMat.uniforms.uCore.value.setRGB(1.0, 0.98, 0.9);
    b.coreMat.uniforms.uOpacity.value = 0;
    b.coreMat.uniforms.uTime.value = 0;

    this.setBrightColor(b.streakMat.color, color, 1.8);
    b.streakMat.opacity = 0;
    for (let i = 0; i < b.streakSprites.length; i++) {
      const f = 0.26 + i * 0.25;
      const sp = b.streakSprites[i];
      sp.position.set(0, len * f, 0);
      sp.scale.set(b.width * rand(2.2, 5.2), b.width * rand(0.5, 1.0), 1);
      sp.material.rotation = rand(-0.4, 0.4);
    }

    this.spawnRing('rune', to, {
      color: b.alt,
      from: 0.2,
      to: 2.2,
      duration: 0.9,
      opacity: 0.6,
      spin: 1.3,
      fadeIn: 0.05,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', to, {
      color,
      from: 0.1,
      to: 3.1,
      duration: 0.55,
      opacity: 0.85,
      fadeIn: 0.03,
      fadeOut: 0.65,
    });
    this.spawnRing('scorch', to, {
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
    m.fallDur = 0.72;
    m.impacted = false;
    m.impactAt = 0;
    m.base = color;
    m.alt = this.altFor(color);
    m.radius = r;
    m.targetX = at.x;
    m.targetY = at.y;
    m.targetZ = at.z;
    const lean = r * 1.6;
    m.startX = at.x + rand(-lean, lean) * 0.6;
    m.startY = at.y + 24 + r * 1.9;
    m.startZ = at.z + rand(-lean, lean) * 0.6;
    m.arcX = rand(-1, 1) * r * 0.6;
    m.arcZ = rand(-1, 1) * r * 0.6;
    m.emit = 0;
    m.smoke = 0;
    m.coreScale = 0.9 + r * 0.13;
    m.group.position.set(m.startX, m.startY, m.startZ);
    m.group.visible = true;
    m.core.visible = true;
    m.glow.visible = true;
    m.core.scale.setScalar(m.coreScale);
    m.glow.scale.setScalar(m.coreScale * 3.2);
    this.setBrightColor(m.coreMat.color, WARM_WHITE, 2.5);
    this.setBrightColor(m.glowMat.color, color, 2.1);
    m.coreMat.opacity = 1;
    m.glowMat.opacity = 0.7;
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
      to: 1.5,
      duration: 2.2,
      opacity: 0.55,
      spin: 0.35,
      fadeIn: 0.12,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', at, {
      color: teal,
      from: 0.2,
      to: 1.8,
      duration: 1.5,
      opacity: 0.55,
      spin: -0.55,
      delay: 0.1,
      fadeIn: 0.1,
      fadeOut: 0.65,
    });
    this.spawnFlash(x, y + 0.15, z, teal, 0.6, 1.8, 0.7, 'glow', 1, 1, 0.4);
    this.spawnFlash(x, y + 1.5, z, gold, 0.7, 2.2, 1.8, 'glow', 0.6, 2.4, 0.18, 0, 0.35);

    for (let i = 0; i < 54; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.25, 1.2);
      const delay = rand(0, 0.9);
      const hex = i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? gold : teal;
      const p = this.sparkP(
        x + Math.cos(a) * rr,
        y + 0.08,
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.2, 0.9),
        rand(0.75, 1.65),
        Math.sin(a) * rand(0.2, 0.9),
        rand(1.2, 2.1),
        rand(0.06, 0.16),
        rand(0.01, 0.05),
        hex,
        rand(1.6, 2.4),
        0.08,
        0.45,
      );
      if (p) {
        p.delay = delay;
        p.orbit = (i % 2 === 0 ? 1 : -1) * rand(1.4, 3.2);
        p.cx = x;
        p.cz = z;
        p.pulse = rand(0.08, 0.25);
        p.pulseFreq = rand(9, 18);
      }
    }

    for (let i = 0; i < 16; i++) {
      const a = Math.random() * TAU;
      const rr = rand(0.15, 1.0);
      const p = this.starP(
        x + Math.cos(a) * rr,
        y + 0.1,
        z + Math.sin(a) * rr,
        Math.cos(a) * rand(0.1, 0.6),
        rand(1.0, 2.2),
        Math.sin(a) * rand(0.1, 0.6),
        rand(1.0, 1.8),
        rand(0.1, 0.24),
        0,
        i % 3 === 0 ? teal : WARM_WHITE,
        rand(1.8, 2.6),
        0,
        0.35,
      );
      if (p) {
        p.delay = rand(0.05, 0.8);
        p.orbit = rand(-1.8, 1.8);
        p.cx = x;
        p.cz = z;
      }
    }

    for (let i = 0; i < 12; i++) {
      const a = Math.random() * TAU;
      const p = this.petalP(
        x + Math.cos(a) * rand(0.2, 1.1),
        y + rand(0.1, 0.6),
        z + Math.sin(a) * rand(0.2, 1.1),
        Math.cos(a) * rand(0.1, 0.5),
        rand(0.45, 1.1),
        Math.sin(a) * rand(0.1, 0.5),
        rand(1.4, 2.4),
        rand(0.18, 0.35),
        rand(0.05, 0.15),
        i % 2 === 0 ? teal : gold,
        rand(1.0, 1.6),
        0.15,
        0.4,
      );
      if (p) {
        p.delay = rand(0, 0.7);
        p.orbit = rand(-0.8, 0.8);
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
      to: 2.3,
      duration: 1.25,
      opacity: 0.62,
      spin: 0.75,
      fadeIn: 0.05,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', at, {
      color: alt,
      from: 0.1,
      to: 2.0,
      duration: 0.85,
      opacity: 0.55,
      fadeIn: 0.03,
      fadeOut: 0.6,
    });
    this.spawnFlash(x, y + 0.7, z, color, 0.6, 2.2, 0.5, 'star', 1, 1, 0.75);

    for (let i = 0; i < 20; i++) {
      const sh = this.shardField.acquire();
      if (!sh) break;
      const a = Math.random() * TAU;
      const rr = rand(0, 0.6);
      sh.x = x + Math.cos(a) * rr;
      sh.y = y + rand(0.25, 1.5);
      sh.z = z + Math.sin(a) * rr;
      sh.vx = Math.cos(a) * rand(0.5, 2.8);
      sh.vz = Math.sin(a) * rand(0.5, 2.8);
      sh.vy = rand(0.7, 3.2);
      sh.life = rand(0.9, 1.8);
      sh.maxLife = sh.life;
      sh.delay = rand(0, 0.25);
      sh.size = rand(0.22, 0.55);
      sh.gravity = 3.2;
      sh.drag = 0.7;
      sh.sx = rand(-7, 7);
      sh.sy = rand(-7, 7);
      sh.sz = rand(-7, 7);
      this.setBrightColor(_col, i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? alt : color, 2.1);
      sh.cr = _col.r;
      sh.cg = _col.g;
      sh.cb = _col.b;
    }

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * TAU;
      const p = this.petalP(
        x + Math.cos(a) * rand(0, 0.5),
        y + rand(0.5, 1.6),
        z + Math.sin(a) * rand(0, 0.5),
        Math.cos(a) * rand(0.3, 1.6),
        rand(0.4, 1.6),
        Math.sin(a) * rand(0.3, 1.6),
        rand(1.4, 2.6),
        rand(0.2, 0.45),
        rand(0.05, 0.2),
        i % 4 === 0 ? WARM_WHITE : i % 2 === 0 ? color : alt,
        rand(1.2, 1.8),
        0.35,
        0.45,
      );
      if (p) {
        p.orbit = rand(-0.9, 0.9);
        p.cx = x;
        p.cz = z;
        p.delay = rand(0, 0.25);
      }
    }

    for (let i = 0; i < 32; i++) {
      const a = Math.random() * TAU;
      const p = this.sparkP(
        x + Math.cos(a) * rand(0, 0.7),
        y + rand(0.4, 1.6),
        z + Math.sin(a) * rand(0, 0.7),
        Math.cos(a) * rand(0.1, 0.8),
        rand(0.3, 1.3),
        Math.sin(a) * rand(0.1, 0.8),
        rand(0.9, 1.9),
        rand(0.06, 0.17),
        0,
        i % 5 === 0 ? WARM_WHITE : i % 2 === 0 ? color : alt,
        rand(1.4, 2.3),
        -0.1,
        0.4,
      );
      if (p) {
        p.orbit = rand(-0.8, 0.8);
        p.cx = x;
        p.cz = z;
        p.delay = rand(0, 0.5);
      }
    }

    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      this.smokeP(
        x + Math.cos(a) * rand(0.1, 0.7),
        y + rand(0.5, 1.4),
        z + Math.sin(a) * rand(0.1, 0.7),
        Math.cos(a) * rand(0.15, 0.8),
        rand(0.5, 1.5),
        Math.sin(a) * rand(0.15, 0.8),
        rand(1.2, 2.4),
        rand(0.35, 0.6),
        rand(1.2, 2.2),
        i % 3 === 0 ? 0x2c2632 : ASH,
        rand(0.1, 0.18),
      );
    }

    this.runeP(x, y + 0.9, z, 0, 0.35, 0, 0.7, 0.9, color, 1.9, rand(-0.7, 0.7));
  }

  levelUp(at: THREE.Vector3): void {
    this.spawnPillar('levelUp', at);
  }

  waystone(at: THREE.Vector3): void {
    this.spawnPillar('waystone', at);
  }

  crownAwaken(at: THREE.Vector3): void {
    this.spawnStorm(at);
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
    _col.setHex(hex);
    p.r = _col.r * brightness;
    p.g = _col.g * brightness;
    p.b = _col.b * brightness;
  }

  private altFor(hex: number): number {
    const r = (hex >> 16) & 255;
    const g = (hex >> 8) & 255;
    const b = hex & 255;
    if (r > 200 && g > 150 && b < 195) return AETHER;
    if (g > 180 && b > 160) return SOLAR;
    return SOLAR;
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
    r.from = opts.from ?? 0.2;
    r.to = opts.to ?? 1;
    r.aspectX = opts.aspectX ?? 1;
    r.aspectY = opts.aspectY ?? 1;
    r.spin = opts.spin ?? 0;
    r.rot = rand(0, TAU);
    r.opacity = opts.opacity ?? 0.8;
    r.fadeIn = opts.fadeIn ?? 0.06;
    r.fadeOut = opts.fadeOut ?? 0.55;
    r.mesh.position.set(at.x, at.y + (opts.lift ?? 0.03), at.z);
    r.mesh.rotation.set(-Math.PI / 2, 0, r.rot);
    r.mesh.scale.set(r.from * r.aspectX, r.from * r.aspectY, 1);
    r.mesh.visible = true;
    r.mat.map = kind === 'rune' ? this.tex.runeRing : kind === 'scorch' ? this.tex.scorch : this.tex.ring;
    r.mat.blending = kind === 'scorch' ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (kind === 'scorch') {
      r.mat.color.setRGB(1, 1, 1);
      r.mesh.renderOrder = 9;
    } else {
      this.setBrightColor(r.mat.color, opts.color ?? SOLAR, 1.55);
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
      r.mesh.rotation.z = r.rot + r.spin * r.t;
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
    f.rot = rand(-0.35, 0.35);
    f.vy = vy;
    f.sprite.position.set(x, y, z);
    f.sprite.scale.set(from * ax, from * ay, 1);
    f.sprite.visible = true;
    f.mat.map = map === 'glow' ? this.tex.glow : map === 'ring' ? this.tex.ring : this.tex.star;
    f.mat.rotation = f.rot;
    this.setBrightColor(f.mat.color, color, 2.0);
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
    const positions = new Float32Array(TRAIL_SEQ * 2 * 3);
    const colors = new Float32Array(TRAIL_SEQ * 2 * 3);
    const indices = new Uint16Array((TRAIL_SEQ - 1) * 6);
    for (let i = 0; i < TRAIL_SEQ - 1; i++) {
      const a = i * 2;
      const k = i * 6;
      indices[k] = a;
      indices[k + 1] = a + 1;
      indices[k + 2] = a + 2;
      indices[k + 3] = a + 1;
      indices[k + 4] = a + 3;
      indices[k + 5] = a + 2;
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
      progress: 0,
      lastX: 0,
      lastY: 0,
      lastZ: 0,
      headX: 0,
      headY: 0,
      headZ: 0,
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
        b.progress = u;

        if (rawU < 1) {
          b.emit += dt;
          if (b.emit > 0.022) {
            b.emit = 0;
            const back = Math.min(0.22, dist + 0.1);
            const hex = Math.random() < 0.35 ? b.alt : b.base;
            this.starP(
              targetX + rand(-0.15, 0.15) - dx * back,
              targetY + rand(-0.15, 0.15),
              targetZ + rand(-0.15, 0.15) - dz * back,
              rand(-0.5, 0.5),
              rand(-0.3, 0.7),
              rand(-0.5, 0.5),
              rand(0.22, 0.55),
              rand(0.08, 0.2),
              0,
              Math.random() < 0.28 ? WARM_WHITE : hex,
              rand(1.8, 2.8),
              0.5,
              0.8,
            );
            if (Math.random() < 0.7) {
              this.sparkP(
                targetX + rand(-0.2, 0.2),
                targetY + rand(-0.2, 0.2),
                targetZ + rand(-0.2, 0.2),
                rand(-0.7, 0.7),
                rand(-0.5, 0.9),
                rand(-0.7, 0.7),
                rand(0.2, 0.5),
                rand(0.05, 0.12),
                0,
                hex,
                rand(1.4, 2.2),
                1.2,
                1.2,
              );
            }
          }
        }

        if (rawU >= 1) {
          b.arrived = true;
          this.spawnFlash(b.toX, b.toY + 0.1, b.toZ, b.base, 0.7, 1.9, 0.22, 'star', 1, 1, 0.9);
          this.spawnFlash(b.toX, b.toY + 0.1, b.toZ, b.alt, 0.9, 2.4, 0.35, 'glow', 1, 1, 0.55);
          this.runeP(b.toX, b.toY + 0.35, b.toZ, 0, 0.3, 0, 0.38, 0.7, b.base, 1.8, 0.5);
          for (let i = 0; i < 7; i++) {
            const a = Math.random() * TAU;
            const sp = rand(1.0, 3.4);
            this.starP(
              b.toX,
              b.toY + 0.2,
              b.toZ,
              Math.cos(a) * sp,
              rand(0.4, 2.4),
              Math.sin(a) * sp,
              rand(0.25, 0.55),
              rand(0.1, 0.25),
              0,
              i % 2 === 0 ? b.alt : WARM_WHITE,
              rand(1.8, 2.7),
              2.0,
              1.1,
            );
          }
          b.headCore.visible = false;
          b.headGlow.visible = false;
        }
      }

      if (b.arrived) {
        b.headX = b.toX;
        b.headY = b.toY;
        b.headZ = b.toZ;
      } else {
        b.headX = targetX;
        b.headY = targetY;
        b.headZ = targetZ;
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

      const tw = i * 0.58 + b.t * 11;
      const ct = Math.cos(tw);
      const st = Math.sin(tw);
      const sideX = _v3.x * ct + _v2.x * st;
      const sideY = _v3.y * ct + _v2.y * st;
      const sideZ = _v3.z * ct + _v2.z * st;
      const u = i / (n - 1);
      const w =
        b.width *
        (0.16 + 0.84 * Math.pow(u, 0.62)) *
        (0.82 + 0.18 * Math.sin(i * 1.2 + b.t * 17)) *
        0.5;
      const k = i * 6;
      pos[k] = x - sideX * w;
      pos[k + 1] = y - sideY * w;
      pos[k + 2] = z - sideZ * w;
      pos[k + 3] = x + sideX * w;
      pos[k + 4] = y + sideY * w;
      pos[k + 5] = z + sideZ * w;

      _col.lerp(_col2, u * u * u * 0.9);
      const bright = (0.1 + 0.9 * Math.pow(u, 1.45)) * fade * 1.7;
      col[k] = _col.r * bright;
      col[k + 1] = _col.g * bright;
      col[k + 2] = _col.b * bright;
      col[k + 3] = _col.r * bright;
      col[k + 4] = _col.g * bright;
      col[k + 5] = _col.b * bright;
    }

    b.trailGeo.setDrawRange(0, (n - 1) * 6);
    b.trailPosAttr.needsUpdate = true;
    b.trailColorAttr.needsUpdate = true;
  }

  // ------------------------------------------------------------------- beams

  private makeBeamMaterial(core: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uMid: { value: new THREE.Color(core ? 0xfff3d8 : SOLAR) },
        uEdge: { value: new THREE.Color(core ? SOLAR : AETHER) },
        uCore: { value: new THREE.Color(1, 0.96, 0.86) },
      },
      vertexShader: SHAFT_VERTEX,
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

    const outerMat = this.makeBeamMaterial(false);
    const coreMat = this.makeBeamMaterial(true);
    const outerPlanes: THREE.Mesh[] = [];
    const corePlanes: THREE.Mesh[] = [];
    for (let i = 0; i < 2; i++) {
      const outer = new THREE.Mesh(this.shaftGeo, outerMat);
      outer.rotation.y = i * (Math.PI / 2);
      outer.renderOrder = 21;
      outer.frustumCulled = false;
      group.add(outer);
      outerPlanes.push(outer);

      const core = new THREE.Mesh(this.shaftGeo, coreMat);
      core.rotation.y = i * (Math.PI / 2);
      core.renderOrder = 22;
      core.frustumCulled = false;
      group.add(core);
      corePlanes.push(core);
    }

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
    for (let i = 0; i < 3; i++) {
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
      coreMat,
      outerPlanes,
      corePlanes,
      streakMat,
      streakSprites,
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      dirX: 0,
      dirY: 1,
      dirZ: 0,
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
      for (const plane of b.outerPlanes) {
        plane.scale.set(b.width * 2.2 * grow, b.len, 1);
      }
      for (const plane of b.corePlanes) {
        plane.scale.set(b.width * 0.72 * grow, b.len, 1);
      }
      b.outerMat.uniforms.uTime.value = elapsed;
      b.coreMat.uniforms.uTime.value = elapsed;
      b.outerMat.uniforms.uOpacity.value = opacity;
      b.coreMat.uniforms.uOpacity.value = opacity;
      b.streakMat.opacity = opacity * 0.8;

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
        m.glow.scale.setScalar(m.coreScale * 3.2 * pulse);
        m.coreMat.rotation = m.t * 1.5;

        m.emit += dt;
        if (m.emit > 0.017) {
          m.emit = 0;
          this.starP(
            x + rand(-0.2, 0.2),
            y + rand(-0.2, 0.2),
            z + rand(-0.2, 0.2),
            rand(-0.6, 0.6),
            rand(-0.4, 0.7),
            rand(-0.6, 0.6),
            rand(0.2, 0.5),
            rand(0.1, 0.26),
            0,
            Math.random() < 0.3 ? WARM_WHITE : m.base,
            rand(1.9, 2.8),
            0.3,
            0.6,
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
            rand(0.9, 1.8),
            rand(0.5, 1.0),
            rand(1.6, 3.0),
            Math.random() < 0.25 ? 0x49322c : ASH,
            rand(0.12, 0.2),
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
    this.spawnFlash(x, y + 0.6, z, m.base, 1.0 + r * 0.3, 3.0 + r * 1.1, 0.9, 'ring', 1, 1, 0.6);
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
      this.setBrightColor(_col, i % 5 === 0 ? WARM_WHITE : i % 3 === 0 ? alt : m.base, 2.2);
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
    this.setBrightColor(p.glowMat.color, base, 1.3);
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
          rand(0.7, 1.2),
          i % 2 === 0 ? base : alt,
          1.9,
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
          rand(0.2, 0.42),
          rand(0.05, 0.15),
          i % 3 === 0 ? alt : i % 2 === 0 ? base : WARM_WHITE,
          rand(1.1, 1.7),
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

      this.spawnFlash(at.x, at.y + 8.5, at.z, base, 1.2, 3.2, 1.7, 'star', 0.7, 2.6, 0.32, 0, 0.2, 0.3);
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

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        this.runeP(
          at.x + Math.cos(a) * 1.15,
          at.y + 0.3,
          at.z + Math.sin(a) * 1.15,
          Math.cos(a) * 0.2,
          0.55,
          Math.sin(a) * 0.2,
          1.5,
          rand(0.55, 0.85),
          i % 2 === 0 ? base : alt,
          1.9,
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
      p.glowMat.opacity = opacity * 0.36;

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
            rand(0.8, 1.7),
            rand(0.07, 0.2),
            0,
            hex,
            rand(1.8, 2.7),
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
            rand(0.4, 1.1),
            Math.sin(a) * rand(0.1, 0.6),
            rand(1.8, 3.2),
            rand(0.18, 0.4),
            rand(0.04, 0.12),
            Math.random() < 0.35 ? WARM_WHITE : Math.random() < 0.5 ? p.alt : p.base,
            rand(1.0, 1.6),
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
          const rr = p.radius * rand(1.5, 2.5);
          this.runeP(
            p.group.position.x + Math.cos(a) * rr,
            p.group.position.y + rand(0.4, 1.4),
            p.group.position.z + Math.sin(a) * rr,
            Math.cos(a) * 0.2,
            0.35,
            Math.sin(a) * 0.2,
            1.2,
            rand(0.5, 0.9),
            Math.random() < 0.5 ? p.alt : p.base,
            1.8,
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
    s.streak.scale.set(4.5, 18, 1);
    s.flareMat.rotation = 0.2;
    this.setBrightColor(s.flareMat.color, SOLAR, 2.1);
    this.setBrightColor(s.glowMat.color, EMBER, 1.5);
    this.setBrightColor(s.streakMat.color, SOLAR, 1.2);
    s.flareMat.opacity = 0;
    s.glowMat.opacity = 0;
    s.streakMat.opacity = 0;

    this.spawnRing('rune', at, {
      color: EMBER,
      from: 1.2,
      to: 15,
      duration: 2.2,
      opacity: 0.6,
      spin: 0.22,
      fadeIn: 0.06,
      fadeOut: 0.6,
    });
    this.spawnRing('ring', at, {
      color: SOLAR,
      from: 0.6,
      to: 19,
      duration: 1.5,
      opacity: 0.45,
      fadeIn: 0.03,
      fadeOut: 0.7,
    });
    this.spawnRing('rune', at, {
      color: SOLAR,
      from: 0.8,
      to: 11,
      duration: 2.8,
      opacity: 0.35,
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
      opacity: 0.32,
      fadeIn: 0.05,
      fadeOut: 0.7,
      lift: 0.012,
    });
    this.spawnFlash(at.x, at.y + 5, at.z, EMBER, 2.5, 10, 1.6, 'glow', 1, 1, 0.5, 0, 0.1);
    this.spawnFlash(at.x, at.y + 8, at.z, SOLAR, 1.0, 3.0, 2.0, 'ring', 1, 1, 0.3, 0.1);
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
      if (s.emit > 0.03 && u < 0.9) {
        s.emit = 0;
        const n = 2;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const rr = rand(4, 17);
          const px = s.group.position.x + Math.cos(a) * rr;
          const pz = s.group.position.z + Math.sin(a) * rr;
          const py = s.group.position.y + rand(0.2, 5);
          const tangent = rand(1.2, 3.5) * (Math.random() < 0.5 ? -1 : 1);
          const hex = i % 3 === 0 ? SOLAR : i % 4 === 0 ? WARM_WHITE : EMBER;
          const p = this.glowP(
            px,
            py,
            pz,
            -Math.sin(a) * tangent,
            rand(0.3, 1.6),
            Math.cos(a) * tangent,
            rand(1.3, 2.8),
            rand(0.05, 0.17),
            0,
            hex,
            rand(1.4, 2.4),
            -0.12,
            0.25,
          );
          if (p) {
            p.orbit = rand(-0.4, 0.4);
            p.cx = s.group.position.x;
            p.cz = s.group.position.z;
          }
          if (Math.random() < 0.2) {
            this.starP(
              px,
              py,
              pz,
              -Math.sin(a) * tangent * 0.5,
              rand(0.6, 1.8),
              Math.cos(a) * tangent * 0.5,
              rand(0.5, 1.1),
              rand(0.1, 0.22),
              0,
              hex,
              rand(1.7, 2.6),
              0.3,
              0.4,
            );
          }
        }
      }

      s.smoke += dt;
      if (s.smoke > 0.11 && u < 0.9) {
        s.smoke = 0;
        const a = Math.random() * TAU;
        const rr = rand(2, 12);
        this.smokeP(
          s.group.position.x + Math.cos(a) * rr,
          s.group.position.y + rand(0.2, 2.8),
          s.group.position.z + Math.sin(a) * rr,
          Math.cos(a) * rand(0.2, 1.0),
          rand(0.5, 1.4),
          Math.sin(a) * rand(0.2, 1.0),
          rand(1.8, 3.2),
          rand(0.8, 1.6),
          rand(2.2, 4.2),
          Math.random() < 0.35 ? 0x2b2026 : ASH,
          rand(0.1, 0.18),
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
