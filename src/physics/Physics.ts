/**
 * Rapier physics (#5): one world per playable zone, stepped at a fixed
 * 1/60 s with an accumulator (at most 4 substeps a frame) and an
 * interpolation alpha for rendering. Owns the terrain heightfield (rebuilt
 * after carving), static scenery colliders (convex hulls recorded by the
 * mesh builders), the debris bodies' world, a kinematic character mover and
 * the queries abilities use (ray, shape cast, sphere overlap).
 *
 * `initPhysics()` must resolve before any `Physics` is constructed; boot
 * does it while the loading screen paints.
 */
import type * as Rapier from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export type { Rapier };

/**
 * The Rapier module, loaded on demand: its base64 WASM is a separate ~2 MB
 * chunk fetched in parallel with boot instead of weighing on the entry bundle.
 */
export let RAPIER: typeof Rapier.default;

let ready = false;
let _ray: Rapier.Ray;

/** Load the WASM (embedded as base64 in the -compat build). Idempotent. */
export async function initPhysics(): Promise<void> {
  if (ready) return;
  const mod = await import('@dimforge/rapier3d-compat');
  RAPIER = mod.default;
  await RAPIER.init();
  _ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  ready = true;
}

export function physicsReady(): boolean {
  return ready;
}

/** Collision layers (membership bits). */
export const LAYER = {
  TERRAIN: 1 << 0,
  STATIC: 1 << 1,
  DEBRIS: 1 << 2,
  PLAYER: 1 << 3,
  ENEMY: 1 << 4,
  PROJECTILE: 1 << 5,
  TRIGGER: 1 << 6,
  /** Standing destructible props (huts, trees, pillars, boulders). */
  PROP: 1 << 7,
  /** Character-movement queries (never a collider's membership in the simulation). */
  QUERY: 1 << 8,
} as const;

const ALL = 0xffff;

/** Rapier interaction groups: membership in the high 16 bits, filter in the low 16. */
export function groups(member: number, filter: number): number {
  return ((member & 0xffff) << 16) | (filter & 0xffff);
}

/** What blocks walking characters. */
export const WALK_BLOCKERS = LAYER.STATIC | LAYER.PROP;

export const FIXED_STEP = 1 / 60;
const MAX_SUBSTEPS = 4;

/** Heightfield source: a square grid of (seg + 1)² heights, row-major by z. */
export interface HeightfieldSource {
  readonly heights: Float32Array;
  readonly segments: number;
  readonly size: number;
  /** Notified after the heights change (craters, cuts, resets). */
  onReshape(listener: () => void): void;
}

export interface PhysicsStats {
  stepMs: number;
  substeps: number;
  bodies: number;
  colliders: number;
  terrainRebuildMs: number;
}

const _identity = { x: 0, y: 0, z: 0, w: 1 };
const _move = { x: 0, y: 0, z: 0 };
const _pos = { x: 0, y: 0, z: 0 };

export interface RayHit {
  point: THREE.Vector3;
  distance: number;
  collider: Rapier.Collider;
}

export class Physics {
  readonly world: Rapier.World;
  /** Scales the fixed step for hitstop/slow-mo when the caller passes unscaled time. */
  timeScale = 1;
  /** Render interpolation between the last two fixed states, 0..1. */
  alpha = 0;
  readonly stats: PhysicsStats = { stepMs: 0, substeps: 0, bodies: 0, colliders: 0, terrainRebuildMs: 0 };

  private acc = 0;
  private terrain: HeightfieldSource | null = null;
  private terrainCollider: Rapier.Collider | null = null;
  private terrainDirty = false;
  private readonly transposed: Float32Array[] = [];
  private readonly preStep: Array<() => void> = [];
  private readonly postStep: Array<() => void> = [];
  private debugLines: THREE.LineSegments | null = null;

  constructor(gravity = -25) {
    if (!ready) throw new Error('Physics used before initPhysics() resolved');
    this.world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
    this.world.timestep = FIXED_STEP;
  }

  /** Called before the final substep of a frame (snapshot for interpolation). */
  onPreStep(listener: () => void): void {
    this.preStep.push(listener);
  }

  onPostStep(listener: () => void): void {
    this.postStep.push(listener);
  }

  /** Advance by a frame's (already time-scaled) dt. Returns the substeps taken. */
  step(dt: number): number {
    const t0 = performance.now();
    if (this.terrainDirty) this.rebuildTerrain();
    this.acc += Math.max(0, dt) * this.timeScale;
    let substeps = 0;
    if (this.acc > FIXED_STEP * MAX_SUBSTEPS) this.acc = FIXED_STEP * MAX_SUBSTEPS;
    while (this.acc >= FIXED_STEP) {
      if (this.acc < FIXED_STEP * 2) for (const fn of this.preStep) fn();
      this.world.step();
      this.acc -= FIXED_STEP;
      substeps++;
    }
    if (substeps > 0) for (const fn of this.postStep) fn();
    this.alpha = this.acc / FIXED_STEP;
    this.stats.stepMs = performance.now() - t0;
    this.stats.substeps = substeps;
    this.stats.bodies = this.world.bodies.len();
    this.stats.colliders = this.world.colliders.len();
    if (this.debugLines?.visible) this.refreshDebug();
    return substeps;
  }

  /* Terrain --------------------------------------------------------- */

  /** Track a heightfield; the collider is rebuilt (once per frame at most) whenever it reshapes. */
  attachTerrain(source: HeightfieldSource): void {
    this.terrain = source;
    source.onReshape(() => {
      this.terrainDirty = true;
    });
    this.rebuildTerrain();
  }

  /** Rebuild the heightfield collider now (also runs lazily at the next step). */
  rebuildTerrain(): void {
    const source = this.terrain;
    if (!source) return;
    const t0 = performance.now();
    this.terrainDirty = false;
    const seg = source.segments;
    const dim = seg + 1;
    // Ours is row-major by z (heights[z * dim + x]); Rapier wants column-major
    // with rows along z, i.e. index x * dim + z.
    let data = this.transposed[0];
    if (!data || data.length !== dim * dim) {
      data = new Float32Array(dim * dim);
      this.transposed[0] = data;
    }
    const src = source.heights;
    for (let z = 0; z < dim; z++) {
      const row = z * dim;
      for (let x = 0; x < dim; x++) data[x * dim + z] = src[row + x];
    }
    if (this.terrainCollider) this.world.removeCollider(this.terrainCollider, false);
    const desc = RAPIER.ColliderDesc.heightfield(seg, seg, data, { x: source.size, y: 1, z: source.size })
      .setFriction(0.9)
      .setCollisionGroups(groups(LAYER.TERRAIN, ALL));
    this.terrainCollider = this.world.createCollider(desc);
    // Sleeping debris resting on carved ground must notice the change.
    this.world.bodies.forEach((body) => {
      if (body.isDynamic() && body.isSleeping()) body.wakeUp();
    });
    this.stats.terrainRebuildMs = performance.now() - t0;
  }

  /* Static scenery -------------------------------------------------- */

  /** A static convex hull from world-space points (x, y, z triples). */
  addHull(points: Float32Array, layer: number = LAYER.STATIC, friction = 0.8): Rapier.Collider | null {
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (!desc) return null;
    desc.setFriction(friction).setCollisionGroups(groups(layer, ALL));
    return this.world.createCollider(desc);
  }

  /** A static upright cylinder standing on (x, y, z). */
  addCylinder(x: number, y: number, z: number, radius: number, height: number, layer: number = LAYER.STATIC): Rapier.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(height / 2, radius)
      .setTranslation(x, y + height / 2, z)
      .setFriction(0.8)
      .setCollisionGroups(groups(layer, ALL));
    return this.world.createCollider(desc);
  }

  removeCollider(collider: Rapier.Collider | null): void {
    if (collider && this.world.colliders.contains(collider.handle)) this.world.removeCollider(collider, true);
  }

  /* Queries --------------------------------------------------------- */

  /** First hit along a ray, or null. `mask` limits which layers can be hit. */
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number, mask: number = ALL, out?: THREE.Vector3): RayHit | null {
    _ray.origin.x = origin.x;
    _ray.origin.y = origin.y;
    _ray.origin.z = origin.z;
    _ray.dir.x = direction.x;
    _ray.dir.y = direction.y;
    _ray.dir.z = direction.z;
    const hit = this.world.castRay(_ray, maxDistance, true, undefined, groups(LAYER.QUERY, mask));
    if (!hit) return null;
    const point = (out ?? new THREE.Vector3()).copy(direction).multiplyScalar(hit.timeOfImpact).add(origin);
    return { point, distance: hit.timeOfImpact, collider: hit.collider };
  }

  /** Highest walkable surface below `fromY` at (x, z) on the given layers, or -Infinity. */
  surfaceBelow(x: number, z: number, fromY: number, depth: number, mask: number = WALK_BLOCKERS): number {
    _ray.origin.x = x;
    _ray.origin.y = fromY;
    _ray.origin.z = z;
    _ray.dir.x = 0;
    _ray.dir.y = -1;
    _ray.dir.z = 0;
    const hit = this.world.castRay(_ray, depth, true, undefined, groups(LAYER.QUERY, mask));
    return hit ? fromY - hit.timeOfImpact : -Infinity;
  }

  /** Sweep a sphere; returns the travel fraction (0..1) before contact, or 1. */
  sphereCast(from: THREE.Vector3, to: THREE.Vector3, radius: number, mask: number = ALL): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const shape = new RAPIER.Ball(radius);
    const hit = this.world.castShape(from, _identity, { x: dx, y: dy, z: dz }, shape, 0, 1, true, undefined, groups(LAYER.QUERY, mask));
    return hit ? hit.time_of_impact : 1;
  }

  /** Colliders overlapping a sphere. */
  overlapSphere(center: THREE.Vector3, radius: number, mask: number, visit: (collider: Rapier.Collider) => void): void {
    const shape = new RAPIER.Ball(radius);
    this.world.intersectionsWithShape(center, _identity, shape, (collider) => {
      visit(collider);
      return true;
    }, undefined, groups(LAYER.QUERY, mask));
  }

  /* Debug draw ------------------------------------------------------ */

  /** `?debug=1` → P: wireframe of every collider. */
  debugObject(): THREE.LineSegments {
    if (!this.debugLines) {
      const geometry = new THREE.BufferGeometry();
      const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthTest: false });
      this.debugLines = new THREE.LineSegments(geometry, material);
      this.debugLines.name = 'physics-debug';
      this.debugLines.frustumCulled = false;
      this.debugLines.renderOrder = 999;
      this.debugLines.visible = false;
    }
    return this.debugLines;
  }

  private refreshDebug(): void {
    const lines = this.debugLines;
    if (!lines) return;
    // The heightfield would drown everything; it matches the rendered terrain anyway.
    const terrain = this.terrainCollider;
    const buffers = this.world.debugRender(undefined, (collider) => collider !== terrain);
    const geometry = lines.geometry;
    geometry.setAttribute('position', new THREE.BufferAttribute(buffers.vertices, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 4));
    geometry.computeBoundingSphere();
  }

  dispose(): void {
    if (this.debugLines) {
      this.debugLines.geometry.dispose();
      (this.debugLines.material as THREE.Material).dispose();
      this.debugLines.removeFromParent();
    }
    this.world.free();
  }
}

/**
 * Kinematic character mover: a capsule that starts `stepHeight` above the
 * feet, so curbs and stairs up to that height pass beneath it (the caller
 * lifts the feet onto them with `Physics.surfaceBelow`), while walls, huts,
 * trunks and pillars block and the motion slides along them. Ground height
 * stays analytic (the heightfield), so the tuned locomotion is unchanged.
 */
export class CharacterMover {
  readonly collider: Rapier.Collider;
  private readonly controller: Rapier.KinematicCharacterController;
  private readonly lift: number;
  private readonly filter: number;
  blocked = false;

  constructor(
    private readonly physics: Physics,
    readonly radius: number,
    height: number,
    readonly stepHeight: number,
    member: number,
    /** What the body itself collides with in the simulation (debris bounces off the hero; probes: 0). */
    bodyFilter: number,
    blockers: number = WALK_BLOCKERS,
  ) {
    const capsuleHeight = Math.max(radius * 2 + 0.05, height - stepHeight);
    const half = capsuleHeight / 2 - radius;
    this.lift = stepHeight + capsuleHeight / 2;
    // The body never collides with the terrain or scenery it is resolved against.
    const desc = RAPIER.ColliderDesc.capsule(half, radius).setCollisionGroups(groups(member, bodyFilter));
    this.collider = physics.world.createCollider(desc);
    this.filter = groups(LAYER.QUERY, blockers);
    this.controller = physics.world.createCharacterController(0.05);
    this.controller.setSlideEnabled(true);
    // The capsule floats a step above the feet and only resolves horizontal
    // blocking, so it must never climb: a ledge caught by its round bottom
    // would otherwise be walked over. Ground slopes stay analytic (the 50°
    // limit lives in the locomotion cliff check).
    this.controller.setMaxSlopeClimbAngle(0.01);
    this.controller.setMinSlopeSlideAngle(0);
    this.controller.disableAutostep();
    this.controller.disableSnapToGround();
    this.controller.setApplyImpulsesToDynamicBodies(false);
  }

  /** Place the body at the feet position without moving it through anything. */
  place(feet: THREE.Vector3): void {
    _pos.x = feet.x;
    _pos.y = feet.y + this.lift;
    _pos.z = feet.z;
    this.collider.setTranslation(_pos);
  }

  /**
   * Move horizontally from `feet` by (dx, dz), sliding along blockers.
   * Writes the resolved x/z into `out` (y is left to the caller).
   */
  move(feet: THREE.Vector3, dx: number, dz: number, out: THREE.Vector3): THREE.Vector3 {
    this.place(feet);
    _move.x = dx;
    _move.y = 0;
    _move.z = dz;
    this.controller.computeColliderMovement(this.collider, _move, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filter);
    const moved = this.controller.computedMovement();
    out.set(feet.x + moved.x, feet.y, feet.z + moved.z);
    const wanted = dx * dx + dz * dz;
    const got = moved.x * moved.x + moved.z * moved.z;
    this.blocked = wanted > 1e-8 && got < wanted * 0.81;
    _pos.x = out.x;
    _pos.y = feet.y + this.lift;
    _pos.z = out.z;
    this.collider.setTranslation(_pos);
    return out;
  }

  dispose(): void {
    if (this.physics.world.colliders.contains(this.collider.handle)) this.physics.world.removeCollider(this.collider, false);
    this.physics.world.removeCharacterController(this.controller);
  }
}
