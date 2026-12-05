import * as THREE from 'three';
import { WALK_BOUNDS } from '../world/bounds';
import { DetailLod, pruneShadowCasters } from '../core/DetailLod';
import type { World } from '../world/World';
import { EnemyModel, type EnemyKind, type EnemyMotion } from '../visuals/EnemyModels';
import {
  DUMMY_TYPES,
  DummyModel,
  mitigateDummyHit,
  type DummyState,
  type DummyType,
} from './Dummy';
import type { SpellVfx } from '../visuals/Vfx';
import type { ShrineId } from './types';
import { rand } from '../core/rng';
import { hitProbe } from '../combat/HitProbe';
import { LAYER, RAPIER, groups, type Physics, type Rapier } from '../physics/Physics';

/** What EnemyManager needs from a model: Hollow and training dummies alike. */
export interface EnemyVisual {
  readonly root: THREE.Group;
  readonly height: number;
  update(dt: number, elapsed: number, motion: EnemyMotion): void;
  flash(): void;
  playDeath(dir?: THREE.Vector3): void;
  dispose(): void;
}

export type ActorKind = EnemyKind | 'dummy';

export interface Enemy {
  id: number;
  kind: ActorKind;
  model: EnemyVisual;
  /** Present on Training Grounds dummies (#7). */
  dummy?: DummyState;
  groupId: string;
  pos: THREE.Vector3;
  home: THREE.Vector3;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  radius: number;
  attackRange: number;
  attackCooldown: number;
  attackTimer: number;
  detection: number;
  aggro: boolean;
  forcedAggro: boolean;
  alive: boolean;
  dying: boolean;
  deathTimer: number;
  /** Ragdoll-lite (#5): one tumbling capsule that carries the shattering body along the hit. */
  corpse?: { body: Rapier.RigidBody; physics: Physics; lift: number; yaw: THREE.Quaternion } | null;
  xp: number;
  level: number;
  slowTimer: number;
  slowFactor: number;
  wanderAngle: number;
  wanderTimer: number;
  facing: number;
  state: 'idle' | 'chase' | 'attack' | 'dead';
  isBoss: boolean;
  lod: DetailLod;
  bar?: EnemyHealthBar;
  flashTimer: number;
  summons: number;
  specialTimer: number;
  lastHit?: HitInfo;
  freezeTimer: number;
  knockVX: number;
  knockVZ: number;
  knockTimer: number;
  staggerTimer: number;
  airHeight: number;
  airVelocity: number;
  poise: number;
  maxPoise: number;
}

export type HitWeight = 'light' | 'medium' | 'heavy' | 'cataclysm';

/** Optional damage context used by feedback, knockback and the event bus. */
export interface HitInfo {
  dir: THREE.Vector3;
  point: THREE.Vector3;
  weight: HitWeight;
  source: string;
}

interface EnemyHealthBar {
  root: THREE.Group;
  fill: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  width: number;
}

interface Hazard {
  root: THREE.Group;
  ring: THREE.Mesh;
  fill: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  radius: number;
  timer: number;
  duration: number;
  damage: number;
  heavy: boolean;
  exploded: boolean;
  owner?: Enemy;
}

interface PendingBolt {
  timer: number;
  damage: number;
  target: THREE.Vector3;
  radius: number;
}

export interface EnemyEvents {
  onPlayerHit: (amount: number, heavy: boolean, source: THREE.Vector3) => void;
  onEnemyDamaged: (enemy: Enemy, amount: number, crit: boolean) => void;
  onEnemyDeath: (enemy: Enemy) => void;
  onGroupCleared: (groupId: string) => void;
  /** Short world-space status callouts (guard break, interrupted). */
  onStatus?: (enemy: Enemy, text: string) => void;
}

interface SpawnDefinition {
  kind: EnemyKind;
  x: number;
  z: number;
}

const AMBIENT_SPAWNS: SpawnDefinition[] = [
  { kind: 'wisp', x: -37, z: 26 },
  { kind: 'wisp', x: -32, z: 20 },
  { kind: 'golem', x: -47, z: 8 },
  { kind: 'wisp', x: 26, z: 7 },
  { kind: 'wisp', x: 31, z: 11 },
  { kind: 'golem', x: 46, z: -19 },
  { kind: 'wisp', x: -9, z: -22 },
  { kind: 'golem', x: 5, z: -34 },
  { kind: 'wisp', x: -28, z: -31 },
];

const SHRINE_WAVES: Record<ShrineId, EnemyKind[]> = {
  verdant: ['wisp', 'wisp', 'wisp', 'golem'],
  tide: ['wisp', 'golem', 'golem', 'wisp'],
  sun: ['wisp', 'wisp', 'golem', 'golem', 'wisp'],
};

let stripeTexture: THREE.CanvasTexture | null = null;

/** Diagonal black/white stripes: readable without relying on hue (#9). */
function telegraphStripes(): THREE.CanvasTexture {
  if (stripeTexture) return stripeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#101010';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 11;
    for (let i = -64; i < 128; i += 22) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.stroke();
    }
  }
  stripeTexture = new THREE.CanvasTexture(canvas);
  stripeTexture.wrapS = THREE.RepeatWrapping;
  stripeTexture.wrapT = THREE.RepeatWrapping;
  stripeTexture.repeat.set(4, 4);
  stripeTexture.colorSpace = THREE.SRGBColorSpace;
  return stripeTexture;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _corpseQ = new THREE.Quaternion();
const _resolved = new THREE.Vector3();
const _facing = new THREE.Vector3();
const BAR_BG = new THREE.Color(0x101d24);
const BAR_HP = new THREE.Color(0x8ef3e2);
const BAR_GOLD = new THREE.Color(0xf2c978);

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

function distanceXZ(a: THREE.Vector3, b: THREE.Vector3): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export class EnemyManager {
  readonly group = new THREE.Group();
  private enemies: Enemy[] = [];
  private hazards: Hazard[] = [];
  private pendingBolts: PendingBolt[] = [];
  private selected: Enemy | null = null;
  private boss: Enemy | null = null;
  private nextId = 1;
  private ambientRespawn = 0;
  private clearedGroups = new Set<string>();
  private time = 0;
  /** Ambient Hollow respawn; off in the Training Grounds. */
  ambientEnabled = true;
  /** Training toggle: dummies hold still and stop attacking. */
  dummiesFrozen = false;
  /** Settings → High-contrast telegraphs (#9). */
  highContrastTelegraphs = false;

  constructor(
    private scene: THREE.Scene,
    private world: World,
    private vfx: SpellVfx,
    private events: EnemyEvents,
  ) {
    scene.add(this.group);
  }

  get activeBoss(): Enemy | null {
    return this.boss && this.boss.alive ? this.boss : null;
  }

  get all(): readonly Enemy[] {
    return this.enemies;
  }

  get livingCount(): number {
    return this.enemies.filter((enemy) => enemy.alive).length;
  }

  get selectedEnemy(): Enemy | null {
    return this.selected && this.selected.alive ? this.selected : null;
  }

  spawnAmbient(): void {
    for (const definition of AMBIENT_SPAWNS) {
      this.spawn(definition.kind, definition.x, definition.z, 'ambient', 1, false);
    }
  }

  spawnShrineWave(id: ShrineId, level: number): Enemy[] {
    const groupId = `shrine:${id}`;
    this.clearedGroups.delete(groupId);
    const shrine = this.world.locations.shrines[id];
    const kinds = SHRINE_WAVES[id];
    const spawned: Enemy[] = [];
    kinds.forEach((kind, index) => {
      const angle = (index / kinds.length) * Math.PI * 2 + rand() * 0.35;
      const ring = 4.6 + (index % 2) * 2.2;
      const x = shrine.x + Math.cos(angle) * ring;
      const z = shrine.z + Math.sin(angle) * ring;
      // Spawn clear of the stone's centre so the interaction stays readable.
      const safeX = Math.abs(x - shrine.x) < 2 ? x + 3 : x;
      const enemy = this.spawn(kind, safeX, z, groupId, level, true);
      spawned.push(enemy);
    });
    return spawned;
  }

  spawnBoss(level: number): Enemy {
    if (this.boss && this.activeBoss) return this.boss;
    const crown = this.world.locations.crown;
    const boss = this.spawn('warden', crown.x, crown.z + 1, 'boss', level, true, true);
    this.boss = boss;
    return boss;
  }

  /** Emberwick's raid (#24): Hollows that come for the village, already hunting. */
  spawnRaid(points: ReadonlyArray<{ kind: EnemyKind; x: number; z: number }>, level: number): Enemy[] {
    return points.map((p) => this.spawn(p.kind, p.x, p.z, 'raid:emberwick', level, true));
  }

  /** Harness-only spawn: independent group, not aggroed until the player nears. */
  spawnDebug(kind: EnemyKind, x: number, z: number, level = 1): Enemy {
    return this.spawn(kind, x, z, 'debug', level, false);
  }

  /** Training dummy (#7). Swarm spawns twelve swarmlings around the point. */
  spawnDummy(type: DummyType, x: number, z: number): Enemy[] {
    if (type !== 'swarm') return [this.createDummy(type, x, z, `training:${type}`)];
    const out: Enemy[] = [];
    for (let i = 0; i < 12; i++) {
      const ring = i < 5 ? 2.2 : 4.4;
      const index = i < 5 ? i : i - 5;
      const count = i < 5 ? 5 : 7;
      const angle = (index / count) * Math.PI * 2 + (i < 5 ? 0.3 : 0);
      out.push(
        this.createDummy('swarm', x + Math.sin(angle) * ring, z + Math.cos(angle) * ring, 'training:swarm'),
      );
    }
    return out;
  }

  private createDummy(type: DummyType, x: number, z: number, groupId: string): Enemy {
    const config = DUMMY_TYPES[type];
    const model = new DummyModel(type);
    const lod = new DetailLod(model.root, 0.075);
    const y = this.world.heightAt(x, z);
    model.root.position.set(x, y, z);
    model.root.traverse((child) => {
      child.userData.enemyId = this.nextId;
    });
    this.group.add(model.root);
    const enemy: Enemy = {
      id: this.nextId++,
      kind: 'dummy',
      model,
      dummy: {
        type,
        config,
        model,
        anchor: new THREE.Vector3(x, y, z),
        phase: 0,
        sinceDamage: 0,
        attackTimer: 1.5,
        windup: 0,
        guardBroken: 0,
        poiseIdle: 0,
      },
      groupId,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      hp: config.maxHp,
      maxHp: config.maxHp,
      damage: 9,
      speed: type === 'runner' ? 4 : 0,
      radius: config.radius,
      attackRange: 10,
      attackCooldown: 3,
      attackTimer: 0,
      detection: 0,
      aggro: false,
      forcedAggro: false,
      alive: true,
      dying: false,
      deathTimer: 0,
      xp: 0,
      level: 1,
      slowTimer: 0,
      slowFactor: 1,
      wanderAngle: 0,
      wanderTimer: 0,
      facing: Math.PI,
      state: 'idle',
      isBoss: false,
      lod,
      flashTimer: 0,
      summons: 0,
      specialTimer: 0,
      freezeTimer: 0,
      knockVX: 0,
      knockVZ: 0,
      knockTimer: 0,
      staggerTimer: 0,
      airHeight: config.hover,
      airVelocity: 0,
      poise: config.maxPoise,
      maxPoise: config.maxPoise,
    };
    enemy.bar = this.createBar(enemy);
    this.enemies.push(enemy);
    this.vfx.impact(_v1.set(x, y + config.hover + 0.4, z), 0xffdf9a, 0.5 * config.scale);
    return enemy;
  }

  /** Remove every training dummy (Clear dummies). */
  clearDummies(): void {
    for (const enemy of this.enemies) {
      if (!enemy.dummy) continue;
      if (enemy.bar) this.disposeBar(enemy);
      enemy.model.dispose();
      this.group.remove(enemy.model.root);
      this.cancelHazardsOf(enemy);
    }
    this.enemies = this.enemies.filter((enemy) => !enemy.dummy);
    if (this.selected?.dummy) this.selected = null;
  }

  /**
   * Armour and guard: how much of a hit lands. Called before damage so the
   * bus, damage numbers and the DPS meter all see the mitigated amount.
   */
  mitigate(enemy: Enemy, amount: number, weight: HitWeight, crit: boolean): number {
    const dummy = enemy.dummy;
    if (!dummy || !enemy.alive) return amount;
    const result = mitigateDummyHit(
      { config: dummy.config, guardBroken: dummy.guardBroken, poise: enemy.poise },
      amount,
      weight,
      crit,
    );
    enemy.poise = result.poise;
    dummy.poiseIdle = 0;
    if (result.broke) {
      dummy.guardBroken = 4;
      dummy.model.guardBroken = true;
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.9);
      this.vfx.impact(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.6, enemy.pos.z), 0xcfd8e6, 0.9);
      this.events.onStatus?.(enemy, 'GUARD BREAK');
    } else if (dummy.config.maxPoise > 0 && enemy.poise <= 0 && dummy.config.armour === 0) {
      enemy.poise = dummy.config.maxPoise;
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.5);
    }
    return result.amount;
  }

  private cancelHazardsOf(owner: Enemy): boolean {
    let cancelled = false;
    for (const hazard of this.hazards) {
      if (hazard.owner !== owner || hazard.exploded) continue;
      hazard.exploded = true;
      cancelled = true;
    }
    return cancelled;
  }

  /** Behaviour for the seven dummy types; returns movement for the model. */
  private updateDummy(enemy: Enemy, dt: number, player: THREE.Vector3, playerAlive: boolean): EnemyMotion {
    const dummy = enemy.dummy!;
    const config = dummy.config;
    const motion: EnemyMotion = { moving: false, speed: 0 };
    dummy.sinceDamage += dt;
    if (config.immortal && dummy.sinceDamage > 4 && enemy.hp < enemy.maxHp) {
      enemy.hp = enemy.maxHp;
      this.vfx.impact(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.5, enemy.pos.z), 0xa8f0c8, 0.4);
    }
    if (dummy.guardBroken > 0) {
      dummy.guardBroken = Math.max(0, dummy.guardBroken - dt);
      if (dummy.guardBroken === 0) {
        enemy.poise = enemy.maxPoise;
        dummy.model.guardBroken = false;
      }
    } else {
      dummy.poiseIdle += dt;
      if (dummy.poiseIdle > 2.5) {
        enemy.poise = Math.min(enemy.maxPoise, enemy.poise + enemy.maxPoise * 0.5 * dt);
      }
    }

    // Flyers hold their hover on a spring; launches lift them higher.
    if (config.hover > 0) {
      const target = config.hover + Math.sin(this.time * 1.6 + enemy.id) * 0.6;
      enemy.airVelocity += ((target - enemy.airHeight) * 14 - enemy.airVelocity * 3.2) * dt;
      enemy.airHeight = Math.max(0.4, enemy.airHeight + enemy.airVelocity * dt);
    }

    const toPlayerX = player.x - enemy.pos.x;
    const toPlayerZ = player.z - enemy.pos.z;
    const toPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const staggered = enemy.staggerTimer > 0;

    if (dummy.type === 'striker' && dummy.windup > 0) {
      if (staggered) {
        dummy.windup = 0;
        dummy.model.windup = 0;
        if (this.cancelHazardsOf(enemy)) this.events.onStatus?.(enemy, 'INTERRUPTED');
      } else {
        dummy.windup = Math.max(0, dummy.windup - dt);
        dummy.model.windup = Math.min(1, 1 - dummy.windup / 1.1 + 0.25);
        if (dummy.windup === 0) {
          dummy.model.windup = 0;
          dummy.model.swing();
        }
      }
    }

    if (this.dummiesFrozen || staggered) return motion;

    if (dummy.type === 'runner' && enemy.knockTimer <= 0) {
      const radius = 6;
      dummy.phase += (4 / radius) * dt;
      const tx = dummy.anchor.x + Math.sin(dummy.phase) * radius;
      const tz = dummy.anchor.z + Math.cos(dummy.phase) * radius;
      // Tangent velocity plus a correction back onto the circle after knockback.
      let vx = Math.cos(dummy.phase) * 4 + (tx - enemy.pos.x) * 2.5;
      let vz = -Math.sin(dummy.phase) * 4 + (tz - enemy.pos.z) * 2.5;
      const speed = Math.hypot(vx, vz);
      const cap = 7;
      if (speed > cap) {
        vx = (vx / speed) * cap;
        vz = (vz / speed) * cap;
      }
      enemy.pos.x += vx * enemy.slowFactor * dt;
      enemy.pos.z += vz * enemy.slowFactor * dt;
      enemy.facing = dampAngle(enemy.facing, Math.atan2(vx, vz), 10, dt);
      motion.moving = true;
      motion.speed = Math.min(speed, 4) * enemy.slowFactor;
      return motion;
    }

    if (toPlayer > 0.01) {
      enemy.facing = dampAngle(enemy.facing, Math.atan2(toPlayerX, toPlayerZ), 5, dt);
    }

    if (dummy.type === 'striker' && dummy.windup <= 0) {
      dummy.attackTimer -= dt;
      if (dummy.attackTimer <= 0 && playerAlive && toPlayer < 10) {
        dummy.attackTimer = 3;
        dummy.windup = 1.1;
        this.spawnHazard(player, 2.6, 1.1, enemy.damage, false, 0xff9a68, enemy);
        enemy.state = 'attack';
      }
    }
    return motion;
  }

  /** A dead Hollow tumbles away from the killing blow as one capsule, then dissolves. */
  private spawnCorpse(enemy: Enemy, info?: HitInfo): void {
    if (enemy.dummy || enemy.isBoss) return;
    const physics = this.world.physics;
    const radius = Math.min(1, enemy.radius) * 0.75;
    const half = Math.max(0.05, enemy.model.height * 0.5 - radius);
    const lift = half + radius;
    const dir = info?.dir ?? _v2.set(Math.sin(enemy.facing + Math.PI), 0, Math.cos(enemy.facing + Math.PI));
    const heavy = info?.weight === 'heavy' || info?.weight === 'cataclysm' ? 1.6 : 1;
    const flat = Math.hypot(dir.x, dir.z) || 1;
    const body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(enemy.pos.x, enemy.pos.y + lift + 0.05, enemy.pos.z)
        .setLinvel((dir.x / flat) * 4.5 * heavy, 2.6 * heavy, (dir.z / flat) * 4.5 * heavy)
        // Topple about the axis across the hit.
        .setAngvel({ x: (dir.z / flat) * 5 * heavy, y: (rand() - 0.5) * 2, z: (-dir.x / flat) * 5 * heavy })
        .setLinearDamping(0.4)
        .setAngularDamping(0.8),
    );
    physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(half, radius)
        .setDensity(1.2)
        .setFriction(0.9)
        .setRestitution(0.1)
        .setCollisionGroups(groups(LAYER.ENEMY, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER | LAYER.DEBRIS)),
      body,
    );
    const yaw = new THREE.Quaternion().setFromAxisAngle(_v1.set(0, 1, 0), enemy.facing);
    enemy.corpse = { body, physics, lift, yaw };
  }

  private followCorpse(enemy: Enemy): void {
    const corpse = enemy.corpse;
    if (!corpse) return;
    const t = corpse.body.translation();
    const r = corpse.body.rotation();
    const root = enemy.model.root;
    // Root sits at the capsule's foot: centre minus the rotated half-height.
    _corpseQ.set(r.x, r.y, r.z, r.w);
    _v1.set(0, -corpse.lift, 0).applyQuaternion(_corpseQ);
    root.position.set(t.x + _v1.x, t.y + _v1.y, t.z + _v1.z);
    root.quaternion.copy(_corpseQ).multiply(corpse.yaw);
    enemy.pos.set(t.x, t.y - corpse.lift, t.z);
  }

  private releaseCorpse(enemy: Enemy): void {
    const corpse = enemy.corpse;
    if (!corpse) return;
    enemy.corpse = null;
    if (corpse.physics.world.bodies.contains(corpse.body.handle)) corpse.physics.world.removeRigidBody(corpse.body);
  }

  /**
   * Physics pass for one enemy's frame of movement (#5): separation from
   * the others (a knocked-back body shoves the ones it hits), then the whole
   * move swept through Rapier's character controller against walls, huts,
   * trunks and pillars, so knockback cannot tunnel through scenery.
   */
  private resolveMove(enemy: Enemy, from: THREE.Vector3): void {
    for (const other of this.enemies) {
      if (other === enemy || !other.alive) continue;
      const dx = enemy.pos.x - other.pos.x;
      const dz = enemy.pos.z - other.pos.z;
      const reach = (enemy.radius + other.radius) * 0.8;
      const d2 = dx * dx + dz * dz;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-4 ? dx / d : Math.sin(enemy.id * 2.4);
      const nz = d > 1e-4 ? dz / d : Math.cos(enemy.id * 2.4);
      const overlap = reach - d;
      // The lighter (smaller) body gives way more.
      const share = other.radius / (enemy.radius + other.radius);
      enemy.pos.x += nx * overlap * share;
      enemy.pos.z += nz * overlap * share;
      // A flying body knocks into the ones it meets.
      const push = enemy.knockVX * -nx + enemy.knockVZ * -nz;
      if (enemy.knockTimer > 0 && push > 2 && !other.dummy) {
        other.knockVX += -nx * push * 0.45;
        other.knockVZ += -nz * push * 0.45;
        other.knockTimer = Math.max(other.knockTimer, 0.25);
        enemy.knockVX *= 0.7;
        enemy.knockVZ *= 0.7;
      }
    }
    const dx = enemy.pos.x - from.x;
    const dz = enemy.pos.z - from.z;
    if (dx * dx + dz * dz < 1e-10) return;
    const mover = this.world.enemyMover(enemy.radius);
    mover.move(from, dx, dz, _resolved);
    enemy.pos.x = _resolved.x;
    enemy.pos.z = _resolved.z;
    if (mover.blocked && enemy.knockTimer > 0) {
      // Slammed into a wall: the knockback dies there.
      enemy.knockVX *= 0.25;
      enemy.knockVZ *= 0.25;
    }
  }

  private spawn(
    kind: EnemyKind,
    x: number,
    z: number,
    groupId: string,
    level: number,
    forcedAggro: boolean,
    isBoss = false,
  ): Enemy {
    const model = new EnemyModel(this.scene, kind);
    const lod = new DetailLod(model.root, kind === 'warden' ? 0.11 : 0.075);
    pruneShadowCasters(model.root, kind === 'wisp' ? 7 : kind === 'golem' ? 18 : 32);
    const y = this.world.heightAt(x, z);
    model.root.position.set(x, y, z);
    model.root.userData.enemyId = this.nextId;
    model.root.traverse((child) => {
      child.userData.enemyId = this.nextId;
    });
    this.group.add(model.root);

    const scale = 1 + (level - 1) * 0.13;
    const baseByKind: Record<EnemyKind, { hp: number; damage: number; speed: number; radius: number; range: number; attackCooldown: number; detection: number; xp: number }> = {
      wisp: {
        hp: 38 * scale,
        damage: 7 * scale,
        speed: 2.8,
        radius: 0.6,
        range: 7.6,
        attackCooldown: 2.35,
        detection: 11.5,
        xp: 9,
      },
      golem: {
        hp: 150 * scale,
        damage: 16 * scale,
        speed: 1.65,
        radius: 1.05,
        range: 2.5,
        attackCooldown: 2.9,
        detection: 10.5,
        xp: 27,
      },
      warden: {
        hp: 1380 + level * 90,
        damage: 26 * scale,
        speed: 1.75,
        radius: 2.3,
        range: 4.4,
        attackCooldown: 3.2,
        detection: 32,
        xp: 320,
      },
    };

    const base = baseByKind[kind];
    const enemy: Enemy = {
      id: this.nextId++,
      kind,
      model,
      groupId,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      hp: base.hp,
      maxHp: base.hp,
      damage: base.damage,
      speed: base.speed,
      radius: base.radius,
      attackRange: base.range,
      attackCooldown: base.attackCooldown,
      attackTimer: 0.6 + rand() * 1.2,
      detection: base.detection,
      aggro: forcedAggro,
      forcedAggro,
      alive: true,
      dying: false,
      deathTimer: 0,
      xp: base.xp,
      level,
      slowTimer: 0,
      slowFactor: 1,
      wanderAngle: rand() * Math.PI * 2,
      wanderTimer: rand() * 3,
      facing: rand() * Math.PI * 2,
      state: forcedAggro ? 'chase' : 'idle',
      isBoss,
      lod,
      flashTimer: 0,
      summons: 0,
      specialTimer: 6.5,
      freezeTimer: 0,
      knockVX: 0,
      knockVZ: 0,
      knockTimer: 0,
      staggerTimer: 0,
      airHeight: 0,
      airVelocity: 0,
      poise: kind === 'warden' ? 60 : kind === 'golem' ? 22 : 8,
      maxPoise: kind === 'warden' ? 60 : kind === 'golem' ? 22 : 8,
    };

    if (!isBoss) enemy.bar = this.createBar(enemy);
    this.enemies.push(enemy);

    if (forcedAggro) {
      this.vfx.impact(_v1.set(x, y + 0.4, z), kind === 'wisp' ? 0x8ef3e2 : 0xffcb7a, 0.55);
    }

    return enemy;
  }

  private createBar(enemy: Enemy): EnemyHealthBar {
    const width = enemy.kind === 'golem' ? 1.15 : 0.92;
    const root = new THREE.Group();
    root.renderOrder = 40;

    const bgGeo = new THREE.PlaneGeometry(width + 0.06, 0.13);
    const bgMat = new THREE.MeshBasicMaterial({
      color: BAR_BG,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const bg = new THREE.Mesh(bgGeo, bgMat);
    bg.renderOrder = 40;
    root.add(bg);

    const fillGeo = new THREE.PlaneGeometry(width, 0.07);
    const fillMat = new THREE.MeshBasicMaterial({
      color: enemy.kind === 'golem' ? BAR_GOLD : BAR_HP,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.position.z = 0.003;
    fill.renderOrder = 41;
    root.add(fill);

    const crestMaterial = new THREE.MeshBasicMaterial({
      color: enemy.kind === 'golem' ? BAR_GOLD : BAR_HP,
      transparent: true,
      opacity: 0.72,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const crest = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), crestMaterial);
    crest.position.set(-(width * 0.5) - 0.105, 0, 0.002);
    crest.rotation.z = Math.PI / 4;
    crest.renderOrder = 40;
    root.add(crest);

    root.visible = false;
    this.group.add(root);
    return { root, fill, fillMat, width };
  }

  private disposeBar(enemy: Enemy): void {
    if (!enemy.bar) return;
    this.group.remove(enemy.bar.root);
    enemy.bar.root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
    });
    enemy.bar = undefined;
  }

  private damagePlayer(amount: number, heavy: boolean, source: THREE.Vector3): void {
    this.events.onPlayerHit(amount, heavy, source.clone());
  }

  private spawnHazard(
    at: THREE.Vector3,
    radius: number,
    duration: number,
    damage: number,
    heavy: boolean,
    color = 0xff9a68,
    owner?: Enemy,
  ): void {
    const y = this.world.heightAt(at.x, at.z) + 0.045;
    const root = new THREE.Group();
    root.position.set(at.x, y, at.z);

    const contrast = this.highContrastTelegraphs;
    const fillMat = new THREE.MeshBasicMaterial({
      color: contrast ? 0xffffff : color,
      map: contrast ? telegraphStripes() : null,
      transparent: true,
      opacity: contrast ? 0.5 : 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: contrast ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false,
    });
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.renderOrder = 7;
    root.add(fill);

    const ringMat = new THREE.MeshBasicMaterial({
      color: contrast ? 0xffffff : color,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: contrast ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(contrast ? 0.9 : 0.94, 1, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 8;
    root.add(ring);
    if (contrast) {
      // A dark keyline outside the white ring holds on bright ground too.
      const edge = new THREE.Mesh(
        new THREE.RingGeometry(1, 1.06, 64),
        new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
      );
      edge.rotation.x = -Math.PI / 2;
      edge.renderOrder = 8;
      root.add(edge);
    }

    root.scale.setScalar(radius);
    this.group.add(root);
    this.hazards.push({
      root,
      ring,
      fill,
      fillMat,
      pos: new THREE.Vector3(at.x, y, at.z),
      radius,
      timer: 0,
      duration,
      damage,
      heavy,
      exploded: false,
      owner,
    });
  }

  private fireWispBolt(enemy: Enemy, target: THREE.Vector3): void {
    const from = _v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.72, enemy.pos.z).clone();
    const to = _v2.set(target.x, target.y + 1.1, target.z).clone();
    this.vfx.bolt(from, to, 0x8ef3e2);
    this.pendingBolts.push({
      timer: 0.26,
      damage: enemy.damage,
      target: new THREE.Vector3(target.x, target.y, target.z),
      radius: 2.3,
    });
    enemy.state = 'attack';
  }

  private bossSummon(boss: Enemy, count: number): void {
    for (let index = 0; index < count; index += 1) {
      const angle = (index / Math.max(1, count)) * Math.PI * 2 + rand();
      const x = boss.pos.x + Math.cos(angle) * 5;
      const z = boss.pos.z + Math.sin(angle) * 5;
      const add = this.spawn('wisp', x, z, 'boss:adds', boss.level, true);
      add.hp *= 1.15;
      add.maxHp = add.hp;
    }
    this.vfx.nova(_v1.set(boss.pos.x, boss.pos.y + 1, boss.pos.z), 0xff8f6a, 6.5);
  }

  /** Per-entity hitstop: hold pose while the camera keeps moving (#6). */
  freeze(enemy: Enemy, seconds: number): void {
    if (!enemy.alive || enemy.dying) return;
    enemy.freezeTimer = Math.max(enemy.freezeTimer, seconds);
  }

  /** Knockback, launch and stagger from a FeedbackDirector profile. */
  react(
    enemy: Enemy,
    dir: THREE.Vector3,
    knockback: number,
    launch: number,
    stagger: number,
  ): void {
    if (!enemy.alive || enemy.dying) return;
    const resist = enemy.dummy
      ? enemy.dummy.config.resist
      : enemy.kind === 'warden'
        ? 0.22
        : enemy.kind === 'golem'
          ? 0.55
          : 1;
    if (enemy.dummy) {
      enemy.dummy.model.impulse(dir, 1.2 + knockback * 1.1 + launch * 0.25 + stagger * 4);
    }
    if (knockback > 0) {
      enemy.knockVX = dir.x * knockback * resist * 8;
      enemy.knockVZ = dir.z * knockback * resist * 8;
      enemy.knockTimer = Math.max(enemy.knockTimer, 0.4 + knockback * 0.12);
    }
    if (launch > 0) {
      enemy.airHeight = Math.max(enemy.airHeight, 0.05);
      enemy.airVelocity = Math.max(enemy.airVelocity, launch * (enemy.kind === 'warden' ? 0.35 : 1));
    }
    enemy.poise = Math.max(0, enemy.poise - stagger * 8);
    if (stagger > 0) {
      enemy.staggerTimer = Math.max(enemy.staggerTimer, stagger);
      enemy.model.root.rotation.x = -0.16;
      enemy.model.root.scale.y = 0.94;
    }
  }

  damage(enemy: Enemy, amount: number, crit: boolean, info?: HitInfo): boolean {
    if (!enemy.alive || enemy.dying) return false;
    if (info) enemy.lastHit = info;
    const rounded = Math.max(1, Math.round(amount));
    enemy.hp = Math.max(0, enemy.hp - rounded);
    if (enemy.dummy) {
      enemy.dummy.sinceDamage = 0;
      if (enemy.dummy.config.immortal) enemy.hp = Math.max(1, enemy.hp);
    }
    enemy.flashTimer = 0.13;
    enemy.model.flash();
    enemy.aggro = true;
    this.events.onEnemyDamaged(enemy, rounded, crit);

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.dying = true;
      enemy.state = 'dead';
      enemy.deathTimer = 0;
      this.vfx.enemyDeath(
        _v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.45, enemy.pos.z),
        enemy.kind === 'wisp' ? 0x8ef3e2 : enemy.kind === 'golem' || enemy.dummy ? 0xf2c978 : 0xff8f6a,
      );
      enemy.model.playDeath(info?.dir);
      this.spawnCorpse(enemy, info);
      if (enemy.bar) enemy.bar.root.visible = false;
      this.events.onEnemyDeath(enemy);
      if (this.selected === enemy) this.selected = null;

      if (enemy.groupId.startsWith('shrine:') && !this.clearedGroups.has(enemy.groupId)) {
        const remaining = this.enemies.some(
          (other) => other.alive && other !== enemy && other.groupId === enemy.groupId,
        );
        if (!remaining) {
          this.clearedGroups.add(enemy.groupId);
          this.events.onGroupCleared(enemy.groupId);
        }
      }
      if (enemy.isBoss) this.boss = null;
      return true;
    }
    return false;
  }

  setSelected(enemy: Enemy | null): void {
    this.selected = enemy;
  }

  nearest(pos: THREE.Vector3, maxDistance: number, exclude?: Enemy | null): Enemy | null {
    let best: Enemy | null = null;
    let bestDistance = maxDistance;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (exclude && enemy === exclude) continue;
      const distance = distanceXZ(pos, enemy.pos);
      if (distance < bestDistance) {
        best = enemy;
        bestDistance = distance;
      }
    }
    return best;
  }

  enemiesInRadius(pos: THREE.Vector3, radius: number): Enemy[] {
    hitProbe.circle(pos.x, pos.z, radius);
    return this.enemies.filter((enemy) => enemy.alive && distanceXZ(pos, enemy.pos) <= radius + enemy.radius);
  }

  enemiesAlongLine(from: THREE.Vector3, to: THREE.Vector3, width: number): Enemy[] {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq < 0.001) return [];
    if (hitProbe.enabled) hitProbe.path([from, to], width);
    return this.enemies.filter((enemy) => {
      if (!enemy.alive) return false;
      const t = Math.max(
        0,
        Math.min(1, ((enemy.pos.x - from.x) * dx + (enemy.pos.z - from.z) * dz) / lengthSq),
      );
      const px = from.x + dx * t;
      const pz = from.z + dz * t;
      const dist = Math.hypot(enemy.pos.x - px, enemy.pos.z - pz);
      return dist <= width + enemy.radius;
    });
  }

  raycast(raycaster: THREE.Raycaster): Enemy | null {
    const roots = this.enemies.filter((enemy) => enemy.alive).map((enemy) => enemy.model.root);
    const hits = raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        if (typeof object.userData.enemyId === 'number') {
          const enemy = this.enemies.find((entry) => entry.id === object?.userData.enemyId);
          if (enemy && enemy.alive) return enemy;
        }
        object = object.parent;
      }
    }
    return null;
  }

  clearAllEnemies(includeBoss = true): void {
    for (const enemy of this.enemies) {
      if (!includeBoss && enemy.isBoss) continue;
      this.releaseCorpse(enemy);
      if (enemy.bar) this.disposeBar(enemy);
      enemy.model.dispose();
      this.group.remove(enemy.model.root);
    }
    this.enemies = includeBoss ? [] : this.enemies.filter((enemy) => enemy.isBoss);
    if (includeBoss) this.boss = null;
    this.selected = null;
    this.clearHazards();
    this.pendingBolts = [];
    this.ambientRespawn = 0;
    this.clearedGroups.clear();
  }

  clearHazards(): void {
    for (const hazard of this.hazards) {
      this.disposeHazard(hazard);
    }
    this.hazards = [];
  }

  resetForRespawn(): void {
    if (!this.ambientEnabled) {
      // Training Grounds: keep the dummies, drop anything mid-swing.
      this.clearHazards();
      this.pendingBolts = [];
      return;
    }
    this.clearAllEnemies(true);
    this.spawnAmbient();
    this.ambientRespawn = 0;
  }

  private disposeHazard(hazard: Hazard): void {
    this.group.remove(hazard.root);
    hazard.root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
    });
  }

  update(
    dt: number,
    elapsed: number,
    player: THREE.Vector3,
    playerAlive: boolean,
    camera: THREE.Camera,
  ): void {
    this.time = elapsed;
    this.ambientRespawn += dt;

    for (const enemy of this.enemies) {
      if (enemy.dying) {
        enemy.deathTimer += dt;
        this.followCorpse(enemy);
        enemy.model.update(dt, elapsed, { moving: false, speed: 0 });
        enemy.lod.update(camera.position.distanceTo(enemy.pos));
        if (enemy.bar) enemy.bar.root.visible = false;
        if (enemy.deathTimer > 1.65) {
          this.releaseCorpse(enemy);
          if (enemy.bar) this.disposeBar(enemy);
          enemy.model.dispose();
          this.group.remove(enemy.model.root);
        }
        continue;
      }

      if (!enemy.alive) continue;
      _prev.copy(enemy.pos);

      if (enemy.freezeTimer > 0) {
        enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt);
        enemy.lod.update(camera.position.distanceTo(enemy.pos));
        continue;
      }

      if (enemy.knockTimer > 0) {
        enemy.pos.x += enemy.knockVX * dt;
        enemy.pos.z += enemy.knockVZ * dt;
        const damping = Math.exp(-3.2 * dt);
        enemy.knockVX *= damping;
        enemy.knockVZ *= damping;
        enemy.knockTimer = Math.max(0, enemy.knockTimer - dt);
      }
      const hovering = Boolean(enemy.dummy && enemy.dummy.config.hover > 0);
      if (!hovering && (enemy.airHeight > 0 || enemy.airVelocity !== 0)) {
        enemy.airVelocity -= 20 * dt;
        enemy.airHeight += enemy.airVelocity * dt;
        if (enemy.airHeight <= 0) {
          enemy.airHeight = 0;
          enemy.airVelocity = 0;
        }
      }
      const staggered = enemy.staggerTimer > 0;
      if (staggered) enemy.staggerTimer = Math.max(0, enemy.staggerTimer - dt);

      enemy.flashTimer = Math.max(0, enemy.flashTimer - dt);
      enemy.attackTimer = Math.max(0, enemy.attackTimer - dt);
      enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
      if (enemy.slowTimer === 0) enemy.slowFactor = 1;
      if (enemy.staggerTimer <= 0) {
        enemy.poise = Math.min(enemy.maxPoise, enemy.poise + enemy.maxPoise * 0.22 * dt);
      }

      const toPlayer = distanceXZ(enemy.pos, player);
      if (!enemy.forcedAggro && !enemy.aggro && playerAlive && toPlayer < enemy.detection) {
        enemy.aggro = true;
      }
      if (!playerAlive) enemy.aggro = false;
      if (!enemy.forcedAggro && enemy.aggro && toPlayer > 28) {
        enemy.aggro = false;
        enemy.state = 'idle';
      }

      let moving = false;
      let speed = enemy.speed * enemy.slowFactor;

      if (enemy.dummy) {
        const motion = this.updateDummy(enemy, dt, player, playerAlive);
        moving = motion.moving;
        speed = motion.speed;
      } else if (!staggered && enemy.aggro && playerAlive) {
        enemy.state = enemy.state === 'attack' ? 'attack' : 'chase';
        const desired = enemy.kind === 'wisp' ? 5.4 : enemy.kind === 'warden' ? 3.7 : 0;
        const direction = _v1.set(player.x - enemy.pos.x, 0, player.z - enemy.pos.z);
        if (direction.lengthSq() > 0.0001) direction.normalize();
        let moveDirection = 0;
        if (toPlayer > enemy.attackRange + 0.6) moveDirection = 1;
        else if (enemy.kind === 'wisp' && toPlayer < desired - 1.2) moveDirection = -1;

        if (moveDirection !== 0) {
          const strafe = Math.sin(elapsed * 0.7 + enemy.id) * (enemy.kind === 'wisp' ? 0.42 : 0.1);
          const dx = direction.x;
          const dz = direction.z;
          direction.x += -dz * strafe;
          direction.z += dx * strafe;
          direction.normalize();
          enemy.pos.x += direction.x * speed * dt * moveDirection;
          enemy.pos.z += direction.z * speed * dt * moveDirection;
          enemy.pos.x = THREE.MathUtils.clamp(enemy.pos.x, -WALK_BOUNDS.x + 2, WALK_BOUNDS.x - 2);
          enemy.pos.z = THREE.MathUtils.clamp(enemy.pos.z, WALK_BOUNDS.zMin + 2, WALK_BOUNDS.zMax - 2);
          moving = true;
          enemy.facing = dampAngle(
            enemy.facing,
            Math.atan2(direction.x * moveDirection, direction.z * moveDirection),
            7,
            dt,
          );
        } else {
          enemy.facing = dampAngle(enemy.facing, Math.atan2(direction.x, direction.z), 7, dt);
        }

        if (enemy.attackTimer <= 0 && toPlayer <= enemy.attackRange + 0.5) {
          enemy.attackTimer = enemy.attackCooldown;
          if (enemy.kind === 'wisp') {
            this.fireWispBolt(enemy, player);
          } else {
            const radius = enemy.kind === 'warden' ? 4.1 : 3;
            this.spawnHazard(
              player,
              radius,
              0.85,
              enemy.damage,
              enemy.kind === 'warden',
              enemy.kind === 'warden' ? 0xff6f4f : 0xffa171,
            );
            enemy.state = 'attack';
          }
        }

        if (enemy.kind === 'warden') {
          enemy.specialTimer -= dt;
          if (enemy.hp < enemy.maxHp * 0.68 && enemy.summons === 0) {
            enemy.summons = 1;
            this.bossSummon(enemy, 2);
          }
          if (enemy.hp < enemy.maxHp * 0.34 && enemy.summons === 1) {
            enemy.summons = 2;
            enemy.speed *= 1.18;
            this.bossSummon(enemy, 3);
            this.vfx.levelUp(enemy.pos.clone());
          }
          if (enemy.specialTimer <= 0 && toPlayer < 20) {
            enemy.specialTimer = 7.8;
            this.spawnHazard(enemy.pos, 8.2, 1.55, enemy.damage * 1.35, true, 0xff7258);
          }
        }
      } else if (!staggered) {
        enemy.state = 'idle';
        enemy.wanderTimer -= dt;
        if (enemy.wanderTimer <= 0) {
          enemy.wanderTimer = 2.4 + rand() * 4.5;
          enemy.wanderAngle = rand() * Math.PI * 2;
        }
        const homeDistance = distanceXZ(enemy.pos, enemy.home);
        if (homeDistance > 3.8) {
          enemy.wanderAngle = Math.atan2(enemy.home.x - enemy.pos.x, enemy.home.z - enemy.pos.z);
        }
        const wanderX = Math.sin(enemy.wanderAngle);
        const wanderZ = Math.cos(enemy.wanderAngle);
        // Ambient creatures drift slowly and animatically rather than pacing like guards.
        if (enemy.home.distanceToSquared(enemy.pos) < 12 && Math.sin(elapsed * 0.35 + enemy.id) > -0.55) {
          const idleSpeed = enemy.speed * 0.16;
          enemy.pos.x += wanderX * idleSpeed * dt;
          enemy.pos.z += wanderZ * idleSpeed * dt;
          moving = true;
          speed = idleSpeed;
          enemy.facing = dampAngle(enemy.facing, enemy.wanderAngle, 2.2, dt);
        }
      }

      this.resolveMove(enemy, _prev);
      enemy.pos.y = this.world.heightAt(enemy.pos.x, enemy.pos.z) + enemy.airHeight;
      enemy.model.root.position.copy(enemy.pos);
      enemy.model.root.rotation.y = enemy.facing;
      enemy.model.root.rotation.x = THREE.MathUtils.damp(enemy.model.root.rotation.x, 0, 10, dt);
      enemy.model.root.scale.y = THREE.MathUtils.damp(enemy.model.root.scale.y, 1, 8, dt);
      enemy.model.update(dt, elapsed, { moving, speed });
      enemy.lod.update(camera.position.distanceTo(enemy.pos));

      if (enemy.bar) {
        const ratio = THREE.MathUtils.clamp(enemy.hp / enemy.maxHp, 0, 1);
        const fill = enemy.bar.fill;
        fill.scale.x = Math.max(0.001, ratio);
        fill.position.x = -(enemy.bar.width * (1 - ratio)) / 2;
        enemy.bar.fillMat.color.set(enemy.kind === 'golem' || enemy.dummy ? BAR_GOLD : BAR_HP);
        enemy.bar.root.position.set(
          enemy.pos.x,
          enemy.pos.y + enemy.model.height + 0.42,
          enemy.pos.z,
        );
        enemy.bar.root.quaternion.copy(camera.quaternion);
        const show = enemy.aggro || this.selected === enemy || enemy.hp < enemy.maxHp;
        enemy.bar.root.visible = show && ratio > 0.001;
      }
    }

    // Hazards tick after enemies, before cleanup.
    for (const hazard of this.hazards) {
      hazard.timer += dt;
      const progress = THREE.MathUtils.clamp(hazard.timer / hazard.duration, 0, 1);
      const pulse = 0.93 + Math.sin(progress * Math.PI) * 0.07 + Math.sin(elapsed * 18) * 0.008;
      hazard.ring.scale.setScalar(pulse);
      hazard.fillMat.opacity = hazard.fillMat.map ? 0.3 + progress * 0.35 : 0.06 + progress * 0.18;
      (hazard.ring.material as THREE.MeshBasicMaterial).opacity = 0.32 + progress * 0.55;

      if (!hazard.exploded && progress >= 1) {
        hazard.exploded = true;
        this.vfx.impact(
          _v2.set(hazard.pos.x, hazard.pos.y + 0.25, hazard.pos.z),
          hazard.heavy ? 0xff7b55 : 0xffb37c,
          hazard.radius * 0.55,
        );
        if (playerAlive && distanceXZ(player, hazard.pos) <= hazard.radius) {
          this.damagePlayer(hazard.damage, hazard.heavy, hazard.pos);
        }
      }
    }

    for (const bolt of this.pendingBolts) {
      bolt.timer -= dt;
    }
    const expiredBolts = this.pendingBolts.filter((bolt) => bolt.timer <= 0);
    for (const bolt of expiredBolts) {
      this.vfx.impact(_v2.set(bolt.target.x, bolt.target.y + 1, bolt.target.z), 0x8ef3e2, 0.5);
      if (playerAlive && distanceXZ(player, bolt.target) <= bolt.radius) {
        this.damagePlayer(bolt.damage, false, bolt.target);
      }
    }
    this.pendingBolts = this.pendingBolts.filter((bolt) => bolt.timer > 0);

    for (const hazard of this.hazards.filter((entry) => entry.exploded)) {
      this.disposeHazard(hazard);
    }
    this.hazards = this.hazards.filter((hazard) => !hazard.exploded);

    this.enemies = this.enemies.filter((enemy) => {
      if (enemy.dying && enemy.deathTimer > 1.65) return false;
      return true;
    });

    // Respawning keeps the meadow feeling inhabited after the player has wandered.
    if (this.ambientEnabled && this.ambientRespawn > 38 && !this.enemies.some((enemy) => enemy.groupId === 'ambient' && enemy.alive)) {
      this.ambientRespawn = 0;
      this.spawnAmbient();
    }
  }

  dispose(): void {
    this.clearAllEnemies(true);
    this.scene.remove(this.group);
  }
}
