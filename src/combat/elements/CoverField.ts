/**
 * Raised cover (#77): Bastion's stone walls and Frost Nova's ice spikes, as
 * oriented blocks with their own strength. Pure geometry and rules (sweeps,
 * blasts, shelter, steering around a wall); bodies and meshes live in
 * `CoverBodies.ts`. Strength is counted in clash power, not in damage, so a
 * wall means the same at every level.
 */
import { elementEdge } from './clash';
import type { ElementId, OwnerId, TeamId } from './types';

export type CoverKind = 'stone' | 'ice';
/** What a block is drawn as: a kind's own block, or one of stone's other shapes (#101). */
export type CoverLook = CoverKind | 'pillar' | 'ridge' | 'glacier';

export const COVER = {
  maxStone: 6,
  maxIce: 4,
  maxSegments: 9,
  stone: { segments: 9, width: 12.6, bow: 1.8, height: 3.5, thick: 1.05, hp: 6, life: 16 },
  ice: { segments: 6, radius: 0.55, height: 2.2, hp: 3, life: 9 },
  /** Seconds a segment takes to rise, and the ripple from the middle outward. */
  rise: 0.3,
  ripple: 0.035,
  /** Seconds it takes to sink back when its time is up. */
  sink: 0.7,
} as const;

export interface CoverSegmentInfo {
  readonly x: number;
  /** Ground height under it. */
  readonly y: number;
  readonly z: number;
  /** Faces along (sin yaw, cos yaw): the wall's outward normal. */
  readonly yaw: number;
  readonly halfWidth: number;
  readonly halfThick: number;
  readonly height: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly standing: boolean;
  /** 0 in the ground … 1 fully raised (rising and sinking). */
  readonly rise: number;
}

export interface CoverInfo {
  readonly id: number;
  readonly kind: CoverKind;
  readonly owner: OwnerId;
  readonly team: TeamId;
  /** Middle of the wall, on the ground. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly segments: readonly CoverSegmentInfo[];
  /** Segments still standing. */
  readonly standing: number;
  /** For `hit` and `break`: which segment. −1 for the whole wall. */
  readonly segment: number;
  /** Seconds left before it sinks back. */
  readonly life: number;
}

export interface CoverSegment {
  /** Pool index: `cover.index * maxSegments + i` (bodies and instances use it). */
  index: number;
  kind: CoverKind;
  look: CoverLook;
  x: number;
  y: number;
  z: number;
  yaw: number;
  halfWidth: number;
  halfThick: number;
  height: number;
  hp: number;
  maxHp: number;
  standing: boolean;
  rise: number;
  /** Seconds before it starts to rise. */
  delay: number;
  /** Cached sin/cos of the yaw. */
  sin: number;
  cos: number;
}

export interface Cover {
  index: number;
  id: number;
  kind: CoverKind;
  owner: OwnerId;
  team: TeamId;
  active: boolean;
  x: number;
  y: number;
  z: number;
  segments: CoverSegment[];
  used: number;
  standing: number;
  segment: number;
  life: number;
  sinking: boolean;
  /** Falls apart when its time is up instead of sinking back. */
  crumbles: boolean;
  /** Seconds before it is solid to walkers: the hero is still riding it up (#101). */
  soft: number;
  /** What struck it last. */
  by: ElementId;
}

export interface SegmentSpec {
  x: number;
  z: number;
  yaw: number;
  halfWidth: number;
  halfThick: number;
  height: number;
  /** Order in which it rises (0 first). */
  order: number;
}

/** What a raised block may have of its own (#101); otherwise its kind's (`COVER`). */
export interface RaiseOptions {
  look?: CoverLook;
  hp?: number;
  life?: number;
  crumbles?: boolean;
  soft?: number;
}

/** What a sweep met first. */
export interface CoverHit {
  /** Fraction of the segment travelled (0–1). */
  t: number;
  cover: Cover;
  segment: CoverSegment;
}

/** How far each block of a wall comes up, against the wall's height. */
const CREST = [0.94, 1.1, 0.9, 1.16, 0.98, 1.12, 0.88, 1.04] as const;

/**
 * Bastion's arc: `n` blocks across `width`, centred on (x, z), facing `dir`
 * (away from the caster) and bowed back toward the caster at both ends.
 */
export function bastionArc(x: number, z: number, dirX: number, dirZ: number, width: number = COVER.stone.width, bow: number = COVER.stone.bow, n: number = COVER.stone.segments): SegmentSpec[] {
  const l = Math.hypot(dirX, dirZ) || 1;
  const fx = dirX / l;
  const fz = dirZ / l;
  // Along the wall: the facing turned a quarter to the right.
  const ax = fz;
  const az = -fx;
  const out: SegmentSpec[] = [];
  const step = width / n;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * 2 - 1;
    const back = bow * u * u;
    const px = x + ax * u * (width / 2) - fx * back;
    const pz = z + az * u * (width / 2) - fz * back;
    // The outward normal leans with the parabola's slope.
    const slope = (2 * bow * u) / (width / 2);
    const nx = fx + ax * slope;
    const nz = fz + az * slope;
    out.push({
      x: px,
      z: pz,
      yaw: Math.atan2(nx, nz),
      halfWidth: (step / 2) * Math.hypot(1, slope) * 1.06,
      halfThick: COVER.stone.thick / 2,
      // Pushed out of the ground, not built: the crest runs up and down.
      height: COVER.stone.height * (1 - 0.14 * Math.abs(u)) * CREST[i % CREST.length],
      order: Math.abs(i - (n - 1) / 2),
    });
  }
  return out;
}

const _wide = { x: 0, z: 0 };
const _past = { x: 0, z: 0 };
const _hit: { t: number; cover: Cover | null; segment: CoverSegment | null } = { t: 1, cover: null, segment: null };

export class CoverField {
  readonly covers: Cover[] = [];
  private nextId = 1;
  /** A segment rose, was struck, or went. */
  onRaise: ((cover: Cover) => void) | null = null;
  /** #101: a standing wall was pushed further up; its blocks have new heights. */
  onLift: ((cover: Cover) => void) | null = null;
  onHit: ((cover: Cover, segment: CoverSegment, power: number) => void) | null = null;
  /** `from`: where the blow came from; null when it sank back or was cleared. */
  onBreak: ((cover: Cover, segment: CoverSegment, fromX: number, fromZ: number, power: number, quiet: boolean) => void) | null = null;

  constructor() {
    for (let c = 0; c < COVER.maxStone + COVER.maxIce; c++) {
      const segments: CoverSegment[] = [];
      for (let i = 0; i < COVER.maxSegments; i++) {
        segments.push({ index: c * COVER.maxSegments + i, kind: c < COVER.maxStone ? 'stone' : 'ice', look: c < COVER.maxStone ? 'stone' : 'ice', x: 0, y: 0, z: 0, yaw: 0, halfWidth: 0, halfThick: 0, height: 0, hp: 0, maxHp: 0, standing: false, rise: 0, delay: 0, sin: 0, cos: 1 });
      }
      this.covers.push({ index: c, id: 0, kind: c < COVER.maxStone ? 'stone' : 'ice', owner: 0, team: 'dawn', active: false, x: 0, y: 0, z: 0, segments, used: 0, standing: 0, segment: -1, life: 0, sinking: false, crumbles: false, soft: 0, by: 'aether' });
    }
  }

  get activeCount(): number {
    let n = 0;
    for (const c of this.covers) if (c.active) n++;
    return n;
  }

  /** Raise a wall from block specs; the oldest of its kind falls when all are in use. */
  raise(kind: CoverKind, specs: readonly SegmentSpec[], owner: OwnerId, team: TeamId, heightAt: (x: number, z: number) => number, own: RaiseOptions = {}): Cover | null {
    if (specs.length === 0) return null;
    let slot: Cover | null = null;
    let oldest: Cover | null = null;
    for (const c of this.covers) {
      if (c.kind !== kind) continue;
      if (!c.active) {
        slot = c;
        break;
      }
      if (!oldest || c.id < oldest.id) oldest = c;
    }
    if (!slot) {
      if (!oldest) return null;
      this.release(oldest, true);
      slot = oldest;
    }
    const cfg = COVER[kind];
    slot.id = this.nextId++;
    slot.owner = owner;
    slot.team = team;
    slot.active = true;
    slot.sinking = false;
    slot.life = own.life ?? cfg.life;
    slot.crumbles = own.crumbles ?? false;
    slot.soft = own.soft ?? 0;
    slot.by = 'aether';
    slot.segment = -1;
    slot.used = Math.min(specs.length, COVER.maxSegments);
    slot.standing = slot.used;
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < slot.used; i++) {
      const spec = specs[i];
      const s = slot.segments[i];
      s.x = spec.x;
      s.z = spec.z;
      s.yaw = spec.yaw;
      s.sin = Math.sin(spec.yaw);
      s.cos = Math.cos(spec.yaw);
      s.halfWidth = spec.halfWidth;
      s.halfThick = spec.halfThick;
      s.height = spec.height;
      // The lowest ground under the block, so it never floats on a slope.
      const ex = s.cos * spec.halfWidth;
      const ez = -s.sin * spec.halfWidth;
      s.y = Math.min(heightAt(spec.x, spec.z), heightAt(spec.x + ex, spec.z + ez), heightAt(spec.x - ex, spec.z - ez));
      s.hp = s.maxHp = own.hp ?? cfg.hp;
      s.look = own.look ?? kind;
      s.standing = true;
      s.rise = 0;
      s.delay = spec.order * COVER.ripple;
      sx += spec.x;
      sz += spec.z;
    }
    slot.x = sx / slot.used;
    slot.z = sz / slot.used;
    slot.y = heightAt(slot.x, slot.z);
    this.onRaise?.(slot);
    return slot;
  }

  update(dt: number): void {
    for (const c of this.covers) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.soft > 0) c.soft -= dt;
      if (c.life <= 0 && c.crumbles) {
        this.release(c, false);
        continue;
      }
      if (c.life <= 0 && !c.sinking) c.sinking = true;
      let up = 0;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        if (c.sinking) s.rise = Math.max(0, s.rise - dt / COVER.sink);
        else if (s.delay > 0) s.delay -= dt;
        else if (s.rise < 1) s.rise = Math.min(1, s.rise + dt / COVER.rise);
        if (c.sinking && s.rise <= 0) this.remove(c, s, s.x, s.z, 0, true);
        else up++;
      }
      if (up === 0) c.active = false;
    }
  }

  /**
   * First standing block a swept sphere meets between two points, or null.
   * Rising blocks count at their current height. The result object is reused.
   */
  sweep(ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): CoverHit | null {
    _hit.t = 2;
    _hit.cover = null;
    _hit.segment = null;
    for (const c of this.covers) {
      if (!c.active) continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const t = sweepBlock(s, ax, ay, az, bx, by, bz, radius);
        if (t < _hit.t) {
          _hit.t = t;
          _hit.cover = c;
          _hit.segment = s;
        }
      }
    }
    return _hit.cover ? (_hit as CoverHit) : null;
  }

  /** Is the straight line between two points cut by a wall? */
  blocks(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    return this.sweep(ax, ay, az, bx, by, bz, 0.05) !== null;
  }

  /**
   * One attack meets one block. Returns the share of the attack left after it:
   * 0 when the block held, more when it broke through.
   */
  strike(cover: Cover, segment: CoverSegment, power: number, element: ElementId, fromX: number, fromZ: number): number {
    if (!segment.standing || power <= 0) return 1;
    const edge = elementEdge(element, cover.kind === 'stone' ? 'stone' : 'frost');
    const force = power * edge;
    const need = segment.hp;
    cover.by = element;
    segment.hp = Math.max(0, need - force);
    cover.segment = cover.segments.indexOf(segment);
    if (segment.hp > 1e-3) {
      this.onHit?.(cover, segment, force);
      return 0;
    }
    this.remove(cover, segment, fromX, fromZ, force, false);
    return Math.max(0, Math.min(1, (force - need) / force));
  }

  /** A blast: every block in reach takes the power, less at the rim. Returns blocks struck. */
  blast(x: number, z: number, radius: number, power: number, element: ElementId): number {
    let n = 0;
    if (power <= 0) return n;
    for (const c of this.covers) {
      if (!c.active || Math.hypot(c.x - x, c.z - z) > radius + 7) continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const d = Math.max(0, Math.hypot(s.x - x, s.z - z) - s.halfWidth);
        if (d > radius) continue;
        this.strike(c, s, power * (1 - 0.5 * (d / radius)), element, x, z);
        n++;
      }
    }
    return n;
  }

  /** The standing wall whose block is at (x, z), within `reach` of it, or null; `segment` says which block. */
  near(x: number, z: number, reach: number): Cover | null {
    let best: Cover | null = null;
    let least = reach;
    for (const c of this.covers) {
      if (!c.active) continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const dx = x - s.x;
        const dz = z - s.z;
        const d = Math.hypot(Math.max(0, Math.abs(dx * s.cos - dz * s.sin) - s.halfWidth), Math.max(0, Math.abs(dx * s.sin + dz * s.cos) - s.halfThick));
        if (d >= least) continue;
        least = d;
        best = c;
        c.segment = i;
      }
    }
    return best;
  }

  /** #101: push the blocks of a wall near (x, z) up by `by`, never above `tallest`; they are whole again and stand as long as a new one. Returns how many moved. */
  lift(c: Cover, x: number, z: number, within: number, by: number, tallest: number, soft = 0): number {
    if (!c.active) return 0;
    let n = 0;
    for (let i = 0; i < c.used; i++) {
      const s = c.segments[i];
      if (!s.standing || Math.hypot(s.x - x, s.z - z) > within + s.halfWidth) continue;
      const to = Math.max(s.height, Math.min(tallest, s.height + by));
      // It goes on from where its top is now.
      s.rise = Math.min(1, (s.rise * s.height) / to);
      s.height = to;
      s.hp = s.maxHp = Math.max(s.maxHp, COVER[c.kind].hp);
      n++;
    }
    if (n === 0) return 0;
    c.sinking = false;
    c.life = Math.max(c.life, COVER[c.kind].life);
    c.soft = soft;
    this.onLift?.(c);
    return n;
  }

  /** Something cut a block in two or otherwise took it from outside the rules. */
  taken(index: number): void {
    const c = this.covers[Math.floor(index / COVER.maxSegments)];
    const s = c?.segments[index % COVER.maxSegments];
    if (!c || !s?.standing) return;
    s.standing = false;
    s.hp = 0;
    c.standing--;
    c.segment = index % COVER.maxSegments;
    this.onBreak?.(c, s, s.x, s.z, 0, true);
    if (c.standing <= 0) c.active = false;
  }

  private remove(c: Cover, s: CoverSegment, fromX: number, fromZ: number, power: number, quiet: boolean): void {
    s.standing = false;
    s.hp = 0;
    c.standing--;
    c.segment = c.segments.indexOf(s);
    this.onBreak?.(c, s, fromX, fromZ, power, quiet);
    if (c.standing <= 0) c.active = false;
  }

  /** Drop a whole wall at once. */
  release(c: Cover, quiet: boolean): void {
    for (let i = 0; i < c.used; i++) if (c.segments[i].standing) this.remove(c, c.segments[i], c.x, c.z, 0, quiet);
    c.active = false;
  }

  clear(): void {
    for (const c of this.covers) if (c.active) this.release(c, true);
  }

  /**
   * The way around: if the straight path from (x, z) to (tx, tz) runs into a
   * wall within `look` metres, `out` is a point past its nearer end; false when
   * the way is clear.
   */
  detour(x: number, z: number, tx: number, tz: number, radius: number, look: number, y: number, out: { x: number; z: number }): boolean {
    const dx = tx - x;
    const dz = tz - z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) return false;
    const k = Math.min(1, look / d);
    const met = this.sweep(x, y + 0.8, z, x + dx * k, y + 0.8, z + dz * k, radius);
    if (!met) return false;
    const c = met.cover;
    // The two ends of what still stands, each pushed out past its last block.
    let best = Infinity;
    for (let pass = 0; pass < 2; pass++) {
      let end: CoverSegment | null = null;
      let next: CoverSegment | null = null;
      for (let j = 0; j < c.used; j++) {
        const s = c.segments[pass === 0 ? j : c.used - 1 - j];
        if (!s.standing) {
          // A breach next to the blocked spot is the nearest way through.
          if (end && end === met.segment) break;
          if (s !== met.segment && end) break;
          continue;
        }
        if (!end) end = s;
        else if (!next) next = s;
        if (s === met.segment) break;
      }
      if (!end) continue;
      // Outward along the wall at this end.
      let ox = next ? end.x - next.x : (pass === 0 ? -1 : 1) * end.cos;
      let oz = next ? end.z - next.z : (pass === 0 ? 1 : -1) * end.sin;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      const reach = end.halfWidth + radius + 0.7;
      const px = end.x + ox * reach;
      const pz = end.z + oz * reach;
      const cost = Math.hypot(px - x, pz - z) + Math.hypot(tx - px, tz - pz);
      if (cost < best) {
        best = cost;
        out.x = px;
        out.z = pz;
        // The wall's own bulge can be in the way: swing wide on the walker's side.
        const side = (x - end.x) * end.sin + (z - end.z) * end.cos >= 0 ? 1 : -1;
        const wide = end.halfThick + radius + COVER.stone.bow;
        _wide.x = px + end.sin * side * wide;
        _wide.z = pz + end.cos * side * wide;
        // Beyond the end, on the side the walker is going to.
        const to = (tx - end.x) * end.sin + (tz - end.z) * end.cos >= 0 ? 1 : -1;
        const clear = end.halfThick + radius + 0.5;
        _past.x = px + end.sin * to * clear;
        _past.z = pz + end.cos * to * clear;
      }
    }
    if (best === Infinity) return false;
    // Already at the end, and its block still juts into the way: round it.
    if (Math.hypot(out.x - x, out.z - z) < 0.5) {
      out.x = _past.x;
      out.z = _past.z;
    } else if (this.sweep(x, y + 0.8, z, out.x, y + 0.8, out.z, radius)) {
      out.x = _wide.x;
      out.z = _wide.z;
    }
    return true;
  }

  /** Push a body out of a block it stands in (a wall that rose under it), along the wall's facing. */
  pushOut(pos: { x: number; z: number }, radius: number): boolean {
    let moved = false;
    for (const c of this.covers) {
      if (!c.active) continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const dx = pos.x - s.x;
        const dz = pos.z - s.z;
        const along = dx * s.cos - dz * s.sin;
        const out = dx * s.sin + dz * s.cos;
        if (Math.abs(along) > s.halfWidth + radius * 0.5 || Math.abs(out) > s.halfThick + radius) continue;
        const target = (out >= 0 ? 1 : -1) * (s.halfThick + radius + 0.02);
        pos.x += s.sin * (target - out);
        pos.z += s.cos * (target - out);
        moved = true;
      }
    }
    return moved;
  }
}

/** Segment (grown by `radius`) against an upright block; entry fraction, or 2 for a miss. */
function sweepBlock(s: CoverSegment, ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): number {
  // Into the block's frame: u along the wall, w through it, y up.
  const pax = ax - s.x;
  const paz = az - s.z;
  const pbx = bx - s.x;
  const pbz = bz - s.z;
  const u0 = pax * s.cos - paz * s.sin;
  const w0 = pax * s.sin + paz * s.cos;
  const u1 = pbx * s.cos - pbz * s.sin;
  const w1 = pbx * s.sin + pbz * s.cos;
  let lo = 0;
  let hi = 1;
  // Three slabs; `clip` narrows [lo, hi].
  for (let axis = 0; axis < 3; axis++) {
    const from = axis === 0 ? u0 : axis === 1 ? w0 : ay - s.y;
    const to = axis === 0 ? u1 : axis === 1 ? w1 : by - s.y;
    const max = axis === 0 ? s.halfWidth + radius : axis === 1 ? s.halfThick + radius : s.height * s.rise + radius;
    const min = axis === 2 ? -1 - radius : -max;
    const d = to - from;
    if (Math.abs(d) < 1e-9) {
      if (from < min || from > max) return 2;
      continue;
    }
    let t0 = (min - from) / d;
    let t1 = (max - from) / d;
    if (t0 > t1) {
      const t = t0;
      t0 = t1;
      t1 = t;
    }
    if (t0 > lo) lo = t0;
    if (t1 < hi) hi = t1;
    if (lo > hi) return 2;
  }
  return lo;
}
