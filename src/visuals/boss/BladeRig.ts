import * as THREE from 'three';
import { AT, type Pose } from './pose';
import { PoseRig } from './PoseRig';

/** From the hand on the scabbard to its mouth, from the hand on the sword to its guard, and the blade (m). */
const MOUTH = 0.163;
const GUARD = 0.092;
const LONG = 1.66;

const _q = new THREE.Quaternion();
const _saya = new THREE.Quaternion();
const _sword = new THREE.Quaternion();
const _home = new THREE.Quaternion();
const _along = new THREE.Vector3();
const _edge = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _at = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _one = new THREE.Quaternion();
const _blade = new THREE.Vector3();
const _cut = new THREE.Vector3();
const _wrist = new THREE.Vector3();
const _reach = new THREE.Vector3();
const _bent = new THREE.Vector3();
const _low = new THREE.Vector3();
const _side = new THREE.Vector3();
const _fore = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _thumb = new THREE.Vector3();
const _back = new THREE.Vector3();
const _want = new THREE.Vector3();
const _turned = new THREE.Vector3();

/** Past this an arm's cost rises like a wall, rad: the wrist's bend, and the forearm's turn from the thumb-up middle. */
const WRIST = 0.7;
const TWIST = 1.25;
const wall = (x: number, limit: number): number => {
  const over = Math.max(0, Math.abs(x) - limit);
  return (x / limit) ** 2 * 0.6 + over * over * 40;
};

/** How an arm holds what it holds: round which way the elbow hangs, how far the hand has turned round the bar from what the pose asks. */
export interface Hold {
  swivel: number;
  roll: number;
  wrist: number;
  twist: number;
  known: boolean;
}

/** The Blade's: a sword in one hand, its scabbard in the other, and the one going into the other. */
export class BladeRig extends PoseRig {
  private readonly holdFromHand = new THREE.Vector3();
  /** The two arms as they were last held: an elbow goes on from where it was. */
  readonly holds: Record<'l' | 'r', Hold> = { l: { swivel: 0, roll: 0, wrist: 0, twist: 0, known: false }, r: { swivel: 0, roll: 0, wrist: 0, twist: 0, known: false } };

  constructor(bones: ReadonlyMap<string, THREE.Object3D>) {
    super(bones);
    this.holdFromHand.copy(this.joints.get('saya')!.rest).sub(this.joints.get('hand_l')!.rest);
  }

  /**
   * What an arm can do (#161). A pose says where the hand is and where the bar
   * in it points; this finds the elbow and the turn of the hand round the bar
   * that a living arm would choose: wrist nearly straight, thumb not twisted
   * past what a forearm turns, elbow low. `edge` and `pole` come in as asked
   * for and go out as they can be held; `strict`: how much the edge matters.
   */
  private ease(s: 'l' | 'r', along: THREE.Vector3, edge: THREE.Vector3, grip: THREE.Vector3, offset: THREE.Vector3, pole: THREE.Vector3, strict: number): void {
    const limb = this.arms[s];
    const hold = this.holds[s];
    const { upper, a, b } = limb;
    const out = s === 'l' ? 1 : -1;
    upper.pos.copy(upper.offset).applyQuaternion(upper.parent!.turn).add(upper.parent!.pos);
    _want.copy(edge).addScaledVector(along, -edge.dot(along)).normalize();
    // Half what the pose asks, half where a loose arm lets its elbow hang: down, back, a little out.
    pole.normalize().multiplyScalar(0.55).add(_low.set(out * 0.3, -0.85, -0.45)).normalize();
    const cost = (swivel: number, roll: number): number => {
      _turned.copy(_want).applyAxisAngle(along, roll);
      this.swordFrame.to(along, _turned, _home);
      _wrist.copy(offset).applyQuaternion(_home);
      _palm.copy(_wrist).normalize();
      _wrist.negate().add(grip);
      _reach.subVectors(_wrist, upper.pos);
      const long = _reach.length();
      const d = Math.min(long, a + b - 0.015);
      _reach.normalize();
      _low.copy(pole).addScaledVector(_reach, -pole.dot(_reach)).normalize();
      _side.crossVectors(_reach, _low);
      _bent.copy(_low).multiplyScalar(Math.cos(swivel)).addScaledVector(_side, Math.sin(swivel));
      const near = (a * a - b * b + d * d) / (2 * d);
      _fore.copy(_reach).multiplyScalar(d - near).addScaledVector(_bent, -Math.sqrt(Math.max(0, a * a - near * near))).normalize();
      hold.wrist = Math.acos(Math.min(1, Math.max(-1, _fore.dot(_palm))));
      _thumb.copy(along).addScaledVector(_fore, -along.dot(_fore));
      _back.copy(_bent).addScaledVector(_fore, -_bent.dot(_fore)).negate();
      hold.twist = Math.atan2(_side.crossVectors(_back, _thumb).dot(_fore), _back.dot(_thumb)) * out;
      return wall(hold.wrist, WRIST) + wall(hold.twist, TWIST) + 0.7 * swivel * swivel + (0.12 + 2.4 * strict) * roll * roll + 60 * Math.max(0, long - a - b + 0.02);
    };
    let best = Infinity;
    let [swivel, roll] = [hold.swivel, hold.roll];
    if (!hold.known) {
      for (let i = -6; i <= 6; i++) for (let k = -8; k <= 8; k++) {
        const c = cost(i * 0.26, k * 0.26);
        if (c < best) [best, swivel, roll] = [c, i * 0.26, k * 0.26];
      }
      hold.known = true;
    }
    best = cost(swivel, roll);
    for (let step = 0.16; step > 0.004; step *= 0.5) {
      for (let k = 0; k < 2; k++) {
        const [s0, r0] = [swivel, roll];
        for (let q = 0; q < 4; q++) {
          const [s1, r1] = [s0 + (q === 0 ? step : q === 1 ? -step : 0), r0 + (q === 2 ? step : q === 3 ? -step : 0)];
          const c = cost(s1, r1);
          if (c < best) [best, swivel, roll] = [c, s1, r1];
        }
      }
    }
    hold.swivel = swivel;
    hold.roll = roll;
    cost(swivel, roll);
    edge.copy(_turned);
    pole.copy(_bent);
  }

  override apply(p: Pose): void {
    this.trunk(p);
    // The scabbard first: the sword may have to follow it.
    _along.fromArray(p, AT.fingers).normalize();
    this.ease('l', _along, _edge.fromArray(p, AT.palm), _grip.fromArray(p, AT.handL), this.holdFromHand, _pole.fromArray(p, AT.elbowL), 0);
    this.swordFrame.to(_along, _edge, _saya);
    _at.copy(this.holdFromHand).applyQuaternion(_saya);
    this.reach(this.arms.l, _grip.sub(_at), _pole);
    this.face(this.arms.l.end, _saya);
    const saya = this.place('saya', _one);

    _blade.fromArray(p, AT.blade).normalize();
    _cut.fromArray(p, AT.edge);
    this.swordFrame.to(_blade, _cut, _sword);
    _grip.fromArray(p, AT.handR);
    const held = Math.min(1, Math.max(0, p[AT.sheathe]));
    if (held > 0.001) {
      _along.set(0, 0, 1).applyQuaternion(saya.turn);
      _edge.set(0, -1, 0).applyQuaternion(saya.turn);
      _at.copy(saya.pos).addScaledVector(_along, MOUTH + GUARD + (1 - Math.min(1, p[AT.depth])) * LONG);
      _grip.lerp(_at, held);
      this.swordFrame.to(_along.negate(), _edge, _home);
      _sword.slerp(_home, held);
      _blade.set(0, 0, 1).applyQuaternion(_sword);
      _cut.set(0, -1, 0).applyQuaternion(_sword);
    }
    // In the scabbard the edge lies as the scabbard does; in a cut it looks where it goes.
    const strict = Math.max(held, Math.min(1, Math.max(0, (p[AT.fury] - 0.75) * 4)));
    this.ease('r', _blade, _cut, _grip, this.gripFromHand, _pole.fromArray(p, AT.elbowR), strict);
    this.swordFrame.to(_blade, _cut, _sword);
    _at.copy(this.gripFromHand).applyQuaternion(_sword);
    this.reach(this.arms.r, _grip.sub(_at), _pole);
    this.face(this.arms.r.end, _sword);
    this.place('sword', _one);
    // The brim sits a little low over the face, and over one ear.
    this.place('hat', _q.setFromEuler(HAT));
    this.stand(p);
  }
}
const HAT = new THREE.Euler(0.11, 0, -0.09);
