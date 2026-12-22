import * as THREE from 'three';
import { withRockGrain } from './rockGrain';
import type { Terrain } from './Terrain';
import { rockGeometry } from './geometry';
import { Physics, RAPIER, LAYER, groups, type Rapier } from '../physics/Physics';
import { DEBRIS_MATERIALS, type DebrisMaterial, type DebrisMaterialId } from '../physics/materials';

/** Pool size per mesh (rocks, planks); the settings cap tops out at 700 active pieces. */
export const DEBRIS_CAPACITY = 700;

export interface DebrisSpawn {
  x: number;
  y: number;
  z: number;
  count: number;
  colors: number[];
  speed?: number;
  up?: number;
  size?: number;
  spread?: number;
  height?: number;
  /** Leaves: seconds before fading. Rigid pieces linger as rubble (budget-dependent). */
  life?: number;
  /** Elongated splinters and leaf cards read better than round stones. */
  splinter?: number;
  material?: DebrisMaterialId;
  /** Extra directional velocity (Cleave, beams). */
  pushX?: number;
  pushZ?: number;
}

interface Piece {
  active: boolean;
  mesh: 0 | 1;
  index: number;
  material: DebrisMaterial;
  body: Rapier.RigidBody | null;
  /** #27: a rigid piece still waiting for its body (flies ballistically meanwhile). */
  pendingBody: boolean;
  /** Particle state (leaves) and the last rendered transform. */
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  prevQuat: THREE.Quaternion;
  spin: THREE.Vector3;
  scale: THREE.Vector3;
  age: number;
  life: number;
  /** Seconds asleep; past REST_AFTER the body turns into static rubble. */
  rest: number;
  rubble: boolean;
  fading: number;
  born: number;
}

/**
 * #27: new rigid bodies per frame. A big Cleave or Starfall spawns 100+
 * pieces at once and the first physics step paid for all of them (~20 ms);
 * the rest fly as plain ballistic pieces and get their bodies over the next
 * few frames, at the spot and speed they have reached.
 */
const BODIES_PER_FRAME = 36;
const GRAVITY = 9.81;

/** Asleep (or still) this long → static rubble. */
const REST_AFTER = 4;
/** "Still": below these linear (m/s) and angular (rad/s) speeds. */
const STILL_V = 0.15;
const STILL_W = 0.6;
/** Fade-out length when a piece expires, s. */
const FADE = 0.9;
/** Rubble lingers this long per budget step (more budget, longer piles). */
function rubbleLife(budget: number): number {
  return budget <= 120 ? 18 : budget <= 250 ? 28 : budget <= 400 ? 45 : 70;
}

const _matrix = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();
const _impulse = { x: 0, y: 0, z: 0 };
/** The plank mesh is a unit box: half-extents 0.5 (slightly inset so thin pieces don't hover). */
const _plankHalf = new THREE.Vector3(0.48, 0.46, 0.48);
const _hidden = new THREE.Matrix4().compose(new THREE.Vector3(0, -999, 0), new THREE.Quaternion(), new THREE.Vector3(0, 0, 0));

/**
 * Debris (#5): broken stone, earth clods, wood splinters and roof tiles are
 * Rapier rigid bodies (convex rock hulls, plank cuboids) that collide with
 * the heightfield, scenery, props, each other and the characters, and pile
 * up; leaves stay cheap fluttering particles. Two InstancedMeshes draw
 * everything with render interpolation. Pieces asleep for 4 s become static
 * rubble; the oldest rubble is recycled first when the settings budget
 * (Low 120 · Med 250 · High 400 · Ultra 700) is reached.
 */
export class DebrisField {
  readonly mesh: THREE.InstancedMesh;
  readonly planks: THREE.InstancedMesh;
  /** Both meshes, for adding to a scene group. */
  readonly group = new THREE.Group();
  private readonly terrain: Terrain;
  private readonly physics: Physics;
  private readonly pieces: Piece[] = [];
  private readonly free: [number[], number[]] = [[], []];
  /** Collision half-extents of the unit rock mesh (round cuboid fit). */
  private readonly rockHalf = new THREE.Vector3();
  private quality = 1;
  private active = 0;
  private clock = 0;
  private maxActive = 400;
  private wakeRubble = false;
  /** New rigid bodies made since the last `update` (#27). */
  private bodiesThisFrame = 0;

  constructor(terrain: Terrain, physics: Physics) {
    this.terrain = terrain;
    this.physics = physics;
    const rock = rockGeometry(481, 0, 0.52);
    rock.computeBoundingBox();
    // Lumpy rocks rest on their bumps: fit slightly inside the bounds.
    rock.boundingBox!.getSize(this.rockHalf).multiplyScalar(0.5 * 0.82);
    const plank = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.015,
      dithering: true,
    });
    withRockGrain(material, { scale: 1.6, strength: 0.5, bump: 0.5 });
    this.mesh = this.makeMesh(rock, material, 'DestructionDebris');
    this.planks = this.makeMesh(plank, material, 'DestructionDebrisPlanks');
    this.group.name = 'DebrisField';
    this.group.add(this.mesh, this.planks);

    for (const m of [0, 1] as const) {
      for (let i = 0; i < DEBRIS_CAPACITY; i++) this.pieces.push(makePiece(m, i));
      for (let i = DEBRIS_CAPACITY - 1; i >= 0; i--) this.free[m].push(m * DEBRIS_CAPACITY + i);
    }

    physics.onPreStep(() => this.snapshot());
    terrain.onReshape(() => {
      this.wakeRubble = true;
    });
  }

  private makeMesh(geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, DEBRIS_CAPACITY);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;
    mesh.count = 0;
    for (let i = 0; i < DEBRIS_CAPACITY; i++) {
      mesh.setMatrixAt(i, _hidden);
      mesh.setColorAt(i, _color.setRGB(0.2, 0.18, 0.16));
    }
    return mesh;
  }

  get activeCount(): number {
    return this.active;
  }

  /** Rigid bodies currently simulated (awake or resting), for the perf HUD and tests. */
  get bodyCount(): number {
    let n = 0;
    for (const piece of this.pieces) if (piece.active && piece.body) n++;
    return n;
  }

  setQuality(scale: number): void {
    this.quality = THREE.MathUtils.clamp(scale, 0.45, 1);
  }

  setBudget(maxActive: number): void {
    this.maxActive = Math.max(8, Math.min(DEBRIS_CAPACITY, Math.round(maxActive)));
    while (this.active > this.maxActive && this.recycleOldest()) {
      /* trim to the new budget */
    }
  }

  spawn(opts: DebrisSpawn): number {
    const cap = Math.round(opts.count * this.quality);
    const speed = opts.speed ?? 4.2;
    const up = opts.up ?? 4.6;
    const size = opts.size ?? 0.24;
    const spread = opts.spread ?? 0.42;
    const height = opts.height ?? 0.8;
    const life = opts.life ?? 9;
    const splinter = opts.splinter ?? 0.2;
    const material = DEBRIS_MATERIALS[opts.material ?? 'stone'];
    const meshId: 0 | 1 = material.mesh === 'rock' ? 0 : 1;
    // Far from the player the ground may not have colliders yet (#18).
    this.physics.ensureTerrain(opts.x, opts.z, 6 + spread * 4 + speed * 2);
    let spawned = 0;
    for (let n = 0; n < cap; n++) {
      if (this.active >= this.maxActive && !this.recycleOldest()) break;
      const slot = this.free[meshId].pop();
      if (slot === undefined) break;
      const piece = this.pieces[slot];
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * spread;
      const lift = Math.random();
      piece.active = true;
      piece.material = material;
      piece.pos.set(opts.x + Math.cos(angle) * radius, opts.y + lift * height, opts.z + Math.sin(angle) * radius);
      piece.prev.copy(piece.pos);
      const burst = speed * (0.45 + Math.random() * 0.9);
      piece.vel.set(
        Math.cos(angle) * burst + (Math.random() - 0.5) * 1.2 + (opts.pushX ?? 0),
        up * (0.35 + Math.random() * 0.95) + lift * 1.5,
        Math.sin(angle) * burst + (Math.random() - 0.5) * 1.2 + (opts.pushZ ?? 0),
      );
      _euler.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, 'YXZ');
      piece.quat.setFromEuler(_euler);
      piece.prevQuat.copy(piece.quat);
      piece.spin.set((Math.random() - 0.5) * 15, (Math.random() - 0.5) * 15, (Math.random() - 0.5) * 15);
      const s = size * (0.38 + Math.random() * 0.95);
      const [lx, ly, lz] = material.shape;
      const stretched = Math.random() < Math.max(splinter, material.splinterBias);
      // Wood splits into long splinters; stone and earth break into clods and flat shards.
      const long = !stretched ? 0.82 + Math.random() * 0.5 : material.mesh === 'rock' ? 1.2 + Math.random() * 0.4 : 1.7 + Math.random() * 1.6;
      const jitter = (): number => 0.75 + Math.random() * 0.5;
      piece.scale.set(s * lx * long * (material.mesh === 'rock' ? 1 : 0.6), s * ly * jitter(), s * lz * jitter());
      piece.age = 0;
      piece.life = life * (0.72 + Math.random() * 0.55);
      piece.rest = 0;
      piece.rubble = false;
      piece.fading = 0;
      piece.born = this.clock + n * 1e-4;
      piece.body = null;
      piece.pendingBody = false;
      if (material.rigid) {
        if (this.bodiesThisFrame < BODIES_PER_FRAME) {
          piece.body = this.createBody(piece);
          this.bodiesThisFrame++;
        } else {
          piece.pendingBody = true;
        }
      }

      const hex = opts.colors[(Math.random() * opts.colors.length) | 0] ?? 0x8a7a62;
      _color.setHex(hex).multiplyScalar(0.72 + Math.random() * 0.5);
      const mesh = meshId === 0 ? this.mesh : this.planks;
      mesh.setColorAt(piece.index, _color);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.count = Math.max(mesh.count, piece.index + 1);
      this.writeMatrix(piece, 1);
      spawned++;
      this.active++;
    }
    if (spawned > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.planks.instanceMatrix.needsUpdate = true;
    }
    return spawned;
  }

  private createBody(piece: Piece): Rapier.RigidBody {
    const m = piece.material;
    const world = this.physics.world;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(piece.pos.x, piece.pos.y, piece.pos.z)
      .setRotation(piece.quat)
      .setLinvel(piece.vel.x, piece.vel.y, piece.vel.z)
      .setAngvel(piece.spin)
      .setLinearDamping(m.linearDamping)
      .setAngularDamping(m.angularDamping);
    // Round cuboids: the cheapest stable stacking shape (hull-vs-hull and CCD
    // kept 300 pieces awake at 2–5 ms a step; these sleep and cost ~0.1 ms).
    const k = m.mesh === 'rock' ? this.rockHalf : _plankHalf;
    const hx = piece.scale.x * k.x;
    const hy = piece.scale.y * k.y;
    const hz = piece.scale.z * k.z;
    const border = Math.min(hx, hy, hz) * 0.35;
    const collider = RAPIER.ColliderDesc.roundCuboid(hx - border, hy - border, hz - border, border);
    const body = world.createRigidBody(desc);
    collider
      .setDensity(m.density)
      .setFriction(m.friction)
      .setRestitution(m.restitution)
      .setCollisionGroups(groups(LAYER.DEBRIS, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.DEBRIS | LAYER.PLAYER | LAYER.ENEMY | LAYER.QUERY));
    world.createCollider(collider, body);
    return body;
  }

  /** Before the frame's last physics substep: remember where pieces were, for interpolation. */
  private snapshot(): void {
    for (const piece of this.pieces) {
      const body = piece.body;
      if (!piece.active || !body || body.isSleeping() || piece.rubble) continue;
      const t = body.translation();
      const r = body.rotation();
      piece.prev.set(t.x, t.y, t.z);
      piece.prevQuat.set(r.x, r.y, r.z, r.w);
    }
  }

  /**
   * Radial (and directional) impulse on nearby pieces: Starfall, Purple and
   * Rasengan blasts scatter the rubble they land on; Cleave pushes along its
   * slash. Wakes static rubble.
   */
  blast(x: number, y: number, z: number, radius: number, strength: number, pushX = 0, pushZ = 0): number {
    let touched = 0;
    for (const piece of this.pieces) {
      const body = piece.body;
      if (!piece.active || !body) continue;
      const t = body.translation();
      const dx = t.x - x;
      const dy = t.y - y;
      const dz = t.z - z;
      const d = Math.hypot(dx, dy, dz);
      if (d > radius) continue;
      if (piece.rubble) this.unrest(piece);
      const falloff = 1 - d / radius;
      const mass = body.mass();
      const inv = d > 1e-4 ? 1 / d : 0;
      _impulse.x = (dx * inv * strength + pushX) * falloff * mass;
      _impulse.y = (Math.max(0.35, dy * inv) * strength * 0.8) * falloff * mass;
      _impulse.z = (dz * inv * strength + pushZ) * falloff * mass;
      body.applyImpulse(_impulse, true);
      piece.rest = 0;
      touched++;
    }
    return touched;
  }

  private unrest(piece: Piece): void {
    if (!piece.body) return;
    piece.rubble = false;
    piece.rest = 0;
    piece.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  }

  /** Free the oldest resting piece (or, failing that, the oldest piece) to make room. */
  private recycleOldest(): boolean {
    let best: Piece | null = null;
    let bestResting = false;
    for (const piece of this.pieces) {
      if (!piece.active) continue;
      const resting = piece.rubble || piece.rest > 0.5 || piece.fading > 0;
      if (best === null || (resting && !bestResting) || (resting === bestResting && piece.born < best.born)) {
        best = piece;
        bestResting = resting;
      }
    }
    if (!best) return false;
    this.release(best);
    return true;
  }

  private release(piece: Piece): void {
    if (piece.body) {
      this.physics.world.removeRigidBody(piece.body);
      piece.body = null;
    }
    piece.active = false;
    piece.pendingBody = false;
    const mesh = piece.mesh === 0 ? this.mesh : this.planks;
    mesh.setMatrixAt(piece.index, _hidden);
    this.free[piece.mesh].push(piece.mesh * DEBRIS_CAPACITY + piece.index);
    this.active--;
  }

  private writeMatrix(piece: Piece, fade: number): void {
    _scale.copy(piece.scale).multiplyScalar(fade);
    _matrix.compose(piece.pos, piece.quat, _scale);
    (piece.mesh === 0 ? this.mesh : this.planks).setMatrixAt(piece.index, _matrix);
  }

  update(dt: number): void {
    const step = dt > 0.05 ? 0.05 : dt < 0 ? 0 : dt;
    this.clock += step;
    this.bodiesThisFrame = 0;
    if (this.active === 0) return;
    const alpha = this.physics.alpha;
    const linger = rubbleLife(this.maxActive);
    const wake = this.wakeRubble;
    this.wakeRubble = false;

    for (const piece of this.pieces) {
      if (!piece.active) continue;
      let dirty = false;
      piece.age += step;
      if (piece.pendingBody) {
        this.fly(piece, step);
        if (this.bodiesThisFrame < BODIES_PER_FRAME) {
          piece.pendingBody = false;
          piece.body = this.createBody(piece);
          this.bodiesThisFrame++;
        }
        this.writeMatrix(piece, 1);
        continue;
      }
      const body = piece.body;
      if (body) {
        if (wake && piece.rubble) this.unrest(piece);
        if (!piece.rubble) {
          if (body.isSleeping()) {
            piece.rest += step;
          } else {
            // Rest is judged per piece: a big pile is one island and a single
            // jittering chunk would keep the whole island awake.
            const v = body.linvel();
            const w = body.angvel();
            const still = v.x * v.x + v.y * v.y + v.z * v.z < STILL_V * STILL_V && w.x * w.x + w.y * w.y + w.z * w.z < STILL_W * STILL_W;
            piece.rest = still ? piece.rest + step : 0;
            const t = body.translation();
            const r = body.rotation();
            // The heightfield is a surface with no thickness: a piece shoved
            // through it by a crowded spawn is lifted back on top.
            const floor = this.terrain.heightAt(t.x, t.z);
            if (t.y < floor - 0.25) {
              _impulse.x = t.x;
              _impulse.y = floor + piece.scale.y;
              _impulse.z = t.z;
              body.setTranslation(_impulse, true);
              const v = body.linvel();
              _impulse.x = v.x * 0.3;
              _impulse.y = Math.max(0, v.y) * 0.3;
              _impulse.z = v.z * 0.3;
              body.setLinvel(_impulse, true);
              t.y = _impulse.y = floor + piece.scale.y;
              piece.prev.set(t.x, t.y, t.z);
            }
            _pos.set(t.x, t.y, t.z);
            _quat.set(r.x, r.y, r.z, r.w);
            piece.pos.lerpVectors(piece.prev, _pos, alpha);
            piece.quat.slerpQuaternions(piece.prevQuat, _quat, alpha);
            dirty = true;
            if (t.y < -60 && piece.fading === 0) piece.fading = FADE;
          }
          if (piece.rest > REST_AFTER) {
            piece.rubble = true;
            piece.rest = 0;
            body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
          }
        } else {
          piece.rest += step;
          if (piece.rest > linger && piece.fading === 0) piece.fading = FADE;
        }
        // Safety: a piece that never settles still expires.
        if (piece.age > 40 && piece.fading === 0) piece.fading = FADE;
      } else {
        this.flutter(piece, step);
        dirty = true;
        if (piece.age > piece.life && piece.fading === 0) piece.fading = FADE;
      }

      if (piece.fading > 0) {
        piece.fading -= step;
        dirty = true;
        if (piece.fading <= 0) {
          this.release(piece);
          continue;
        }
        this.writeMatrix(piece, piece.fading / FADE);
      } else if (dirty) {
        this.writeMatrix(piece, 1);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.planks.instanceMatrix.needsUpdate = true;
  }

  /** A rigid piece waiting for its body: plain ballistics, stopped by the ground. */
  private fly(piece: Piece, step: number): void {
    piece.vel.y -= GRAVITY * step;
    piece.pos.addScaledVector(piece.vel, step);
    const ground = this.terrain.heightAt(piece.pos.x, piece.pos.z) + piece.scale.y * 0.5;
    if (piece.pos.y < ground) {
      piece.pos.y = ground;
      if (piece.vel.y < 0) piece.vel.y = 0;
    }
    _euler.set(piece.spin.x * step, piece.spin.y * step, piece.spin.z * step, 'YXZ');
    piece.quat.multiply(_quat.setFromEuler(_euler));
    piece.prev.copy(piece.pos);
    piece.prevQuat.copy(piece.quat);
  }

  /** Leaves: light gravity, heavy drag, a side-to-side flutter, then rest on the ground. */
  private flutter(piece: Piece, step: number): void {
    const ground = this.terrain.heightAt(piece.pos.x, piece.pos.z) + piece.scale.y * 0.5;
    if (piece.pos.y <= ground + 1e-3 && piece.vel.y <= 0) {
      piece.pos.y = ground;
      piece.vel.set(0, 0, 0);
      return;
    }
    const drag = Math.exp(-piece.material.linearDamping * step);
    piece.vel.x *= drag;
    piece.vel.z *= drag;
    piece.vel.y = piece.vel.y * drag - 7 * step;
    piece.vel.y = Math.max(piece.vel.y, -2.6);
    const sway = Math.sin(piece.age * 5.2 + piece.index) * 1.4;
    piece.pos.x += (piece.vel.x + sway * 0.5) * step;
    piece.pos.y += piece.vel.y * step;
    piece.pos.z += (piece.vel.z + Math.cos(piece.age * 4.1 + piece.index) * 0.7) * step;
    _euler.set(piece.spin.x * step * 0.3, piece.spin.y * step * 0.3, sway * step, 'YXZ');
    piece.quat.multiply(_quat.setFromEuler(_euler));
    if (piece.pos.y < ground) piece.pos.y = ground;
  }

  clear(): void {
    for (const piece of this.pieces) if (piece.active) this.release(piece);
    for (let m = 0; m < 2; m++) {
      this.free[m].length = 0;
      for (let i = DEBRIS_CAPACITY - 1; i >= 0; i--) this.free[m].push(m * DEBRIS_CAPACITY + i);
    }
    this.active = 0;
    this.mesh.count = 0;
    this.planks.count = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.planks.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.clear();
    this.mesh.geometry.dispose();
    this.planks.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}

function makePiece(mesh: 0 | 1, index: number): Piece {
  return {
    active: false,
    mesh,
    index,
    material: DEBRIS_MATERIALS.stone,
    body: null,
    pendingBody: false,
    pos: new THREE.Vector3(0, -999, 0),
    prev: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    prevQuat: new THREE.Quaternion(),
    spin: new THREE.Vector3(),
    scale: new THREE.Vector3(1, 1, 1),
    age: 0,
    life: 1,
    rest: 0,
    rubble: false,
    fading: 0,
    born: 0,
  };
}
