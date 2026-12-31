import { bladePlane, type CutBlade } from './cutBlade';
import * as THREE from 'three';
import { LAYER, RAPIER, groups, type Physics, type Rapier } from '../physics/Physics';
import { sliceSoup, soupBounds, soupVolume, transformSoup, type CapPainter, type Soup } from './Slicer';
import { CREASE, soften, wearShade, type SoftShade } from '../world/softShade';
import { pieceLeaves } from '../world/foliage';
import { fractureSeeds, fractureSoup, seededRandom } from './Fracture';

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

/** `hollow`: a Hollow's body cut by a Cleave (#60): molten ember inside. `ice`: Frost Nova's spikes (#77). */
export type Interior = 'wood' | 'stone' | 'thatch' | 'foliage' | 'earth' | 'hollow' | 'ice';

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
  /** The healing world: it stands whatever hits it (houses, ruins, cliffs). */
  stands?(): boolean;
  /** #77: raised cover: few chunks, and every piece of it goes after this many seconds. */
  life?: number;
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
  shatters: number;
  lastShatterMs: number;
  maxShatterMs: number;
  landings: number;
}

export interface Piece {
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
  /** A standing member of a building (#22): fixed until its structure lets go. */
  member: boolean;
  /** Vertical velocity last frame and hard landings so far (#22 ground impacts). */
  vy: number;
  landings: number;
  landCooldown: number;
  /** Field clock time at which it dissolves (cut Hollow halves, #60); Infinity = never. */
  expire: number;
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
  /** Piece targets: the piece itself (indices shift as earlier jobs land). */
  piece?: Piece;
}

const HEAT_TIME = 1.5;
/** Cut Hollow halves shrink away over their last seconds (#60). */
const EXPIRE_SHRINK = 0.45;
const FRAME_BUDGET_MS = 3.5;
/** So many cuts at once wait a frame. */
const MANY = 4;
const REST_AFTER = 4;
const SMALL_VOLUME = 0.05;
const MAX_HULL_POINTS = 48;
/** Loose pieces' hulls shrink toward their centre by this much (see addPiece). */
const HULL_INSET = 0.95;
const LOOSE_FILTER = LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.DEBRIS | LAYER.PLAYER | LAYER.ENEMY | LAYER.QUERY | LAYER.DASH | LAYER.FEET | LAYER.MEMBER;
const MEMBER_FILTER = LAYER.PLAYER | LAYER.ENEMY | LAYER.QUERY | LAYER.DASH | LAYER.FEET | LAYER.PROJECTILE | LAYER.PROP;
/** Slant of the default cut (rad from horizontal): it falls away from the hero. */
const SLANT = 0.5;
/** Fresh cuts are slick (s): a severed top slides off instead of sticking. */
const SLICK_TIME = 1.2;
const SLICK_FRICTION = 0.08;
/** Hip height of the cut above the target's base (m). */
const CUT_HEIGHT = 1.1;

const DENSITY: Record<Interior, number> = { wood: 0.65, stone: 2.4, thatch: 0.3, foliage: 0.2, earth: 1.6, hollow: 1.1, ice: 0.9 };
const FRICTION: Record<Interior, number> = { wood: 0.7, stone: 0.75, thatch: 0.9, foliage: 0.9, earth: 0.95, hollow: 0.85, ice: 0.2 };
const GLOW: Record<Interior, THREE.Color> = {
  wood: new THREE.Color(3.2, 2.9, 2.4),
  stone: new THREE.Color(4.2, 1.5, 0.35),
  thatch: new THREE.Color(3.4, 2.3, 0.8),
  foliage: new THREE.Color(2.4, 3, 1.6),
  earth: new THREE.Color(3.6, 1.4, 0.4),
  // A white-gold rim over a molten orange face, like the stroke slash.
  hollow: new THREE.Color(5.2, 2.7, 0.75),
  ice: new THREE.Color(1.6, 2.6, 3.4),
};
const HEART: Record<Interior, THREE.Color> = {
  wood: new THREE.Color(0xa36c3c),
  stone: new THREE.Color(0xb9ab92),
  thatch: new THREE.Color(0xb48e3e),
  foliage: new THREE.Color(0x5c7a34),
  earth: new THREE.Color(0x6e5034),
  hollow: new THREE.Color(0x7a2a12),
  ice: new THREE.Color(0x8fd0ea),
};
const SAP: Record<Interior, THREE.Color> = {
  wood: new THREE.Color(0xe2c08e),
  stone: new THREE.Color(0xe3d7bf),
  thatch: new THREE.Color(0xe0c271),
  foliage: new THREE.Color(0x9bb85a),
  earth: new THREE.Color(0x8d6b49),
  hollow: new THREE.Color(0xd8692c),
  ice: new THREE.Color(0xdff5ff),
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

const EMPTY_CAPS = new Int32Array(0);
const _axis = new THREE.Vector3();
const _corner = new THREE.Vector3();
const _pivot = new THREE.Vector3();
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
    shatters: 0,
    lastShatterMs: 0,
    maxShatterMs: 0,
    landings: 0,
  };
  private readonly sources: SliceSource[] = [];
  private readonly promoted: boolean[] = [];
  private readonly pieces: Piece[] = [];
  private readonly queue: Job[] = [];
  private clock = 0;
  private budget = 150;
  /** Fired when a piece dissolves or a cut lands: dust, splinters (owner's debris). */
  onDust: ((x: number, y: number, z: number, interior: Interior, size: number) => void) | null = null;
  /** #22: a member was cut (both halves are members) — the structure re-solves. */
  onSplit: ((old: Piece, below: Piece | null, above: Piece | null) => void) | null = null;
  /** #22: a piece left (dissolved, budget, fell out of the world). */
  onRemove: ((piece: Piece) => void) | null = null;
  /** #22: a big loose piece hit the ground hard (crater, shake). */
  onLand: ((x: number, y: number, z: number, radius: number, energy: number, interior: Interior) => void) | null = null;
  /** #22: buildings promote into members instead of being cut whole; returns the live members. */
  structural: ((sourceIndex: number) => Piece[] | null) | null = null;
  private lastAbove: Piece | null = null;
  /** #60 harness: the last loose (Hollow) cuts: plane normal, each half's cap tilt off it (deg), ms. */
  readonly looseCuts: Array<{ normal: { x: number; y: number; z: number }; capTilt: number[]; ms: number }> = [];
  /** Breaks waiting for the per-frame budget (member shatters, felled trees, shattered props). */
  private readonly deferred: Array<() => void> = [];

  constructor(
    private readonly physics: Physics,
    private readonly material: THREE.Material,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'slice-pieces';
    physics.onPreStep(() => this.snapshot());
  }

  /**
   * The healing world: what is cut or shattered comes back `after` seconds
   * later, unless somebody is standing there; loose pieces fade after `pieces`.
   */
  heal: { after: number; pieces: number; occupied(x: number, z: number, radius: number): boolean } | null = null;
  private readonly regrow: Array<{ index: number; at: number }> = [];

  private regrowDue(): void {
    for (let k = this.regrow.length - 1; k >= 0; k--) {
      const { index, at } = this.regrow[k];
      if (at > this.clock) continue;
      const s = this.sources[index];
      if (this.promoted[index] && this.heal?.occupied(s.x, s.z, s.radius + 0.8)) {
        this.regrow[k].at = this.clock + 4;
        continue;
      }
      this.regrow.splice(k, 1);
      if (!this.promoted[index]) continue;
      this.renewSource(index);
      s.restore();
    }
  }

  private standing(index: number): boolean {
    return this.sources[index].stands?.() ?? false;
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
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const near = (x: number, z: number, radius: number): boolean => {
      let t = len2 > 1e-8 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t - x;
      const pz = az + dz * t - z;
      return px * px + pz * pz <= (radius * 0.92 + width) ** 2;
    };
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i];
      // Distance first: the ground query may generate far terrain (#20: thousands of scatter sources).
      if (this.promoted[i] || !near(s.x, s.z, s.radius) || !s.available() || this.standing(i)) continue;
      // Buried roots (crags, columns sunk in turf) don't count: cut above ground.
      const ground = this.groundAt(s.x, s.z);
      const bottom = s.baseY ?? ground;
      const base = Math.max(bottom, ground);
      out.push({ kind: 'source', index: i, x: s.x, z: s.z, radius: s.radius, baseY: base, height: Math.max(0.2, bottom + s.height - base) });
    }
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      const pos = p.mesh.position;
      if (near(pos.x, pos.z, p.radius)) out.push({ kind: 'piece', index: i, x: pos.x, z: pos.z, radius: p.radius, baseY: pos.y - p.height * 0.5, height: p.height });
    }
    return out;
  }

  /**
   * #55: cut along a stroke drawn on the screen. `samples` are where the
   * stroke's camera rays first met something (`hit` 2 = an object, 1 = ground,
   * 0 = nothing). A target is cut only where the stroke actually touched it
   * (so whatever stands behind it is spared), by the plane through the eye and
   * the stroke across it: the cut lies exactly under the drawn line. `passed`:
   * a stroke that comes in several calls (#257), and what it has cut so far.
   */
  cutStroke(samples: ReadonlyArray<StrokeSample>, eye: { x: number; y: number; z: number }, passed?: Set<string>): number {
    const seen = passed ?? new Set<string>();
    const found: SliceTarget[] = [];
    let queued = 0;
    for (let i = 0; i + 1 < samples.length; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (a.hit === 0 && b.hit === 0) continue;
      found.length = 0;
      this.targetsAlong(a.x, a.z, b.x, b.z, 0.6, found);
      for (const target of found) {
        const key = `${target.kind}:${target.index}`;
        if (seen.has(key)) continue;
        // A slash that flies on would cut again what it has just cut off, and it may only have come near this one yet.
        if (passed && target.kind === 'piece') continue;
        if (!passed) seen.add(key);
        const span = touchedSpan(samples, target.x, target.z, target.radius + 0.5, target.baseY - 0.5, target.baseY + target.height + 0.5);
        if (!span) continue;
        const plane = strokePlane(samples[span[0]], samples[span[1]], eye);
        if (!plane) continue;
        const { nx, ny, nz, d } = plane;
        if (!planeCrossesBox(nx, ny, nz, d, target.x, target.baseY, target.z, target.radius, target.height)) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl;
        dz /= dl;
        if (target.kind === 'source') this.sources[target.index].reserve?.(true);
        this.queue.push({ target, nx, ny, nz, d, dx, dz, generation: 0, piece: target.kind === 'piece' ? this.pieces[target.index] : undefined });
        seen.add(key);
        queued++;
      }
    }
    this.stats.queued = this.queue.length;
    return queued;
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
    blade: CutBlade | null = null,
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
        if (blade && !this.yields(target, blade)) continue;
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
        } else if (blade) {
          // #102: the blade's own plane, where it passes; the smaller side comes loose.
          const side = (target.x - a.x) * -dz + (target.z - a.z) * dx;
          const away = side > 0 ? -1 : 1;
          const plane = bladePlane(blade, dx, dz, a.x, cutY, a.z, { x: -dz * away, z: dx * away });
          ({ nx, ny, nz, d } = plane);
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
        this.queue.push({ target, nx, ny, nz, d, dx, dz, generation: 0, piece: target.kind === 'piece' ? this.pieces[target.index] : undefined });
        queued++;
      }
    }
    this.stats.queued = this.queue.length;
    return queued;
  }

  /** Whether a blade gets through a target: not rock or masonry when it is too weak or not tall enough. */
  private yields(target: SliceTarget, blade: CutBlade): boolean {
    const interior = target.kind === 'source' ? this.sources[target.index]?.interior : this.pieces[target.index]?.interior;
    if (interior !== 'stone' && interior !== 'earth') return true;
    return blade.rock && target.baseY + target.height <= this.groundAt(target.x, target.z) + blade.top * 1.25;
  }

  /** Slice one target by an arbitrary world plane now (debug, tests, other arts). */
  sliceNow(target: SliceTarget, nx: number, ny: number, nz: number, d: number, dx = 1, dz = 0): boolean {
    return this.process({ target, nx, ny, nz, d, dx, dz, generation: 0, piece: target.kind === 'piece' ? this.pieces[target.index] : undefined });
  }

  /* ---------------------------- #22 ---------------------------- */

  /** World-space soup of a standing source. */
  sourceSoup(index: number): Soup | null {
    const source = this.sources[index];
    if (!source || this.promoted[index] || !source.available() || this.standing(index)) return null;
    return transformSoup(source.soup(), source.matrix(_m).elements);
  }

  /** Hide a source in its owner (it is being replaced by pieces). */
  promoteSource(index: number): void {
    if (this.promoted[index]) return;
    this.sources[index].promote();
    this.promoted[index] = true;
    this.stats.promoted++;
    if (this.heal) this.regrow.push({ index, at: this.clock + this.heal.after });
  }

  /** #77: a pooled source (raised cover) stands whole again somewhere else; its old pieces stay. */
  renewSource(index: number): void {
    if (!this.promoted[index]) return;
    this.promoted[index] = false;
    this.stats.promoted = Math.max(0, this.stats.promoted - 1);
  }

  isPromoted(index: number): boolean {
    return this.promoted[index] ?? false;
  }

  /** A standing building member: its own mesh and a fixed hull. */
  addMember(world: Soup, interior: Interior): Piece | null {
    return this.addPiece(world, EMPTY_CAPS, interior, 1, false, GLOW[interior], true);
  }

  /** A loose body from outside the field (a severed voxel mountain top, #23), with its shading if a worker did it (#260). */
  addLoose(world: Soup, interior: Interior, vx: number, vy: number, vz: number, shade?: SoftShade): Piece | null {
    const piece = this.addPiece(world, EMPTY_CAPS, interior, 1, false, GLOW[interior], false, false, shade);
    if (!piece?.body) return piece;
    piece.body.setLinvel({ x: vx, y: vy, z: vz }, true);
    // A mountain top rides its cut on the lesser friction (a big slow slide).
    for (const collider of piece.colliders) collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    piece.slick += 2.5;
    if (this.pieces.length > this.budget) this.enforceBudget();
    return piece;
  }

  /**
   * #60: cut a loose body (a slain Hollow's posed soup, world space) by the
   * plane n·p = d now, inside the blow's frame. The halves part along the
   * normal, carry `vel` plus a push along the slash (dx, dz) and dissolve
   * `life` seconds later. Thin bodies stay bodies (no crumb-to-dust). Returns
   * the halves (none if the plane missed).
   */
  cutLoose(
    world: Soup,
    nx: number,
    ny: number,
    nz: number,
    d: number,
    interior: Interior,
    opts: { vx: number; vy: number; vz: number; dx: number; dz: number; life: number; spin?: number },
  ): Piece[] {
    const t0 = performance.now();
    const result = sliceSoup(world, nx, ny, nz, d, this.painterFor(interior));
    if (!result.above || !result.below || result.capArea < 1e-5) return [];
    const out: Piece[] = [];
    const spin = opts.spin ?? 1;
    const capTilt = [capAngle(result.above, result.aboveCaps, nx, ny, nz), capAngle(result.below, result.belowCaps, nx, ny, nz)];
    for (const [soup, caps, sign] of [
      [result.above, result.aboveCaps, 1],
      [result.below, result.belowCaps, -1],
    ] as Array<[Soup, Int32Array, number]>) {
      const piece = this.addPiece(soup, caps, interior, 1, false, GLOW[interior], false, true);
      if (!piece?.body) continue;
      piece.expire = this.clock + opts.life * (sign > 0 ? 1 : 0.92);
      // Part along the cut: the upper half lifts and slides along the slash.
      const part = sign > 0 ? 2.4 : 1.1;
      piece.body.setLinvel(
        {
          x: opts.vx + nx * part * sign + opts.dx * (sign > 0 ? 2.2 : 0.6),
          y: opts.vy + ny * part * sign + (sign > 0 ? 1.4 : 0.3),
          z: opts.vz + nz * part * sign + opts.dz * (sign > 0 ? 2.2 : 0.6),
        },
        true,
      );
      // Spin about the axis across the slash: the top tips over the cut.
      piece.body.setAngvel(
        { x: opts.dz * 4.5 * sign * spin + (Math.random() - 0.5), y: (Math.random() - 0.5) * 2 * spin, z: -opts.dx * 4.5 * sign * spin + (Math.random() - 0.5) },
        true,
      );
      out.push(piece);
    }
    this.stats.slices++;
    const ms = performance.now() - t0;
    this.stats.lastSliceMs = ms;
    this.stats.maxSliceMs = Math.max(this.stats.maxSliceMs, ms);
    this.looseCuts.push({ normal: { x: nx, y: ny, z: nz }, capTilt, ms });
    if (this.looseCuts.length > 16) this.looseCuts.shift();
    if (this.pieces.length > this.budget) this.enforceBudget();
    return out;
  }

  /** Let a member (or any fixed piece) go: dynamic, with a push. */
  release(piece: Piece, vx: number, vy: number, vz: number, wx: number, wy: number, wz: number): void {
    const body = piece.body;
    if (!body) return;
    piece.member = false;
    piece.rest = 0;
    if (body.isFixed()) body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    for (const collider of piece.colliders) collider.setCollisionGroups(groups(piece.volume > 0.4 ? LAYER.PROP : LAYER.DEBRIS, LOOSE_FILTER));
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    body.setAngvel({ x: wx, y: wy, z: wz }, true);
    for (const collider of piece.colliders) collider.setFriction(FRICTION[piece.interior]);
  }

  /** Rotate a fixed piece about a world pivot (a sagging roof). */
  tilt(piece: Piece, px: number, py: number, pz: number, ax: number, ay: number, az: number, angle: number): void {
    const body = piece.body;
    if (!body) return;
    _axis.set(ax, ay, az).normalize();
    _q.setFromAxisAngle(_axis, angle);
    _v.copy(piece.mesh.position).sub(_pivot.set(px, py, pz)).applyQuaternion(_q).add(_pivot);
    piece.mesh.position.copy(_v);
    piece.mesh.quaternion.premultiply(_q);
    piece.prev.copy(piece.mesh.position);
    piece.prevQuat.copy(piece.mesh.quaternion);
    body.setTranslation(piece.mesh.position, true);
    body.setRotation(piece.mesh.quaternion, true);
  }

  /** World AABB of a piece (exact for unrotated pieces, conservative otherwise). */
  pieceBounds(piece: Piece, out = new Float32Array(6)): Float32Array {
    soupBounds(piece.soup, out);
    const q = piece.mesh.quaternion;
    const p = piece.mesh.position;
    if (Math.abs(q.w) < 0.9999) {
      // Rotate the local box's corners: a tight-enough world box.
      const x0 = out[0];
      const y0 = out[1];
      const z0 = out[2];
      const x1 = out[3];
      const y1 = out[4];
      const z1 = out[5];
      out[0] = out[1] = out[2] = Infinity;
      out[3] = out[4] = out[5] = -Infinity;
      for (let c = 0; c < 8; c++) {
        _corner.set(c & 1 ? x1 : x0, c & 2 ? y1 : y0, c & 4 ? z1 : z0).applyQuaternion(q);
        out[0] = Math.min(out[0], _corner.x);
        out[1] = Math.min(out[1], _corner.y);
        out[2] = Math.min(out[2], _corner.z);
        out[3] = Math.max(out[3], _corner.x);
        out[4] = Math.max(out[4], _corner.y);
        out[5] = Math.max(out[5], _corner.z);
      }
    }
    out[0] += p.x;
    out[3] += p.x;
    out[1] += p.y;
    out[4] += p.y;
    out[2] += p.z;
    out[5] += p.z;
    return out;
  }

  /** Remove a piece (a destroyed member); dust when `dissolve`. */
  dropPiece(piece: Piece, dissolve: boolean): void {
    const i = this.pieces.indexOf(piece);
    if (i >= 0) this.removePiece(i, dissolve, false);
  }

  get pieceCount(): number {
    return this.pieces.length;
  }

  /**
   * Voronoi-shatter a standing source (#22): chunks fly from `impact`.
   * Wood splinters along `grain`. Returns the chunks made.
   */
  shatterSource(index: number, impact: { x: number; y: number; z: number }, force: number, grain?: { x: number; y: number; z: number }, /** #101: velocity every piece starts with; it then breaks smaller. */ push: { x: number; y: number; z: number } | null = null): number {
    const world = this.sourceSoup(index);
    if (!world) return 0;
    const { interior, life } = this.sources[index];
    this.promoteSource(index);
    const first = this.pieces.length;
    const made = this.shatterSoup(world, interior, 1, impact, force, grain, push, life !== undefined && !push, push !== null);
    // Raised cover (#77) crumbles away instead of piling up; staggered, so it thins out.
    if (life !== undefined) for (let i = first; i < this.pieces.length; i++) this.pieces[i].expire = this.clock + life * (push ? 0.45 : 1) * (0.7 + 0.3 * ((i * 0.618) % 1));
    return made;
  }

  /** Shatter a piece within the frame budget (a destroyed building member). */
  queueShatter(piece: Piece, impact: { x: number; y: number; z: number }, force: number): void {
    const at = { x: impact.x, y: impact.y, z: impact.z };
    this.defer(() => this.shatterPiece(piece, at, force, true));
  }

  /** Run a break inside the frame budget (at least one a frame). */
  defer(job: () => void): void {
    this.deferred.push(job);
    this.stats.queued = this.queue.length + this.deferred.length;
  }

  /** Voronoi-shatter a piece (a destroyed wall bay, a fallen boulder half). */
  shatterPiece(piece: Piece, impact: { x: number; y: number; z: number }, force: number, few = false): number {
    const i = this.pieces.indexOf(piece);
    if (i < 0) return 0;
    piece.mesh.updateMatrix();
    const world = transformSoup(piece.soup, piece.mesh.matrix.elements);
    const b = soupBounds(world, _bounds);
    // Timber splinters along its long axis.
    let grain: { x: number; y: number; z: number } | undefined;
    if (piece.interior === 'wood') {
      const sx = b[3] - b[0];
      const sy = b[4] - b[1];
      const sz = b[5] - b[2];
      grain = sy >= sx && sy >= sz ? { x: 0, y: 1, z: 0 } : sx >= sz ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 };
    }
    const inherit = piece.body && !piece.body.isFixed() ? piece.body.linvel() : null;
    this.removePiece(i, false, false);
    return this.shatterSoup(world, piece.interior, piece.generation + 1, impact, force, grain, inherit, few);
  }

  /**
   * Fell a standing source (a tree, #22): a low notch cut, the top hinges over
   * away from the blow (`dirX`, `dirZ`); the stump stays anchored.
   */
  fell(index: number, dirX: number, dirZ: number): boolean {
    const source = this.sources[index];
    if (!source || this.promoted[index] || !source.available() || this.standing(index)) return false;
    const l = Math.hypot(dirX, dirZ) || 1;
    const fx = dirX / l;
    const fz = dirZ / l;
    const base = Math.max(source.baseY ?? -Infinity, this.groundAt(source.x, source.z));
    const cutY = base + Math.min(0.7, source.height * 0.14);
    const slant = 0.12;
    const nx = fx * Math.sin(slant);
    const ny = Math.cos(slant);
    const nz = fz * Math.sin(slant);
    const d = nx * source.x + ny * cutY + nz * source.z;
    const target: SliceTarget = { kind: 'source', index, x: source.x, z: source.z, radius: source.radius, baseY: base, height: source.height };
    this.lastAbove = null;
    if (!this.process({ target, nx, ny, nz, d, dx: fx, dz: fz, generation: 0 })) return false;
    const top = this.lastAbove as Piece | null;
    if (top?.body) {
      // Hinge over the stump: ω = up × dir, the centre moving with it.
      const w = 0.75;
      const lever = top.height * 0.5;
      top.slick = 0;
      for (const collider of top.colliders) collider.setFriction(1.1);
      top.body.setAngvel({ x: fz * w, y: 0, z: -fx * w }, true);
      top.body.setLinvel({ x: fx * w * lever, y: 0, z: fz * w * lever }, true);
    }
    return true;
  }

  private shatterSoup(
    world: Soup,
    interior: Interior,
    generation: number,
    impact: { x: number; y: number; z: number },
    force: number,
    grain: { x: number; y: number; z: number } | undefined,
    inherit: Rapier.Vector | null,
    few = false,
    /** Smashed to pieces rather than broken. */
    fine = false,
  ): number {
    const t0 = performance.now();
    const volume = Math.abs(soupVolume(world));
    // Props break into 8–18 chunks; a building's members into 3–7 (a hut has ~25).
    const count = few
      ? Math.round(THREE.MathUtils.clamp(2 + Math.cbrt(volume) * 4, 3, 7))
      : Math.round(THREE.MathUtils.clamp((5 + Math.cbrt(volume) * 4) * (fine ? 1.7 : 1), volume < 0.4 ? 4 : 8, fine ? 22 : 18));
    const random = seededRandom((Math.round(impact.x * 97) ^ Math.round(impact.z * 131) ^ (this.stats.slices + 1) * 7919) >>> 0);
    const seeds = fractureSeeds(world, count, impact, random);
    const chunks = fractureSoup(world, seeds, { grain, grainSquash: grain ? 0.25 : 1, painter: this.painterFor(interior) });
    let made = 0;
    for (const chunk of chunks) {
      const piece = this.addPiece(chunk.soup, EMPTY_CAPS, interior, generation, false, GLOW[interior]);
      if (!piece?.body) continue;
      made++;
      const p = piece.mesh.position;
      let ox = p.x - impact.x;
      let oy = p.y - impact.y;
      let oz = p.z - impact.z;
      const ol = Math.hypot(ox, oy, oz) || 1;
      ox /= ol;
      oy = oy / ol + 0.35;
      oz /= ol;
      const speed = (force * (fine ? 0.3 : 1) * (0.6 + random() * 0.6)) / (1 + Math.cbrt(piece.volume)) / Math.max(1, ol * 0.5);
      piece.body.setLinvel(
        { x: (inherit?.x ?? 0) + ox * speed, y: (inherit?.y ?? 0) + oy * speed, z: (inherit?.z ?? 0) + oz * speed },
        true,
      );
      piece.body.setAngvel({ x: (random() - 0.5) * 4, y: (random() - 0.5) * 4, z: (random() - 0.5) * 4 }, true);
      piece.slick = 0;
      for (const collider of piece.colliders) {
        collider.setFriction(FRICTION[interior]);
        // Sent flying: they don't jam against each other or what is left standing.
        if (fine) collider.setCollisionGroups(groups(LAYER.DEBRIS, LAYER.TERRAIN | LAYER.STATIC));
      }
    }
    this.stats.shatters++;
    this.stats.lastShatterMs = performance.now() - t0;
    this.stats.maxShatterMs = Math.max(this.stats.maxShatterMs, this.stats.lastShatterMs);
    this.stats.pieces = this.pieces.length;
    if (this.pieces.length > this.budget) this.enforceBudget();
    return made;
  }

  private painterFor(interior: Interior): CapPainter {
    return (out, surface, center) => {
      const kind = interior === 'hollow' || interior === 'ice' || interior === 'earth' ? interior : interiorOf(surface[0], surface[1], surface[2], interior);
      const c = center ? HEART[kind] : SAP[kind];
      out[0] = c.r;
      out[1] = c.g;
      out[2] = c.b;
    };
  }

  get pending(): number {
    return this.queue.length;
  }

  /** The queue has been worked on since it was last empty. */
  private begun = false;

  update(dt: number): void {
    const step = dt > 0.05 ? 0.05 : dt < 0 ? 0 : dt;
    this.clock += step;
    if (this.regrow.length > 0) this.regrowDue();
    const t0 = performance.now();
    // #40: a stroke through many things: the blow itself fills its frame, the cutting begins with the next.
    const waits = this.queue.length >= MANY && !this.begun;
    this.begun = this.queue.length > 0;
    while (!waits && this.queue.length > 0 && performance.now() - t0 < FRAME_BUDGET_MS) {
      const job = this.queue.shift()!;
      this.process(job);
      if (job.target.kind === 'source') this.sources[job.target.index]?.reserve?.(false);
    }
    // At least one shatter a frame, so a levelled hamlet always makes progress.
    let ran = 0;
    while (this.deferred.length > 0 && (ran === 0 || performance.now() - t0 < FRAME_BUDGET_MS)) {
      this.deferred.shift()!();
      ran++;
    }
    this.stats.queued = this.queue.length + this.deferred.length;
    if (this.queue.length === 0 && this.pieces.length > this.budget) this.enforceBudget();

    const alpha = this.physics.alpha;
    let dynamic = 0;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const piece = this.pieces[i];
      if (piece.expire !== Infinity) {
        const left = piece.expire - this.clock;
        if (left <= 0) {
          this.removePiece(i, true);
          continue;
        }
        // The last moments: it shrinks into its ash.
        if (left < EXPIRE_SHRINK) piece.mesh.scale.setScalar(Math.max(0.05, left / EXPIRE_SHRINK));
      }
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
      // A hard landing: the fall stops dead (#22 craters and shake).
      if (piece.landCooldown > 0) piece.landCooldown -= step;
      else if (piece.volume > 0.5 && piece.landings < 2 && piece.vy < -4.5 && v.y > piece.vy * 0.35) {
        piece.landings++;
        piece.landCooldown = 0.8;
        this.stats.landings++;
        this.onLand?.(t.x, t.y - piece.height * 0.5, t.z, piece.radius, 0.5 * piece.volume * DENSITY[piece.interior] * piece.vy * piece.vy, piece.interior);
      }
      piece.vy = v.y;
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
    this.regrow.length = 0;
    for (const job of this.queue) if (job.target.kind === 'source') this.sources[job.target.index]?.reserve?.(false);
    this.queue.length = 0;
    this.deferred.length = 0;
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
    this.stats.shatters = 0;
    this.stats.maxShatterMs = 0;
    this.stats.landings = 0;
  }

  /**
   * Restore one area (#24 "Village Restoration"): pieces inside the disc go,
   * sources inside it stand again. The rest of the world is untouched.
   */
  resetWithin(x: number, z: number, radius: number): number[] {
    for (const job of this.queue) if (job.target.kind === 'source') this.sources[job.target.index]?.reserve?.(false);
    this.queue.length = 0;
    this.deferred.length = 0;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i].mesh.position;
      if (Math.hypot(p.x - x, p.z - z) < radius) this.removePiece(i, false);
    }
    const restored: number[] = [];
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i];
      if (!this.promoted[i] || Math.hypot(s.x - x, s.z - z) > radius) continue;
      s.restore();
      this.promoted[i] = false;
      this.stats.promoted = Math.max(0, this.stats.promoted - 1);
      restored.push(i);
    }
    return restored;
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
    let member = false;
    let old: Piece | null = null;
    if (target.kind === 'source' && this.structural && !this.promoted[target.index]) {
      // A building comes apart member by member (#22): cut each one the plane crosses.
      const members = this.structural(target.index);
      if (members) {
        // Each member is its own job at the front of the queue, inside the frame budget.
        const jobs: Job[] = [];
        for (const member of members) {
          const i = this.pieces.indexOf(member);
          if (i < 0) continue;
          const p = member.mesh.position;
          const sub: SliceTarget = { kind: 'piece', index: i, x: p.x, z: p.z, radius: member.radius, baseY: p.y - member.height * 0.5, height: member.height };
          jobs.push({ ...job, target: sub, piece: member });
        }
        this.queue.unshift(...jobs);
        return jobs.length > 0;
      }
    }
    if (target.kind === 'piece' && job.piece) {
      const i = this.pieces.indexOf(job.piece);
      if (i < 0) return false;
      target.index = i;
    }
    if (target.kind === 'source') {
      const source = this.sources[target.index];
      if (!source || this.promoted[target.index] || !source.available() || this.standing(target.index)) return false;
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
      member = piece.member;
      old = piece;
    }

    const painter = this.painterFor(interior);
    const result = sliceSoup(world, job.nx, job.ny, job.nz, job.d, painter);
    if (!result.above || !result.below || result.capArea < 1e-4) return false;

    // Halves of something temporary are temporary too (#77 cover, #60 Hollow).
    const life = target.kind === 'source' ? this.sources[target.index].life : undefined;
    const expire = life !== undefined ? this.clock + life : (old?.expire ?? Infinity);
    // Commit: the target is replaced by its two halves.
    let baseVel: Rapier.Vector | null = null;
    let baseAng: Rapier.Vector | null = null;
    if (target.kind === 'source') {
      this.sources[target.index].promote();
      this.promoted[target.index] = true;
      this.stats.promoted++;
      if (this.heal) this.regrow.push({ index: target.index, at: this.clock + this.heal.after });
    } else {
      if (inherit && !inherit.isFixed()) {
        baseVel = inherit.linvel();
        baseAng = inherit.angvel();
      }
      this.removePiece(pieceIndex, false, false);
    }

    // Below: anchored stump if the target stood on the ground, else dynamic.
    // Building members stay members: their structure decides what falls.
    const below = this.addPiece(result.below, result.belowCaps, interior, generation, anchoredSource, GLOW[interior], member);
    const above = this.addPiece(result.above, result.aboveCaps, interior, generation, false, GLOW[interior], member);
    this.lastAbove = above;
    if (below) below.expire = Math.min(below.expire, expire);
    if (above) above.expire = Math.min(above.expire, expire);
    if (member && old) {
      this.onSplit?.(old, below, above);
      this.stats.slices++;
      this.stats.pieces = this.pieces.length;
      return true;
    }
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

  private addPiece(world: Soup, caps: Int32Array, interior: Interior, generation: number, anchored: boolean, glow: THREE.Color, member = false, keepSmall = false, shade?: SoftShade): Piece | null {
    const volume = Math.abs(soupVolume(world));
    const b = soupBounds(world, _bounds);
    const cx = (b[0] + b[3]) * 0.5;
    const cy = (b[1] + b[4]) * 0.5;
    const cz = (b[2] + b[5]) * 0.5;
    const height = b[4] - b[1];
    const radius = Math.max(b[3] - b[0], b[5] - b[2]) * 0.5;
    if (!anchored && !member && !keepSmall && volume < SMALL_VOLUME * 0.25) {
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
    geometry.computeBoundingSphere();
    geometry.userData.parts = world.parts;
    if (shade) wearShade(geometry, shade);
    else soften(geometry, { crease: interior === 'wood' || interior === 'thatch' ? CREASE.built : CREASE.rock, caps });
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = true;
    mesh.name = 'slice-piece';
    // A crown stays a crown, whichever way it falls.
    const leaves = interior === 'wood' ? pieceLeaves(P, world.colors, this.pieces.length + 1) : null;
    if (leaves) mesh.add(leaves);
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
    if (!anchored && !member) {
      // Loose pieces start in face contact with their neighbours (a cut, a
      // Voronoi cell): a slightly smaller hull keeps the first step cheap and calm.
      for (let i = 0; i < hull.length; i++) hull[i] *= HULL_INSET;
    }
    const layer = member ? LAYER.MEMBER : volume > 0.4 ? LAYER.PROP : LAYER.DEBRIS;
    const filter = member ? MEMBER_FILTER : LOOSE_FILTER;
    const world3 = this.physics.world;
    this.physics.ensureTerrain(cx, cz, radius * 2 + 10);
    if (anchored || member) {
      // A stump (or a standing building member) stays put: a fixed hull where it stands.
      body = world3.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    } else {
      body = world3.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(cx, cy, cz).setLinearDamping(0.15).setAngularDamping(0.6).setCcdEnabled(radius < 0.3),
      );
    }
    const box = (): Rapier.ColliderDesc =>
      RAPIER.ColliderDesc.cuboid(Math.max(0.05, (b[3] - b[0]) * 0.5), Math.max(0.05, (b[4] - b[1]) * 0.5), Math.max(0.05, (b[5] - b[2]) * 0.5));
    const finish = (desc: Rapier.ColliderDesc): Rapier.ColliderDesc =>
      desc.setDensity(DENSITY[interior]).setFriction(SLICK_FRICTION).setRestitution(0.05).setCollisionGroups(groups(layer, filter));
    let collider: Rapier.Collider;
    try {
      // The compat build computes the hull here; a near-flat sliver yields none (#20).
      collider = world3.createCollider(finish(RAPIER.ColliderDesc.convexHull(hull) ?? box()), body);
    } catch {
      collider = world3.createCollider(finish(box()), body);
    }
    colliders.push(collider);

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
      member,
      vy: 0,
      landings: 0,
      landCooldown: 0,
      expire: this.heal ? this.clock + (anchored ? this.heal.after : this.heal.pieces * (0.75 + 0.25 * ((this.pieces.length * 0.618) % 1))) : Infinity,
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
      .filter(({ p }) => !p.anchored && !p.member)
      .sort((a, b) => (a.p.volume < SMALL_VOLUME ? 0 : 1) - (b.p.volume < SMALL_VOLUME ? 0 : 1) || a.p.born - b.p.born || a.p.volume - b.p.volume);
    const remove = new Set<number>();
    for (const { i } of order) {
      if (this.pieces.length - remove.size <= this.budget) break;
      remove.add(i);
    }
    const indices = [...remove].sort((a, b) => b - a);
    for (const i of indices) this.removePiece(i, true);
  }

  private removePiece(index: number, dissolve: boolean, notify = true): void {
    const piece = this.pieces[index];
    if (!piece) return;
    if (notify) this.onRemove?.(piece);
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
    for (const leaves of piece.mesh.children) (leaves as THREE.Mesh).geometry.dispose();
    this.pieces.splice(index, 1);
    this.stats.pieces = this.pieces.length;
  }
}

/** Degrees between the plane normal and the largest cap triangle's normal in `soup` (180 if none). */
function capAngle(soup: Soup, caps: Int32Array, nx: number, ny: number, nz: number): number {
  const P = soup.positions;
  let best = 0;
  let angle = 180;
  for (let i = 0; i < caps.length; i += 2) {
    for (let v = caps[i]; v + 2 < caps[i] + caps[i + 1]; v += 3) {
      const a = v * 3;
      const ux = P[a + 3] - P[a];
      const uy = P[a + 4] - P[a + 1];
      const uz = P[a + 5] - P[a + 2];
      const wx = P[a + 6] - P[a];
      const wy = P[a + 7] - P[a + 1];
      const wz = P[a + 8] - P[a + 2];
      const cx = uy * wz - uz * wy;
      const cy = uz * wx - ux * wz;
      const cz = ux * wy - uy * wx;
      const area = Math.hypot(cx, cy, cz);
      if (area <= best) continue;
      best = area;
      angle = (Math.acos(Math.min(1, Math.abs(cx * nx + cy * ny + cz * nz) / area)) * 180) / Math.PI;
    }
  }
  return angle;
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

/** #55: one sample of a screen stroke: where its camera ray first met the world. */
export interface StrokeSample {
  x: number;
  y: number;
  z: number;
  /** 2 an object (formation, prop, member, Hollow), 1 the ground, 0 nothing (a point along the ray). */
  hit: 0 | 1 | 2;
}

/**
 * #55: the first and last stroke samples that landed on something inside the
 * cylinder (x, z, radius, y0…y1), widened by one sample on each side so the
 * plane spans the whole thing; null if the stroke never touched it.
 */
export function touchedSpan(samples: ReadonlyArray<StrokeSample>, x: number, z: number, radius: number, y0: number, y1: number): [number, number] | null {
  let first = -1;
  let last = -1;
  const r2 = radius * radius;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.hit !== 2) continue;
    if ((s.x - x) ** 2 + (s.z - z) ** 2 > r2 || s.y < y0 || s.y > y1) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (first < 0) return null;
  return [Math.max(0, first - 1), Math.min(samples.length - 1, last + 1)];
}

/**
 * #55: the plane through the eye and a stroke segment (normal pointing up, so
 * the "top" side is above), plus the two ray directions and the distance to the
 * nearer stroke point. Null for a degenerate segment.
 */
export function strokePlane(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  eye: { x: number; y: number; z: number },
): { nx: number; ny: number; nz: number; d: number; ua: { x: number; y: number; z: number }; ub: { x: number; y: number; z: number }; near: number } | null {
  const e1x = a.x - eye.x;
  const e1y = a.y - eye.y;
  const e1z = a.z - eye.z;
  const e2x = b.x - eye.x;
  const e2y = b.y - eye.y;
  const e2z = b.z - eye.z;
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz);
  const la = Math.hypot(e1x, e1y, e1z);
  const lb = Math.hypot(e2x, e2y, e2z);
  if (l < 1e-6 || la < 1e-4 || lb < 1e-4) return null;
  const sign = ny < 0 ? -1 : 1;
  nx = (nx / l) * sign;
  ny = (ny / l) * sign;
  nz = (nz / l) * sign;
  return {
    nx,
    ny,
    nz,
    d: nx * eye.x + ny * eye.y + nz * eye.z,
    ua: { x: e1x / la, y: e1y / la, z: e1z / la },
    ub: { x: e2x / lb, y: e2y / lb, z: e2z / lb },
    near: Math.min(la, lb),
  };
}

/** Does the plane n·p = d pass through the box [x ± r, y0 … y0 + h, z ± r]? */
export function planeCrossesBox(nx: number, ny: number, nz: number, d: number, x: number, y0: number, z: number, r: number, h: number): boolean {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 8; i++) {
    const s = nx * (x + (i & 1 ? r : -r)) + ny * (y0 + (i & 2 ? h : 0)) + nz * (z + (i & 4 ? r : -r)) - d;
    if (s < min) min = s;
    if (s > max) max = s;
  }
  return min < 0 && max > 0;
}

/**
 * #60: the cut plane for a body (a cylinder at x, z, radius, y0…y0 + h) under
 * a drawn stroke: the eye plane through the part of the stroke that touched
 * it, else through the stroke samples nearest to it. When that plane passes
 * beside the body (the line was drawn on the ground in front of it), the same
 * plane is moved to run through the body's middle, so the cut keeps the angle
 * the player drew. Null for a degenerate stroke.
 */
export function bodyPlane(
  samples: ReadonlyArray<StrokeSample>,
  eye: { x: number; y: number; z: number },
  x: number,
  z: number,
  radius: number,
  y0: number,
  h: number,
): { nx: number; ny: number; nz: number; d: number } | null {
  if (samples.length < 2) return null;
  let span = touchedSpan(samples, x, z, radius + 0.5, y0 - 0.5, y0 + h + 0.5);
  if (!span) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (s.hit === 0) continue;
      const dd = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    }
    span = [Math.max(0, best - 1), Math.min(samples.length - 1, best + 1)];
  }
  let plane = strokePlane(samples[span[0]], samples[span[1]], eye);
  if (!plane && span[1] - span[0] < samples.length - 1) plane = strokePlane(samples[0], samples[samples.length - 1], eye);
  if (!plane) return null;
  const { nx, ny, nz } = plane;
  let d = plane.d;
  if (!planeCrossesBox(nx, ny, nz, d, x, y0, z, radius * 0.6, h)) d = nx * x + ny * (y0 + h * 0.55) + nz * z;
  return { nx, ny, nz, d };
}
