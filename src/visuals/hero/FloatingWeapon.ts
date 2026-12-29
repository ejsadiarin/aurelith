/**
 * A staff or wand carried as the second weapon (#176) is on nobody's back in a
 * fight: it hovers round the shoulders and casts by itself. The free hand's
 * gesture leads it (`combat/freeHand`), the element says from which side: it
 * goes there round the back, never through the hero, and stays until the next
 * spell or until it wanders. Runs after the carry has set it on the back or in
 * the belt, where it is at rest.
 */
import * as THREE from 'three';
import type { GestureId } from '../../combat/freeHand';
import type { School, WeaponFamily } from '../../game/builds';
import { damp } from '../characters/ProceduralKit';
import type { SwingState } from './WeaponPose';
import type { Held } from './procedural/Arms';

type V3 = readonly [number, number, number];
/** The grip, metres from the chest (+X the hero's left, +Z ahead), and where the head points. */
type Spot = readonly [at: V3, to: V3];

/** At the left shoulder, a little behind. */
const REST: Record<'staff' | 'wand', Spot> = {
  staff: [[0.56, -0.02, -0.24], [0.1, 1, -0.1]],
  wand: [[0.48, 0.22, -0.16], [0.12, 1, 0.12]],
};
/** Which shoulder a spell leaves from (1 left, −1 right), and whether the weapon goes once round the hero after it. No entry: the other one than last time. */
const FROM: Partial<Record<School, { side: 1 | -1; round?: 1 | -1; up?: number }>> = {
  solar: { side: 1 },
  gale: { side: -1, round: -1 },
  frost: { side: -1 },
  tide: { side: 1, round: 1 },
  storm: { side: 1, up: 0.28 },
  stone: { side: -1 },
  light: { side: 1, up: 0.12 },
};
/** Lower beside a rider, who sits: its head over theirs, its foot by the saddle. */
const BESIDE_RIDER = -0.14;
/** The right hand holds a weapon: over there it keeps higher and wider. */
const RIGHT = { up: 0.24, wide: 1.25 };
/**
 * How fast each goes (1/s): from shoulder to shoulder, back for a spell, into it; the least for its
 * turning; seconds once round the hero, and how long it stays in the cast. A staff is long and heavy:
 * it gathers way slowly (`heavy`), and never leans further than `lean` (radians) to the enemy.
 */
const PACE = {
  wand: { heavy: false, idle: 2.6, gather: 17, cast: 26, turn: 6, round: 0.85, stay: 0.12, lean: Math.PI },
  staff: { heavy: true, idle: 2.4, gather: 9, cast: 9, turn: 4, round: 1.7, stay: 0.4, lean: 0.7 },
} as const;
/** How far out it goes round the hero, m. */
const ROUND_OUT = 0.45;
/** Seconds without a spell until it wanders to the other shoulder. */
const WANDER = 3.2;
/** While the hand gathers, and as the spell leaves: on the left, mirrored for the right. */
const LED: Record<GestureId, readonly [gather: Spot, cast: Spot]> = {
  cast: [[[0.52, 0, -0.32], [0.1, 0.9, -0.45]], [[0.42, 0.12, 0.32], [-0.06, 0.45, 0.9]]],
  hurl: [[[0.44, 0.34, -0.3], [0.05, 0.45, -0.9]], [[0.38, 0.24, 0.42], [-0.05, 0.1, 1]]],
  push: [[[0.52, 0.1, -0.48], [0, 0.18, 1]], [[0.42, 0.12, 0.4], [-0.05, 0.05, 1]]],
  point: [[[0.48, 0.2, -0.14], [-0.02, 0.25, 1]], [[0.42, 0.2, 0.26], [-0.05, 0.05, 1]]],
  raise: [[[0.5, -0.3, 0.1], [0.06, 1, 0.12]], [[0.46, 0.38, 0.2], [0, 1, 0.12]]],
  press: [[[0.5, 0.32, 0.2], [0, 1, 0.1]], [[0.48, -0.48, 0.32], [0, 1, 0.14]]],
  pull: [[[0.44, 0.12, 0.44], [-0.05, 0.2, 1]], [[0.52, 0.12, -0.14], [0.1, 0.95, -0.35]]],
  sweep: [[[0.44, 0.34, 0.2], [-0.5, 0.6, 0.6]], [[0.52, 0.12, 0.26], [0.75, 0.15, 0.65]]],
  ward: [[[0.4, 0, 0.3], [0.1, 1, 0]], [[0.3, 0.02, 0.66], [0.14, 1, 0.04]]],
  seal: [[[0.5, 0.14, 0], [0, 1, 0]], [[0.5, 0.2, 0], [0, 1, 0]]],
  mend: [[[0.5, 0, 0.1], [0.1, 1, 0.1]], [[0.46, 0.3, 0.14], [-0.2, 1, 0.2]]],
};
/** Seconds of the windup that carry it from the gathering to the cast. */
const STRIKE = 0.1;

const UP = new THREE.Vector3(0, 1, 0);
const _root = new THREE.Quaternion();
const _hand = new THREE.Quaternion();
const _now = new THREE.Vector3();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _twist = new THREE.Quaternion();
const _back = new THREE.Vector3();
const _backQ = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _world = new THREE.Matrix4();

const TAU = Math.PI * 2;

export const floats = (family: WeaponFamily | null): family is 'staff' | 'wand' => family === 'staff' || family === 'wand';

export class FloatingWeapon {
  /** 0 on the back or belt, 1 in the air. */
  private weight = 0;
  private family: WeaponFamily | null = null;
  private time = 0;
  /** Round the hero: from straight ahead by way of the left, 0…2π, so no way between two places leads through the front. */
  private around = 0;
  private out = 0;
  private height = 0;
  private readonly turn = new THREE.Quaternion();
  /** What a heavy one follows: the goal, already softened once, so it neither starts nor stops short. */
  private readonly soft = { around: 0, out: 0, height: 0, turn: new THREE.Quaternion() };
  private side: 1 | -1 = 1;
  /** Seconds since the last spell or change of side. */
  private quiet = 0;
  private key = -1;
  /** 0…1 of a turn round the hero, and which way. */
  private round = 1;
  private way = 1;
  /** How far it hangs behind the hero's own movement (hero space), m. */
  private readonly lag = new THREE.Vector3();
  private readonly was = new THREE.Vector3();

  /** `chest`: its height over the root, m. */
  constructor(private readonly chest: number) {}

  /** The weapon in the air now. */
  get aloft(): WeaponFamily | null {
    return this.weight > 0.3 ? this.family : null;
  }

  /** Nothing floats now. */
  rest(): void {
    this.weight = 0;
    this.family = null;
  }

  /** Let go by the hand at `p`, `q` (hero space). */
  release(p: THREE.Vector3, q: THREE.Quaternion, family: 'staff' | 'wand'): void {
    this.weight = 1;
    this.family = family;
    this.settle(p.x, p.y, p.z);
    this.turn.copy(q);
    this.follow();
    this.lag.set(0, 0, 0);
    this.side = -1;
    this.quiet = 0;
    this.round = 1;
  }

  private follow(): void {
    this.soft.around = this.around;
    this.soft.out = this.out;
    this.soft.height = this.height;
    this.soft.turn.copy(this.turn);
  }

  private settle(x: number, y: number, z: number): void {
    this.around = (Math.atan2(x, z) + TAU) % TAU;
    this.out = Math.hypot(x, z);
    this.height = y;
  }

  /** `keeps`: it stays at its shoulder (#247: behind a rider is the horse). */
  update(dt: number, held: Held, family: 'staff' | 'wand', up: boolean, swing: SwingState | null, root: THREE.Object3D, keeps = false): void {
    const object = held.object;
    const hand = object.parent;
    if (!hand) return;
    this.time += dt;
    this.quiet += dt;
    const fresh = this.family !== family;
    this.family = family;
    const spec = swing?.path.spec;
    const gesture = spec?.gesture;
    const led = swing && spec && gesture ? LED[gesture] : null;
    const from = led && spec?.school ? FROM[spec.school] : undefined;
    if (led && swing && swing.key !== this.key) {
      this.key = swing.key;
      this.side = from?.side ?? (this.side === 1 ? -1 : 1);
    }
    if (led || keeps) this.quiet = 0;
    else if (this.quiet > WANDER) {
      this.quiet = 0;
      this.side = this.side === 1 ? -1 : 1;
    }
    // Gone out of a fight; a spell calls it out at once.
    this.weight = damp(this.weight, up || led ? 1 : 0, led ? 20 : 5, dt);

    root.getWorldQuaternion(_root);
    root.getWorldPosition(_now);
    if (dt > 0 && !fresh) {
      _p.copy(this.was).sub(_now).multiplyScalar(0.035 / dt).applyQuaternion(_q.copy(_root).invert()).clampLength(0, 0.24);
      this.lag.lerp(_p, 1 - Math.exp(-8 * dt));
    } else this.lag.set(0, 0, 0);
    this.was.copy(_now);

    let spot = REST[family];
    // From shoulder to shoulder it takes its time.
    const pace = PACE[family];
    let rate: number = pace.idle;
    if (led && swing && spec) {
      const live = spec.release + spec.active;
      if (swing.time < spec.release - STRIKE) [spot, rate] = [led[0], pace.gather];
      else if (swing.time < live + pace.stay) [spot, rate] = [led[1], pace.cast];
      if (swing.time < spec.release) this.round = 1;
      else if (from?.round && this.round >= 1 && swing.time >= live && swing.time - dt < live) {
        this.round = 0;
        this.way = from.round;
      }
    }
    this.round = Math.min(1, this.round + dt / pace.round);
    const { side } = this;
    const right = side === -1;
    const calm = led ? 0.25 : 1;
    const [at, to] = spot;
    const x = at[0] * side;
    const z = at[2];
    // It is never still: a slow drift about its place, up and down and nearer and farther.
    const around = ((Math.atan2(x, z) + TAU) % TAU) + Math.sin(this.time * 0.9) * 0.2 * calm;
    const out = Math.hypot(x, z) * (right && !keeps ? RIGHT.wide : 1) + Math.sin(this.time * 1.1) * 0.03 * calm;
    const height = this.chest + at[1] + (keeps ? BESIDE_RIDER : right ? RIGHT.up : 0) + (led ? (from?.up ?? 0) : 0) + Math.sin(this.time * 1.7) * 0.045 * calm;
    _d.set(to[0] * side + Math.sin(this.time * 1.3) * 0.06 * calm, to[1] + (led && swing ? swing.aim * to[2] : 0), to[2]).normalize();
    const lean = Math.acos(THREE.MathUtils.clamp(_d.y, -1, 1));
    if (lean > pace.lean) {
      _d.setY(0).normalize().multiplyScalar(Math.sin(pace.lean));
      _d.y = Math.cos(pace.lean);
    }
    _q.setFromUnitVectors(UP, _d).multiply(_twist.setFromAxisAngle(UP, Math.sin(this.time * 0.5) * 0.5));
    const k = fresh ? 1 : 1 - Math.exp(-rate * dt);
    const kt = fresh ? 1 : 1 - Math.exp(-Math.max(rate, pace.turn) * dt);
    const { soft } = this;
    const heavy = pace.heavy && !fresh;
    soft.around += (around - soft.around) * (heavy ? k : 1);
    soft.out += (out - soft.out) * (heavy ? k : 1);
    soft.height += (height - soft.height) * (heavy ? k : 1);
    soft.turn.slerp(_q, heavy ? kt : 1);
    this.around += (soft.around - this.around) * k;
    this.out += (soft.out - this.out) * k;
    this.height += (soft.height - this.height) * k;
    this.turn.slerp(soft.turn, kt);
    if (this.weight < 0.002) return;

    // From where it is worn to where it hovers, out round the shoulder.
    hand.updateWorldMatrix(true, false);
    object.updateMatrix();
    _world.multiplyMatrices(hand.matrixWorld, object.matrix).decompose(_back, _backQ, _scale);
    const w = this.weight;
    const u = this.round * this.round * (3 - 2 * this.round);
    const swirl = u * TAU * this.way;
    const angle = this.around + swirl;
    const far = this.out + Math.sin(Math.PI * u) * ROUND_OUT;
    _p.set(Math.sin(angle) * far + side * 0.2 * Math.sin(Math.PI * w), this.height + Math.sin(Math.PI * u) * 0.12, Math.cos(angle) * far).add(this.lag);
    root.localToWorld(_p);
    _back.lerp(_p, w);
    _q.copy(_root).multiply(_twist.setFromAxisAngle(UP, swirl)).multiply(this.turn);
    _backQ.slerp(_q, w);
    hand.getWorldQuaternion(_hand);
    object.quaternion.copy(_hand.invert()).multiply(_backQ);
    object.position.copy(hand.worldToLocal(_back));
  }
}
