/**
 * Skill against skill (#77): when two hostile skills meet, the stronger flies
 * on with what is left of it, equals burst, and elemental pairs react. Pure:
 * `resolveClash` is a function of the two sides; `ClashField` moves the live
 * projectiles, orbs and waves ("shots") and finds who meets whom and which
 * wall. The Solar Cannon's tug-of-war with the Warden stays in `beamClash.ts`.
 */
import type { Cover, CoverField, CoverSegment } from './CoverField';
import type { ClashOutcome, ElementId, OwnerId, ReactionId, TeamId } from './types';

export const CLASH_RULES = {
  /** Within this share of the stronger one, two skills are equals and burst. */
  even: 0.15,
  /** What an element's advantage multiplies its power by. */
  edge: 1.5,
  /** A shot weaker than this share of its start is spent. */
  spent: 0.08,
} as const;

/** Each element, and what it has the better of. */
const BEATS: Readonly<Record<ElementId, readonly ElementId[]>> = {
  tide: ['solar'],
  solar: ['frost'],
  frost: ['tide'],
  storm: ['tide'],
  stone: ['storm', 'gale'],
  gale: [],
  void: ['stone', 'frost'],
  aether: [],
};

/** Power multiplier of `a` against `b`. */
export function elementEdge(a: ElementId, b: ElementId): number {
  return BEATS[a].includes(b) ? CLASH_RULES.edge : 1;
}

/** What happens where the two elements touch, if anything. */
export function pairReaction(a: ElementId, b: ElementId): ReactionId | null {
  const is = (x: ElementId, y: ElementId): boolean => (a === x && b === y) || (a === y && b === x);
  if (is('solar', 'tide')) return 'steam';
  if (is('frost', 'tide')) return 'freeze';
  if (is('solar', 'frost')) return 'melt';
  if (is('storm', 'tide')) return 'conduct';
  if (is('solar', 'gale')) return 'spread';
  return null;
}

export interface ClashSide {
  power: number;
  element: ElementId;
}

export interface ClashVerdict {
  outcome: ClashOutcome;
  reaction: ReactionId | null;
  /** Share of each side's power left (0 = spent). */
  a: number;
  b: number;
  /** How hard they met: the smaller of the two weighted powers. */
  power: number;
}

/** Two hostile skills meet. Symmetric: swapping the sides swaps the shares. */
export function resolveClash(a: ClashSide, b: ClashSide, out: ClashVerdict = { outcome: 'burst', reaction: null, a: 0, b: 0, power: 0 }): ClashVerdict {
  const pa = Math.max(0, a.power) * elementEdge(a.element, b.element);
  const pb = Math.max(0, b.power) * elementEdge(b.element, a.element);
  const top = Math.max(pa, pb);
  out.reaction = pairReaction(a.element, b.element);
  out.power = Math.min(pa, pb);
  if (top <= 0 || Math.abs(pa - pb) <= top * CLASH_RULES.even) {
    out.a = out.b = 0;
    out.outcome = out.reaction ? 'react' : 'burst';
    return out;
  }
  out.a = pa > pb ? (pa - pb) / pa : 0;
  out.b = pb > pa ? (pb - pa) / pb : 0;
  out.outcome = out.reaction ? 'react' : 'overpower';
  return out;
}

export type ShotKind = 'bolt' | 'orb' | 'wave' | 'beam';

/** A live skill in flight. Handles stay valid after it ends (`dead`). */
export interface Shot {
  readonly id: number;
  readonly art: string;
  readonly kind: ShotKind;
  readonly element: ElementId;
  readonly team: TeamId;
  readonly owner: OwnerId;
  readonly radius: number;
  /** Power it started with; `power / full` scales its damage. */
  readonly full: number;
  power: number;
  dead: boolean;
  /** What stopped it: another skill, or a wall (an orb still goes off there). */
  stopped: 'clash' | 'wall' | null;
  x: number;
  y: number;
  z: number;
  /** Where it was at the start of this frame's sweep. */
  px: number;
  py: number;
  pz: number;
  /** How far its wake has been drawn. */
  wx: number;
  wy: number;
  wz: number;
  /** Straight flight (self-driven shots); others are moved with `moveTo`. */
  dx: number;
  dy: number;
  dz: number;
  speed: number;
  length: number;
  travelled: number;
  /** #104: share of its speed left by a veil it went through, and where a wind turned it (its owner steers it there once). */
  pace: number;
  turned: { x: number; y: number; z: number } | null;
  /** Flies by itself (`launch`) instead of being moved by its owner (`follow`). */
  driven: boolean;
}

/** Damage share a shot still carries (0 once it was stopped). */
export function shotStrength(shot: Shot | null | undefined): number {
  if (!shot) return 1;
  return shot.dead ? 0 : Math.max(0, Math.min(1, shot.power / shot.full));
}

export interface LaunchSpec {
  art: string;
  kind: ShotKind;
  element: ElementId;
  team: TeamId;
  owner: OwnerId;
  power: number;
  radius: number;
}

/** What a beam's sweep ran into. */
export interface BeamResult {
  /** Fraction of the line it reached (1 = all of it). */
  t: number;
  /** Share of its power left at the end (0 when stopped). */
  strength: number;
}

export interface ClashEvents {
  /** `b` is what `a` met; `shotB` is null for walls. */
  onClash(verdict: ClashVerdict, x: number, y: number, z: number, a: ClashSide, b: ClashSide): void;
  onWall(outcome: 'blocked' | 'breach', x: number, y: number, z: number, element: ElementId, cover: Cover, segment: CoverSegment, power: number): void;
}

/** A hostile beam standing in the air this frame (the Warden's eclipse). */
interface StandingBeam {
  active: boolean;
  owner: OwnerId;
  team: TeamId;
  element: ElementId;
  power: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  /** Frames since it was last refreshed. */
  age: number;
}

const MAX_SHOTS = 72;

export class ClashField {
  readonly shots: Shot[] = [];
  private nextId = 1;
  private readonly verdict: ClashVerdict = { outcome: 'burst', reaction: null, a: 0, b: 0, power: 0 };
  private readonly side: ClashSide = { power: 0, element: 'aether' };
  private readonly beamOut: BeamResult = { t: 1, strength: 1 };
  private readonly standing: StandingBeam = { active: false, owner: 0, team: 'hollow', element: 'void', power: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, radius: 0, age: 0 };
  /** The standing beam was overpowered: its owner loses it. */
  onBeamBroken: ((owner: OwnerId) => void) | null = null;
  /** Meetings so far (harness). */
  met = 0;

  constructor(
    private readonly cover: CoverField,
    private readonly events: ClashEvents,
  ) {}

  /** A shot that flies straight by itself from a to b in `seconds`. */
  launch(spec: LaunchSpec, ax: number, ay: number, az: number, bx: number, by: number, bz: number, seconds: number): Shot {
    const length = Math.hypot(bx - ax, by - ay, bz - az);
    const inv = length > 1e-6 ? 1 / length : 0;
    const shot = this.add(spec, ax, ay, az, true);
    shot.dx = (bx - ax) * inv;
    shot.dy = (by - ay) * inv;
    shot.dz = (bz - az) * inv;
    shot.length = length;
    shot.speed = length / Math.max(1e-3, seconds);
    return shot;
  }

  /** A shot its owner moves every frame (`moveTo`) and ends (`end`). */
  follow(spec: LaunchSpec, x: number, y: number, z: number): Shot {
    return this.add(spec, x, y, z, false);
  }

  private add(spec: LaunchSpec, x: number, y: number, z: number, driven: boolean): Shot {
    if (this.shots.length >= MAX_SHOTS) this.shots.shift()!.dead = true;
    const shot: Shot = {
      id: this.nextId++,
      art: spec.art,
      kind: spec.kind,
      element: spec.element,
      team: spec.team,
      owner: spec.owner,
      radius: spec.radius,
      full: Math.max(1e-3, spec.power),
      power: Math.max(1e-3, spec.power),
      dead: false,
      stopped: null,
      x,
      y,
      z,
      px: x,
      py: y,
      pz: z,
      wx: x,
      wy: y,
      wz: z,
      dx: 0,
      dy: 0,
      dz: 0,
      speed: 0,
      length: 0,
      travelled: 0,
      pace: 1,
      turned: null,
      driven,
    };
    this.shots.push(shot);
    return shot;
  }

  end(shot: Shot | null | undefined): void {
    if (!shot) return;
    shot.dead = true;
    const i = this.shots.indexOf(shot);
    if (i >= 0) this.shots.splice(i, 1);
  }

  /** #222: self-driven shots of another team than `team` within `r` of (x, z): those `by` answers for are gone. */
  cut(team: Shot['team'], x: number, z: number, r: number, by: (shot: Shot) => boolean): void {
    for (const shot of this.shots) if (!shot.dead && shot.driven && shot.team !== team && Math.hypot(shot.x - x, shot.z - z) <= r + shot.radius && by(shot)) shot.dead = true;
  }

  /** Move a followed shot; walls on the way act at once. False when it was stopped. */
  moveTo(shot: Shot, x: number, y: number, z: number): boolean {
    if (shot.dead) return false;
    this.sweepWalls(shot, x, y, z);
    return !shot.dead;
  }

  /**
   * Fly a launched shot on to `distance` now and return the damage share it
   * still carries there: 0 if something stopped it first. Damage scheduled
   * along a path asks this when it lands.
   */
  at(shot: Shot | null, distance: number): number {
    if (!shot) return 1;
    if (!shot.dead && shot.driven && distance > shot.travelled) this.fly(shot, Math.min(distance, shot.length) - shot.travelled);
    return shotStrength(shot);
  }

  private fly(shot: Shot, step: number): void {
    if (step <= 0) return;
    const px = shot.px;
    const py = shot.py;
    const pz = shot.pz;
    const x = shot.x;
    const y = shot.y;
    const z = shot.z;
    this.sweepWalls(shot, x + shot.dx * step, y + shot.dy * step, z + shot.dz * step);
    shot.travelled += Math.hypot(shot.x - x, shot.y - y, shot.z - z);
    // The pair test still needs this frame's whole sweep.
    shot.px = px;
    shot.py = py;
    shot.pz = pz;
  }

  private sweepWalls(shot: Shot, x: number, y: number, z: number): void {
    shot.px = shot.x;
    shot.py = shot.y;
    shot.pz = shot.z;
    // A blast-sized orb or a wide wave still has a hand-sized core against stone.
    const core = Math.min(shot.radius, 0.35);
    for (let guard = 0; guard < 4 && !shot.dead; guard++) {
      const met = this.cover.sweep(shot.x, shot.y, shot.z, x, y, z, core);
      if (!met) break;
      const { t, cover, segment } = met;
      shot.x += (x - shot.x) * t;
      shot.y += (y - shot.y) * t;
      shot.z += (z - shot.z) * t;
      const power = shot.power;
      const left = this.cover.strike(cover, segment, power, shot.element, shot.px, shot.pz);
      shot.power = power * left;
      const stopped = left <= CLASH_RULES.spent;
      this.met++;
      this.events.onWall(stopped ? 'blocked' : 'breach', shot.x, shot.y, shot.z, shot.element, cover, segment, power);
      if (stopped) {
        shot.dead = true;
        shot.stopped = 'wall';
        return;
      }
    }
    shot.x = x;
    shot.y = y;
    shot.z = z;
  }

  /** Advance the self-driven shots (hero time). */
  advance(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      if (!shot.dead && shot.driven) {
        shot.px = shot.x;
        shot.py = shot.y;
        shot.pz = shot.z;
        this.fly(shot, Math.min(shot.speed * dt, shot.length - shot.travelled));
      }
    }
  }

  /** Find every meeting of this frame, then drop what ended. */
  resolve(): void {
    const n = this.shots.length;
    for (let i = 0; i < n; i++) {
      const a = this.shots[i];
      if (a.dead) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.shots[j];
        if (b.dead || b.team === a.team) continue;
        if (!this.meet(a, b)) continue;
        if (a.dead) break;
      }
      if (!a.dead && this.standing.active && this.standing.team !== a.team) this.meetBeam(a);
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (s.dead || (s.driven && s.travelled >= s.length - 1e-6)) this.shots.splice(i, 1);
    }
    if (this.standing.active && ++this.standing.age > 1) this.standing.active = false;
  }

  /** Closest approach of two shots over the frame. */
  private meet(a: Shot, b: Shot): boolean {
    const rx = a.px - b.px;
    const ry = a.py - b.py;
    const rz = a.pz - b.pz;
    const vx = a.x - a.px - (b.x - b.px);
    const vy = a.y - a.py - (b.y - b.py);
    const vz = a.z - a.pz - (b.z - b.pz);
    const v2 = vx * vx + vy * vy + vz * vz;
    let t = v2 > 1e-9 ? -(rx * vx + ry * vy + rz * vz) / v2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = rx + vx * t;
    const dy = ry + vy * t;
    const dz = rz + vz * t;
    const reach = a.radius + b.radius;
    if (dx * dx + dy * dy + dz * dz > reach * reach) return false;
    const v = resolveClash(a, b, this.verdict);
    // Where: between the two, at the closest point.
    const ax = a.px + (a.x - a.px) * t;
    const ay = a.py + (a.y - a.py) * t;
    const az = a.pz + (a.z - a.pz) * t;
    const k = a.radius / Math.max(1e-6, reach);
    const mx = ax - dx * k;
    const my = ay - dy * k;
    const mz = az - dz * k;
    a.power *= v.a;
    b.power *= v.b;
    if (v.a <= CLASH_RULES.spent) spend(a);
    if (v.b <= CLASH_RULES.spent) spend(b);
    this.met++;
    this.events.onClash(v, mx, my, mz, a, b);
    return true;
  }

  private meetBeam(a: Shot): void {
    const s = this.standing;
    if (a.kind === 'bolt') return; // A pebble in a furnace: it just burns up at the source.
    const d = segmentDistance(a.x, a.y, a.z, s.ax, s.ay, s.az, s.bx, s.by, s.bz);
    if (d > s.radius + Math.min(a.radius, 1)) return;
    const v = resolveClash(a, s, this.verdict);
    a.power *= v.a;
    s.power *= v.b;
    if (v.a <= CLASH_RULES.spent) spend(a);
    this.met++;
    this.events.onClash(v, a.x, a.y, a.z, a, s);
    if (v.b <= CLASH_RULES.spent) {
      s.active = false;
      this.onBeamBroken?.(s.owner);
    }
  }

  /**
   * An instant beam along a line: hostile shots near it and walls on it are met
   * in order. The result object is reused.
   */
  beam(spec: LaunchSpec, ax: number, ay: number, az: number, bx: number, by: number, bz: number): BeamResult {
    const out = this.beamOut;
    out.t = 1;
    out.strength = 1;
    this.side.element = spec.element;
    this.side.power = spec.power;
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len2 = dx * dx + dy * dy + dz * dz;
    if (len2 < 1e-6) return out;
    let from = 0;
    for (let guard = 0; guard < 24; guard++) {
      // Next thing on the line past `from`: a shot, a wall, or the standing beam.
      let next = 2;
      let shot: Shot | null = null;
      for (const s of this.shots) {
        if (s.dead || s.team === spec.team) continue;
        const t = ((s.x - ax) * dx + (s.y - ay) * dy + (s.z - az) * dz) / len2;
        if (t < from || t > 1 || t >= next) continue;
        const ox = ax + dx * t - s.x;
        const oy = ay + dy * t - s.y;
        const oz = az + dz * t - s.z;
        const reach = spec.radius + s.radius;
        if (ox * ox + oy * oy + oz * oz > reach * reach) continue;
        next = t;
        shot = s;
      }
      const wall = this.cover.sweep(ax + dx * from, ay + dy * from, az + dz * from, bx, by, bz, Math.min(spec.radius, 0.35));
      const wallT = wall ? from + (1 - from) * wall.t : 2;
      if (wall && wallT <= next) {
        const { cover, segment } = wall;
        const power = this.side.power;
        const left = this.cover.strike(cover, segment, power, spec.element, ax, az);
        this.side.power = power * left;
        const stopped = left <= CLASH_RULES.spent;
        this.met++;
        this.events.onWall(stopped ? 'blocked' : 'breach', ax + dx * wallT, ay + dy * wallT, az + dz * wallT, spec.element, cover, segment, power);
        from = wallT;
        if (stopped) {
          out.t = wallT;
          out.strength = 0;
          return out;
        }
        continue;
      }
      if (!shot) break;
      const v = resolveClash(this.side, shot, this.verdict);
      this.side.power *= v.a;
      shot.power *= v.b;
      if (v.b <= CLASH_RULES.spent) spend(shot);
      this.met++;
      this.events.onClash(v, shot.x, shot.y, shot.z, this.side, shot);
      from = next + 1e-4;
      if (v.a <= CLASH_RULES.spent) {
        out.t = next;
        out.strength = 0;
        return out;
      }
    }
    const s = this.standing;
    if (s.active && s.team !== spec.team && this.headOn(ax, az, bx, bz, s)) {
      const v = resolveClash(this.side, s, this.verdict);
      this.side.power *= v.a;
      s.power *= v.b;
      const mid = 0.5;
      const mx = ax + (s.ax - ax) * mid;
      const my = ay + (s.ay - ay) * mid;
      const mz = az + (s.az - az) * mid;
      this.met++;
      this.events.onClash(v, mx, my, mz, this.side, s);
      if (v.b <= CLASH_RULES.spent) {
        s.active = false;
        this.onBeamBroken?.(s.owner);
      }
      if (v.a <= CLASH_RULES.spent) {
        out.t = Math.min(1, Math.hypot(mx - ax, mz - az) / Math.sqrt(len2));
        out.strength = 0;
        return out;
      }
    }
    out.strength = Math.max(0, Math.min(1, this.side.power / spec.power));
    return out;
  }

  /** Two beams point at each other closely enough to meet. */
  private headOn(ax: number, az: number, bx: number, bz: number, s: StandingBeam): boolean {
    const ux = bx - ax;
    const uz = bz - az;
    const vx = s.bx - s.ax;
    const vz = s.bz - s.az;
    const dot = (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1);
    if (dot > -0.94) return false;
    return segmentDistance(ax, s.ay, az, s.ax, s.ay, s.az, s.bx, s.ay, s.bz) < s.radius + 1;
  }

  /** Keep a standing hostile beam in the field this frame (call it every frame it burns). */
  setStanding(owner: OwnerId, team: TeamId, element: ElementId, power: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): void {
    const s = this.standing;
    if (!s.active || s.owner !== owner) s.power = power;
    s.active = true;
    s.owner = owner;
    s.team = team;
    s.element = element;
    s.ax = ax;
    s.ay = ay;
    s.az = az;
    s.bx = bx;
    s.by = by;
    s.bz = bz;
    s.radius = radius;
    s.age = 0;
  }

  /** A blast meets the hostile shots inside it. The blast itself is not used up. */
  blast(spec: LaunchSpec, x: number, y: number, z: number, radius: number): number {
    let n = 0;
    this.side.element = spec.element;
    this.side.power = spec.power;
    for (const s of this.shots) {
      if (s.dead || s.team === spec.team) continue;
      if (Math.hypot(s.x - x, (s.y - y) * 0.6, s.z - z) > radius + s.radius) continue;
      const v = resolveClash(this.side, s, this.verdict);
      s.power *= v.b;
      if (v.b <= CLASH_RULES.spent) spend(s);
      this.met++;
      n++;
      this.events.onClash(v, s.x, s.y, s.z, this.side, s);
    }
    return n;
  }

  clear(): void {
    for (const s of this.shots) s.dead = true;
    this.shots.length = 0;
    this.standing.active = false;
  }
}

function spend(shot: Shot): void {
  shot.dead = true;
  shot.stopped = 'clash';
}

function segmentDistance(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const l2 = dx * dx + dy * dy + dz * dz;
  let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - px, ay + dy * t - py, az + dz * t - pz);
}
