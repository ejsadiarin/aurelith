/**
 * Animal bodies of our own (#140), for what no source has: soft shapes melted
 * together as a distance field, thin things as tubes and plates, all on a small
 * skeleton whose clips are written as functions of time. `build-creatures.ts`
 * packs them like the others; the look comes from `groom.ts` too.
 *
 * +z is ahead, +y up, +x the animal's left. About one unit long; `COATS` and
 * `GROUPS` in the game give colour and size.
 */
import { ball, clamp, melt, sculpt, step, taper, type Trim, type V3 } from './heads';
import { PART, plain, type Style, type Wear } from './groom';

export interface BoneSpec {
  name: string;
  parent: string | null;
  at: V3;
}
/** What a clip does to a bone, against its rest: turn (rad, XYZ), move, scale. */
export interface Move {
  r?: V3;
  m?: V3;
  s?: number;
}
export type Pose = Record<string, Move>;
export interface ClipSpec {
  seconds: number;
  pose(t: number): Pose;
}
export interface Raw {
  positions: number[];
  index: number[];
  joints: number[];
  weights: number[];
  keys: number[];
  bones: string[];
}
export interface Sculpted {
  bones: BoneSpec[];
  raw: Raw;
  style: Style;
  clips: Record<string, ClipSpec>;
  /** Speeds (m/s at size 1) at which feet stay put. */
  speeds: Record<string, number>;
}

const TAU = Math.PI * 2;
const { sin, cos, abs, hypot, max, min, PI } = Math;
/** Smooth bump: 0 at a and b, 1 between. */
const during = (t: number, a: number, b: number, soft = 0.12): number => step(a, a + soft, t) * step(b, b - soft, t);
const SIDES = [['l', 1], ['r', -1]] as const;

/* Making the mesh --------------------------------------------------------- */

interface Blob {
  bone: string;
  field(p: V3): number;
  /** How softly it runs into the rest. */
  k: number;
}

class Clay {
  readonly raw: Raw;
  private readonly blobs: Blob[] = [];
  /** Tubes and plates know what they are: per vertex, else null. */
  readonly wears: Array<Wear | null> = [];

  constructor(readonly bones: BoneSpec[]) {
    this.raw = { positions: [], index: [], joints: [], weights: [], keys: [], bones: bones.map((b) => b.name) };
  }

  blob(bone: string, k: number, field: (p: V3) => number): void {
    this.blobs.push({ bone, k, field });
  }

  field = (p: V3): number => this.blobs.reduce((d, b, i) => (i ? melt(d, b.field(p), b.k) : b.field(p)), 0);

  private point(p: V3, hang: Array<[string, number]>, key: number): number {
    const { raw } = this;
    const all = hang.reduce((s, [, v]) => s + v, 0) || 1;
    raw.positions.push(...p);
    for (let k = 0; k < 4; k++) {
      raw.joints.push(k < hang.length ? max(0, raw.bones.indexOf(hang[k][0])) : 0);
      raw.weights.push(k < hang.length ? hang[k][1] / all : 0);
    }
    raw.keys.push(key);
    return raw.positions.length / 3 - 1;
  }

  /** The soft shapes, meshed; each point hangs on the shapes nearest to it. */
  mesh(lo: V3, hi: V3, cell: number, blend = 0.08): void {
    const { positions, indices } = sculpt({ field: this.field }, [lo, hi], cell);
    const first = this.raw.positions.length / 3;
    for (let i = 0; i < positions.length; i += 3) {
      const p: V3 = [positions[i], positions[i + 1], positions[i + 2]];
      const near = new Map<string, number>();
      const d = this.blobs.map((b) => b.field(p));
      const least = min(...d);
      d.forEach((v, k) => {
        const w = max(0, 1 - (v - least) / blend) ** 2;
        if (w > 0) near.set(this.blobs[k].bone, max(near.get(this.blobs[k].bone) ?? 0, w));
      });
      this.point(p, [...near].sort((a, b) => b[1] - a[1]).slice(0, 4), 0);
    }
    for (const i of indices) this.raw.index.push(first + i);
  }

  /** A round limb through points with radii; `key` names it for the paint. */
  tube(points: Array<{ at: V3; r: number; bone: string | Array<[string, number]> }>, key: number, sides = 6): void {
    const rows = points.length;
    const ids: number[][] = [];
    points.forEach((q, j) => {
      const [a, b] = [points[max(0, j - 1)].at, points[min(rows - 1, j + 1)].at];
      const d = [0, 1, 2].map((k) => b[k] - a[k]);
      const l = hypot(...d) || 1;
      const [x, y, z] = d.map((v) => v / l);
      // Any two directions across it.
      const up: V3 = abs(y) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      let u: V3 = [up[1] * z - up[2] * y, up[2] * x - up[0] * z, up[0] * y - up[1] * x];
      const m = hypot(...u);
      u = u.map((v) => v / m) as V3;
      const w: V3 = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
      const hang: Array<[string, number]> = typeof q.bone === 'string' ? [[q.bone, 1]] : q.bone;
      ids.push(Array.from({ length: sides }, (_, i) => {
        const t = (i / sides) * TAU;
        return this.point([0, 1, 2].map((k) => q.at[k] + (u[k] * cos(t) + w[k] * sin(t)) * q.r) as V3, hang, key);
      }));
    });
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [ids[j][i], ids[j][(i + 1) % sides], ids[j + 1][i], ids[j + 1][(i + 1) % sides]];
      this.raw.index.push(a, b, c, b, d, c);
    }
    // Both ends closed.
    for (const [ring, flip] of [[ids[0], true], [ids[rows - 1], false]] as const) for (let i = 1; i < sides - 1; i++) this.raw.index.push(ring[0], ring[flip ? i + 1 : i], ring[flip ? i : i + 1]);
  }

  /** A thin two-faced sheet: along `s` its front and back edge, thickness and bones. */
  plate(rows: number, cols: number, at: (s: number) => { a: V3; b: V3; thick: number; up?: V3; hang: Array<[string, number]> }, key: number): void {
    for (const face of [1, -1]) {
      const first = this.raw.positions.length / 3;
      for (let j = 0; j <= rows; j++) {
        const q = at(j / rows);
        const up = q.up ?? [0, 1, 0];
        for (let i = 0; i <= cols; i++) {
          const c = i / cols;
          // Fullest a quarter back, shut at every edge.
          const h = q.thick * (i === 0 || i === cols || j === rows ? 0 : sin(PI * c ** 0.6)) * (face > 0 ? 1 : 0.35) + 0.0012;
          this.point([0, 1, 2].map((k) => q.a[k] + (q.b[k] - q.a[k]) * c + up[k] * h * face) as V3, q.hang, key);
        }
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const [a, b] = [first + j * (cols + 1) + i, first + j * (cols + 1) + i + 1];
        const [c, d] = [a + cols + 1, b + cols + 1];
        this.raw.index.push(...(face > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      }
    }
  }

  /** Every face looks outward, whichever way a mirrored plate was made. */
  flipFaces(from: number, to: number): void {
    const { index } = this.raw;
    for (let t = from; t < to; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
  }
}

/** Where a ray from inside first leaves the shape. */
function skinAt(field: (p: V3) => number, from: V3, way: V3): V3 {
  const l = hypot(...way);
  for (let t = 0; t < 1; t += 0.002) {
    const p = from.map((v, k) => v + (way[k] / l) * t) as V3;
    if (field(p) > 0) return p;
  }
  return from;
}

/* Legs -------------------------------------------------------------------- */

/** A leg of two bones that bends in the plane it walks in. `bend` 1: knee ahead. */
interface Leg {
  hip: V3;
  foot: V3;
  upper: number;
  lower: number;
  bend: 1 | -1;
}
/** Angles from straight down (back is +) of the two bones that reach (dy, dz) from the hip. */
function reach(leg: Leg, dy: number, dz: number): [number, number] {
  const d = clamp(hypot(dy, dz), abs(leg.upper - leg.lower) + 1e-3, leg.upper + leg.lower - 1e-3);
  const a = Math.atan2(-dz, -dy);
  const A = Math.acos(clamp((leg.upper ** 2 + d ** 2 - leg.lower ** 2) / (2 * leg.upper * d), -1, 1));
  const B = Math.acos(clamp((leg.lower ** 2 + d ** 2 - leg.upper ** 2) / (2 * leg.lower * d), -1, 1));
  return [a - leg.bend * A, a + leg.bend * B];
}
const kneeOf = (leg: Leg): V3 => {
  const [t] = reach(leg, leg.foot[1] - leg.hip[1], leg.foot[2] - leg.hip[2]);
  return [(leg.hip[0] + leg.foot[0]) / 2, leg.hip[1] - cos(t) * leg.upper, leg.hip[2] - sin(t) * leg.upper];
};
/** Turns for its three bones, so that the foot is at `foot` while the hip has moved by (hy, hz) and the body is pitched. */
function stepTo(pose: Pose, name: string, side: string, leg: Leg, foot: [number, number], hy = 0, hz = 0, pitch = 0, toe = 0): void {
  const rest = reach(leg, leg.foot[1] - leg.hip[1], leg.foot[2] - leg.hip[2]);
  const now = reach(leg, leg.foot[1] + foot[0] - leg.hip[1] - hy, leg.foot[2] + foot[1] - leg.hip[2] - hz);
  const [u, l] = [now[0] - rest[0], now[1] - rest[1]];
  pose[`${name}_1_${side}`] = { r: [u - pitch, 0, 0] };
  pose[`${name}_2_${side}`] = { r: [l - u, 0, 0] };
  pose[`${name}_3_${side}`] = { r: [toe - l, 0, 0] };
}
/** A foot's way in a step: down for `duty` of it, sliding back; then up and ahead. Returns [height, z, toe]. */
function stride(t: number, half: number, lift: number, duty: number): [number, number, number] {
  const p = ((t % 1) + 1) % 1;
  if (p < duty) return [0, half - (2 * half * p) / duty, 0];
  const q = (p - duty) / (1 - duty);
  return [lift * sin(PI * q), -half + 2 * half * (q * q * (3 - 2 * q)), 0.7 * sin(PI * q) * (1 - q)];
}

/* Birds ------------------------------------------------------------------- */

interface BirdSpec {
  /** Body: middle height, half width, height and length, nose-up pitch. */
  y: number;
  body: V3;
  pitch: number;
  /** The neck's line from the body, and its radii; the head sits at the end. */
  neck: Array<[number, number]>;
  neckR: [number, number];
  head: number;
  /** Beak: length, height, width, droop; flat like a duck's. */
  beak: { long: number; tall: number; wide: number; flat?: boolean };
  leg: { x: number; z: number; upper: number; lower: number; r: number; toe: number };
  tail: { long: number; wide: number; lift: number; fan?: boolean };
  /** Half span, chord at the shoulder, and fingers at the tip. */
  wing: { span: number; chord: number; fingers: number; sweep: number };
  comb?: boolean;
  crest?: boolean;
  eye: { r: number; up: number; ahead: number };
  /** Seconds of a walking step pair, half stride and foot lift; beats a second. */
  gait: { seconds: number; half: number; lift: number };
  beat: number;
  /** Trailing legs in the air. */
  trail?: boolean;
  /** Neck folds back in flight. */
  tuck?: boolean;
  wear(p: V3, at: { wing: boolean; tail: boolean; head: boolean; neck: boolean; along: number; span: number }): Wear;
}

const KEY = { body: 0, leg: 1, beak: 2, wing: 3, tail: 4, comb: 5, claw: 6, shell: 7, antler: 8, scute: 9 } as const;

function bird(s: BirdSpec): Sculpted {
  const [bw, bh, bl] = s.body;
  const mid: V3 = [0, s.y, 0];
  const cp = cos(s.pitch);
  const sp = sin(s.pitch);
  /** Along the body's own axis: ahead, up. */
  const on = (x: number, up: number, ahead: number): V3 => [x, s.y + up * cp + ahead * sp, ahead * cp - up * sp];
  const neck: V3[] = s.neck.map(([y, z]) => [0, y, z]);
  const root = on(0, bh * 0.3, bl * 0.66);
  const chain: V3[] = [root, ...neck];
  const head = chain[chain.length - 1];
  const shoulder = on(bw * 0.72, bh * 0.42, bl * 0.42);
  const leg: Leg = { hip: [s.leg.x, s.y - bh * 0.35, s.leg.z], foot: [s.leg.x, 0.02, s.leg.z + s.leg.toe * 0.1], upper: s.leg.upper, lower: s.leg.lower, bend: -1 };
  const knee = kneeOf(leg);
  const mirror = (p: V3, side: number): V3 => [p[0] * side, p[1], p[2]];
  const bones: BoneSpec[] = [
    { name: 'root', parent: null, at: [0, 0, 0] },
    { name: 'body', parent: 'root', at: mid },
    { name: 'tail', parent: 'body', at: on(0, bh * 0.1, -bl * 0.8) },
    ...chain.slice(0, -1).map((at, i): BoneSpec => ({ name: `neck_${i + 1}`, parent: i ? `neck_${i}` : 'body', at })),
    { name: 'head', parent: `neck_${chain.length - 1}`, at: head },
  ];
  for (const [n, side] of SIDES) {
    bones.push(
      { name: `leg_1_${n}`, parent: 'body', at: mirror(leg.hip, side) },
      { name: `leg_2_${n}`, parent: `leg_1_${n}`, at: mirror(knee, side) },
      { name: `leg_3_${n}`, parent: `leg_2_${n}`, at: mirror(leg.foot, side) },
      { name: `fold_${n}`, parent: 'body', at: mirror(shoulder, side) },
      { name: `wing_1_${n}`, parent: 'body', at: mirror(shoulder, side) },
      { name: `wing_2_${n}`, parent: `wing_1_${n}`, at: [(shoulder[0] + s.wing.span * 0.42) * side, shoulder[1], shoulder[2] + s.wing.sweep * 0.3] },
    );
  }
  const clay = new Clay(bones);
  clay.blob('body', 0.08, (p) => {
    // In the body's own frame: fuller at the breast.
    const [dy, dz] = [p[1] - s.y, p[2]];
    const q: V3 = [p[0], dy * cp - dz * sp, dz * cp + dy * sp];
    return melt(ball(q, [0, 0, 0], [bw, bh, bl]), ball(q, [0, -bh * 0.06, bl * 0.38], [bw * 0.92, bh * 0.94, bl * 0.56]), 0.08);
  });
  clay.blob('tail', 0.07, (p) => taper(p, on(0, 0, -bl * 0.55), on(0, bh * 0.1, -bl * 1.08), bh * 0.52, bh * 0.14));
  for (let i = 0; i < chain.length - 1; i++) {
    const [ra, rb] = [i, i + 1].map((k) => s.neckR[0] + (s.neckR[1] - s.neckR[0]) * (k / (chain.length - 1)) ** 0.6);
    clay.blob(`neck_${i + 1}`, 0.05, (p) => taper(p, chain[i], chain[i + 1], ra, rb));
  }
  clay.blob('head', min(0.05, s.head * 0.5), (p) => ball(p, [0, head[1] + s.head * 0.12, head[2] + s.head * 0.12], [s.head * 0.88, s.head * 0.95, s.head * 1.12]));
  // Folded wings lie along the back; flying ones take their place.
  for (const [n, side] of SIDES) {
    clay.blob(`fold_${n}`, 0.022, (p) => {
      const [dy, dz] = [p[1] - s.y, p[2]];
      const q: V3 = [p[0] * side, dy * cp - dz * sp, dz * cp + dy * sp];
      return ball(q, [bw * 0.78, bh * 0.24, -bl * 0.16], [bw * 0.32, bh * 0.62, bl * 0.86]);
    });
    clay.blob(`leg_1_${n}`, 0.05, (p) => taper([p[0] * side, p[1], p[2]], leg.hip, [knee[0], knee[1] * 0.75 + leg.hip[1] * 0.25, knee[2] * 0.75 + leg.hip[2] * 0.25], bh * 0.42, s.leg.r * 2.4));
  }
  const tip = s.beak.long + s.head * 1.2;
  clay.mesh([-bw * 1.7, min(s.y - bh * 1.3, knee[1] - 0.1), -bl * 1.6], [bw * 1.7, head[1] + s.head * 1.5, max(bl * 1.4, head[2] + s.head * 1.6)], max(0.013, min(0.024, s.head * 0.2)), 0.06);
  for (const [n, side] of SIDES) {
    const M = (p: V3): V3 => mirror(p, side);
    const { r, toe } = s.leg;
    clay.tube([
      { at: M(leg.hip), r: r * 1.8, bone: `leg_1_${n}` },
      { at: M([knee[0], knee[1] + 0.012, knee[2]]), r: r * 1.25, bone: [[`leg_1_${n}`, 0.5], [`leg_2_${n}`, 0.5]] },
      { at: M([knee[0], knee[1] * 0.85 + leg.foot[1] * 0.15, knee[2] * 0.85 + leg.foot[2] * 0.15]), r, bone: `leg_2_${n}` },
      { at: M(leg.foot), r: r * 1.05, bone: [[`leg_2_${n}`, 0.5], [`leg_3_${n}`, 0.5]] },
    ], KEY.leg);
    for (const [turn, long] of [[0, 1], [0.55, 0.88], [-0.55, 0.88], [PI, 0.5]] as const) {
      const far: V3 = [leg.foot[0] + sin(turn) * toe * long, 0.008, leg.foot[2] + cos(turn) * toe * long];
      clay.tube([{ at: M([leg.foot[0], 0.018, leg.foot[2]]), r: r * 0.95, bone: `leg_3_${n}` }, { at: M([(leg.foot[0] + far[0]) / 2, 0.016, (leg.foot[2] + far[2]) / 2]), r: r * 0.8, bone: `leg_3_${n}` }, { at: M(far), r: r * 0.3, bone: `leg_3_${n}` }], KEY.leg, 5);
    }
    if (s.beak.flat) clay.plate(3, 4, (t) => {
      const a = (t - 0.5) * 1.5;
      return { a: M([leg.foot[0], 0.012, leg.foot[2]]), b: M([leg.foot[0] + sin(a) * toe * 0.92, 0.01, leg.foot[2] + cos(a) * toe * 0.92]), thick: 0.006, hang: [[`leg_3_${n}`, 1]] };
    }, KEY.leg);
    // The open wing: arm, then hand with its fingers.
    const from = clay.raw.index.length;
    const { span, chord, fingers, sweep } = s.wing;
    const [x0, y0, z0] = shoulder;
    clay.plate(16, 7, (t) => {
      const x = x0 + span * t * (fingers ? 0.8 : 1);
      const lead = z0 + sweep * sin(PI * min(1, t * 1.15)) - (fingers ? 0.05 : 0.5 * chord) * t ** 3;
      const c = chord * (fingers ? 1 - 0.42 * t : max(0.03, 1 - t ** 2.2)) * (1 + 0.035 * cos(t * 88));
      const arch = 0.05 * span * sin(PI * t);
      const w = step(0.34, 0.5, t);
      return { a: M([x, y0 + arch, lead]), b: M([x, y0 + arch - 0.02, lead - c]), thick: 0.028 * (1 - 0.8 * t), hang: [[`wing_1_${n}`, 1 - w], [`wing_2_${n}`, w]] };
    }, KEY.wing);
    for (let f = 0; f < fingers; f++) {
      const u = f / max(1, fingers - 1);
      const base: V3 = [x0 + span * (0.72 - 0.06 * u), y0 + 0.006 - 0.004 * f, z0 + 0.02 - chord * 0.5 * u];
      const a = 0.12 + u * 0.62;
      const long = span * (0.34 - 0.08 * abs(u - 0.35));
      clay.plate(6, 2, (t) => {
        const c = chord * 0.105 * (0.8 + 0.5 * sin(PI * min(1, t + 0.15)));
        const p: V3 = [base[0] + cos(a) * long * t, base[1] + 0.05 * t * t, base[2] - sin(a) * long * t];
        return { a: M([p[0] + sin(a) * c, p[1], p[2] + cos(a) * c]), b: M([p[0] - sin(a) * c, p[1], p[2] - cos(a) * c]), thick: 0.005, hang: [[`wing_2_${n}`, 1]] };
      }, KEY.wing);
    }
    if (side < 0) clay.flipFaces(from, clay.raw.index.length);
  }
  // Tail feathers, side by side.
  const feathers = s.tail.fan ? 9 : 7;
  for (let f = 0; f < feathers; f++) {
    const u = f / (feathers - 1) - 0.5;
    const a = u * s.tail.wide;
    const base = on(0, bh * 0.12, -bl * 0.92);
    const wide = s.tail.long * (s.tail.fan ? 0.12 : 0.13);
    const rise = s.tail.lift + (s.tail.fan ? 0.25 * cos(u * PI) : 0);
    clay.plate(5, 2, (t) => {
      const l = s.tail.long * t * (1 - 0.25 * abs(u));
      const p: V3 = [sin(a) * l, base[1] + sin(rise) * l * (s.tail.fan ? 1 : 1) + 0.004 * f - (s.tail.fan ? 0.3 * l * t * t : 0), base[2] - cos(a) * cos(rise) * l];
      const c = wide * (0.7 + 0.5 * sin(PI * min(1, t * 0.9 + 0.1)));
      return { a: [p[0] - c * cos(a), p[1], p[2] - c * sin(a)], b: [p[0] + c * cos(a), p[1], p[2] + c * sin(a)], thick: 0.006, hang: [['tail', 1]] };
    }, KEY.tail);
  }
  // Beak.
  const bz = head[2] + s.head * (1.02 + 0.1);
  const by = head[1] + s.head * 0.04;
  if (s.beak.flat) {
    clay.plate(7, 6, (t) => {
      const w = s.beak.wide * (0.62 + 0.5 * step(0.3, 0.9, t)) * (t > 0.86 ? Math.sqrt(max(0.05, 1 - ((t - 0.86) / 0.14) ** 2)) : 1);
      const y = by + s.beak.tall * (0.55 * (1 - t) ** 2 - 0.12);
      return { a: [-w, y, bz - s.head * 0.12 + s.beak.long * t], b: [w, y, bz - s.head * 0.12 + s.beak.long * t], thick: s.beak.tall * (0.62 - 0.35 * t), hang: [['head', 1]] };
    }, KEY.beak);
    const { index } = clay.raw;
    clay.flipFaces(index.length - 7 * 6 * 12, index.length);
  } else {
    for (const [dy, r] of [[0.16, 0.5], [-0.2, 0.38]] as const) clay.tube([0, 0.35, 0.7, 1].map((t) => ({
      at: [0, by + s.beak.tall * dy * (1 - t) - s.beak.tall * 0.22 * t * t, bz - s.head * 0.18 + s.beak.long * t * (dy < 0 ? 0.94 : 1)] as V3, r: max(0.002, s.beak.tall * r * (1 - t) ** 0.8), bone: 'head',
    })), KEY.beak, 8);
  }
  if (s.comb) {
    // Comb and wattles.
    clay.plate(24, 4, (t) => {
      const z = head[2] + s.head * (0.98 - 1.75 * t);
      const y = head[1] + s.head * (0.98 - 0.42 * (t - 0.42) ** 2 * 4);
      const high = s.head * (0.28 + 0.5 * sin(PI * clamp(t * 0.95 + 0.05)) * (0.55 + 0.45 * abs(sin(t * PI * 5)) ** 0.7));
      return { a: [0, y - s.head * 0.2, z], b: [0, y + high, z - s.head * 0.12], thick: s.head * 0.1, up: [1, 0, 0], hang: [['head', 1]] };
    }, KEY.comb);
    for (const side of [1, -1]) clay.tube([{ at: [side * s.head * 0.22, head[1] - s.head * 0.3, head[2] + s.head * 0.95], r: s.head * 0.12, bone: 'head' }, { at: [side * s.head * 0.25, head[1] - s.head * 0.75, head[2] + s.head * 0.98], r: s.head * 0.2, bone: 'head' }, { at: [side * s.head * 0.25, head[1] - s.head * 1.05, head[2] + s.head * 0.96], r: s.head * 0.05, bone: 'head' }], KEY.comb);
  }
  if (s.crest) for (const side of [0.35, -0.35]) clay.plate(6, 2, (t) => {
    const p: V3 = [side * s.head * (1 + t), head[1] + s.head * (0.72 - 0.35 * t * t), head[2] - s.head * (0.2 + 3.4 * t)];
    return { a: [p[0], p[1] + 0.009 * (1 - t), p[2]], b: [p[0], p[1] - 0.009 * (1 - t), p[2]], thick: 0.004, up: [1, 0, 0], hang: [['head', 1]] };
  }, KEY.tail);

  const eyeFrom: V3 = [0, head[1] + s.head * s.eye.up, head[2] + s.head * s.eye.ahead];
  const eyeAt = skinAt(clay.field, eyeFrom, [1, 0.05, 0.28]);
  const style: Style = {
    levels: 0,
    bends: [],
    eye: { at: [eyeAt[0] - s.eye.r * 0.25, eyeAt[1], eyeAt[2]], r: s.eye.r, turn: 1.12, up: 0.08, slit: 1, pupil: 0.66, dome: 0.5, lid: 0.08 },
    wear(p, share, key) {
      const w = plain();
      if (key(KEY.leg) > 0.5) return { ...w, part: PART.horn };
      if (key(KEY.beak) > 0.5) return { ...w, part: PART.beak };
      if (key(KEY.comb) > 0.5) return { ...w, part: PART.skin };
      const wing = key(KEY.wing) > 0.5;
      const tail = key(KEY.tail) > 0.5;
      const fold = share(/^fold/);
      const out = s.wear(p, { wing: wing || fold > 0.5, tail: tail || share(/^tail/) > 0.8, head: share(/^head/) > 0.5, neck: share(/^neck/) > 0.4, along: (p[2] * cp + (p[1] - s.y) * sp) / bl, span: wing ? clamp((abs(p[0]) - shoulder[0]) / s.wing.span) : 0 });
      out.feather = wing || fold > 0.4 ? 1 : tail ? 0.8 : 0.3 * (1 - share(/^(head|leg)/));
      return out;
    },
  };

  /* Clips */
  const necks = chain.length - 1;
  const look = (pose: Pose, yaw: number, nod: number, bend = 0): void => {
    pose.head = { r: [nod - bend * necks * 0.8, yaw, 0] };
    for (let i = 1; i <= necks; i++) pose[`neck_${i}`] = { r: [bend, yaw * 0.12, 0] };
  };
  const shut = (pose: Pose): Pose => {
    for (const [n] of SIDES) pose[`wing_1_${n}`] = { s: 0.001 };
    return pose;
  };
  const wings = (pose: Pose, up: number, bend: number, pull = 0): Pose => {
    for (const [n, side] of SIDES) {
      pose[`fold_${n}`] = { s: 0.001 };
      pose[`wing_1_${n}`] = { r: [0, pull * side, up * side] };
      pose[`wing_2_${n}`] = { r: [0, pull * side * -1.2, bend * side] };
    }
    return pose;
  };
  const legsUp = (pose: Pose, k = 1): Pose => {
    for (const [n] of SIDES) {
      pose[`leg_1_${n}`] = { r: [(s.trail ? 1.35 : 0.9) * k, 0, 0] };
      pose[`leg_2_${n}`] = { r: [(s.trail ? 0.35 : -1.9) * k, 0, 0] };
      pose[`leg_3_${n}`] = { r: [(s.trail ? 1.0 : 1.5) * k, 0, 0] };
    }
    if (s.tuck) for (let i = 1; i <= necks; i++) pose[`neck_${i}`] = { r: [[0.75, -1.15, -0.5][i - 1] * k || 0, 0, 0] };
    pose.head = { r: [s.tuck ? 0.9 * k : 0, 0, 0] };
    if (s.trail) {
      // Neck and legs in one long line.
      pose.neck_1 = { r: [0.72 * k, 0, 0] };
      pose.neck_2 = { r: [0.75 * k, 0, 0] };
      pose.neck_3 = { r: [-0.5 * k, 0, 0] };
      pose.head = { r: [-0.85 * k, 0, 0] };
    }
    return pose;
  };
  /** Birds look in jerks: a new way every so often. */
  const glance = (t: number, seconds: number): number => {
    const spots = [0, 0.75, 0.6, -0.5, -0.85, -0.2, 0.35, 0];
    const u = (t / seconds) * (spots.length - 1);
    const i = min(spots.length - 2, Math.floor(u));
    return spots[i] + (spots[i + 1] - spots[i]) * step(0.72, 1, u - i);
  };
  const stand = (pose: Pose, dy = 0, dz = 0, pitch = 0): Pose => {
    pose.body = { ...(pose.body ?? {}), m: [0, dy, dz], r: [pitch, 0, 0] };
    for (const [n] of SIDES) stepTo(pose, 'leg', n, leg, [0, 0], dy, dz, pitch);
    return shut(pose);
  };
  const clips: Record<string, ClipSpec> = {
    idle: { seconds: 6, pose: (t) => {
      const pose: Pose = {};
      look(pose, glance(t, 6), 0.08 * sin(t * TAU / 3));
      pose.tail = { r: [0.06 * sin((t * TAU) / 2), 0, 0] };
      return stand(pose, 0.008 * sin((t * TAU) / 3));
    } },
    peck: { seconds: 3.2, pose: (t) => {
      const pose: Pose = {};
      const down = during(t, 0.25, 2.7, 0.35);
      const jab = 0.14 * max(0, sin(t * TAU * 1.9)) * down;
      const deep = s.trail ? 0.75 : 1;
      stand(pose, -0.03 * down * s.y, 0, (0.6 * deep) * down);
      look(pose, 0, (0.55 + jab * 2) * down, ((s.trail ? 0.62 : 0.55 / necks + 0.25) + jab) * down);
      return pose;
    } },
    walk: { seconds: s.gait.seconds, pose: (t) => {
      const u = t / s.gait.seconds;
      const pose: Pose = {};
      const dy = 0.02 * s.y * sin(u * TAU * 2 + 0.6);
      pose.body = { m: [0, dy, 0], r: [0.02 * sin(u * TAU * 2), 0, 0.05 * sin(u * TAU)] };
      SIDES.forEach(([n], i) => {
        const [y, z, toe] = stride(u + i * 0.5, s.gait.half, s.gait.lift, 0.62);
        stepTo(pose, 'leg', n, leg, [y, z], dy, 0, 0, toe);
      });
      // The head stays where it is, then darts ahead.
      const v = (u * 2) % 1;
      const dart = (v < 0.7 ? 0.5 - v / 0.7 : (v - 0.7) / 0.3 - 0.5) * s.gait.half * 0.9;
      look(pose, 0, 0);
      pose.head!.m = [0, 0, dart];
      return shut(pose);
    } },
    hop: { seconds: 0.42, pose: (t) => {
      const u = t / 0.42;
      const air = sin(PI * clamp((u - 0.25) / 0.6));
      const dy = 0.26 * s.y * air - 0.1 * s.y * during(u, 0, 0.3, 0.12);
      const pose: Pose = { body: { m: [0, dy, 0], r: [-0.12 * air, 0, 0] } };
      const [y, z] = u < 0.25 ? [0, 0.02 - u * 0.4] : [0.22 * s.y * air, -0.08 + 0.1 * step(0.3, 0.85, u)];
      for (const [n] of SIDES) stepTo(pose, 'leg', n, leg, [y, z], dy, 0, -0.12 * air);
      look(pose, 0, 0.1 * air);
      return shut(pose);
    } },
    flap: { seconds: 1 / s.beat, pose: (t) => {
      const a = t * s.beat * TAU;
      const pose: Pose = { body: { m: [0, -0.045 * sin(a), 0], r: [0.04 + s.pitch * 0.9, 0, 0] } };
      return wings(legsUp(pose), 0.12 + 0.72 * sin(a), 0.34 * sin(a - 1.1), 0.12 * cos(a));
    } },
    glide: { seconds: 3, pose: (t) => wings(legsUp({ body: { r: [s.pitch * 0.9, 0, 0.03 * sin((t * TAU) / 3)] }, tail: { r: [0.05 * sin((t * TAU) / 1.5), 0, 0] } }), 0.14 + 0.03 * sin((t * TAU) / 3), -0.08) },
    rise: { seconds: 0.9, pose: (t) => {
      const k = step(0.1, 0.8, t);
      const a = t * max(3.4, s.beat * 1.2) * TAU;
      const pose: Pose = { body: { m: [0, 0.12 * s.y * k, 0], r: [-0.3 * (1 - k) + s.pitch * 0.9 * k, 0, 0] } };
      return wings(legsUp(pose, k), 0.2 + 0.85 * sin(a + 1.2), 0.45 * sin(a), 0.1);
    } },
    land: { seconds: 1, pose: (t) => {
      const k = step(0.75, 0, t);
      const a = t * max(3, s.beat) * TAU;
      const pose: Pose = { body: { r: [-0.45 * during(t, 0, 0.95, 0.3) + s.pitch * 0.9 * k, 0, 0] } };
      return wings(legsUp(pose, k), 0.45 + 0.5 * sin(a), 0.35 * sin(a - 1) - 0.1, -0.2 * (1 - k));
    } },
  };
  // On the water: the body lies in it, the feet paddle below.
  if (s.beak.flat) {
    const sink = -(s.y - bh * 0.42);
    const swim = (seconds: number, paddle: number, dip: (t: number) => number): ClipSpec => ({ seconds, pose: (t) => {
      const d = dip(t);
      const pose: Pose = { body: { m: [0, sink + 0.012 * sin((t / seconds) * TAU) - 0.04 * d, 0], r: [s.pitch * 0.5 + 0.55 * d, 0, 0.03 * sin((t / seconds) * TAU)] }, tail: { r: [0, 0.35 * sin(t * 22) * during(t, seconds * 0.7, seconds * 0.86, 0.08), 0] } };
      look(pose, paddle > 1 ? 0 : glance(t, seconds) * (1 - d), 0.9 * d, 0.7 * d);
      SIDES.forEach(([n], i) => {
        const a = (t / seconds) * TAU * Math.round(paddle * seconds) + i * PI;
        pose[`leg_1_${n}`] = { r: [0.5 + 0.35 * sin(a), 0, 0] };
        pose[`leg_3_${n}`] = { r: [0.6 * max(0, cos(a)), 0, 0] };
      });
      return shut(pose);
    } });
    clips.float = swim(6, 0.5, () => 0);
    clips.paddle = swim(1, 2, () => 0);
    clips.dabble = swim(4, 1.5, (t) => during(t, 0.5, 3.4, 0.4));
  }
  return { bones, raw: clay.raw, style, clips, speeds: { walk: (2 * s.gait.half) / (0.62 * s.gait.seconds) } };
}

/* On four legs, small ------------------------------------------------------ */

function rabbit(): Sculpted {
  const hind: Leg = { hip: [0.1, 0.27, -0.2], foot: [0.125, 0.035, -0.26], upper: 0.2, lower: 0.19, bend: 1 };
  const fore: Leg = { hip: [0.075, 0.27, 0.2], foot: [0.07, 0.03, 0.25], upper: 0.14, lower: 0.15, bend: -1 };
  const M = (p: V3, side: number): V3 => [p[0] * side, p[1], p[2]];
  const [hk, fk] = [kneeOf(hind), kneeOf(fore)];
  const head: V3 = [0, 0.52, 0.42];
  const bones: BoneSpec[] = [
    { name: 'root', parent: null, at: [0, 0, 0] },
    { name: 'hips', parent: 'root', at: [0, 0.27, -0.2] },
    { name: 'chest', parent: 'hips', at: [0, 0.32, 0.06] },
    { name: 'neck', parent: 'chest', at: [0, 0.38, 0.25] },
    { name: 'head', parent: 'neck', at: [0, 0.46, 0.34] },
    { name: 'tail', parent: 'hips', at: [0, 0.3, -0.42] },
  ];
  for (const [n, s] of SIDES) bones.push(
    { name: `hind_1_${n}`, parent: 'hips', at: M(hind.hip, s) }, { name: `hind_2_${n}`, parent: `hind_1_${n}`, at: M(hk, s) }, { name: `hind_3_${n}`, parent: `hind_2_${n}`, at: M(hind.foot, s) },
    { name: `fore_1_${n}`, parent: 'chest', at: M(fore.hip, s) }, { name: `fore_2_${n}`, parent: `fore_1_${n}`, at: M(fk, s) }, { name: `fore_3_${n}`, parent: `fore_2_${n}`, at: M(fore.foot, s) },
    { name: `ear_1_${n}`, parent: 'head', at: M([0.05, 0.64, 0.36], s) }, { name: `ear_2_${n}`, parent: `ear_1_${n}`, at: M([0.075, 0.82, 0.31], s) },
  );
  const clay = new Clay(bones);
  clay.blob('hips', 0.1, (p) => ball(p, [0, 0.29, -0.2], [0.185, 0.2, 0.25]));
  clay.blob('chest', 0.12, (p) => ball(p, [0, 0.29, 0.1], [0.15, 0.165, 0.25]));
  clay.blob('neck', 0.08, (p) => taper(p, [0, 0.34, 0.2], [0, 0.48, 0.34], 0.125, 0.105));
  clay.blob('head', 0.06, (p) => {
    const x: V3 = [abs(p[0]), p[1], p[2]];
    let d = ball(x, [0, head[1], 0.41], [0.118, 0.12, 0.14]);
    d = melt(d, ball(x, [0.052, 0.48, 0.45], [0.07, 0.066, 0.085]), 0.05);
    return melt(d, ball(x, [0, 0.49, 0.52], [0.058, 0.055, 0.065]), 0.05);
  });
  clay.blob('tail', 0.03, (p) => ball(p, [0, 0.32, -0.47], [0.07, 0.075, 0.07]));
  for (const [n, s] of SIDES) {
    const X = (p: V3): V3 => [p[0] * s, p[1], p[2]];
    clay.blob(`hind_1_${n}`, 0.05, (p) => melt(ball(X(p), [0.125, 0.22, -0.17], [0.075, 0.14, 0.155]), taper(X(p), hind.hip, hk, 0.09, 0.05), 0.05));
    clay.blob(`hind_2_${n}`, 0.03, (p) => taper(X(p), hk, hind.foot, 0.045, 0.034));
    clay.blob(`hind_3_${n}`, 0.03, (p) => taper(X(p), [0.125, 0.035, -0.27], [0.13, 0.03, -0.04], 0.034, 0.037));
    clay.blob(`fore_1_${n}`, 0.05, (p) => taper(X(p), fore.hip, fk, 0.065, 0.042));
    clay.blob(`fore_2_${n}`, 0.03, (p) => taper(X(p), fk, fore.foot, 0.038, 0.03));
    clay.blob(`fore_3_${n}`, 0.02, (p) => taper(X(p), [0.07, 0.03, 0.245], [0.07, 0.026, 0.31], 0.031, 0.029));
    // Long ears, dished in front.
    const earAt = (p: V3): number => {
      const q = X(p);
      const t = clamp((q[1] - 0.6) / 0.38);
      const [cx, cz] = [0.048 + 0.05 * t, 0.37 - 0.09 * t];
      const w = 0.056 * sin(PI * (0.16 + 0.8 * t)) ** 0.7;
      const d = (hypot((q[0] - cx) / w, (q[2] - cz) / 0.02, max(0, q[1] - 0.97) / 0.02, max(0, 0.6 - q[1]) / 0.03) - 1) * 0.018;
      return max(d, -(hypot((q[0] - cx) / (w * 0.68), (q[2] - cz - 0.024) / 0.02, max(0, abs(q[1] - 0.79) - 0.13) / 0.03) - 1) * 0.018);
    };
    clay.blob(`ear_1_${n}`, 0.02, (p) => max(earAt(p), p[1] - 0.83));
    clay.blob(`ear_2_${n}`, 0.004, (p) => max(earAt(p), 0.8 - p[1]));
  }
  clay.mesh([-0.26, -0.03, -0.6], [0.26, 1.04, 0.64], 0.0145, 0.06);
  const eyeAt = skinAt(clay.field, [0, 0.535, 0.43], [1, 0.05, 0.32]);
  const faceAt = (y: number, x = 0): number => skinAt(clay.field, [x, y, 0.45], [0, 0, 1])[2];
  const smile: V3[] = [0, 0.012, 0.026].map((x) => [x, 0.478 - x * 0.35, faceAt(0.478 - x * 0.35, x) - 0.001]);
  const trims: Trim[] = [
    { kind: 'ball', at: [0, 0.507, faceAt(0.507)], r: [0.015, 0.01, 0.008], part: 'pink', wedge: 0.5 },
    { kind: 'line', points: smile, r: 0.0025, part: 'mouth' },
    { kind: 'line', points: smile.map(([x, y, z]): V3 => [-x, y, z]), r: 0.0025, part: 'mouth' },
    ...[1, -1].flatMap((side) => [0, 1, 2].map((k): Trim => ({ kind: 'line', part: 'whisker', r: 0.0016, points: [0, 0.5, 1].map((t): V3 => [side * (0.038 + 0.13 * t), 0.492 + (0.025 - k * 0.02) * t, faceAt(0.49, 0.038) - 0.045 * t]) }))),
  ];
  const style: Style = {
    levels: 0, bends: [], trims,
    eye: { at: [eyeAt[0] - 0.008, eyeAt[1], eyeAt[2]], r: 0.034, turn: 1.0, up: 0.06, slit: 1, pupil: 0.74, tall: 0.96, dome: 0.5, lid: 0.12 },
    wear(p, on) {
      const w = plain();
      const ear = on(/^ear/);
      const x = abs(p[0]);
      const t = clamp((p[1] - 0.6) / 0.38);
      if (ear > 0.5 && t > 0.12 && t < 0.93 && x > 0.02 && abs(x - (0.048 + 0.05 * t)) < 0.035 * sin(PI * (0.16 + 0.8 * t)) && p[2] > 0.366 - 0.09 * t) return { ...w, part: PART.skin, fur: 0 };
      const face = on(/^head/);
      const eye = hypot(x - eyeAt[0], p[1] - eyeAt[1], p[2] - eyeAt[2]);
      w.light = clamp(max(step(0.21, 0.15, p[1]) * on(/^(hips|chest)/), on(/^tail/) * step(0.35, 0.3, p[1] + (p[2] + 0.47) * 0.6), face * step(0.485, 0.465, p[1]), face * step(0.062, 0.045, eye) * 0.8, on(/(fore|hind)_3/) * 0.75, on(/^neck/) * step(0.42, 0.34, p[1] - p[2] * 0.15)));
      w.dark = ear * step(0.86, 0.94, t);
      w.mark = clamp((step(0.36, 0.46, p[1]) * on(/^(hips|chest|neck)/) * 0.6 + face * step(0.56, 0.62, p[1]) * 0.35) * (1 - w.light));
      const muzzle = face * step(0.47, 0.51, p[2]);
      w.fur = (0.62 + 0.3 * on(/^(chest|neck)/) + 0.5 * on(/^tail/)) * (1 - 0.85 * ear) * (1 - 0.6 * on(/_[23]_/)) * (1 - 0.55 * face) * (1 - 0.85 * muzzle) * step(0.034, 0.06, face > 0.5 ? eye : 1);
      return w;
    },
  };
  const all = (pose: Pose, name: 'hind' | 'fore', leg: Leg, foot: [number, number, number], hy: number, hz: number, pitch: number): void => {
    for (const [n] of SIDES) stepTo(pose, name, n, leg, [foot[0], foot[1]], hy, hz, pitch, foot[2]);
  };
  const ears = (pose: Pose, back: number, turnL = 0, turnR = 0): void => {
    pose.ear_1_l = { r: [-back, turnL, 0.06] };
    pose.ear_1_r = { r: [-back, turnR, -0.06] };
    pose.ear_2_l = pose.ear_2_r = { r: [-back * 0.4, 0, 0] };
  };
  const bound = (seconds: number, half: number, lift: number, high: number): ClipSpec => ({ seconds, pose: (t) => {
    const u = t / seconds;
    // Hind feet push off, the body stretches, the fore feet catch it, the hind ones swing past.
    const pitch = -0.2 * cos(u * TAU);
    const dy = high * (0.5 - 0.5 * cos(u * TAU)) - 0.02;
    const curl = 0.22 * cos(u * TAU + 0.5);
    const pose: Pose = { hips: { m: [0, dy, 0], r: [pitch - curl * 0.4, 0, 0] }, chest: { r: [curl, 0, 0] } };
    const h = stride(u + 0.18, half, lift, 0.32);
    const f = stride(u + 0.62, half * 0.85, lift, 0.3);
    all(pose, 'hind', hind, h, dy, 0, pitch - curl * 0.4);
    // The shoulder rides on the spine.
    const span = 0.4;
    all(pose, 'fore', fore, f, dy - sin(pitch - curl * 0.4) * span, 0, pitch + curl * 0.6);
    pose.head = { r: [-pitch * 0.8 - curl * 0.5, 0, 0] };
    ears(pose, 0.45 + 0.18 * sin(u * TAU + 1));
    return pose;
  } });
  /** Still, on its haunches; `down` lowers the head to the grass. */
  const sit = (t: number, down: number): Pose => {
    const pose: Pose = { hips: { m: [0, -0.02 + 0.004 * sin(t * 4.2), 0] } };
    all(pose, 'hind', hind, [0, 0, 0], -0.02, 0, 0);
    all(pose, 'fore', fore, [0, -0.02, 0], -0.02, 0, 0);
    pose.neck = { r: [0.75 * down, 0, 0] };
    pose.head = { r: [0.35 * down + 0.02 * sin(t * 18), 0, 0] };
    ears(pose, 0.12 + 0.25 * down);
    return pose;
  };
  const clips: Record<string, ClipSpec> = {
    idle: { seconds: 5, pose: (t) => {
      const pose = sit(t, 0);
      const look = 0.5 * during(t, 1.2, 2.6, 0.18) - 0.35 * during(t, 3.2, 4.4, 0.18);
      pose.head = { r: [0.03 * sin(t * 20), look, 0] };
      ears(pose, 0.1, 0.7 * during(t, 0.5, 1.7, 0.12), -0.8 * during(t, 2.6, 3.9, 0.12));
      return pose;
    } },
    graze: { seconds: 4, pose: (t) => {
      const pose = sit(t, during(t, 0.1, 3.7, 0.4));
      pose.head!.r![0] += 0.05 * sin(t * 24);
      return pose;
    } },
    alert: { seconds: 3, pose: (t) => {
      // Up on its haunches, paws at the chest.
      const pitch = -0.95;
      const pose: Pose = { hips: { m: [0, -0.02, -0.02], r: [pitch, 0, 0] }, chest: { r: [-0.1, 0, 0] } };
      all(pose, 'hind', hind, [0, 0, 0], -0.02, -0.02, pitch);
      for (const [n] of SIDES) {
        pose[`fore_1_${n}`] = { r: [-0.1 + 0.03 * sin(t * 4), 0, 0] };
        pose[`fore_2_${n}`] = { r: [-0.9, 0, 0] };
        pose[`fore_3_${n}`] = { r: [1.2, 0, 0] };
      }
      pose.neck = { r: [0.4, 0, 0] };
      pose.head = { r: [0.5 + 0.02 * sin(t * 20), 0.45 * during(t, 0.6, 1.5, 0.15) - 0.4 * during(t, 1.8, 2.7, 0.15), 0] };
      ears(pose, -0.12, 0.3 * during(t, 1, 2, 0.12), -0.3 * during(t, 0.4, 1.4, 0.12));
      return pose;
    } },
    wash: { seconds: 2, pose: (t) => {
      const pose = clips.alert.pose(0);
      const rub = sin((t * TAU) / 0.5);
      for (const [n, s] of SIDES) {
        pose[`fore_1_${n}`] = { r: [-0.75 + 0.18 * rub, 0, 0.25 * s] };
        pose[`fore_2_${n}`] = { r: [-1.2 - 0.25 * rub, 0, 0] };
      }
      pose.head = { r: [0.85 + 0.12 * rub, 0, 0.1 * sin(t * TAU / 2)] };
      return pose;
    } },
    sleep: { seconds: 4, pose: (t) => {
      const dy = -0.13 + 0.006 * sin((t * TAU) / 4);
      const pose: Pose = { hips: { m: [0, dy, 0] } };
      all(pose, 'hind', hind, [0, 0.05, 0], dy, 0, 0);
      all(pose, 'fore', fore, [0, 0.06, 0], dy, 0, 0);
      pose.neck = { r: [0.35, 0, 0] };
      pose.head = { r: [0.1, 0, 0] };
      ears(pose, 1.15);
      return pose;
    } },
    walk: bound(0.62, 0.13, 0.07, 0.075),
    run: bound(0.36, 0.27, 0.12, 0.17),
  };
  return { bones, raw: clay.raw, style, clips, speeds: { walk: 0.26 / (0.32 * 0.62), run: 0.54 / (0.32 * 0.36) } };
}

/* The beach ---------------------------------------------------------------- */

function crab(): Sculpted {
  const M = (p: V3, side: number): V3 => [p[0] * side, p[1], p[2]];
  const bones: BoneSpec[] = [{ name: 'root', parent: null, at: [0, 0, 0] }, { name: 'head', parent: 'root', at: [0, 0.26, 0] }];
  const legs = [0.2, 0.0, -0.2, -0.36];
  const joints = legs.map((z, i): [V3, V3, V3] => [[0.36, 0.24, z * 0.8], [0.68, 0.36, z * 1.35], [0.92 - 0.05 * abs(i - 1), 0, z * 1.8]]);
  for (const [n, s] of SIDES) {
    joints.forEach(([a, b], i) => bones.push({ name: `leg_${i}_1_${n}`, parent: 'head', at: M(a, s) }, { name: `leg_${i}_2_${n}`, parent: `leg_${i}_1_${n}`, at: M(b, s) }));
    bones.push({ name: `arm_1_${n}`, parent: 'head', at: M([0.32, 0.24, 0.24], s) }, { name: `arm_2_${n}`, parent: `arm_1_${n}`, at: M([0.6, 0.27, 0.42], s) }, { name: `pinch_${n}`, parent: `arm_2_${n}`, at: M([0.55, 0.3, 0.6], s) }, { name: `stalk_${n}`, parent: 'head', at: M([0.13, 0.36, 0.3], s) });
  }
  const clay = new Clay(bones);
  clay.blob('head', 0.08, (p) => {
    let d = ball(p, [0, 0.28, 0], [0.46, 0.16, 0.33]);
    d = melt(d, ball(p, [0, 0.33, 0.02], [0.36, 0.14, 0.26]), 0.06);
    return d + 0.005 * sin(p[0] * 30) * sin(p[2] * 34) * step(0.3, 0.36, p[1]);
  });
  for (const [n, s] of SIDES) {
    const X = (p: V3): V3 => [p[0] * s, p[1], p[2]];
    // One claw is the bigger one.
    const k = s > 0 ? 1.25 : 0.95;
    clay.blob(`arm_1_${n}`, 0.03, (p) => taper(X(p), [0.32, 0.24, 0.24], [0.6, 0.27, 0.42], 0.06, 0.07));
    clay.blob(`arm_2_${n}`, 0.03, (p) => melt(ball(X(p), [0.58, 0.29, 0.54], [0.1 * k, 0.095 * k, 0.15 * k]), taper(X(p), [0.62, 0.27, 0.62], [0.5, 0.26, 0.62 + 0.2 * k], 0.055 * k, 0.012), 0.03));
    clay.blob(`pinch_${n}`, 0.006, (p) => taper(X(p), [0.52, 0.34, 0.6], [0.45, 0.35, 0.6 + 0.2 * k], 0.04 * k, 0.01));
    clay.blob(`stalk_${n}`, 0.02, (p) => melt(taper(X(p), [0.13, 0.34, 0.28], [0.15, 0.5, 0.33], 0.026, 0.02), ball(X(p), [0.15, 0.53, 0.335], [0.05, 0.055, 0.05]), 0.02));
  }
  clay.mesh([-0.86, 0.06, -0.42], [0.86, 0.64, 1.0], 0.026, 0.05);
  for (const [n, s] of SIDES) joints.forEach(([a, b, c], i) => clay.tube([
    { at: M(a, s), r: 0.05, bone: `leg_${i}_1_${n}` }, { at: M(a.map((v, k) => v * 0.4 + b[k] * 0.6) as V3, s), r: 0.05, bone: `leg_${i}_1_${n}` }, { at: M(b, s), r: 0.036, bone: [[`leg_${i}_1_${n}`, 0.5], [`leg_${i}_2_${n}`, 0.5]] },
    { at: M(b.map((v, k) => v * 0.6 + c[k] * 0.4) as V3, s), r: 0.036, bone: `leg_${i}_2_${n}` }, { at: M(c, s), r: 0.006, bone: `leg_${i}_2_${n}` },
  ], KEY.claw));
  const style: Style = {
    levels: 0, bends: [],
    eye: { at: [0.155, 0.53, 0.35], r: 0.042, turn: 0.45, up: 0.05, slit: 1, pupil: 0.72, tall: 1.05, dome: 0.75, lid: 0 },
    wear(p, on, key) {
      const w = plain();
      const arm = on(/^(arm_2|pinch)/);
      w.dark = clamp(max(arm * step(0.68, 0.78, p[2]), key(KEY.claw) * step(0.12, 0.02, p[1])));
      w.light = clamp(max(step(0.22, 0.15, p[1]) * on(/^head/), on(/^stalk/) * step(0.5, 0.42, p[1])));
      const spots = step(0.62, 0.9, sin(p[0] * 19) * cos(p[2] * 23 + 1) + 0.25);
      w.mark = clamp(max(on(/^head/) * step(0.3, 0.42, p[1]) * 0.6 + spots * 0.4 * on(/^head/), key(KEY.claw) * 0.35)) * (1 - w.light);
      return w;
    },
  };
  const scuttle = (seconds: number, half: number, lift: number): ClipSpec => ({ seconds, pose: (t) => {
    const u = t / seconds;
    const pose: Pose = { head: { m: [0, 0.015 * sin(u * TAU * 2), 0], r: [0, 0, 0.03 * sin(u * TAU)] } };
    SIDES.forEach(([n, s], j) => joints.forEach((_, i) => {
      const [y, x] = stride(u + (((i + j) % 2) * 0.5) + i * 0.06, half, lift, 0.55);
      // It goes toward its left: +x.
      pose[`leg_${i}_1_${n}`] = { r: [0, 0, (y * 1.8 + x * 0.55 * -s * -0.4) * s] };
      pose[`leg_${i}_2_${n}`] = { r: [0, 0, (x * 1.6) + y * 0.6 * s] };
    }));
    pose.arm_1_l = { r: [-0.1, 0, 0.05] };
    return pose;
  } });
  const snap = (t: number, at: number): number => 0.5 * max(0, sin((t - at) * 14)) * during(t, at, at + 0.9, 0.05);
  const clips: Record<string, ClipSpec> = {
    idle: { seconds: 5, pose: (t) => ({
      head: { m: [0, 0.006 * sin((t * TAU) / 2.5), 0] },
      stalk_l: { r: [0.12 * sin(t * TAU / 2.5), 0, 0.15 * during(t, 1, 2, 0.1)] }, stalk_r: { r: [0.12 * sin(t * TAU / 2.5 + 1) - 0.1, 0, -0.2 * during(t, 2.6, 3.8, 0.1)] },
      pinch_l: { r: [-snap(t, 1.2), 0, 0] }, pinch_r: { r: [-snap(t, 3), 0, 0] }, arm_1_r: { r: [-0.1 * during(t, 2.9, 4.1, 0.2), 0, 0] },
    }) },
    // Claws high: keep off.
    alert: { seconds: 1.6, pose: (t) => ({
      head: { m: [0, 0.03, 0], r: [-0.16, 0, 0.05 * sin((t * TAU) / 0.8)] },
      arm_1_l: { r: [-0.55, 0, 0.7 + 0.1 * sin((t * TAU) / 0.8)] }, arm_1_r: { r: [-0.55, 0, -0.7 + 0.1 * sin((t * TAU) / 0.8)] }, arm_2_l: { r: [-0.7, 0.3, 0] }, arm_2_r: { r: [-0.7, -0.3, 0] },
      pinch_l: { r: [-0.35 * max(0, sin((t * TAU) / 0.4)), 0, 0] }, pinch_r: { r: [-0.35 * max(0, sin((t * TAU) / 0.4 + 1)), 0, 0] },
    }) },
    eat: { seconds: 2, pose: (t) => ({
      head: { m: [0, -0.02, 0], r: [0.1, 0, 0] },
      arm_1_l: { r: [0.25 - 0.35 * max(0, sin((t * TAU) / 1)), -0.5, 0] }, arm_1_r: { r: [0.25 - 0.35 * max(0, -sin((t * TAU) / 1)), 0.5, 0] },
      pinch_l: { r: [-0.25 * max(0, sin((t * TAU) / 0.5)), 0, 0] }, pinch_r: { r: [-0.25 * max(0, sin((t * TAU) / 0.5 + 2)), 0, 0] },
    }) },
    walk: scuttle(0.5, 0.12, 0.07),
    run: scuttle(0.26, 0.2, 0.1),
  };
  return { bones, raw: clay.raw, style, clips, speeds: { walk: 0.24 / (0.55 * 0.5), run: 0.4 / (0.55 * 0.26) } };
}

function turtle(): Sculpted {
  const M = (p: V3, side: number): V3 => [p[0] * side, p[1], p[2]];
  const bones: BoneSpec[] = [
    { name: 'root', parent: null, at: [0, 0, 0] }, { name: 'shell', parent: 'root', at: [0, 0.16, 0] },
    { name: 'neck', parent: 'shell', at: [0, 0.17, 0.46] }, { name: 'head', parent: 'neck', at: [0, 0.2, 0.62] },
  ];
  for (const [n, s] of SIDES) bones.push({ name: `fore_1_${n}`, parent: 'shell', at: M([0.32, 0.13, 0.32], s) }, { name: `fore_2_${n}`, parent: `fore_1_${n}`, at: M([0.6, 0.1, 0.22], s) }, { name: `hind_1_${n}`, parent: 'shell', at: M([0.26, 0.12, -0.42], s) });
  const clay = new Clay(bones);
  const plates: Array<[number, number, number]> = [];
  for (let i = 0; i < 5; i++) plates.push([0, 0.36 - i * 0.2, 0.15]);
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) plates.push([s * 0.26, 0.27 - i * 0.2, 0.15]);
  /** Distance to the seams between the shell's plates. */
  const seam = (p: V3): number => {
    const d = plates.map(([x, z]) => hypot((p[0] - x) * 0.92, p[2] - z)).sort((a, b) => a - b);
    return d[1] - d[0];
  };
  clay.blob('shell', 0.05, (p) => {
    const w = 0.46 * (1 - 0.22 * step(0, -0.6, p[2]));
    const dome = ball(p, [0, 0.13, 0], [w, 0.27, 0.58]);
    return max(dome, 0.1 - p[1]) + 0.012 * step(0.05, 0, seam(p)) * step(0.2, 0.28, p[1]);
  });
  clay.blob('shell', 0.03, (p) => ball(p, [0, 0.115, 0.01], [0.47, 0.05, 0.585]));
  clay.blob('neck', 0.05, (p) => taper(p, [0, 0.15, 0.4], [0, 0.2, 0.62], 0.1, 0.085));
  clay.blob('head', 0.04, (p) => melt(ball(p, [0, 0.21, 0.68], [0.1, 0.092, 0.13]), ball(p, [0, 0.185, 0.77], [0.06, 0.055, 0.07]), 0.04));
  for (const [n, s] of SIDES) {
    const X = (p: V3): V3 => [p[0] * s, p[1], p[2]];
    clay.blob(`fore_1_${n}`, 0.04, (p) => taper(X(p), [0.3, 0.13, 0.32], [0.58, 0.1, 0.26], 0.085, 0.06));
    clay.blob(`fore_2_${n}`, 0.04, (p) => {
      const q = X(p);
      const t = clamp((q[0] - 0.55) / 0.42);
      return (hypot(max(0, q[0] - 0.95, 0.55 - q[0]) / 0.03, (q[1] - 0.09 + 0.03 * t) / 0.03, (q[2] - (0.24 - 0.42 * t * t)) / (0.1 - 0.05 * t)) - 1) * 0.03;
    });
    clay.blob(`hind_1_${n}`, 0.04, (p) => melt(taper(X(p), [0.24, 0.11, -0.4], [0.4, 0.07, -0.6], 0.07, 0.04), ball(X(p), [0.42, 0.06, -0.62], [0.09, 0.028, 0.08]), 0.04));
  }
  clay.blob('shell', 0.03, (p) => taper(p, [0, 0.1, -0.55], [0, 0.07, -0.68], 0.035, 0.01));
  clay.mesh([-1.06, 0.0, -0.76], [1.06, 0.46, 0.9], 0.0225, 0.06);
  const eyeAt = skinAt(clay.field, [0, 0.225, 0.71], [1, 0.12, 0.35]);
  const faceAt = (x: number, y: number): number => skinAt(clay.field, [x, y, 0.7], [0, 0, 1])[2];
  const smile = [0, 0.02, 0.045].map((x): V3 => [x, 0.172 + x * 0.25, faceAt(x, 0.172 + x * 0.25) - 0.002]);
  const style: Style = {
    levels: 0, bends: [],
    trims: [{ kind: 'line', points: smile, r: 0.0035, part: 'mouth' }, { kind: 'line', points: smile.map(([x, y, z]): V3 => [-x, y, z]), r: 0.0035, part: 'mouth' }],
    eye: { at: [eyeAt[0] - 0.008, eyeAt[1], eyeAt[2]], r: 0.032, turn: 0.95, up: 0.12, slit: 1, pupil: 0.7, dome: 0.5, lid: 0.3 },
    wear(p, on) {
      const w = plain();
      const shell = on(/^shell/) * step(0.12, 0.15, p[1]);
      const line = step(0.05, 0.018, seam(p)) * step(0.18, 0.22, p[1]);
      if (shell > 0.5) {
        // Each plate glows from its middle in rays.
        const near = plates.reduce((a, b) => (hypot(p[0] - a[0], p[2] - a[1]) < hypot(p[0] - b[0], p[2] - b[1]) ? a : b));
        const [dx, dz] = [p[0] - near[0], p[2] - near[1]];
        w.dark = max(line * 0.9, 0.35 * step(0.2, 0.15, p[1]));
        w.mark = clamp((0.45 + 0.55 * step(0.1, 0.7, sin(Math.atan2(dx, dz) * 9))) * step(0.13, 0.03, hypot(dx, dz))) * (1 - w.dark);
        return w;
      }
      // Skin: scales of green in pale lines.
      const net = step(0.55, 0.92, max(abs(sin(p[0] * 42 + sin(p[2] * 30))), abs(sin(p[2] * 40 + p[0] * 14))));
      w.light = clamp(max(net * 0.85 * (on(/^(fore|hind|head)/) > 0.4 ? 1 : 0.4), step(0.125, 0.1, p[1])));
      w.dark = 0.25 * (1 - w.light);
      return w;
    },
  };
  const clips: Record<string, ClipSpec> = {
    idle: { seconds: 6, pose: (t) => ({ neck: { r: [-0.15 * during(t, 1, 3, 0.5), 0.3 * during(t, 2.4, 5, 0.6), 0] }, head: { r: [-0.1 * during(t, 1, 3, 0.5), 0.2 * during(t, 2.4, 5, 0.6), 0] }, shell: { m: [0, 0.004 * sin((t * TAU) / 3), 0] } }) },
    sleep: { seconds: 5, pose: (t) => ({ neck: { m: [0, -0.02, -0.1], r: [0.12, 0, 0] }, head: { r: [0.15, 0, 0], m: [0, 0, -0.04] }, shell: { m: [0, -0.02 + 0.005 * sin((t * TAU) / 5), 0] } }) },
    walk: { seconds: 2.4, pose: (t) => {
      const u = t / 2.4;
      const pull = -sin(u * TAU);
      const lift = max(0, cos(u * TAU));
      const pose: Pose = { shell: { m: [0, 0.035 * max(0, -cos(u * TAU)), 0.035 * sin(u * TAU)], r: [-0.05 * max(0, -cos(u * TAU)), 0, 0] }, neck: { r: [-0.12 - 0.08 * pull, 0, 0] } };
      for (const [n, s] of SIDES) {
        pose[`fore_1_${n}`] = { r: [0, -0.42 * pull * s, 0.3 * lift * s] };
        pose[`fore_2_${n}`] = { r: [0, -0.25 * pull * s, 0.2 * lift * s] };
        pose[`hind_1_${n}`] = { r: [0, 0.3 * pull * s, 0.12 * lift * s] };
      }
      return pose;
    } },
  };
  return { bones, raw: clay.raw, style, clips, speeds: { walk: 0.2 } };
}

/* Who there is ------------------------------------------------------------- */

const wear = (w: Partial<Wear>): Wear => ({ ...plain(), ...w });

export const SCULPTED: Record<string, () => Sculpted> = {
  rabbit,
  crab,
  turtle,
  songbird: () => bird({
    y: 0.36, body: [0.2, 0.2, 0.31], pitch: 0.42, neck: [[0.66, 0.24]], neckR: [0.17, 0.14], head: 0.165, beak: { long: 0.1, tall: 0.05, wide: 0.03 },
    leg: { x: 0.08, z: 0.02, upper: 0.13, lower: 0.17, r: 0.011, toe: 0.09 }, tail: { long: 0.34, wide: 0.42, lift: -0.02 }, wing: { span: 0.62, chord: 0.3, fingers: 0, sweep: 0.06 },
    eye: { r: 0.036, up: 0.2, ahead: 0.42 }, gait: { seconds: 0.4, half: 0.05, lift: 0.03 }, beat: 7,
    wear(p, q) {
      const breast = q.wing || q.tail ? 0 : step(0.52, 0.42, p[1] - p[2] * 0.5) * step(-0.02, 0.08, p[2]);
      const belly = q.wing || q.tail ? 0 : step(0.3, 0.22, p[1]);
      return wear({ mark: breast * (1 - belly) * (q.head && p[1] > 0.66 ? 0 : 1), light: belly, dark: max(q.wing ? step(0.62, 0.85, q.span) + step(-0.7, -0.95, q.along) * 0.8 : 0, q.tail ? step(-0.45, -0.62, p[2]) * 0.8 : 0) });
    },
  }),
  crow: () => bird({
    y: 0.5, body: [0.185, 0.19, 0.38], pitch: 0.3, neck: [[0.78, 0.34]], neckR: [0.165, 0.12], head: 0.135, beak: { long: 0.2, tall: 0.095, wide: 0.04 },
    leg: { x: 0.085, z: 0.0, upper: 0.18, lower: 0.25, r: 0.017, toe: 0.13 }, tail: { long: 0.42, wide: 0.5, lift: -0.08 }, wing: { span: 1.02, chord: 0.4, fingers: 5, sweep: 0.1 },
    eye: { r: 0.027, up: 0.22, ahead: 0.45 }, gait: { seconds: 0.62, half: 0.11, lift: 0.06 }, beat: 3.1,
    wear: (p, q) => wear({ mark: clamp((q.wing || q.tail ? 0.6 : 0.2) + 0.4 * sin(p[2] * 9 + p[0] * 5)), dark: q.head ? 0.4 : 0 }),
  }),
  heron: () => bird({
    y: 1.12, body: [0.17, 0.18, 0.38], pitch: 0.16, neck: [[1.38, 0.5], [1.66, 0.4], [1.94, 0.5]], neckR: [0.12, 0.05], head: 0.092, beak: { long: 0.36, tall: 0.062, wide: 0.03 },
    leg: { x: 0.075, z: 0.0, upper: 0.5, lower: 0.56, r: 0.019, toe: 0.2 }, tail: { long: 0.28, wide: 0.42, lift: -0.25 }, wing: { span: 1.45, chord: 0.52, fingers: 5, sweep: 0.12 },
    crest: true, eye: { r: 0.023, up: 0.2, ahead: 0.42 }, gait: { seconds: 1.9, half: 0.24, lift: 0.2 }, beat: 1.25, trail: true,
    wear(p, q) {
      const crown = q.head && p[1] > 1.985 && p[2] < 0.59 && !q.tail;
      const front = q.neck && p[2] > 0.4 + 0.1 * abs(p[1] - 1.66) && p[1] < 1.88 ? 0.75 : 0;
      return wear({ mark: crown ? 1 : 0, dark: clamp((q.wing ? step(0.55, 0.72, q.span) + step(-0.62, -0.85, q.along) : 0) + (q.head && p[2] < 0.42 ? 1 : 0) + front * step(0.02, 0.05, abs(p[0]))), light: q.wing ? 0 : clamp(step(1.05, 0.98, p[1]) + (q.neck ? 0.5 : 0)) });
    },
  }),
  duck: () => bird({
    y: 0.36, body: [0.235, 0.2, 0.43], pitch: 0.08, neck: [[0.6, 0.4], [0.72, 0.44]], neckR: [0.13, 0.095], head: 0.125, beak: { long: 0.2, tall: 0.07, wide: 0.055, flat: true },
    leg: { x: 0.11, z: -0.06, upper: 0.12, lower: 0.15, r: 0.018, toe: 0.13 }, tail: { long: 0.2, wide: 0.5, lift: 0.25 }, wing: { span: 0.78, chord: 0.34, fingers: 0, sweep: 0.08 },
    eye: { r: 0.027, up: 0.24, ahead: 0.35 }, gait: { seconds: 0.6, half: 0.08, lift: 0.05 }, beat: 5,
    wear(p, q) {
      const hood = (q.head || q.neck) && p[1] > 0.61 ? 1 : 0;
      const ring = !hood && q.neck && p[1] > 0.575 ? 1 : 0;
      const chest = !hood && !ring && !q.wing && p[2] > 0.16 ? step(0.16, 0.24, p[2]) : 0;
      return wear({ dark: max(hood, q.tail && p[1] > 0.4 ? 0.7 : 0), light: max(ring, q.tail ? 0.5 : 0, q.wing && q.along < -0.55 && q.along > -0.66 ? 1 : 0), mark: max(chest, q.wing ? 0.45 : 0) });
    },
  }),
  chicken: () => bird({
    y: 0.44, body: [0.23, 0.235, 0.33], pitch: 0.2, neck: [[0.72, 0.31], [0.84, 0.33]], neckR: [0.17, 0.085], head: 0.105, beak: { long: 0.09, tall: 0.06, wide: 0.03 },
    leg: { x: 0.1, z: 0.02, upper: 0.17, lower: 0.2, r: 0.018, toe: 0.13 }, tail: { long: 0.36, wide: 0.8, lift: 0.85, fan: true }, wing: { span: 0.5, chord: 0.3, fingers: 0, sweep: 0.05 },
    comb: true, eye: { r: 0.022, up: 0.2, ahead: 0.45 }, gait: { seconds: 0.72, half: 0.11, lift: 0.08 }, beat: 6,
    wear: (p, q) => wear({ light: clamp((q.neck || q.head ? 0.7 : 0) + step(0.4, 0.28, p[1]) * 0.6), mark: q.wing ? 0.7 : 0.3 * step(0.5, 0.6, p[1]) * (q.neck || q.head ? 0 : 1), dark: q.tail && p[2] < -0.36 ? step(-0.36, -0.5, p[2]) : q.wing ? step(-0.7, -0.9, q.along) * 0.6 : 0 }),
  }),
};
