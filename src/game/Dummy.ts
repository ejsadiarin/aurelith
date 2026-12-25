import * as THREE from 'three';
import { PAL } from '../world/palette';
import { MeshBuilder, trs } from '../world/geometry';
import type { EnemyMotion } from '../visuals/EnemyModels';
import { withPeek } from '../visuals/peek';

/**
 * Training dummies (#7). They run through the same EnemyManager pipeline as
 * the Hollow, so every hit query, damage roll, FeedbackDirector reaction and
 * bus event is exercised exactly as in the field.
 */
export type DummyType =
  | 'sentinel'
  | 'runner'
  | 'striker'
  | 'bulwark'
  | 'colossus'
  | 'swarm'
  | 'flyer';

export interface DummyConfig {
  name: string;
  blurb: string;
  maxHp: number;
  /** Regenerates to full after 4 s without damage and never dies. */
  immortal: boolean;
  /** Visual scale of the procedural model. */
  scale: number;
  /** Hit radius in metres. */
  radius: number;
  /** Knockback/launch multiplier (0 = rooted). */
  resist: number;
  maxPoise: number;
  /** Fraction of damage absorbed while the guard holds. */
  armour: number;
  /** Hover height for flyers. */
  hover: number;
}

export const DUMMY_TYPES: Record<DummyType, DummyConfig> = {
  sentinel: {
    name: 'Straw Sentinel',
    blurb: 'Stationary · infinite HP',
    maxHp: 2000,
    immortal: true,
    scale: 1,
    radius: 0.62,
    resist: 0,
    maxPoise: 30,
    armour: 0,
    hover: 0,
  },
  runner: {
    name: 'Runner',
    blurb: 'Circles at 4 m/s',
    maxHp: 1200,
    immortal: true,
    scale: 0.92,
    radius: 0.58,
    resist: 1,
    maxPoise: 16,
    armour: 0,
    hover: 0,
  },
  striker: {
    name: 'Striker',
    blurb: 'Telegraphs a slow strike every 3 s',
    maxHp: 1400,
    immortal: true,
    scale: 1.05,
    radius: 0.66,
    resist: 0.6,
    maxPoise: 24,
    armour: 0,
    hover: 0,
  },
  bulwark: {
    name: 'Bulwark',
    blurb: '80% armour until its poise breaks',
    maxHp: 2400,
    immortal: true,
    scale: 1.12,
    radius: 0.78,
    resist: 0.3,
    maxPoise: 60,
    armour: 0.8,
    hover: 0,
  },
  colossus: {
    name: 'Colossus',
    blurb: '6 m tall · high poise',
    maxHp: 12000,
    immortal: true,
    scale: 2.65,
    radius: 2.1,
    resist: 0.08,
    maxPoise: 220,
    armour: 0,
    hover: 0,
  },
  swarm: {
    name: 'Swarmling',
    blurb: '12 small, killable dummies',
    maxHp: 60,
    immortal: false,
    scale: 0.55,
    radius: 0.38,
    resist: 1.2,
    maxPoise: 6,
    armour: 0,
    hover: 0,
  },
  flyer: {
    name: 'Flyer',
    blurb: 'Hovers 8 m up and bobs',
    maxHp: 1200,
    immortal: true,
    scale: 0.9,
    radius: 0.62,
    resist: 1,
    maxPoise: 16,
    armour: 0,
    hover: 8,
  },
};

export const DUMMY_ORDER: DummyType[] = [
  'sentinel',
  'runner',
  'striker',
  'bulwark',
  'colossus',
  'swarm',
  'flyer',
];

export function isDummyType(value: unknown): value is DummyType {
  return typeof value === 'string' && value in DUMMY_TYPES;
}

/** Per-enemy training state carried on `Enemy.dummy`. */
export interface DummyState {
  type: DummyType;
  config: DummyConfig;
  model: DummyModel;
  anchor: THREE.Vector3;
  phase: number;
  sinceDamage: number;
  attackTimer: number;
  windup: number;
  guardBroken: number;
  poiseIdle: number;
}

/** Poise damage by hit weight, so guard breaks are readable in a few hits. */
export const DUMMY_POISE_DAMAGE = {
  light: 4,
  medium: 9,
  heavy: 18,
  cataclysm: 44,
} as const;

/**
 * Pure mitigation step: how much of a hit a dummy takes and what happens to
 * its guard. Kept free of three.js so it can be unit-tested.
 */
export function mitigateDummyHit(
  state: Pick<DummyState, 'config' | 'guardBroken'> & { poise: number },
  amount: number,
  weight: keyof typeof DUMMY_POISE_DAMAGE,
  crit: boolean,
): { amount: number; poise: number; broke: boolean } {
  const guarded = state.config.armour > 0 && state.guardBroken <= 0;
  const taken = guarded ? amount * (1 - state.config.armour) : amount;
  const poiseHit = DUMMY_POISE_DAMAGE[weight] * (crit ? 1.5 : 1);
  const poise = Math.max(0, state.poise - poiseHit);
  const broke = guarded && poise <= 0;
  return { amount: taken, poise, broke };
}

const STRAW = 0xd9b866;
const STRAW_DARK = 0xb38f45;
const BURLAP = 0xc9ab7a;
const ROPE = PAL.barkDeep;

/** Procedural straw-and-wood practice dummy on a spring hinge. */
export class DummyModel {
  readonly root = new THREE.Group();
  readonly height: number;
  windup = 0;
  guardBroken = false;

  private readonly visual = new THREE.Group();
  private readonly hinge = new THREE.Group();
  private readonly arm = new THREE.Group();
  private readonly wings: THREE.Mesh[] = [];
  private armour: THREE.Mesh | null = null;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly lean = new THREE.Vector2();
  private readonly leanVelocity = new THREE.Vector2();
  private flashLevel = 0;
  private swingTime = 0;
  private death = -1;
  private readonly deathDir = new THREE.Vector3(0, 0, 1);
  private disposed = false;

  constructor(readonly type: DummyType) {
    const config = DUMMY_TYPES[type];
    this.root.name = `dummy-${type}`;
    this.material = withPeek(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      emissive: 0xffffff,
      emissiveIntensity: 0,
    }));
    this.root.add(this.visual);
    this.visual.scale.setScalar(config.scale);
    const flyer = type === 'flyer';
    this.height = (flyer ? 1.5 : 2.45) * config.scale;

    if (!flyer) this.addMesh(this.visual, this.buildBase(type));
    this.hinge.position.y = flyer ? 0 : 0.22;
    this.visual.add(this.hinge);
    this.addMesh(this.hinge, this.buildBody(type));

    if (type === 'bulwark') this.armour = this.addMesh(this.hinge, this.buildArmour());
    if (type === 'striker') {
      this.arm.position.set(0.62, 1.46, 0);
      this.hinge.add(this.arm);
      this.addMesh(this.arm, this.buildSword());
    }
    if (flyer) {
      for (const side of [-1, 1]) {
        const wing = this.addMesh(this.hinge, this.buildWing(side));
        wing.position.set(side * 0.34, 1.0, -0.05);
        this.wings.push(wing);
      }
    }
  }

  private addMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry): THREE.Mesh {
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildBase(type: DummyType): THREE.BufferGeometry {
    const b = new MeshBuilder();
    const stone = type === 'colossus' || type === 'bulwark';
    b.add(new THREE.CylinderGeometry(0.5, 0.6, 0.22, 9), stone ? PAL.stoneWarm : PAL.bark, {
      matrix: trs(0, 0.11, 0),
      variation: 0.08,
    });
    b.add(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 7), PAL.barkDeep, {
      matrix: trs(0, 0.26, 0),
      variation: 0.06,
    });
    // Splayed feet keep the silhouette planted.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      b.add(new THREE.BoxGeometry(0.12, 0.1, 0.5), PAL.barkDeep, {
        matrix: trs(Math.sin(a) * 0.42, 0.07, Math.cos(a) * 0.42, a),
        variation: 0.1,
      });
    }
    return b.build();
  }

  private buildBody(type: DummyType): THREE.BufferGeometry {
    const b = new MeshBuilder();
    const flyer = type === 'flyer';
    const y0 = flyer ? 0.2 : 0;
    if (!flyer) {
      b.add(new THREE.CylinderGeometry(0.075, 0.09, 1.2, 6), PAL.bark, {
        matrix: trs(0, 0.55, 0),
        variation: 0.08,
      });
    }
    // Straw bale torso with rope bands.
    b.add(new THREE.CylinderGeometry(0.34, 0.38, 0.92, 10, 2), STRAW, {
      matrix: trs(0, y0 + 1.42, 0),
      variation: 0.14,
    });
    for (const y of [1.12, 1.68]) {
      b.add(new THREE.TorusGeometry(0.375, 0.03, 4, 12), ROPE, {
        matrix: trs(0, y0 + y, 0, 0, Math.PI / 2),
        variation: 0.05,
      });
    }
    // Painted target on the chest.
    const rings: Array<[number, number]> = [
      [0.24, PAL.ivory],
      [0.17, PAL.wine],
      [0.1, PAL.ivory],
      [0.045, PAL.wine],
    ];
    rings.forEach(([r, color], i) => {
      b.add(new THREE.CylinderGeometry(r, r, 0.02, 14), color, {
        matrix: trs(0, y0 + 1.44, 0.355 + i * 0.006, 0, Math.PI / 2),
        variation: 0.02,
      });
    });
    // Crossbar arms with straw tufts.
    b.add(new THREE.BoxGeometry(1.28, 0.09, 0.09), PAL.barkLight, {
      matrix: trs(0, y0 + 1.68, 0),
      variation: 0.08,
    });
    for (const side of [-1, 1]) {
      b.add(new THREE.ConeGeometry(0.11, 0.3, 6), STRAW_DARK, {
        matrix: trs(side * 0.74, y0 + 1.68, 0, 0, 0, side * Math.PI * 0.5),
        variation: 0.15,
      });
    }
    // Burlap head with a stitched brow.
    b.add(new THREE.IcosahedronGeometry(0.25, 0), BURLAP, {
      matrix: trs(0, y0 + 2.12, 0, 0.3),
      variation: 0.1,
    });
    b.add(new THREE.BoxGeometry(0.3, 0.035, 0.04), ROPE, {
      matrix: trs(0, y0 + 2.17, 0.22),
      variation: 0.04,
    });
    const sash =
      type === 'runner' ? PAL.aetherDeep : type === 'striker' ? PAL.ember : type === 'colossus' ? PAL.gold : null;
    if (sash !== null) {
      b.add(new THREE.TorusGeometry(0.39, 0.05, 4, 12), sash, {
        matrix: trs(0, y0 + 1.86, 0, 0, Math.PI / 2 - 0.25),
        variation: 0.06,
      });
    }
    if (type === 'sentinel' || type === 'colossus') {
      b.add(new THREE.ConeGeometry(0.22, 0.22, 6), PAL.gold, {
        matrix: trs(0, y0 + 2.43, 0),
        variation: 0.05,
      });
    }
    if (flyer) {
      // A tasselled underside and an aether core.
      b.add(new THREE.ConeGeometry(0.34, 0.5, 10), STRAW_DARK, {
        matrix: trs(0, y0 + 0.72, 0, 0, Math.PI),
        variation: 0.14,
      });
      b.add(new THREE.OctahedronGeometry(0.13, 0), PAL.aether, {
        matrix: trs(0, y0 + 0.38, 0),
        variation: 0.02,
      });
    }
    return b.build();
  }

  private buildArmour(): THREE.BufferGeometry {
    const b = new MeshBuilder();
    b.add(new THREE.BoxGeometry(0.62, 0.66, 0.12), PAL.stoneCool, {
      matrix: trs(0, 1.42, 0.37),
      variation: 0.06,
    });
    b.add(new THREE.BoxGeometry(0.68, 0.06, 0.14), PAL.gold, {
      matrix: trs(0, 1.76, 0.37),
      variation: 0.04,
    });
    for (const side of [-1, 1]) {
      b.add(new THREE.BoxGeometry(0.34, 0.12, 0.42), PAL.stoneCool, {
        matrix: trs(side * 0.42, 1.78, 0, 0, 0, side * -0.35),
        variation: 0.06,
      });
    }
    b.add(new THREE.BoxGeometry(0.4, 0.14, 0.42), PAL.stoneCool, {
      matrix: trs(0, 2.3, 0),
      variation: 0.06,
    });
    return b.build();
  }

  private buildSword(): THREE.BufferGeometry {
    const b = new MeshBuilder();
    b.add(new THREE.BoxGeometry(0.08, 0.36, 0.08), PAL.barkDeep, { matrix: trs(0, -0.02, 0.16) });
    b.add(new THREE.BoxGeometry(0.3, 0.06, 0.1), PAL.gold, { matrix: trs(0, 0.17, 0.16) });
    b.add(new THREE.BoxGeometry(0.1, 1.15, 0.04), PAL.barkLight, {
      matrix: trs(0, 0.78, 0.16),
      variation: 0.06,
    });
    return b.build();
  }

  private buildWing(side: number): THREE.BufferGeometry {
    const b = new MeshBuilder();
    const shape = new THREE.BufferGeometry();
    shape.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0, 0, side * 0.9, 0.38, 0, side * 0.62, -0.28, 0, 0, 0, 0, side * 0.62, -0.28, 0, side * 0.9, 0.38, 0],
        3,
      ),
    );
    b.add(shape, PAL.ivory, { variation: 0.04 });
    shape.dispose();
    return b.build();
  }

  /** Spring-hinge impulse: the dummy leans away from the hit. */
  impulse(dir: THREE.Vector3, strength: number): void {
    const gain = this.type === 'colossus' ? 0.35 : this.type === 'swarm' ? 1.4 : 1;
    this.leanVelocity.x += dir.x * strength * gain;
    this.leanVelocity.y += dir.z * strength * gain;
  }

  swing(): void {
    this.swingTime = 0.32;
  }

  flash(): void {
    this.flashLevel = 1;
  }

  playDeath(dir?: THREE.Vector3): void {
    if (this.death >= 0) return;
    this.death = 0;
    if (dir && dir.lengthSq() > 1e-6) this.deathDir.copy(dir).setY(0).normalize();
  }

  update(dt: number, elapsed: number, motion: EnemyMotion): void {
    if (this.disposed) return;
    dt = Math.min(dt, 1 / 20);

    if (this.flashLevel > 0) {
      this.flashLevel = Math.max(0, this.flashLevel - dt * 6);
      this.material.emissiveIntensity = this.flashLevel * 0.55;
    }

    if (this.death >= 0) {
      this.death += dt;
      const k = Math.min(1, this.death / 0.7);
      const ease = k * k;
      this.visual.rotation.x = this.deathDir.z * ease * 1.45;
      this.visual.rotation.z = -this.deathDir.x * ease * 1.45;
      this.visual.position.y = -ease * 0.25;
      if (this.death > 1.2) this.root.visible = false;
      return;
    }

    // Damped spring: underdamped so a heavy hit wobbles a few times.
    const k = this.type === 'colossus' ? 34 : 62;
    const c = this.type === 'colossus' ? 4.2 : 5.2;
    this.leanVelocity.x += (-k * this.lean.x - c * this.leanVelocity.x) * dt;
    this.leanVelocity.y += (-k * this.lean.y - c * this.leanVelocity.y) * dt;
    this.lean.x += this.leanVelocity.x * dt;
    this.lean.y += this.leanVelocity.y * dt;
    const max = 0.75;
    const length = this.lean.length();
    if (length > max) this.lean.multiplyScalar(max / length);

    // The root yaw faces the player; lean is in world space, so rotate it
    // into the hinge's local frame.
    const yaw = this.root.rotation.y;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lx = this.lean.x * cos - this.lean.y * sin;
    const lz = this.lean.x * sin + this.lean.y * cos;
    const run = motion.moving ? Math.min(1, motion.speed / 4) : 0;
    this.hinge.rotation.x = lz + run * 0.18;
    this.hinge.rotation.z = -lx + (motion.moving ? Math.sin(elapsed * 11) * 0.05 * run : 0);

    if (this.type === 'striker') {
      if (this.swingTime > 0) {
        this.swingTime = Math.max(0, this.swingTime - dt);
        const t = 1 - this.swingTime / 0.32;
        this.arm.rotation.x = -2.3 + t * 3.4;
      } else {
        this.arm.rotation.x = THREE.MathUtils.damp(this.arm.rotation.x, -this.windup * 2.3, 9, dt);
      }
    }
    if (this.armour) this.armour.visible = !this.guardBroken;
    for (let i = 0; i < this.wings.length; i++) {
      const side = i === 0 ? -1 : 1;
      this.wings[i].rotation.y = side * (0.35 + Math.sin(elapsed * 9) * 0.45);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const geometry of this.geometries) geometry.dispose();
    this.material.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
