/**
 * Weapon choreography (#89): a swing is a handful of keys saying where the
 * weapon itself is (grip, direction), how the torso turns with it and where the
 * feet stand; this samples the smooth path through them. Hands go along rounded
 * arcs (cubic Hermite, spherical for directions), the clock along a monotone
 * curve, so close keys hold and far ones whip, without overshoot or kinks.
 *
 * Pure: hero space (+X the hero's left, +Z ahead), offsets from the chest for a
 * 0.52 m arm. `out` is reused, nothing is allocated per sample.
 */
import * as THREE from 'three';
import { keyedTime } from '../../combat/AnimEvents';
import type { BodyKey, SwingKey, SwingSpec, V3 } from '../../combat/swings';

/** Torso and footing channels, in `BodyChannel` order. */
export const BODY = { yaw: 0, lean: 1, side: 2, drop: 3, x: 4, z: 5, leftX: 6, leftZ: 7, rightX: 8, rightZ: 9, hip: 10, leftTurn: 11, leftHeel: 12, rightTurn: 13, rightHeel: 14, leftLift: 15, rightLift: 16 } as const;
export const BODY_CHANNELS = 17;
/** The hips' part of the torso's turn where a swing doesn't say (#99). */
export const HIP_SHARE = 0.45;

export interface SwingPose {
  /** Right grip and its frame: +Y along the weapon, +Z out of the palm. */
  right: THREE.Vector3;
  rightQ: THREE.Quaternion;
  left: THREE.Vector3;
  leftQ: THREE.Quaternion;
  /** Left hand on the haft: metres from the right hand, and its turn about the haft. */
  along: number;
  twist: number;
  /** 0..1 how much the pose follows the target's height. */
  aim: number;
  body: Float32Array;
}

export const swingPose = (): SwingPose => ({
  right: new THREE.Vector3(),
  rightQ: new THREE.Quaternion(),
  left: new THREE.Vector3(),
  leftQ: new THREE.Quaternion(),
  along: 0,
  twist: 0,
  aim: 0,
  body: new Float32Array(BODY_CHANNELS),
});

const RAD = Math.PI / 180;
/** The arm the keys are authored for: shoulder offsets from the chest, bone lengths, wrist to grip. */
const SHOULDER = { x: 0.13, y: 0.11, z: -0.02 };
const UPPER = 0.27;
const FORE = 0.25;
const PALM = 0.07;

const vec = (v: V3): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2]);

/** The hand frame for a weapon direction and the way the fingers point. */
export function gripFrame(side: 'l' | 'r', shaft: THREE.Vector3, fingers: THREE.Vector3): THREE.Quaternion {
  const y = shaft.clone().normalize();
  const x = fingers.clone().addScaledVector(y, -fingers.dot(y)).normalize();
  if (side === 'r') x.negate();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
}

/** Elbow direction for a hand at `reach` from its shoulder: down and out, forward for a raised hand. */
export function elbowPole(side: 'l' | 'r', reach: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const s = side === 'l' ? 1 : -1;
  const up = THREE.MathUtils.smoothstep(reach.y / Math.max(1e-4, reach.length()), 0.1, 0.9);
  return out.set(s * (0.75 + 0.1 * up), -0.95 + 0.85 * up, -0.4 + 1.2 * up).normalize();
}

/** Where the fingers of a relaxed wrist point: on from the forearm, square to the haft. */
function relaxedFingers(side: 'l' | 'r', grip: THREE.Vector3, shaft: THREE.Vector3, yaw: number, lean: number): THREE.Vector3 {
  const s = side === 'l' ? 1 : -1;
  const shoulder = new THREE.Vector3(s * SHOULDER.x, SHOULDER.y, SHOULDER.z).applyEuler(new THREE.Euler(lean, yaw, 0, 'YXZ'));
  const reach = grip.clone().sub(shoulder);
  const d = Math.min(reach.length(), UPPER + FORE + PALM - 1e-3);
  const dir = reach.clone().normalize();
  const fore = FORE + PALM;
  const along = (UPPER * UPPER - fore * fore + d * d) / (2 * d);
  const pole = elbowPole(side, reach, new THREE.Vector3());
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = shoulder.addScaledVector(dir, along).addScaledVector(pole, Math.sqrt(Math.max(0, UPPER * UPPER - along * along)));
  const fingers = grip.clone().sub(elbow).normalize();
  const y = shaft.clone().normalize();
  fingers.addScaledVector(y, -fingers.dot(y));
  // A haft in line with the forearm (a thrust) is wrapped from outside and below.
  const hint = side === 'l' ? new THREE.Vector3(-0.8, -0.2, 0.1) : new THREE.Vector3(0.1, -1, 0.1);
  hint.addScaledVector(y, -hint.dot(y));
  return fingers.addScaledVector(hint, 0.35).normalize();
}

/** #213: the frame of a hand at `at` that holds something along `shaft` with an easy wrist, the body upright. */
export function easyGrip(side: 'l' | 'r', at: THREE.Vector3, shaft: THREE.Vector3): THREE.Quaternion {
  return gripFrame(side, shaft, relaxedFingers(side, at, shaft, 0, 0));
}

/** Rotation vector of `a → b`, the short way. */
function logBetween(a: THREE.Quaternion, b: THREE.Quaternion): THREE.Vector3 {
  const q = b.clone().multiply(a.clone().invert());
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const s = Math.hypot(q.x, q.y, q.z);
  const k = s > 1e-7 ? (2 * Math.atan2(s, q.w)) / s : 2;
  return new THREE.Vector3(q.x * k, q.y * k, q.z * k);
}

const expOf = (v: THREE.Vector3): THREE.Quaternion => {
  const angle = v.length();
  return angle < 1e-7 ? new THREE.Quaternion() : new THREE.Quaternion().setFromAxisAngle(v.clone().divideScalar(angle), angle);
};

/** Catmull–Rom tangent, held short beside a short segment so a hold stays a hold. */
function tangent(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
  const m = a.clone().add(b).multiplyScalar(0.5);
  const most = 1.6 * Math.min(a.length(), b.length());
  return m.length() > most ? m.setLength(most) : m;
}

/** A spherical path: each key's rotation and its Bézier handles. */
class Turn {
  private readonly q: THREE.Quaternion[];
  private readonly out: THREE.Quaternion[] = [];
  private readonly in: THREE.Quaternion[] = [];

  constructor(keys: THREE.Quaternion[]) {
    this.q = keys;
    for (let i = 1; i < keys.length; i++) if (keys[i].dot(keys[i - 1]) < 0) keys[i].set(-keys[i].x, -keys[i].y, -keys[i].z, -keys[i].w);
    keys.forEach((q, i) => {
      const none = new THREE.Vector3();
      const m = i > 0 && i < keys.length - 1 ? tangent(logBetween(keys[i - 1], q), logBetween(q, keys[i + 1])) : none;
      this.out.push(expOf(m.clone().divideScalar(3)).multiply(q));
      this.in.push(expOf(m.clone().divideScalar(-3)).multiply(q));
    });
  }

  at(i: number, u: number, out: THREE.Quaternion): void {
    _a.slerpQuaternions(this.q[i], this.out[i], u);
    _b.slerpQuaternions(this.out[i], this.in[i + 1], u);
    _c.slerpQuaternions(this.in[i + 1], this.q[i + 1], u);
    _a.slerp(_b, u);
    _b.slerp(_c, u);
    out.slerpQuaternions(_a, _b, u);
  }
}

const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _c = new THREE.Quaternion();

/** A path of points: Hermite with the tangents above. */
class Track {
  private readonly m: THREE.Vector3[];
  constructor(private readonly p: THREE.Vector3[]) {
    this.m = p.map((v, i) => (i > 0 && i < p.length - 1 ? tangent(v.clone().sub(p[i - 1]), p[i + 1].clone().sub(v)) : new THREE.Vector3()));
  }
  at(i: number, u: number, out: THREE.Vector3): void {
    const u2 = u * u;
    const u3 = u2 * u;
    out
      .copy(this.p[i])
      .multiplyScalar(2 * u3 - 3 * u2 + 1)
      .addScaledVector(this.m[i], u3 - 2 * u2 + u)
      .addScaledVector(this.p[i + 1], -2 * u3 + 3 * u2)
      .addScaledVector(this.m[i + 1], u3 - u2);
  }
}

/** Fingers a hand frame was asked for: given, or whatever leaves the wrist relaxed. */
function frameOf(side: 'l' | 'r', key: Required<Pick<SwingKey, 'yaw' | 'lean'>>, at: V3, shaft: V3, fingers: V3 | undefined): THREE.Quaternion {
  const y = vec(shaft);
  return gripFrame(side, y, fingers ? vec(fingers) : relaxedFingers(side, vec(at), y, key.yaw * RAD, key.lean * RAD));
}

export class SwingPath {
  readonly length: number;
  private readonly clock: Array<[number, number]>;
  private readonly right: Track;
  private readonly rightQ: Turn;
  private readonly left: Track | null = null;
  private readonly leftQ: Turn | null = null;
  private readonly haft: Track | null = null;
  private readonly body: Track[] = [];
  /** #99: the body's own keys and clock. */
  private readonly own: OwnBody | null;
  private readonly scratch = new THREE.Vector3();

  constructor(readonly spec: SwingSpec) {
    // Every key inherits what it doesn't say from the one before.
    const base = { yaw: 0, lean: 0, side: 0, drop: 0, x: 0, z: 0, fl: [0, 0] as readonly [number, number], fr: [0, 0] as readonly [number, number], aim: 0, along: 0.3 };
    let last: SwingKey & typeof base = { ...base, t: 0, r: [0, 0, 0], d: [0, 1, 0] };
    const keys = spec.keys.map((key) => (last = { ...last, rf: undefined, lf: undefined, ...key }));
    this.own = spec.body ? ownBody(spec.body) : null;
    if (this.own) {
      // The wrists relax against the shoulders where the body really has them.
      const out = new Float32Array(BODY_CHANNELS);
      for (const key of keys) {
        sampleOwn(this.own, key.t, out, this.scratch);
        key.yaw = out[BODY.yaw] / RAD;
        key.lean = out[BODY.lean] / RAD;
      }
    }
    this.length = keys[keys.length - 1].t;
    this.clock = keys.map((key, i) => [key.t, i]);
    this.right = new Track(keys.map((key) => vec(key.r)));
    const right = keys.map((key) => frameOf('r', key, key.r, key.d, key.rf));
    this.rightQ = new Turn(right);
    if (spec.left === 'haft') {
      let turn = 0;
      this.haft = new Track(
        keys.map((key, i) => {
          const at = vec(key.r).addScaledVector(vec(key.d).normalize(), key.along).toArray() as V3;
          const rel = right[i].clone().invert().multiply(frameOf('l', key, at, key.d, key.lf));
          const angle = 2 * Math.atan2(rel.y, rel.w);
          turn = i === 0 ? wrap(angle) : turn + wrap(angle - turn);
          return new THREE.Vector3(key.along, turn, 0);
        }),
      );
    } else if (spec.left === 'own') {
      this.left = new Track(keys.map((key) => vec(key.l as V3)));
      this.leftQ = new Turn(keys.map((key) => frameOf('l', key, key.l as V3, key.ld as V3, key.lf)));
    }
    this.body = [
      new Track(keys.map((k) => new THREE.Vector3(k.yaw, k.lean, k.side).multiplyScalar(RAD))),
      new Track(keys.map((k) => new THREE.Vector3(k.drop, k.x, k.z))),
      new Track(keys.map((k) => new THREE.Vector3(k.fl[0], k.fl[1], k.aim))),
      new Track(keys.map((k) => new THREE.Vector3(k.fr[0], k.fr[1], 0))),
    ];
  }

  sample(t: number, out: SwingPose): SwingPose {
    const at = keyedTime(this.clock, Math.max(0, t));
    const i = Math.min(this.clock.length - 2, Math.floor(at));
    const u = at - i;
    this.right.at(i, u, out.right);
    this.rightQ.at(i, u, out.rightQ);
    if (this.left && this.leftQ) {
      this.left.at(i, u, out.left);
      this.leftQ.at(i, u, out.leftQ);
    }
    const v = this.scratch;
    if (this.haft) {
      this.haft.at(i, u, v);
      out.along = v.x;
      out.twist = v.y;
    }
    const b = out.body;
    this.body[0].at(i, u, v);
    b[BODY.yaw] = v.x;
    b[BODY.lean] = v.y;
    b[BODY.side] = v.z;
    this.body[1].at(i, u, v);
    b[BODY.drop] = v.x;
    b[BODY.x] = v.y;
    b[BODY.z] = v.z;
    this.body[2].at(i, u, v);
    b[BODY.leftX] = v.x;
    b[BODY.leftZ] = v.y;
    out.aim = v.z;
    this.body[3].at(i, u, v);
    b[BODY.rightX] = v.x;
    b[BODY.rightZ] = v.y;
    b[BODY.hip] = b[BODY.yaw] * HIP_SHARE;
    if (this.own) sampleOwn(this.own, t, b, v);
    return out;
  }
}

type OwnBody = { clock: Array<[number, number]>; tracks: Track[] };

function ownBody(spec: readonly BodyKey[]): OwnBody {
  const none = [0, 0] as const;
  let last: Required<BodyKey> = { t: 0, hip: 0, chest: 0, lean: 0, side: 0, drop: 0, x: 0, z: 0, fl: none, fr: none, pl: none, pr: none };
  const keys = spec.map((key) => (last = { ...last, ...key }));
  return {
    clock: keys.map((key, i) => [key.t, i]),
    tracks: [
      new Track(keys.map((k) => new THREE.Vector3(k.hip, 0, 0).multiplyScalar(RAD))),
      new Track(keys.map((k) => new THREE.Vector3(k.chest, 0, 0).multiplyScalar(RAD))),
      new Track(keys.map((k) => new THREE.Vector3(k.lean, k.side, 0).multiplyScalar(RAD))),
      new Track(keys.map((k) => new THREE.Vector3(k.drop, k.x, k.z))),
      new Track(keys.map((k) => new THREE.Vector3(k.fl[0], k.fl[1], k.fl[2] ?? 0))),
      new Track(keys.map((k) => new THREE.Vector3(k.fr[0], k.fr[1], k.fr[2] ?? 0))),
      new Track(keys.map((k) => new THREE.Vector3(k.pl[0], k.pl[1], 0).multiplyScalar(RAD))),
      new Track(keys.map((k) => new THREE.Vector3(k.pr[0], k.pr[1], 0).multiplyScalar(RAD))),
    ],
  };
}

/** Channels of each track above, x y z. */
const OWN: ReadonlyArray<readonly number[]> = [
  [BODY.hip],
  [BODY.yaw],
  [BODY.lean, BODY.side],
  [BODY.drop, BODY.x, BODY.z],
  [BODY.leftX, BODY.leftZ, BODY.leftLift],
  [BODY.rightX, BODY.rightZ, BODY.rightLift],
  [BODY.leftTurn, BODY.leftHeel],
  [BODY.rightTurn, BODY.rightHeel],
];

function sampleOwn(own: OwnBody, t: number, b: Float32Array, v: THREE.Vector3): void {
  const at = keyedTime(own.clock, Math.max(0, t));
  const i = Math.min(own.clock.length - 2, Math.floor(at));
  for (let k = 0; k < OWN.length; k++) {
    own.tracks[k].at(i, at - i, v);
    b[OWN[k][0]] = v.x;
    if (OWN[k].length > 1) b[OWN[k][1]] = v.y;
    if (OWN[k].length > 2) b[OWN[k][2]] = v.z;
  }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const paths = new Map<SwingSpec, SwingPath>();

/** The path of a swing, built on first use. */
export function pathOf(spec: SwingSpec): SwingPath {
  let path = paths.get(spec);
  if (!path) paths.set(spec, (path = new SwingPath(spec)));
  return path;
}
