/**
 * Inertial blending (#76): when the animated target jumps to another clip, the
 * pose doesn't cross-fade. The difference between what was on screen and the
 * new target is kept as an offset, with its velocity, and that offset decays
 * to zero along a quintic (minimum jerk) curve. Limbs keep their momentum
 * into the new motion, only one clip has to be sampled, and a transition can
 * be interrupted at any point without a pop.
 *
 * After David Bollo, "Inertialization" (GDC 2018). Works on parent-space joint
 * rotations plus one position (the hips); no allocation after construction.
 */

const CHANNELS = 3;

/** Clamp on carried angular velocity (rad/s): enough for a follow-through, not a flail. */
const MAX_SPIN = 14;
/** Clamp on carried acceleration (rad/s²). */
const MAX_ACCEL = 220;
const MAX_SPEED = 6;
/** How far (rad) an interrupted swing may still fly on, and the shortest blend that catches it (s). */
const FLY = 0.1;
const LEAST = 0.09;

/** Rotation vector (rad) of `a * b⁻¹`, the short way round. */
export function quatDelta(a: ArrayLike<number>, ai: number, b: ArrayLike<number>, bi: number, out: Float32Array, oi: number): void {
  const bx = -b[bi];
  const by = -b[bi + 1];
  const bz = -b[bi + 2];
  const bw = b[bi + 3];
  const ax = a[ai];
  const ay = a[ai + 1];
  const az = a[ai + 2];
  const aw = a[ai + 3];
  let x = aw * bx + ax * bw + ay * bz - az * by;
  let y = aw * by - ax * bz + ay * bw + az * bx;
  let z = aw * bz + ax * by - ay * bx + az * bw;
  let w = aw * bw - ax * bx - ay * by - az * bz;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.sqrt(x * x + y * y + z * z);
  const k = s > 1e-7 ? (2 * Math.atan2(s, w)) / s : 2;
  out[oi] = x * k;
  out[oi + 1] = y * k;
  out[oi + 2] = z * k;
}

/** `q = exp(v) * q` for the rotation vector at `v[vi]`. */
export function applyRotationVector(q: Float32Array, qi: number, vx: number, vy: number, vz: number): void {
  const angle = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (angle < 1e-7) return;
  const s = Math.sin(angle / 2) / angle;
  const ax = vx * s;
  const ay = vy * s;
  const az = vz * s;
  const aw = Math.cos(angle / 2);
  const x = q[qi];
  const y = q[qi + 1];
  const z = q[qi + 2];
  const w = q[qi + 3];
  q[qi] = aw * x + ax * w + ay * z - az * y;
  q[qi + 1] = aw * y - ax * z + ay * w + az * x;
  q[qi + 2] = aw * z + ax * y - ay * x + az * w;
  q[qi + 3] = aw * w - ax * x - ay * y - az * z;
}

/** Value at `t` of the quintic from (x, v, a) at 0 to rest at `T`. */
export function quintic(x: number, v: number, a: number, T: number, t: number): number {
  if (t >= T) return 0;
  const T2 = T * T;
  const T3 = T2 * T;
  const A = -(a * T2 + 6 * v * T + 12 * x) / (2 * T3 * T2);
  const B = (3 * a * T2 + 16 * v * T + 30 * x) / (2 * T2 * T2);
  const C = -(3 * a * T2 + 12 * v * T + 20 * x) / (2 * T3);
  return ((((A * t + B) * t + C) * t + a / 2) * t + v) * t + x;
}

/** Second derivative of `quintic` at `t`. */
function quinticAccel(x: number, v: number, a: number, T: number, t: number): number {
  if (t >= T) return 0;
  const T2 = T * T;
  const T3 = T2 * T;
  const A = -(a * T2 + 6 * v * T + 12 * x) / (2 * T3 * T2);
  const B = (3 * a * T2 + 16 * v * T + 30 * x) / (2 * T2 * T2);
  const C = -(3 * a * T2 + 12 * v * T + 20 * x) / (2 * T3);
  return ((20 * A * t + 12 * B) * t + 6 * C) * t + a;
}

export class PoseInertia {
  /** Offset at the start of the blend, its velocity and acceleration, per joint (+ hips position last). */
  private readonly x: Float32Array;
  private readonly v: Float32Array;
  private readonly a: Float32Array;
  private readonly span: Float32Array;
  private readonly t: Float32Array;
  /** What was on screen last frame, and how fast it moved. */
  private readonly lastQ: Float32Array;
  private readonly lastP = new Float32Array(3);
  private readonly spin: Float32Array;
  private readonly velocity = new Float32Array(3);
  private readonly tmp = new Float32Array(3);
  private readonly tmp2 = new Float32Array(3);
  private history = 0;

  constructor(readonly joints: number) {
    const n = (joints + 1) * CHANNELS;
    this.x = new Float32Array(n);
    this.v = new Float32Array(n);
    this.a = new Float32Array(n);
    this.span = new Float32Array(joints + 1);
    this.t = new Float32Array(joints + 1);
    this.lastQ = new Float32Array(joints * 4);
    this.spin = new Float32Array(joints * CHANNELS);
  }

  /** Forget everything: the next pose shows as is. */
  reset(): void {
    this.span.fill(0);
    this.t.fill(0);
    this.history = 0;
    this.spin.fill(0);
    this.velocity.fill(0);
  }

  get ready(): boolean {
    return this.history > 0;
  }

  /**
   * Start a blend on joint `j` over `seconds`. `before` is the new target one
   * step (`dt`) ago and `now` the target this frame, so its own velocity is
   * taken out of the carried one. `caught` is for legs: arms so stopped short jerk.
   */
  blendJoint(j: number, seconds: number, before: Float32Array, now: Float32Array, dt: number, caught = true): void {
    if (this.history === 0 || dt <= 0) return;
    const i = j * CHANNELS;
    const carried = this.span[j] > this.t[j];
    quatDelta(this.lastQ, j * 4, before, j * 4, this.tmp, 0);
    quatDelta(now, j * 4, before, j * 4, this.tmp2, 0);
    const swing = this.history > 1 ? 1 : 0;
    let vx = this.spin[i] * swing - this.tmp2[0] / dt;
    let vy = this.spin[i + 1] * swing - this.tmp2[1] / dt;
    let vz = this.spin[i + 2] * swing - this.tmp2[2] / dt;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (speed > MAX_SPIN) {
      vx *= MAX_SPIN / speed;
      vy *= MAX_SPIN / speed;
      vz *= MAX_SPIN / speed;
    }
    for (let c = 0; c < CHANNELS; c++) {
      const accel = carried ? quinticAccel(this.x[i + c], this.v[i + c], this.a[i + c], this.span[j], this.t[j]) : 0;
      this.a[i + c] = Math.max(-MAX_ACCEL, Math.min(MAX_ACCEL, accel));
      this.x[i + c] = this.tmp[c];
    }
    this.v[i] = vx;
    this.v[i + 1] = vy;
    this.v[i + 2] = vz;
    // Interrupted again and again (a key tapped), swings carried outward would add up to a split (#235):
    // the faster the limb still flies away from the new target, the sooner it is caught.
    const off = Math.sqrt(this.tmp[0] ** 2 + this.tmp[1] ** 2 + this.tmp[2] ** 2);
    const away = off > 1e-4 ? (vx * this.tmp[0] + vy * this.tmp[1] + vz * this.tmp[2]) / off : 0;
    this.span[j] = caught && carried && away > 0 ? Math.max(LEAST, Math.min(seconds, FLY / (away * 0.2))) : seconds;
    this.t[j] = 0;
  }

  /** The same for the hips position. */
  blendPosition(seconds: number, before: Float32Array, now: Float32Array, dt: number): void {
    if (this.history === 0 || dt <= 0) return;
    const j = this.joints;
    const i = j * CHANNELS;
    const carried = this.span[j] > this.t[j];
    for (let c = 0; c < CHANNELS; c++) {
      const accel = carried ? quinticAccel(this.x[i + c], this.v[i + c], this.a[i + c], this.span[j], this.t[j]) : 0;
      this.a[i + c] = accel;
      this.x[i + c] = this.lastP[c] - before[c];
      const v = (this.history > 1 ? this.velocity[c] : 0) - (now[c] - before[c]) / dt;
      this.v[i + c] = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v));
    }
    this.span[j] = seconds;
    this.t[j] = 0;
  }

  /** Add the decaying offsets to the target pose (in place) and remember the result. */
  apply(q: Float32Array, p: Float32Array, dt: number): void {
    for (let j = 0; j < this.joints; j++) {
      const T = this.span[j];
      if (T <= 0) continue;
      const t = (this.t[j] += dt);
      if (t >= T) {
        this.span[j] = 0;
        continue;
      }
      const i = j * CHANNELS;
      applyRotationVector(
        q,
        j * 4,
        quintic(this.x[i], this.v[i], this.a[i], T, t),
        quintic(this.x[i + 1], this.v[i + 1], this.a[i + 1], T, t),
        quintic(this.x[i + 2], this.v[i + 2], this.a[i + 2], T, t),
      );
    }
    const j = this.joints;
    const T = this.span[j];
    if (T > 0) {
      const t = (this.t[j] += dt);
      const i = j * CHANNELS;
      if (t >= T) this.span[j] = 0;
      else for (let c = 0; c < CHANNELS; c++) p[c] += quintic(this.x[i + c], this.v[i + c], this.a[i + c], T, t);
    }
    if (dt <= 0) return;
    if (this.history > 0) {
      for (let k = 0; k < this.joints; k++) {
        quatDelta(q, k * 4, this.lastQ, k * 4, this.spin, k * CHANNELS);
        for (let c = 0; c < CHANNELS; c++) this.spin[k * CHANNELS + c] /= dt;
      }
      for (let c = 0; c < CHANNELS; c++) this.velocity[c] = (p[c] - this.lastP[c]) / dt;
    }
    this.lastQ.set(q);
    this.lastP.set(p);
    this.history = Math.min(2, this.history + 1);
  }
}
