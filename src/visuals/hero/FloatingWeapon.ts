/**
 * A staff or wand carried as the second weapon (#176) is on nobody's back in a
 * fight: it floats beside the shoulder and casts by itself. The free hand's
 * gesture leads it (`combat/freeHand`): it draws back while the hand gathers,
 * goes with the cast, and drifts home. Runs after the carry has set it on the
 * back, where it stays at rest.
 */
import * as THREE from 'three';
import type { GestureId } from '../../combat/freeHand';
import type { WeaponFamily } from '../../game/builds';
import { damp } from '../characters/ProceduralKit';
import type { SwingState } from './WeaponPose';
import type { Held } from './procedural/Arms';

type V3 = readonly [number, number, number];
/** The grip, metres from the chest (+X the hero's left, +Z ahead), and where the head points. */
type Spot = readonly [at: V3, to: V3];

/** Both on the left; beside a bow everything is mirrored, as the hand is. */
const REST: Record<'staff' | 'wand', Spot> = {
  staff: [[0.56, -0.08, -0.2], [0.1, 1, -0.1]],
  wand: [[0.46, 0.2, -0.06], [0.12, 1, 0.12]],
};
/** While the hand gathers, and as the spell leaves. */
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

export const floats = (family: WeaponFamily | null): family is 'staff' | 'wand' => family === 'staff' || family === 'wand';

export class FloatingWeapon {
  /** 0 on the back or belt, 1 in the air. */
  private weight = 0;
  private family: WeaponFamily | null = null;
  private time = 0;
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  /** How far it hangs behind the hero's own movement (hero space), m. */
  private readonly lag = new THREE.Vector3();
  private readonly was = new THREE.Vector3();

  /** `chest`: its height over the root, m. */
  constructor(private readonly chest: number) {}

  /** Nothing floats now. */
  rest(): void {
    this.weight = 0;
    this.family = null;
  }

  update(dt: number, held: Held, family: 'staff' | 'wand', first: WeaponFamily, up: boolean, swing: SwingState | null, root: THREE.Object3D): void {
    const object = held.object;
    const hand = object.parent;
    if (!hand) return;
    this.time += dt;
    const fresh = this.family !== family;
    this.family = family;
    const spec = swing?.path.spec;
    const gesture = spec?.gesture;
    const led = swing && spec && gesture ? LED[gesture] : null;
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
    let rate = 7;
    if (led && swing && spec) {
      if (swing.time < spec.release - STRIKE) [spot, rate] = [led[0], 15];
      else if (swing.time < spec.release + spec.active + 0.12) [spot, rate] = [led[1], 26];
    }
    const side = first === 'bow' ? -1 : 1;
    const calm = led ? 0.25 : 1;
    const [at, to] = spot;
    _p.set(at[0] * side, this.chest + at[1] + Math.sin(this.time * 1.7) * 0.035 * calm, at[2] + Math.cos(this.time * 1.1) * 0.015 * calm);
    _d.set(to[0] * side + Math.sin(this.time * 1.3) * 0.04 * calm, to[1] + (led ? swing!.aim * to[2] : 0), to[2]).normalize();
    _q.setFromUnitVectors(UP, _d).multiply(_twist.setFromAxisAngle(UP, Math.sin(this.time * 0.5) * 0.5));
    const k = fresh ? 1 : 1 - Math.exp(-rate * dt);
    this.at.lerp(_p, k);
    this.turn.slerp(_q, k);
    if (this.weight < 0.002) return;

    // From where it is worn to where it floats, out round the shoulder.
    hand.updateWorldMatrix(true, false);
    object.updateMatrix();
    _world.multiplyMatrices(hand.matrixWorld, object.matrix).decompose(_back, _backQ, _scale);
    const w = this.weight;
    _p.copy(this.at).add(this.lag);
    _p.x += side * 0.25 * Math.sin(Math.PI * w);
    root.localToWorld(_p);
    _back.lerp(_p, w);
    _backQ.slerp(_q.copy(_root).multiply(this.turn), w);
    hand.getWorldQuaternion(_hand);
    object.quaternion.copy(_hand.invert()).multiply(_backQ);
    object.position.copy(hand.worldToLocal(_back));
  }
}
