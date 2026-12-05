import * as THREE from 'three';
import { LAYER, RAPIER, groups, type Physics, type Rapier } from '../physics/Physics';
import { sliceSoup, soupBounds, soupVolume, transformSoup, type CapPainter, type Soup } from './Slicer';

/**
 * Universal plane slicing (#21): the registry of sliceable things and the
 * pieces they become.
 *
 * A *source* is a standing object (a hut, a tree, a column, a spire) that is
 * still drawn by its owner (often inside a merged batch). The first cut
 * *promotes* it: the owner hides it and drops its static colliders, and the
 * field replaces it with pieces: their own meshes, with Rapier bodies.
 * Standing sources keep the piece below the cut anchored (a stump); the part
 * above slides down the cut and topples. Pieces can be cut again.
 *
 * Cuts are queued and processed within a per-frame budget, so a slash through
 * a whole grove lands over a few frames without a hitch.
 */

export type Interior = 'wood' | 'stone' | 'thatch' | 'foliage' | 'earth';

export interface SliceSource {
  id: string;
  /** Local soup (built on demand: only cut objects pay for a copy). */
  soup(): Soup;
  /** Local → world, at the moment of the cut. */
  matrix(out: THREE.Matrix4): THREE.Matrix4;
  /** World footprint: centre, horizontal radius and height above its base. */
  x: number;
  z: number;
  radius: number;
  height: number;
  /** Base height; the ground under (x, z) when omitted. */
  baseY?: number;
  /** Interior when a part's colour doesn't say (stone for ruins, wood for trees). */
  interior: Interior;
  /** Hide it in its batch and remove its static colliders. */
  promote(): void;
  /** Undo `promote` (Reset world). */
  restore(): void;
  /** Whether the owner still shows it whole (false once broken by other means). */
  available(): boolean;
  /** A cut is queued (true) or settled (false): the owner holds other damage off. */
  reserve?(on: boolean): void;
}

export interface SliceTarget {
  kind: 'source' | 'piece';
  index: number;
  x: number;
  z: number;
  radius: number;
  baseY: number;
  height: number;
}

export interface SliceStats {
  sources: number;
  promoted: number;
  pieces: number;
  dynamic: number;
  anchored: number;
  queued: number;
  slices: number;
  lastSliceMs: number;
  maxSliceMs: number;
  frameMs: number;
  dissolved: number;
  budget: number;
}

interface Piece {
  mesh: THREE.Mesh;
  /** Soup in piece-local space (origin = the piece's centre). */
  soup: Soup;
  body: Rapier.RigidBody | null;
  colliders: Rapier.Collider[];
  anchored: boolean;
  volume: number;
  interior: Interior;
  generation: number;
  born: number;
  rest: number;
  /** Hot-cut glow, 1 → 0 over HEAT_TIME. */
  heat: number;
  /** Seconds of low friction left on the fresh cut. */
  slick: number;
  caps: Int32Array;
  capColors: Float32Array;
  glow: THREE.Color;
  prev: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  radius: number;
  height: number;
}

interface Job {
  target: SliceTarget;
  nx: number;
  ny: number;
  nz: number;
  d: number;
  /** Slash direction (horizontal unit) for momentum. */
  dx: number;
  dz: number;
  generation: number;
}

const HEAT_TIME = 1.5;
const FRAME_BUDGET_MS = 6;
const REST_AFTER = 4;
const SMALL_VOLUME = 0.05;
const MAX_HULL_POINTS = 48;
/** Slant of the default cut (rad from horizontal): it falls away from the hero. */
const SLANT = 0.5;
/** Fresh cuts are slick (s): a severed top slides off instead of sticking. */
const SLICK_TIME = 1.2;
const SLICK_FRICTION = 0.08;
/** Hip height of the cut above the target's base (m). */
const CUT_HEIGHT = 1.1;

const DENSITY: Record<Interior, number> = { wood: 0.65, stone: 2.4, thatch: 0.3, foliage: 0.2, earth: 1.6 };
const FRICTION: Record<Interior, number> = { wood: 0.7, stone: 0.75, thatch: 0.9, foliage: 0.9, earth: 0.95 };
const GLOW: Record<Interior, THREE.Color> = {
  wood: new THREE.Color(3.2, 2.9, 2.4),
  stone: new THREE.Color(4.2, 1.5, 0.35),
  thatch: new THREE.Color(3.4, 2.3, 0.8),
  foliage: new THREE.Color(2.4, 3, 1.6),
  earth: new THREE.Color(3.6, 1.4, 0.4),
};
const HEART: Record<Interior, THREE.Color> = {
  wood: new THREE.Color(0xa36c3c),
  stone: new THREE.Color(0xb9ab92),
  thatch: new THREE.Color(0xb48e3e),
  foliage: new THREE.Color(0x5c7a34),
  earth: new THREE.Color(0x6e5034),
};
const SAP: Record<Interior, THREE.Color> = {
  wood: new THREE.Color(0xe2c08e),
  stone: new THREE.Color(0xe3d7bf),
  thatch: new THREE.Color(0xe0c271),
  foliage: new THREE.Color(0x9bb85a),
  earth: new THREE.Color(0x8d6b49),
};

/** What a part is made of, from its surface colour (linear rgb). */
export function interiorOf(r: number, g: number, b: number, fallback: Interior): Interior {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max <= 1e-4) return fallback;
  const sat = (max - min) / max;
  if (g > r * 1.05 || (r > 0.35 && b > g * 1.05)) return 'foliage';
  if (sat < 0.32) return 'stone';
  if (fallback === 'stone') return 'stone';
  if (max > 0.34 && b < r * 0.45) return 'thatch';
  return 'wood';
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _bounds = new Float32Array(6);

export class SliceField {
  readonly group = new THREE.Group();
  readonly stats: SliceStats = {
    sources: 0,
    promoted: 0,
    pieces: 0,
    dynamic: 0,
    anchored: 0,
    queued: 0,
    slices: 0,
    lastSliceMs: 0,
    maxSliceMs: 0,
    frameMs: 0,
    dissolved: 0,
    budget: 150,
  };
  private readonly sources: SliceSource[] = [];
  private readonly promoted: boolean[] = [];
  private readonly pieces: Piece[] = [];
  private readonly queue: Job[] = [];
  private clock = 0;
  private budget = 150;
  /** Fired when a piece dissolves or a cut lands: dust, splinters (owner's debris). */
  onDust: ((x: number, y: number, z: number, interior: Interior, size: number) => void) | null = null;

  constructor(
    private readonly physics: Physics,
    private readonly material: THREE.Material,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'slice-pieces';
    physics.onPreStep(() => this.snapshot());
  }

  register(source: SliceSource): number {
    this.sources.push(source);
    this.promoted.push(false);
    this.stats.sources = this.sources.length;
    return this.sources.length - 1;
  }

  /** Max pieces alive (Low 40 / Med 80 / High 150 / Ultra 250). */
  setBudget(max: number): void {
    this.budget = Math.max(12, Math.round(max));
    this.stats.budget = this.budget;
    this.enforceBudget();
  }

  /** Every target whose footprint the segment crosses (within `width`). */
  targetsAlong(ax: number, az: number, bx: number, bz: number, width: number, out: SliceTarget[] = []): SliceTarget[] {
    const consider = (kind: 'source' | 'piece', index: number, x: number, z: number, radius: number, baseY: number, height: number): void => {
      const dx = bx - ax;
      const dz = bz - az;
      const len2 = dx * dx + dz * dz;
      let t = len2 > 1e-8 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t - x;
      const pz = az + dz * t - z;
      if (px * px + pz * pz > (radius * 0.92 + width) ** 2) return;
      out.push({ kind, index, x, z, radius, baseY, height });
    };
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i];
      if (this.promoted[i] || !s.available()) continue;
      // Buried roots (crags, columns sunk in turf) don't count: cut above ground.
      const ground = this.groundAt(s.x, s.z);
      const bottom = s.baseY ?? ground;
      const base = Math.max(bottom, ground);
      consider('source', i, s.x, s.z, s.radius, base, Math.max(0.2, bottom + s.height - base));
    }
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      const pos = p.mesh.position;
      consider('piece', i, pos.x, pos.z, p.radius, pos.y - p.height * 0.5, p.height);
    }
    return out;
  }

  /**
   * Cut along a drawn path. Default: per target, a plane through the slash
   * direction at hip height, slanting down away from `from` (the hero), so
   * tops slide off away from them. `eye`: a "katana" cut in the plane through
   * the camera and the stroke (Alt-drag). Returns the targets queued.
   */
  cutPath(
    points: ReadonlyArray<{ x: number; z: number }>,
    width: number,
    from: { x: number; z: number },
    eye: THREE.Vector3 | null = null,
  ): number {
    const seen = new Set<string>();
    const found: SliceTarget[] = [];
    let queued = 0;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      dx /= len;
      dz /= len;
      found.length = 0;
      this.targetsAlong(a.x, a.z, b.x, b.z, width, found);
      for (const target of found) {
        const key = `${target.kind}:${target.index}`;
        if (seen.has(key)) continue;
        seen.add(key);
        let nx: number;
        let ny: number;
        let nz: number;
        let d: number;
        // Hip height for people-sized things; wide things are cut higher and
        // flatter so the plane stays above ground across the whole footprint
        // (else the "top" is grounded on its far side and can't slide).
        const cutH = Math.min(target.height * 0.45, Math.max(CUT_HEIGHT, target.radius * 0.5));
        const cutY = target.baseY + cutH;
        const slant = Math.min(SLANT, Math.atan((0.75 * cutH) / Math.max(0.1, target.radius)));
        if (eye) {
          const ay = this.groundAt(a.x, a.z) + CUT_HEIGHT;
          const by = this.groundAt(b.x, b.z) + CUT_HEIGHT;
          const e1x = a.x - eye.x;
          const e1y = ay - eye.y;
          const e1z = a.z - eye.z;
          const e2x = b.x - eye.x;
          const e2y = by - eye.y;
          const e2z = b.z - eye.z;
          nx = e1y * e2z - e1z * e2y;
          ny = e1z * e2x - e1x * e2z;
          nz = e1x * e2y - e1y * e2x;
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l;
          ny /= l;
          nz /= l;
          if (ny < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          d = nx * eye.x + ny * eye.y + nz * eye.z;
        } else {
          // s: horizontal, perpendicular to the slash, pointing away from the hero.
          let sx = dz;
          let sz = -dx;
          if (sx * (target.x - from.x) + sz * (target.z - from.z) < 0) {
            sx = -sx;
            sz = -sz;
          }
          nx = sx * Math.sin(slant);
          ny = Math.cos(slant);
          nz = sz * Math.sin(slant);
          d = nx * target.x + ny * cutY + nz * target.z;
        }
        if (target.kind === 'source') this.sources[target.index].reserve?.(true);
        this.queue.push({ target, nx, ny, nz, d, dx, dz, generation: 0 });
        queued++;
      }
    }
    this.stats.queued = this.queue.length;
    return queued;
  }

  /** Slice one target by an arbitrary world plane now (debug, tests, other arts). */
  sliceNow(target: SliceTarget, nx: number, ny: number, nz: number, d: number, dx = 1, dz = 0): boolean {
    return this.process({ target, nx, ny, nz, d, dx, dz, generation: 0 });
  }

  get pending(): number {
    return this.queue.length;
  }

  update(dt: number): void {
    const step = dt > 0.05 ? 0.05 : dt < 0 ? 0 : dt;
    this.clock += step;
    const t0 = performance.now();
    while (this.queue.length > 0 && performance.now() - t0 < FRAME_BUDGET_MS) {
      const job = this.queue.shift()!;
      this.process(job);
      if (job.target.kind === 'source') this.sources[job.target.index]?.reserve?.(false);
    }
    this.stats.queued = this.queue.length;
    if (this.queue.length === 0 && this.pieces.length > this.budget) this.enforceBudget();

    const alpha = this.physics.alpha;
    let dynamic = 0;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const piece = this.pieces[i];
      if (piece.heat > 0) this.cool(piece, step);
      if (piece.slick > 0) {
        piece.slick -= step;
        if (piece.slick <= 0) for (const collider of piece.colliders) collider.setFriction(FRICTION[piece.interior]);
      }
      const body = piece.body;
      if (!body) continue;
      if (body.isFixed()) continue;
      dynamic++;
      const t = body.translation();
      const r = body.rotation();
      // The heightfield has no thickness: lift anything pushed through it.
      const floor = this.groundAt(t.x, t.z);
      if (t.y < floor - piece.height * 0.5) {
        _v.set(t.x, floor + piece.height * 0.5, t.z);
        body.setTranslation(_v, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        piece.prev.copy(_v);
      }
      _v.set(t.x, t.y, t.z);
      _q.set(r.x, r.y, r.z, r.w);
      piece.mesh.position.lerpVectors(piece.prev, _v, alpha);
      piece.mesh.quaternion.slerpQuaternions(piece.prevQuat, _q, alpha);
      if (t.y < -80) {
        this.removePiece(i, true);
        continue;
      }
      const v = body.linvel();
      const w = body.angvel();
      const still = body.isSleeping() || (v.x * v.x + v.y * v.y + v.z * v.z < 0.04 && w.x * w.x + w.y * w.y + w.z * w.z < 0.04);
      piece.rest = still ? piece.rest + step : 0;
      if (piece.rest > REST_AFTER) {
        // Settled: freeze into static rubble (still sliceable).
        body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
        piece.mesh.position.copy(_v);
        piece.mesh.quaternion.copy(_q);
      }
    }
    this.stats.dynamic = dynamic;
    this.stats.frameMs = performance.now() - t0;
  }

  /** Reset world: pieces gone, every source standing again. */
  reset(): void {
    for (const job of this.queue) if (job.target.kind === 'source') this.sources[job.target.index]?.reserve?.(false);
    this.queue.length = 0;
    for (let i = this.pieces.length - 1; i >= 0; i--) this.removePiece(i, false);
    for (let i = 0; i < this.sources.length; i++) {
      if (!this.promoted[i]) continue;
      this.sources[i].restore();
      this.promoted[i] = false;
    }
    this.stats.promoted = 0;
    this.stats.slices = 0;
    this.stats.maxSliceMs = 0;
    this.stats.dissolved = 0;
  }

  dispose(): void {
    this.reset();
    this.sources.length = 0;
  }

  /** Debug/test view of the live pieces. */
  pieceInfo(): Array<{ x: number; y: number; z: number; volume: number; anchored: boolean; dynamic: boolean; generation: number; interior: Interior }> {
    return this.pieces.map((p) => ({
      x: p.mesh.position.x,
      y: p.mesh.position.y,
      z: p.mesh.position.z,
      volume: p.volume,
      anchored: p.anchored,
      dynamic: Boolean(p.body && !p.body.isFixed()),
      generation: p.generation,
      interior: p.interior,
    }));
  }

  sourceInfo(): Array<{ id: string; standing: boolean; x: number; z: number; radius: number; height: number }> {
    return this.sources.map((s, i) => ({ id: s.id, standing: !this.promoted[i] && s.available(), x: s.x, z: s.z, radius: s.radius, height: s.height }));
  }

  /* ---------------------------------------------------------------- */

  private process(job: Job): boolean {
    const t0 = performance.now();
    const target = job.target;
    let world: Soup;
    let interior: Interior;
    let anchoredSource = false;
    let generation = 1;
    let inherit: Rapier.RigidBody | null = null;
    let pieceIndex = -1;
    if (target.kind === 'source') {
      const source = this.sources[target.index];
      if (!source || this.promoted[target.index] || !source.available()) return false;
      world = transformSoup(source.soup(), source.matrix(_m).elements);
      interior = source.interior;
      anchoredSource = true;
    } else {
      const piece = this.pieces[target.index];
      if (!piece) return false;
      piece.mesh.updateMatrix();
      world = transformSoup(piece.soup, piece.mesh.matrix.elements);
      interior = piece.interior;
      generation = piece.generation + 1;
      inherit = piece.body;
      pieceIndex = target.index;
      anchoredSource = piece.anchored;
    }

    const painter: CapPainter = (out, surface, center) => {
      const kind = interiorOf(surface[0], surface[1], surface[2], interior);
      const c = center ? HEART[kind] : SAP[kind];
      out[0] = c.r;
      out[1] = c.g;
      out[2] = c.b;
    };
    const result = sliceSoup(world, job.nx, job.ny, job.nz, job.d, painter);
    if (!result.above || !result.below || result.capArea < 1e-4) return false;

    // Commit: the target is replaced by its two halves.
    let baseVel: Rapier.Vector | null = null;
    let baseAng: Rapier.Vector | null = null;
    if (target.kind === 'source') {
      this.sources[target.index].promote();
      this.promoted[target.index] = true;
      this.stats.promoted++;
    } else {
      if (inherit && !inherit.isFixed()) {
        baseVel = inherit.linvel();
        baseAng = inherit.angvel();
      }
      this.removePiece(pieceIndex, false);
    }

    // Below: anchored stump if the target stood on the ground, else dynamic.
    const below = this.addPiece(result.below, result.belowCaps, interior, generation, anchoredSource, GLOW[interior]);
    const above = this.addPiece(result.above, result.aboveCaps, interior, generation, false, GLOW[interior]);
    // Momentum: the top slides down the cut and along the slash; tall tops topple.
    const downX = job.nx * job.ny;
    const downZ = job.nz * job.ny;
    const dl = Math.hypot(downX, downZ) || 1;
    for (const [piece, sign] of [
      [above, 1],
      [below, -1],
    ] as Array<[Piece | null, number]>) {
      if (!piece || !piece.body) continue;
      const body = piece.body;
      const push = sign > 0 ? 1 : 0.45;
      const vx = (baseVel?.x ?? 0) + (job.dx * 1.6 + (downX / dl) * 2.2 * sign) * push + job.nx * sign * 0.8;
      const vy = (baseVel?.y ?? 0) + (sign > 0 ? 0.8 : 0.2);
      const vz = (baseVel?.z ?? 0) + (job.dz * 1.6 + (downZ / dl) * 2.2 * sign) * push + job.nz * sign * 0.8;
      body.setLinvel({ x: vx, y: vy, z: vz }, true);
      // Tall tops (trees, spires) go over; the spin grows with height.
      const topple = piece.height > 2.4 ? Math.min(1.8, 0.5 + piece.height * 0.06) : 0.4;
      // ω = up × toppleDir tips the top toward toppleDir.
      const tx = (downX / dl) * sign;
      const tz = (downZ / dl) * sign;
      body.setAngvel(
        {
          x: (baseAng?.x ?? 0) + tz * topple,
          y: (baseAng?.y ?? 0) + (Math.random() - 0.5) * 0.4,
          z: (baseAng?.z ?? 0) - tx * topple,
        },
        true,
      );
    }
    if (this.onDust && above) {
      const p = above.mesh.position;
      this.onDust(p.x, target.baseY + Math.min(target.height * 0.45, Math.max(CUT_HEIGHT, target.radius * 0.5)), p.z, interior, Math.max(0.6, target.radius));
    }

    this.stats.slices++;
    const ms = performance.now() - t0;
    this.stats.lastSliceMs = ms;
    this.stats.maxSliceMs = Math.max(this.stats.maxSliceMs, ms);
    this.stats.pieces = this.pieces.length;
    return true;
  }

  private addPiece(world: Soup, caps: Int32Array, interior: Interior, generation: number, anchored: boolean, glow: THREE.Color): Piece | null {
    const volume = Math.abs(soupVolume(world));
    const b = soupBounds(world, _bounds);
    const cx = (b[0] + b[3]) * 0.5;
    const cy = (b[1] + b[4]) * 0.5;
    const cz = (b[2] + b[5]) * 0.5;
    const height = b[4] - b[1];
    const radius = Math.max(b[3] - b[0], b[5] - b[2]) * 0.5;
    if (!anchored && volume < SMALL_VOLUME * 0.25) {
      // Crumbs: dust, not a body.
      this.onDust?.(cx, cy, cz, interior, Math.max(0.3, radius));
      return null;
    }
    // Re-centre on the bounds centre: the body's origin.
    const P = world.positions;
    for (let i = 0; i < P.length; i += 3) {
      P[i] -= cx;
      P[i + 1] -= cy;
      P[i + 2] -= cz;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(world.colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.userData.parts = world.parts;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = true;
    mesh.name = 'slice-piece';
    this.group.add(mesh);

    // Cap colours to cool toward.
    let capCount = 0;
    for (let i = 1; i < caps.length; i += 2) capCount += caps[i];
    const capColors = new Float32Array(capCount * 3);
    let o = 0;
    for (let i = 0; i < caps.length; i += 2) {
      capColors.set(world.colors.subarray(caps[i] * 3, (caps[i] + caps[i + 1]) * 3), o);
      o += caps[i + 1] * 3;
    }

    const colliders: Rapier.Collider[] = [];
    let body: Rapier.RigidBody | null = null;
    const hull = hullPoints(P);
    const layer = volume > 0.4 ? LAYER.PROP : LAYER.DEBRIS;
    const filter = LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.DEBRIS | LAYER.PLAYER | LAYER.ENEMY | LAYER.QUERY;
    const world3 = this.physics.world;
    this.physics.ensureTerrain(cx, cz, radius * 2 + 10);
    if (anchored) {
      // A stump stays put: a fixed hull where it stands.
      body = world3.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    } else {
      body = world3.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(cx, cy, cz).setLinearDamping(0.15).setAngularDamping(0.6).setCcdEnabled(radius < 0.6),
      );
    }
    let desc = RAPIER.ColliderDesc.convexHull(hull);
    if (!desc) {
      const hx = Math.max(0.05, (b[3] - b[0]) * 0.5);
      const hy = Math.max(0.05, (b[4] - b[1]) * 0.5);
      const hz = Math.max(0.05, (b[5] - b[2]) * 0.5);
      desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    }
    desc
      .setDensity(DENSITY[interior])
      .setFriction(SLICK_FRICTION)
      .setRestitution(0.05)
      .setCollisionGroups(groups(layer, filter));
    colliders.push(world3.createCollider(desc, body));

    const piece: Piece = {
      mesh,
      soup: { positions: P, colors: world.colors, parts: world.parts },
      body,
      colliders,
      anchored,
      volume,
      interior,
      generation,
      born: this.clock,
      rest: 0,
      heat: 1,
      slick: SLICK_TIME + Math.min(2.5, height * 0.08),
      caps,
      capColors,
      glow,
      prev: mesh.position.clone(),
      prevQuat: mesh.quaternion.clone(),
      radius,
      height,
    };
    this.pieces.push(piece);
    this.stats.pieces = this.pieces.length;
    this.stats.anchored += anchored ? 1 : 0;
    this.cool(piece, 0);
    return piece;
  }

  /** Hot-cut glow: cap colours start incandescent and cool to the interior. */
  private cool(piece: Piece, step: number): void {
    piece.heat = Math.max(0, piece.heat - step / HEAT_TIME);
    const h = piece.heat * piece.heat;
    const colors = piece.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    const arr = colors.array as Float32Array;
    const caps = piece.caps;
    const glow = piece.glow;
    let o = 0;
    for (let i = 0; i < caps.length; i += 2) {
      const start = caps[i];
      const count = caps[i + 1];
      for (let v = 0; v < count; v++) {
        const a = (start + v) * 3;
        // Rim vertices (not the hub) glow hottest: an edge-lit cut.
        const rim = v % 3 === 0 ? 0.45 : 1;
        arr[a] = piece.capColors[o] + glow.r * h * rim;
        arr[a + 1] = piece.capColors[o + 1] + glow.g * h * rim;
        arr[a + 2] = piece.capColors[o + 2] + glow.b * h * rim;
        o += 3;
      }
    }
    colors.needsUpdate = true;
  }

  private snapshot(): void {
    for (const piece of this.pieces) {
      const body = piece.body;
      if (!body || body.isFixed() || body.isSleeping()) continue;
      const t = body.translation();
      const r = body.rotation();
      piece.prev.set(t.x, t.y, t.z);
      piece.prevQuat.set(r.x, r.y, r.z, r.w);
    }
  }

  private enforceBudget(): void {
    if (this.pieces.length <= this.budget) return;
    // Dissolve the smallest loose pieces first, oldest breaking ties.
    const order = this.pieces
      .map((p, i) => ({ i, p }))
      .filter(({ p }) => !p.anchored)
      .sort((a, b) => (a.p.volume < SMALL_VOLUME ? 0 : 1) - (b.p.volume < SMALL_VOLUME ? 0 : 1) || a.p.born - b.p.born || a.p.volume - b.p.volume);
    const remove = new Set<number>();
    for (const { i } of order) {
      if (this.pieces.length - remove.size <= this.budget) break;
      remove.add(i);
    }
    const indices = [...remove].sort((a, b) => b - a);
    for (const i of indices) this.removePiece(i, true);
  }

  private removePiece(index: number, dissolve: boolean): void {
    const piece = this.pieces[index];
    if (!piece) return;
    if (dissolve) {
      const p = piece.mesh.position;
      this.onDust?.(p.x, p.y, p.z, piece.interior, Math.max(0.3, piece.radius));
      this.stats.dissolved++;
    }
    for (const collider of piece.colliders) {
      if (this.physics.world.getCollider(collider.handle)) this.physics.world.removeCollider(collider, false);
    }
    if (piece.body) this.physics.world.removeRigidBody(piece.body);
    if (piece.anchored) this.stats.anchored--;
    this.group.remove(piece.mesh);
    piece.mesh.geometry.dispose();
    this.pieces.splice(index, 1);
    this.stats.pieces = this.pieces.length;
  }
}

/** Up to MAX_HULL_POINTS distinct points (strided) for a convex hull collider. */
function hullPoints(P: Float32Array): Float32Array {
  const n = P.length / 3;
  const stride = Math.max(1, Math.ceil(n / MAX_HULL_POINTS));
  const seen = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < n && out.length < MAX_HULL_POINTS * 3; i += stride) {
    const x = P[i * 3];
    const y = P[i * 3 + 1];
    const z = P[i * 3 + 2];
    const key = Math.round(x * 50) * 73856093 ^ Math.round(y * 50) * 19349663 ^ Math.round(z * 50) * 83492791;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(x, y, z);
  }
  // Always include the extremes so the hull spans the whole piece.
  const ext = new Float32Array(18);
  const idx = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      if (P[i * 3 + k] < P[idx[k] * 3 + k]) idx[k] = i;
      if (P[i * 3 + k] > P[idx[k + 3] * 3 + k]) idx[k + 3] = i;
    }
  }
  for (let j = 0; j < 6; j++) ext.set(P.subarray(idx[j] * 3, idx[j] * 3 + 3), j * 3);
  const result = new Float32Array(out.length + 18);
  result.set(out);
  result.set(ext, out.length);
  return result;
}
