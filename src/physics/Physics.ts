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
  /**
   * Standing building members (#22): solid to characters, projectiles and
   * big pieces, but not to debris (which spawns inside them when a wall goes).
   */
  MEMBER: 1 << 9,
} as const;

const ALL = 0xffff;

/** Rapier interaction groups: membership in the high 16 bits, filter in the low 16. */
export function groups(member: number, filter: number): number {
  return ((member & 0xffff) << 16) | (filter & 0xffff);
}

/** What blocks walking characters. */
export const WALK_BLOCKERS = LAYER.STATIC | LAYER.PROP | LAYER.MEMBER;

export const FIXED_STEP = 1 / 60;
const MAX_SUBSTEPS = 4;

/**
 * Tiled heightfield source (#18): square tiles of `tileCells` cells, each
 * `tileMeters` wide, starting at (-half, -half). Colliders stream in around a
 * focus point and rebuild per tile after edits.
 */
export interface HeightfieldSource {
  readonly half: number;
  readonly tileCells: number;
  readonly tileMeters: number;
  readonly tilesPerSide: number;
  /** (tileCells + 1)² heights of one tile, row-major by z. */
  physicsTile(ti: number, tj: number, out: Float32Array): void;
  /** Notified with the touched rectangle after heights change. */
  onReshape(listener: (minX: number, minZ: number, maxX: number, maxZ: number) => void): void;
}

/** Terrain colliders exist within this distance of the focus (m). */
const TERRAIN_STREAM_RADIUS = 72;

export interface PhysicsStats {
  stepMs: number;
  substeps: number;
  bodies: number;
  colliders: number;
  terrainRebuildMs: number;
  terrainTiles: number;
}

const _identity = { x: 0, y: 0, z: 0, w: 1 };
const _move = { x: 0, y: 0, z: 0 };
const _pos = { x: 0, y: 0, z: 0 };

export interface RayHit {
  point: THREE.Vector3;
  distance: number;
  collider: Rapier.Collider;
}

/**
 * #27: drop two whole-world scans that rapier.js 0.21 runs on the JS side.
 * - `removeRigidBody` unmaps the body's own colliders, then walks every
 *   collider in the world (~4 000 in the valley, one wasm `contains` call
 *   each) for removed ones: ~0.2 ms per body, 8 ms in a big Cleave's frame.
 * - Every `step` ends with `mapNewSoftBodies`, which walks every body and
 *   collider to map ones created *inside* the step.
 * The game makes bodies and colliders only through `createRigidBody` /
 * `createCollider` (mapped on creation), removes colliders through
 * `removeCollider` (unmapped on removal), never inside a step, and has no
 * soft bodies, so both scans only ever confirm what is already mapped.
 */
function trimBookkeeping(world: Rapier.World): void {
  const colliders = world.colliders;
  const scan = colliders.unmapRemovedColliders.bind(colliders);
  const skip = (): void => undefined;
  const remove = world.removeRigidBody.bind(world);
  world.removeRigidBody = (body: Rapier.RigidBody): void => {
    colliders.unmapRemovedColliders = skip;
    try {
      remove(body);
    } finally {
      colliders.unmapRemovedColliders = scan;
    }
  };
  world.mapNewSoftBodies = skip;
}

/** Triangles in one waiting piece of far scenery. */
const PIECE = 900;
/** How far ahead of the hero they are made (m). */
const SOON = 240;

export interface MeshShape {
  v: Float32Array;
  index: Uint32Array;
}

interface Waiting {
  x: number;
  z: number;
  r: number;
  make: () => void;
}

/** The mesh cut in halves, across its longest side, until each piece is small. Together they are the same surface. */
export function piecesOf(v: Float32Array, index: Uint32Array): Array<MeshShape & { x: number; z: number; r: number }> {
  const out: Array<MeshShape & { x: number; z: number; r: number }> = [];
  const slot = new Int32Array(v.length / 3).fill(-1);
  const cut = (tris: Uint32Array): void => {
    let [x0, y0, z0, x1, y1, z1] = [v[tris[0] * 3], v[tris[0] * 3 + 1], v[tris[0] * 3 + 2], v[tris[0] * 3], v[tris[0] * 3 + 1], v[tris[0] * 3 + 2]];
    for (let i = 1; i < tris.length; i++) {
      const at = tris[i] * 3;
      const [x, y, z] = [v[at], v[at + 1], v[at + 2]];
      if (x < x0) x0 = x;
      else if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      else if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      else if (z > z1) z1 = z;
    }
    const min = [x0, y0, z0];
    const max = [x1, y1, z1];
    if (tris.length > PIECE * 3) {
      const axis = [0, 1, 2].reduce((a, c) => (max[c] - min[c] > max[a] - min[a] ? c : a), 0);
      const middle = ((min[axis] + max[axis]) / 2) * 3;
      const [low, high] = [new Uint32Array(tris.length), new Uint32Array(tris.length)];
      let [l, h] = [0, 0];
      for (let i = 0; i < tris.length; i += 3) {
        const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
        if (v[a * 3 + axis] + v[b * 3 + axis] + v[c * 3 + axis] < middle) {
          low[l++] = a;
          low[l++] = b;
          low[l++] = c;
        } else {
          high[h++] = a;
          high[h++] = b;
          high[h++] = c;
        }
      }
      // All in one place: it cannot be cut further.
      if (l > 0 && h > 0) {
        cut(low.subarray(0, l));
        cut(high.subarray(0, h));
        return;
      }
    }
    const used: number[] = [];
    const small = new Uint32Array(tris.length);
    for (let i = 0; i < tris.length; i++) {
      const at = tris[i];
      if (slot[at] < 0) {
        slot[at] = used.length;
        used.push(at);
      }
      small[i] = slot[at];
    }
    const points = new Float32Array(used.length * 3);
    used.forEach((at, k) => {
      points.set(v.subarray(at * 3, at * 3 + 3), k * 3);
      slot[at] = -1;
    });
    out.push({ v: points, index: small, x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2, r: Math.hypot(max[0] - min[0], max[2] - min[2]) / 2 });
  };
  cut(index);
  return out;
}

export class Physics {
  readonly world: Rapier.World;
  /** Scales the fixed step for hitstop/slow-mo when the caller passes unscaled time. */
  timeScale = 1;
  /** Render interpolation between the last two fixed states, 0..1. */
  alpha = 0;
  readonly stats: PhysicsStats = { stepMs: 0, substeps: 0, bodies: 0, colliders: 0, terrainRebuildMs: 0, terrainTiles: 0 };

  private acc = 0;
  private terrain: HeightfieldSource | null = null;
  private readonly terrainTiles = new Map<number, Rapier.Collider>();
  private readonly dirtyTiles = new Set<number>();
  private tileScratch: Float32Array | null = null;
  private tileData: Float32Array | null = null;
  private focusX = 0;
  private focusZ = 0;
  private streamedX = Infinity;
  private streamedZ = Infinity;
  private readonly preStep: Array<() => void> = [];
  private readonly postStep: Array<() => void> = [];
  private debugLines: THREE.LineSegments | null = null;

  constructor(gravity = -25) {
    if (!ready) throw new Error('Physics used before initPhysics() resolved');
    this.world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
    this.world.timestep = FIXED_STEP;
    trimBookkeeping(this.world);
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
    if (this.dirtyTiles.size > 0) this.rebuildTerrain();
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

  /** Track a tiled heightfield; touched tiles rebuild at the next step. */
  attachTerrain(source: HeightfieldSource): void {
    this.terrain = source;
    source.onReshape((minX, minZ, maxX, maxZ) => this.markTerrain(minX, minZ, maxX, maxZ));
    this.streamedX = Infinity;
    this.focusTerrain(this.focusX, this.focusZ);
  }

  /** Stream terrain colliders around this point (the player). Cheap per frame. */
  focusTerrain(x: number, z: number): void {
    this.focusX = x;
    this.focusZ = z;
    if (!this.terrain) return;
    if (this.later.size > 0) this.raiseWaiting(x, z, TERRAIN_STREAM_RADIUS * 1.4, true);
    const dx = x - this.streamedX;
    const dz = z - this.streamedZ;
    if (dx * dx + dz * dz < 64) return;
    this.streamedX = x;
    this.streamedZ = z;
    this.ensureTerrain(x, z, TERRAIN_STREAM_RADIUS);
    // Drop tiles well outside the radius (hysteresis so edges don't churn).
    const source = this.terrain;
    const keep = TERRAIN_STREAM_RADIUS + source.tileMeters * 1.5;
    for (const [key, collider] of this.terrainTiles) {
      const ti = key % source.tilesPerSide;
      const tj = Math.floor(key / source.tilesPerSide);
      if (this.tileDistance(ti, tj, x, z) <= keep) continue;
      this.world.removeCollider(collider, false);
      this.terrainTiles.delete(key);
      this.dirtyTiles.delete(key);
    }
    this.stats.terrainTiles = this.terrainTiles.size;
  }

  /** Make sure terrain colliders cover a disc (debris spawns, tests). */
  ensureTerrain(x: number, z: number, radius: number): void {
    if (this.later.size > 0) this.raiseWaiting(x, z, radius, false);
    const source = this.terrain;
    if (!source) return;
    const size = source.tileMeters;
    const t0 = Math.max(0, Math.floor((x - radius + source.half) / size));
    const t1 = Math.min(source.tilesPerSide - 1, Math.floor((x + radius + source.half) / size));
    const u0 = Math.max(0, Math.floor((z - radius + source.half) / size));
    const u1 = Math.min(source.tilesPerSide - 1, Math.floor((z + radius + source.half) / size));
    for (let tj = u0; tj <= u1; tj++) {
      for (let ti = t0; ti <= t1; ti++) {
        const key = tj * source.tilesPerSide + ti;
        if (this.terrainTiles.has(key) || this.tileDistance(ti, tj, x, z) > radius) continue;
        this.buildTile(ti, tj);
      }
    }
    this.stats.terrainTiles = this.terrainTiles.size;
  }

  private tileDistance(ti: number, tj: number, x: number, z: number): number {
    const source = this.terrain!;
    const size = source.tileMeters;
    const x0 = -source.half + ti * size;
    const z0 = -source.half + tj * size;
    const dx = Math.max(x0 - x, 0, x - (x0 + size));
    const dz = Math.max(z0 - z, 0, z - (z0 + size));
    return Math.hypot(dx, dz);
  }

  private markTerrain(minX: number, minZ: number, maxX: number, maxZ: number): void {
    const source = this.terrain;
    if (!source) return;
    const size = source.tileMeters;
    // One sample of margin: tiles share their edge rows.
    const t0 = Math.max(0, Math.floor((minX - 1 + source.half) / size));
    const t1 = Math.min(source.tilesPerSide - 1, Math.floor((maxX + 1 + source.half) / size));
    const u0 = Math.max(0, Math.floor((minZ - 1 + source.half) / size));
    const u1 = Math.min(source.tilesPerSide - 1, Math.floor((maxZ + 1 + source.half) / size));
    for (let tj = u0; tj <= u1; tj++) {
      for (let ti = t0; ti <= t1; ti++) {
        const key = tj * source.tilesPerSide + ti;
        if (this.terrainTiles.has(key)) this.dirtyTiles.add(key);
      }
    }
  }

  /** Rebuild the touched terrain tiles now (also runs lazily at the next step). */
  rebuildTerrain(): void {
    const source = this.terrain;
    if (!source) return;
    const t0 = performance.now();
    for (const key of this.dirtyTiles) {
      const old = this.terrainTiles.get(key);
      if (old) this.world.removeCollider(old, false);
      this.terrainTiles.delete(key);
      this.buildTile(key % source.tilesPerSide, Math.floor(key / source.tilesPerSide));
    }
    this.dirtyTiles.clear();
    // Sleeping debris resting on carved ground must notice the change.
    this.world.bodies.forEach((body) => {
      if (body.isDynamic() && body.isSleeping()) body.wakeUp();
    });
    this.stats.terrainRebuildMs = performance.now() - t0;
  }

  private buildTile(ti: number, tj: number): void {
    const source = this.terrain!;
    const seg = source.tileCells;
    const dim = seg + 1;
    if (!this.tileScratch || this.tileScratch.length !== dim * dim) {
      this.tileScratch = new Float32Array(dim * dim);
      this.tileData = new Float32Array(dim * dim);
    }
    const src = this.tileScratch;
    const data = this.tileData!;
    source.physicsTile(ti, tj, src);
    // Ours is row-major by z (heights[z * dim + x]); Rapier wants column-major
    // with rows along z, i.e. index x * dim + z.
    for (let z = 0; z < dim; z++) {
      const row = z * dim;
      for (let x = 0; x < dim; x++) data[x * dim + z] = src[row + x];
    }
    const size = source.tileMeters;
    const desc = RAPIER.ColliderDesc.heightfield(seg, seg, data, { x: size, y: 1, z: size })
      .setTranslation(-source.half + (ti + 0.5) * size, 0, -source.half + (tj + 0.5) * size)
      .setFriction(0.9)
      .setCollisionGroups(groups(LAYER.TERRAIN, ALL));
    this.terrainTiles.set(tj * source.tilesPerSide + ti, this.world.createCollider(desc));
  }

  /* Static scenery -------------------------------------------------- */

  /** A static convex hull from world-space points (x, y, z triples). */
  addHull(points: Float32Array, layer: number = LAYER.STATIC, friction = 0.8): Rapier.Collider | null {
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (!desc) return null;
    desc.setFriction(friction).setCollisionGroups(groups(layer, ALL));
    try {
      return this.world.createCollider(desc);
    } catch {
      // The compat build computes the hull here; degenerate (flat) point sets have none.
      return null;
    }
  }

  /** A static triangle mesh (voxel terrain chunks, #23). */
  addTrimesh(vertices: Float32Array, indices: Uint32Array, layer: number = LAYER.STATIC, friction = 0.85): Rapier.Collider | null {
    if (indices.length < 3) return null;
    const desc = RAPIER.ColliderDesc.trimesh(vertices, indices);
    if (!desc) return null;
    desc.setFriction(friction).setCollisionGroups(groups(layer, ALL));
    return this.world.createCollider(desc);
  }

  private readonly later = new Set<Waiting>();
  private breath = 0;

  /**
   * A static triangle mesh that may wait (#217): whoever comes near finds it there, the rest are added a piece
   * a step. `shape` is only asked for then, and cut into pieces of at most `PIECE` triangles, so that none of
   * them holds up a frame. `made` hears of every collider; the answer takes back whatever still waits.
   */
  addTrimeshLater(at: { x: number; z: number; r: number }, shape: () => MeshShape, layer: number = LAYER.STATIC, made?: (collider: Rapier.Collider) => void): () => void {
    const mine = new Set<Waiting>();
    const wait = (x: number, z: number, r: number, make: () => void): void => {
      const one: Waiting = {
        x,
        z,
        r,
        make: () => {
          mine.delete(one);
          make();
        },
      };
      mine.add(one);
      this.later.add(one);
    };
    wait(at.x, at.z, at.r, () => {
      const { v, index } = shape();
      for (const piece of piecesOf(v, index)) {
        wait(piece.x, piece.z, piece.r, () => {
          const collider = this.addTrimesh(piece.v, piece.index, layer);
          if (collider) made?.(collider);
        });
      }
    });
    return () => {
      for (const one of mine) this.later.delete(one);
      mine.clear();
    };
  }

  /** Somebody is set down at (x, z) before the next step: what stands there answers rays at once. */
  arrive(x: number, z: number): void {
    if (this.later.size === 0) return;
    const had = this.world.colliders.len();
    this.raiseWaiting(x, z, TERRAIN_STREAM_RADIUS, false);
    if (this.world.colliders.len() === had) return;
    // Rays see colliders only after a step: one in which no time passes.
    const { timestep } = this.world;
    this.world.timestep = 1e-6;
    this.world.step();
    this.world.timestep = timestep;
  }

  get waiting(): number {
    return this.later.size;
  }

  /** Those within reach of (x, z) now, and one of the others. */
  private raiseWaiting(x: number, z: number, radius: number, one: boolean): void {
    // A set visits what is added while it is gone through: a shape within reach is cut and its pieces follow at once.
    for (const w of this.later) {
      if (Math.hypot(w.x - x, w.z - z) - w.r > radius) continue;
      this.later.delete(w);
      w.make();
    }
    // Then what comes next into reach, a piece every few steps. The far lands wait until somebody goes there.
    if (!one || ++this.breath % 4 !== 0) return;
    for (const w of this.later) {
      if (Math.hypot(w.x - x, w.z - z) - w.r > SOON) continue;
      this.later.delete(w);
      w.make();
      break;
    }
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

  private sweepBall: Rapier.Ball | null = null;

  /** Sweep a sphere; returns the travel fraction (0..1) before contact, or 1. */
  sphereCast(from: THREE.Vector3, to: THREE.Vector3, radius: number, mask: number = ALL): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const shape = this.sweepBall && this.sweepBall.radius === radius ? this.sweepBall : (this.sweepBall = new RAPIER.Ball(radius));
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
    const buffers = this.world.debugRender(undefined, (collider) => collider.shapeType() !== RAPIER.ShapeType.HeightField);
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
