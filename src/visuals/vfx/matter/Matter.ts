import * as THREE from 'three';
import { matterUniforms } from './MatterPass';
import { Crystals } from './Crystals';
import { Dragon } from './Dragon';
import { Edges } from './Edges';
import { Flakes } from './Flakes';
import { Volumes, type RampId, type VolumeParticle, type VolumeSpawn } from './Volumes';
import { Steel } from './Steel';
import { Water } from './Water';
import { GroundStates } from '../../../world/terrain/GroundStates';

/**
 * The matter kit (#78): volumes, crystals, water and the light skills throw on
 * the world, with the recipes the arts are built from. Follows the rules in
 * docs/ART_BIBLE.md → Direction 2: body before glow, three scales, a trace.
 */
const LIGHTS = 3;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const _pts = Array.from({ length: 2 }, () => new THREE.Vector3());

interface SkillLight {
  light: THREE.PointLight;
  t: number;
  life: number;
  peak: number;
  flicker: number;
}

export interface GroundTint {
  /** Colour of the dust this ground gives (hex). */
  dust: number;
}

export class Matter {
  /** Drawn by `MatterPass`, over the world. */
  readonly group = new THREE.Group();
  /** Lives in the world scene, so skills light the ground and the characters. */
  readonly lights = new THREE.Group();
  readonly volumes = new Volumes();
  readonly crystals = new Crystals();
  readonly water = new Water();
  /** #116: Constant Flux. */
  readonly dragon = new Dragon();
  /** Air blades, and void / gale orbs. */
  readonly edges = new Edges();
  /** Petals, reed leaves, broken stone (#83). */
  readonly flakes = new Flakes();
  /** Sparks, glints, flares and scars in the ground (#109). */
  readonly steel = new Steel();
  /** Char, embers, puddles and ice left on the terrain. */
  readonly ground = new GroundStates();
  /** Runs each step before the kit moves (the element view keeps fires lit). */
  tick: ((dt: number) => void) | null = null;
  /** #105: does what lies at a point put a flame there out (the element view answers)? */
  douses: ((x: number, z: number) => boolean) | null = null;
  /** Flames on ground that turned to water, ice or bare earth go out. */
  readonly snuff = (p: VolumeParticle): boolean => {
    if (p.life - p.t > 0.32 && this.douses?.(p.x, p.z)) {
      p.life = p.t + 0.3;
      p.fadeOut = 0.3 / p.life;
    }
    return true;
  };
  private readonly pool: SkillLight[] = [];
  private height: (x: number, z: number) => number = () => 0;
  private groups = 0;

  constructor() {
    this.group.add(this.crystals.mesh, this.water.group, this.dragon.mesh, this.flakes.group, this.volumes.mesh, this.edges.group, this.steel.group);
    this.lights.name = 'skill-lights';
    for (let i = 0; i < LIGHTS; i++) {
      // Always present at zero: adding a light later would recompile every material.
      const light = new THREE.PointLight(0xffffff, 0, 20, 1.6);
      this.lights.add(light);
      this.pool.push({ light, t: 1, life: 0, peak: 0, flicker: 0 });
    }
  }

  load(base: string): Promise<boolean> {
    return this.volumes.load(base);
  }

  set groundAt(fn: (x: number, z: number) => number) {
    this.height = fn;
    this.crystals.groundAt = fn;
    this.water.groundAt = fn;
    this.flakes.groundAt = fn;
    this.steel.groundAt = fn;
  }

  get active(): number {
    return this.volumes.active + this.crystals.active + this.water.active + this.dragon.active + this.edges.active + this.flakes.active + this.steel.active;
  }

  /** Everything ever spawned (harness). */
  get spawned(): number {
    return this.volumes.spawned + this.crystals.spawned + this.water.spawned + this.dragon.spawned + this.edges.spawned + this.flakes.spawned + this.steel.spawned;
  }

  /** #231: skills are thrown at a world that does not break (`World.unbreakable`). */
  set firm(on: boolean) {
    this.flakes.firm = this.steel.firm = this.ground.firm = on;
  }

  update(dt: number, elapsed: number, eye: THREE.Vector3): void {
    matterUniforms.uTime.value = elapsed;
    this.tick?.(dt);
    this.crystals.update(dt);
    this.water.update(dt);
    this.dragon.update(dt);
    this.edges.update(dt);
    this.flakes.update(dt);
    this.steel.update(dt);
    this.volumes.update(dt, eye);
    this.ground.update(dt, eye.x, eye.z);
    for (const s of this.pool) {
      if (s.t >= s.life) {
        s.light.intensity = 0;
        continue;
      }
      s.t += dt;
      const u = Math.min(1, s.t / s.life);
      const wobble = 1 - s.flicker * (0.5 + 0.5 * Math.sin(elapsed * 31 + s.life * 7) * Math.sin(elapsed * 17));
      s.light.intensity = s.peak * (1 - u) * (1 - u) * wobble;
    }
  }

  /** Light thrown on the world; the weakest running light gives way. */
  light(x: number, y: number, z: number, color: number, peak: number, range: number, life: number, flicker = 0): void {
    let s = this.pool[0];
    for (const p of this.pool) if (p.light.intensity < s.light.intensity) s = p;
    s.light.color.setHex(color);
    s.light.position.set(x, y, z);
    s.light.distance = range;
    s.light.intensity = peak;
    s.t = 0;
    s.life = life;
    s.peak = peak;
    s.flicker = flicker;
  }

  /* ---- solar ------------------------------------------------------------ */

  /** A fireball that bursts, rolls up and burns down to smoke. `r` ≈ the radius it fills. */
  fireBurst(x: number, y: number, z: number, r: number, ramp: RampId = 'fire'): void {
    const v = this.volumes;
    this.light(x, y + r * 0.6, z, 0xff9a4a, 14 * Math.min(r, 5), r * 6, 0.8, 0.2);
    if (Math.abs(y - this.height(x, z)) < r + 1) {
      this.ground.stamp('char', x, z, r * 1.25);
      this.ground.stamp('heat', x, z, r * 1.05);
    }
    // One big silhouette …
    v.spawn({ sheet: 'burst', x, y: y + r * 0.55, z, size: r * 2.1, grow: r * 4.3, life: 1.25, snap: 2.1, from: 0.17, vy: r * 0.5, drag: 1.6, ramp, smoke: 0x3a302b, glow: 1.15 });
    // … medium lobes thrown off it, low and outward …
    const lobes = 7;
    const turn = Math.random() * TAU;
    for (let i = 0; i < lobes; i++) {
      const a = turn + (i / lobes) * TAU + rnd(-0.3, 0.3);
      const s = r * rnd(1.9, 3.2);
      v.spawn({
        sheet: 'burst', x: x + Math.cos(a) * r * 0.25, y: y + r * 0.25, z: z + Math.sin(a) * r * 0.25, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: r * rnd(0.5, 2.2),
        drag: 3.4, size: r * rnd(0.7, 1.05), grow: r * rnd(1.9, 2.7), life: rnd(0.75, 1.15), delay: rnd(0, 0.05), snap: 1.8, from: 0.16, ramp, smoke: 0x332a26,
      });
    }
    // … and dust driven along the ground, then smoke that hangs and drifts.
    this.dustRing(x, y, z, r * 1.15, 0xa8885e, 9);
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU;
      v.spawn({
        sheet: 'puff', x: x + Math.cos(a) * r * 0.5, y: y + r * rnd(0.5, 1.2), z: z + Math.sin(a) * r * 0.5, vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.5, vy: rnd(0.7, 1.5), drag: 0.4,
        size: r * 1.3, grow: r * rnd(2.8, 3.8), life: rnd(2.4, 3.6), delay: rnd(0.3, 0.55), fadeIn: 0.18, fadeOut: 0.65, opacity: 0.62, snap: 1.3, from: 0.15, smoke: 0x3d3430, heat: 0, airy: 1,
      });
    }
  }

  /** Flames standing on the ground in a disc for `life` seconds: a few tall tongues among low fire. */
  groundFire(x: number, y: number, z: number, r: number, life: number, n = Math.round(5 + r * 4), ramp: RampId = 'fire'): void {
    // Burst in the air, or the boot rehearsal far below: nothing to set alight.
    if (Math.abs(y - this.height(x, z)) > 6) return;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + rnd(-0.3, 0.3);
      const d = r * Math.sqrt((i + 0.4) / n);
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      const core = 1 - d / r;
      const size = (rnd(1.3, 2) + core * 0.9) * (0.7 + r * 0.16);
      this.volumes.spawn({
        sheet: 'flame', x: px, y: this.height(px, pz) - 0.1 * size, z: pz, size: size * 0.55, grow: size, life: life * rnd(0.55, 1) * (0.75 + core * 0.25), delay: rnd(0, 0.2), align: 'up', aspect: rnd(0.95, 1.3),
        fadeIn: 0.05, fadeOut: 0.4, fps: rnd(30, 42), ramp, smoke: 0x2c2420, airy: 2, follow: this.snuff,
      });
    }
    this.ground.stamp('char', x, z, r * 1.15);
    this.ground.stamp('heat', x, z, r, 0.8);
    this.light(x, y + 0.9, z, 0xff8a3a, 9 + r * 5, 5 + r * 3.2, life, 0.45);
  }

  /** A burning tail behind something fast; call every step with its position. */
  fireTrail(x: number, y: number, z: number, size: number, ramp: RampId = 'fire'): void {
    this.volumes.spawn({
      sheet: 'burst', x: x + rnd(-0.1, 0.1) * size, y: y + rnd(-0.1, 0.1) * size, z: z + rnd(-0.1, 0.1) * size, vy: 0.6, size: size * 0.9, grow: size * rnd(1.4, 2), life: rnd(0.45, 0.8),
      from: 0.2, snap: 1.2, fadeOut: 0.4, ramp, smoke: 0x2e2622, opacity: 0.9,
    });
  }

  /* ---- stone and wind ---------------------------------------------------- */

  /** Dust thrown outward along the ground. */
  dustRing(x: number, y: number, z: number, r: number, color: number, n = 10, life = 1.7): void {
    const turn = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + rnd(-0.2, 0.2);
      const s = r * rnd(2.6, 4.4);
      this.volumes.spawn({
        sheet: 'puff', x: x + Math.cos(a) * r * 0.35, y: y + 0.25 + r * 0.06, z: z + Math.sin(a) * r * 0.35, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(0.2, 1.1), drag: 3.6,
        size: r * 0.55, grow: r * rnd(1.4, 2.1), life: life * rnd(0.7, 1.2), snap: 1.5, from: 0.08, fadeOut: 0.6, opacity: 0.72, smoke: color, heat: 0,
      });
    }
  }

  /** Reused every call: an evade lays smoke each few frames. */
  private readonly trailPuff: VolumeSpawn = { sheet: 'puff', x: 0, y: 0, z: 0, size: 0, life: 0, snap: 1.5, from: 0.1, fadeOut: 0.6, heat: 0, drag: 2.2 };

  /** #87: smoke left behind a blade dash (or a little dust behind a roll), heading (dx, dz). */
  smokeTrail(x: number, y: number, z: number, dx: number, dz: number, weight = 1): void {
    const p = this.trailPuff;
    for (let i = 0; i < 2; i++) {
      p.x = x - dx * 0.3 + rnd(-0.2, 0.2);
      p.y = y + (i ? rnd(0.7, 1.05) : rnd(0.15, 0.4)) * weight;
      p.z = z - dz * 0.3 + rnd(-0.2, 0.2);
      p.vx = -dx * rnd(0.4, 1.4) + rnd(-0.3, 0.3);
      p.vz = -dz * rnd(0.4, 1.4) + rnd(-0.3, 0.3);
      p.vy = rnd(0.2, 0.8);
      p.size = rnd(0.45, 0.65) * weight;
      p.grow = rnd(1.1, 1.6) * weight;
      p.life = rnd(0.55, 0.95) * weight;
      p.opacity = 0.7 * weight;
      p.smoke = 0x6e6660;
      this.volumes.spawn(p);
    }
  }

  /* ---- frost ------------------------------------------------------------- */

  /** Spikes in a crown around a point, leaning outward. Returns its group (see `shatter`). */
  iceCrown(x: number, z: number, inner: number, outer: number, height: number, stand = 2.4): number {
    const group = ++this.groups;
    const rings = Math.max(2, Math.round((outer - inner) / 0.9));
    for (let k = 0; k < rings; k++) {
      const u = (k + 0.5) / rings;
      const r = inner + (outer - inner) * u;
      const n = Math.round((TAU * r) / (0.62 + u * 0.35));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd(-0.18, 0.18) + k * 0.4;
        const d = r + rnd(-0.3, 0.3);
        // Tallest in the middle of the band; a few giants give it a silhouette.
        const tall = Math.sin(Math.PI * (0.18 + 0.72 * u)) * (Math.random() < 0.16 ? rnd(1.25, 1.6) : rnd(0.35, 0.95));
        this.spike(x + Math.cos(a) * d, z + Math.sin(a) * d, Math.cos(a), Math.sin(a), 0.35 + u * 0.55, height * tall, group, u * 0.13 + rnd(0, 0.03), stand);
      }
    }
    this.coldMist(x, z, outer, 9);
    this.ground.stamp('ice', x, z, outer * 1.3);
    return group;
  }

  /** Spikes racing along a line from (x0, z0) to (x1, z1), growing as they go. */
  iceLine(x0: number, z0: number, x1: number, z1: number, width: number, height: number, stand = 2.4): number {
    const group = ++this.groups;
    const len = Math.hypot(x1 - x0, z1 - z0) || 1;
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const n = Math.round(len * 3.4);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const side = rnd(-1, 1);
      const w = width * (0.35 + 0.65 * u);
      const px = x0 + dx * len * u - dz * side * w;
      const pz = z0 + dz * len * u + dx * side * w;
      const tall = (1 - Math.abs(side) * 0.55) * (0.4 + 0.75 * u) * (Math.random() < 0.18 ? 1.45 : rnd(0.5, 1));
      this.spike(px, pz, dx * 0.7 - dz * side, dz * 0.7 + dx * side, 0.45, height * tall, group, u * len * 0.022, stand);
    }
    this.ground.line('ice', x0, z0, x1, z1, width * 1.7);
    for (let i = 0; i < 6; i++) this.coldMist(x0 + dx * len * ((i + 0.5) / 6), z0 + dz * len * ((i + 0.5) / 6), width * 1.5, 1);
    return group;
  }

  private spike(x: number, z: number, lx: number, lz: number, lean: number, length: number, group: number, delay: number, stand: number): void {
    const l = Math.max(0.35, length);
    this.crystals.spawn({
      x, y: this.height(x, z) - 0.05, z, dx: lx * lean + rnd(-0.18, 0.18), dy: 1, dz: lz * lean + rnd(-0.18, 0.18), length: l, width: Math.min(0.95, 0.24 + l * rnd(0.2, 0.32)), delay,
      stand: stand + rnd(0, 0.5), group,
    });
  }

  coldMist(x: number, z: number, r: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const d = r * Math.sqrt(Math.random());
      this.volumes.spawn({
        sheet: 'puff', x: x + Math.cos(a) * d, y: this.height(x + Math.cos(a) * d, z + Math.sin(a) * d) + 0.35, z: z + Math.sin(a) * d, vx: Math.cos(a) * 0.9, vz: Math.sin(a) * 0.9, vy: 0.12, drag: 0.8,
        size: r * 0.75, grow: r * rnd(1.2, 1.7), life: rnd(1.8, 2.8), fadeIn: 0.2, fadeOut: 0.75, opacity: 0.26, snap: 1.2, from: 0.42, smoke: 0xb9cfe2, heat: 0, airy: 1,
      });
    }
  }

  /** Break standing ice near a point into flying shards. */
  shatterIce(x: number, z: number, radius: number, speed = 6): number {
    const n = this.crystals.shatter(x, z, radius, -1, speed);
    if (n > 0) this.coldMist(x, z, Math.min(5, radius), 5);
    return n;
  }

  /* ---- tide -------------------------------------------------------------- */

  /** Water thrown along a path, with spray at its head. */
  waterStream(points: ArrayLike<THREE.Vector3>, count: number, radius: number, duration: number, o: { flat?: number; run?: number; body?: number; foam?: number; delay?: number } = {}): void {
    this.water.stream(points, count, { radius, duration, ...o });
  }

  /** Where water lands: a crown of droplets, a mound of foam and hanging spray. */
  splash(x: number, y: number, z: number, r: number, dx = 0, dz = 0): void {
    this.ground.stamp('wet', x, z, r * 1.5);
    this.water.spray(x, y + 0.15, z, Math.round(120 + r * 90), { speed: 4 + r * 1.7, spread: 0.85, size: 0.06 + r * 0.012, dx: dx * 0.7, dy: 0.95, dz: dz * 0.7, radius: r * 0.45 });
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * TAU;
      this.volumes.spawn({
        sheet: 'puff', x: x + Math.cos(a) * r * 0.3, y: y + 0.3 * r, z: z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r * 1.6 + dx * 2, vz: Math.sin(a) * r * 1.6 + dz * 2, vy: rnd(1, 2.6) * r * 0.7,
        drag: 2.4, gravity: 2.2, size: r * 0.6, grow: r * rnd(1.3, 1.9), life: rnd(0.7, 1.2), snap: 1.6, from: 0.1, fadeOut: 0.7, opacity: 0.55, smoke: 0xe8f6fb, heat: 0,
      });
    }
  }

  /** Fine spray that hangs over a splash for a moment (#153). */
  spume(x: number, y: number, z: number, r: number): void {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU;
      this.volumes.spawn({
        sheet: 'puff', x: x + Math.cos(a) * r * 0.3, y: y + 0.25 * r, z: z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r * 1.3, vz: Math.sin(a) * r * 1.3, vy: rnd(1.2, 2.4) * r * 0.7,
        drag: 2.4, gravity: 2.4, size: r * 0.5, grow: r * rnd(1, 1.5), life: rnd(0.5, 0.9), snap: 1.6, from: 0.1, fadeOut: 0.7, opacity: 0.4, smoke: 0xe8f6fb, heat: 0,
      });
    }
  }

  /** A breaking wall of water running out in front of (x, z), facing `yaw`. */
  wave(x: number, z: number, yaw: number, reach: number, span = 2.2, height = 1.9, duration = 1.15): void {
    this.water.wave(x, z, yaw, span, reach * 0.28, reach, height, duration);
    this.water.wave(x, z, yaw, span * 0.86, reach * 0.14, reach * 0.72, height * 0.6, duration * 0.95, 0.08);
    const n = Math.round(span * 4);
    for (let i = 0; i <= n; i++) {
      const a = yaw - span / 2 + (span * i) / n;
      this.ground.line('wet', x + Math.sin(a) * reach * 0.25, z + Math.cos(a) * reach * 0.25, x + Math.sin(a) * reach, z + Math.cos(a) * reach, (reach * span) / n);
    }
    for (let i = 0; i < n; i++) {
      const a = yaw - span / 2 + (span * (i + 0.5)) / n;
      const px = x + Math.sin(a) * reach * 0.86;
      const pz = z + Math.cos(a) * reach * 0.86;
      this.volumes.spawn({
        sheet: 'puff', x: px, y: this.height(px, pz) + height * 0.4, z: pz, vx: Math.sin(a) * 3.2, vz: Math.cos(a) * 3.2, vy: 1.6, drag: 1.8, gravity: 1.6, delay: duration * 0.5 + rnd(0, 0.12),
        size: height * 0.6, grow: height * rnd(1.2, 1.7), life: rnd(0.7, 1.1), fadeIn: 0.2, fadeOut: 0.75, opacity: 0.4, snap: 1.4, from: 0.3, smoke: 0xc9dfe8, heat: 0,
      });
    }
  }

  clear(): void {
    this.volumes.clear();
    this.crystals.clear();
    this.water.clear();
    this.dragon.clear();
    this.edges.clear();
    this.flakes.clear();
    this.steel.clear();
    this.ground.clear();
    for (const s of this.pool) s.t = s.life;
  }

  /** One of everything, unseen, so the programs link at boot. */
  warm(at: THREE.Vector3): void {
    this.volumes.spawn({ sheet: 'puff', x: at.x, y: at.y, z: at.z, size: 0.1, life: 0.05, opacity: 0.001 });
    this.crystals.spawn({ x: at.x, y: at.y, z: at.z, dx: 0, dy: 1, dz: 0, length: 0.1, width: 0.1, stand: 0 });
    _pts[0].copy(at);
    _pts[1].copy(at).y += 1;
    this.water.stream(_pts, 2, { radius: 0.05, duration: 0.05 });
    this.water.spray(at.x, at.y, at.z, 1, { speed: 0.1 });
    this.dragon.fly(_pts, 2, 0.05, 0.05);
    this.edges.blade({ x: at.x, y: at.y, z: at.z, yaw: 0, size: 0.1, life: 0.05, color: 0xffffff });
    // Alive until `endRehearsal` clears them: the compile spans several frames.
    for (const kind of ['petal', 'reed', 'stone'] as const) this.flakes.spawn({ kind, x: at.x, y: at.y, z: at.z, size: 0.05, life: 30, color: 0xffffff });
    this.steel.spark(at.x, at.y, at.z, 0, 0, 0, 30);
    this.steel.scar({ x0: at.x, z0: at.z, x1: at.x + 1, z1: at.z, width: 0.01, life: 30 });
    this.edges.orb('void', at.x, at.y, at.z, 0.1);
    this.water.wave(at.x, at.z, 0, 1, 0, 1, 0.1, 0.05);
    this.water.ball(at.x, at.y, at.z);
  }

  dispose(): void {
    this.volumes.dispose();
    this.crystals.dispose();
    this.water.dispose();
    this.dragon.dispose();
    this.edges.dispose();
    this.flakes.dispose();
    this.steel.dispose();
    for (const s of this.pool) s.light.dispose();
    this.group.removeFromParent();
    this.lights.removeFromParent();
  }
}
