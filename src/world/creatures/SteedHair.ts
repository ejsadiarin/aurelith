import * as THREE from 'three';

/** Along the crest of the neck: z, height, and the bone that carries it (the horse at rest, `scripts/assets/locks.ts`). */
const CREST = [
  [0.42, 1.51, 'spine_3'],
  [0.58, 1.665, 'spine_4'],
  [0.76, 1.775, 'spine_5'],
  [0.92, 1.88, 'spine_6'],
  [1.08, 1.93, 'head'],
  [1.15, 1.93, 'head'],
] as const;
const DOCK = new THREE.Vector3(0, 1.4, -0.68);
export const HAIR_BONES = ['spine_3', 'spine_4', 'spine_5', 'spine_6', 'head', 'tail_1'] as const;
export type HairBone = (typeof HAIR_BONES)[number];

const [MANE, TAIL] = [54, 40];
const [MANE_POINTS, TAIL_POINTS] = [7, 10];

const rand = (n: number): number => {
  const s = Math.sin(n * 91.73 + 17.1) * 43758.5453;
  return s - Math.floor(s);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

interface Lock {
  tail: boolean;
  points: number;
  long: number;
  wide: number;
  /** Round the dock, or which side of the neck. */
  turn: number;
  /** Where it grows, at rest: on `a`, by `share` on `b`. */
  root: THREE.Vector3;
  a: HairBone;
  b: HairBone;
  share: number;
  seed: number;
  at: Float32Array;
}

const _root = new THREE.Vector3();
const _other = new THREE.Vector3();
const _p = new THREE.Vector3();
const _want = new THREE.Vector3();
const _along = new THREE.Vector3();
const _flat = new THREE.Vector3();
const _out = new THREE.Vector3();
const _n = new THREE.Vector3();

/**
 * Mane and tail of the hero's horse (#239): long locks, each a string of points
 * that trails what it hangs on, hanging at a stand and streaming at a gallop.
 */
export class SteedHair {
  readonly mesh: THREE.Mesh;
  private readonly locks: Lock[] = [];
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private time = 0;
  private fresh = true;

  constructor() {
    for (let i = 0; i < MANE; i++) {
      const z = mix(CREST[0][0], CREST[CREST.length - 1][0], i / (MANE - 1));
      const k = Math.max(1, CREST.findIndex((c) => z <= c[0]));
      const [from, to] = [CREST[k - 1], CREST[k]];
      const share = (z - from[0]) / (to[0] - from[0]);
      const side = i % 3 === 2 ? -1 : 1;
      this.locks.push(this.lock(false, (0.4 + 0.2 * rand(i)) * (z < 0.56 ? 0.75 : 1), 0.04 + 0.018 * rand(i + 30), side, new THREE.Vector3(side * 0.018, mix(from[1], to[1], share) - 0.012, z), from[2], to[2], share, i));
    }
    for (let i = 0; i < TAIL; i++) {
      const a = i * 2.39996;
      const ring = 0.25 + 0.75 * rand(i + 120);
      const root = DOCK.clone().add(new THREE.Vector3(Math.cos(a) * 0.04 * ring, Math.sin(a) * 0.035 * ring, -0.03 * rand(i)));
      this.locks.push(this.lock(true, 0.92 + 0.36 * rand(i + 160), 0.045 + 0.025 * rand(i + 70), a, root, 'tail_1', 'tail_1', 0, i + 200));
    }
    const count = this.locks.reduce((n, l) => n + l.points * 3, 0);
    const col = new Float32Array(count * 3);
    const index: number[] = [];
    const [pale, dusk] = [new THREE.Color(0xffffff), new THREE.Color(0xb4a4e2)];
    const c = new THREE.Color();
    let v = 0;
    for (const l of this.locks) {
      const tint = 0.16 * rand(l.seed + 5);
      for (let k = 0; k < l.points; k++) {
        const t = k / (l.points - 1);
        for (let e = 0; e < 3; e++) {
          // A dark line along both edges, a deep root, a tinted tip.
          c.copy(pale).lerp(dusk, Math.min(1, (e === 1 ? 0 : 0.62) + tint + 0.4 * Math.max(0, 1 - t * 4) + 0.25 * t * t)).toArray(col, (v + k * 3 + e) * 3);
        }
        if (k > 0) {
          const o = v + k * 3;
          for (const e of [0, 1]) index.push(o - 3 + e, o - 2 + e, o + e, o - 2 + e, o + 1 + e, o + e);
        }
      }
      v += l.points * 3;
    }
    const g = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide, dithering: true }));
    this.mesh.name = 'steed-hair';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  private lock(tail: boolean, long: number, wide: number, turn: number, root: THREE.Vector3, a: HairBone, b: HairBone, share: number, seed: number): Lock {
    const points = tail ? TAIL_POINTS : MANE_POINTS;
    return { tail, points, long, wide, turn, root, a, b, share, seed, at: new Float32Array(points * 3) };
  }

  /** The next frame starts from rest: the horse has just come. */
  reset(): void {
    this.fresh = true;
  }

  /** `frames`: the body at rest → the world, by bone. `turn`: the way the body stands. `pace`: 0 standing … 1 at a gallop. */
  update(dt: number, frames: Readonly<Record<HairBone, THREE.Matrix4>>, turn: THREE.Quaternion, size: number, pace: number, origin: THREE.Vector3): void {
    this.time += dt;
    this.mesh.position.copy(origin);
    const [pos, nor] = [this.position.array as Float32Array, this.normal.array as Float32Array];
    const fly = pace ** 1.25;
    const { time } = this;
    let v = 0;
    for (const l of this.locks) {
      const { at, points, tail, seed } = l;
      _root.copy(l.root).applyMatrix4(frames[l.a]);
      if (l.share > 0) _root.lerp(_other.copy(l.root).applyMatrix4(frames[l.b]), l.share);
      if (!this.fresh && Math.hypot(at[0] - _root.x, at[1] - _root.y, at[2] - _root.z) > 3) this.fresh = true;
      const step = (l.long * size) / (points - 1);
      _want.copy(_root);
      _root.toArray(at, 0);
      const [ca, sa] = [Math.cos(l.turn), Math.sin(l.turn)];
      for (let k = 1; k < points; k++) {
        const t = k / (points - 1);
        const wave = Math.sin(time * (2 + 7 * fly) - t * (3 + 2.5 * fly) + seed * 0.7) * t;
        // Which way this piece would lie, in the body's own axes.
        if (tail) {
          const down = mix(mix(0.1, 1.5, Math.min(1, t * 2.4)), mix(-0.3, 1.0, t), fly) + wave * (0.05 + 0.12 * fly);
          const spread = 0.34 * (1 - t * 0.8);
          _along.set(ca * spread + Math.sin(time * 1.3 + seed * 0.05) * 0.14 * t + wave * 0.06, -Math.sin(down) + sa * spread * 0.7, -Math.cos(down));
        } else {
          const s = l.turn;
          const over = Math.min(1, (k - 1) / 1.8);
          _along.set(s * mix(mix(1, 0.1, over), mix(0.75, 0.2, over), fly), mix(mix(0.25, -1, over), mix(0.75, -0.62, over), fly) + wave * 0.3 * fly, mix(-0.16, -0.95, fly * (0.35 + 0.65 * t)) + wave * 0.1);
        }
        _want.addScaledVector(_along.normalize().applyQuaternion(turn), step);
        const o = k * 3;
        if (this.fresh) _want.toArray(at, o);
        else {
          // It follows late, the tip the latest, and never gets longer.
          const near = 1 - Math.exp(-mix(30, 9, t) * dt);
          _p.set(at[o], at[o + 1], at[o + 2]).lerp(_want, near);
          _other.set(at[o - 3], at[o - 2], at[o - 1]);
          _p.sub(_other);
          _p.setLength(step).add(_other).toArray(at, o);
        }
      }
      if (tail) _flat.set(-sa, ca, 0);
      else _flat.set(0, 0.25, 1);
      _flat.applyQuaternion(turn);
      if (tail) _out.set(ca, sa, 0);
      else _out.set(l.turn, 0.35, 0);
      _out.applyQuaternion(turn);
      for (let k = 0; k < points; k++) {
        const [a, b] = [Math.max(0, k - 1) * 3, Math.min(points - 1, k + 1) * 3];
        _along.set(at[b] - at[a], at[b + 1] - at[a + 1], at[b + 2] - at[a + 2]).normalize();
        _p.copy(_flat).addScaledVector(_along, -_flat.dot(_along)).normalize();
        _n.crossVectors(_along, _p);
        if (_n.dot(_out) < 0) _n.negate();
        const t = k / (points - 1);
        const w = l.wide * size * Math.min(1, 0.5 + t * 2.4) * Math.sqrt(Math.max(0, 1 - t ** 3)) * (tail ? 1 + 0.35 * Math.sin(t * Math.PI) : 1);
        for (let e = -1; e <= 1; e++) {
          const o = (v + e + 1) * 3;
          const lift = e === 0 ? w * 0.5 : 0;
          pos[o] = at[k * 3] + _p.x * w * e + _n.x * lift - origin.x;
          pos[o + 1] = at[k * 3 + 1] + _p.y * w * e + _n.y * lift - origin.y;
          pos[o + 2] = at[k * 3 + 2] + _p.z * w * e + _n.z * lift - origin.z;
          nor[o] = _n.x * 0.8 + _p.x * e * 0.6;
          nor[o + 1] = _n.y * 0.8 + _p.y * e * 0.6;
          nor[o + 2] = _n.z * 0.8 + _p.z * e * 0.6;
        }
        v += 3;
      }
    }
    this.fresh = false;
    this.position.needsUpdate = this.normal.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
