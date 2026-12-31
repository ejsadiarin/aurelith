/**
 * The free hand on an animal's head (#148): it lies on the crown and strokes
 * back along the fur, lifts, and comes round again. The kneel (or the idle, by
 * a horse) goes on underneath; the hand follows the head wherever it moves.
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import { reach, setWorld } from './WeaponPose';

/** Where the hand strokes, in the world: from the brow to the nape (a horse: from the forelock down the nose). */
export interface Stroke {
  on: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** The hand comes from below, its palm to a face at eye height. */
  tall: boolean;
  /** #276: under a jaw: the palm looks up. */
  under?: boolean;
}

/** Seconds for one stroke and the way back, and the share of it on the fur. */
const CYCLE = 1.35;
const ON = 0.64;
/** From the wrist to the middle of the palm, and the palm's thickness, m. */
const PALM = 0.075;
const THICK = 0.022;
const MOST_BEND = 0.95;

const _root = new THREE.Quaternion();
const _wrist = new THREE.Vector3();
const _goal = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _fingers = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _was = new THREE.Quaternion();
const _want = new THREE.Quaternion();
const _have = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** Turn that takes the axes to: z along the fingers, y away from the palm. */
function frame(fingers: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _c.copy(palm).addScaledVector(fingers, -palm.dot(fingers)).normalize().negate();
  _b.crossVectors(_c, fingers).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_b, _c, fingers));
}

export class PetHand {
  weight = 0;
  private clock = 0;
  private readonly at = new THREE.Vector3();
  /** How far the back bends so the arm is long enough (rad): a rabbit's head is low (#235). */
  private bend = 0;
  private readonly spine: THREE.Bone[];
  private readonly bones: Record<'upper' | 'lower' | 'hand' | 'index' | 'middle' | 'pinky', THREE.Bone | undefined>;

  constructor(bones: ReadonlyMap<string, THREE.Bone>) {
    this.spine = ['spine_01', 'spine_02', 'spine_03'].flatMap((name) => bones.get(name) ?? []);
    this.bones = { upper: bones.get('upperarm_l'), lower: bones.get('lowerarm_l'), hand: bones.get('hand_l'), index: bones.get('index_01_l'), middle: bones.get('middle_01_l'), pinky: bones.get('pinky_01_l') };
  }

  /** The back, before anything is laid on it: what is worn or sheathed comes along. */
  lean(root: THREE.Object3D): void {
    if (this.bend < 0.002 || this.weight < 0.004) return;
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    _pole.set(1, 0, 0).applyQuaternion(_root);
    _want.setFromAxisAngle(_pole, (this.bend * w) / Math.max(1, this.spine.length));
    for (const bone of this.spine) {
      bone.updateWorldMatrix(true, false);
      bone.getWorldQuaternion(_have);
      setWorld(bone, _have.premultiply(_want));
    }
  }

  update(dt: number, stroke: Stroke | undefined, root: THREE.Object3D): void {
    const on = stroke?.on ?? false;
    this.weight = damp(this.weight, on ? 1 : 0, on ? 5 : 7, dt);
    if (this.weight < 0.004 || !stroke) {
      this.clock = 0;
      this.bend = 0;
      return;
    }
    const { upper, lower, hand, index, middle, pinky } = this.bones;
    if (!upper || !lower || !hand) return;
    this.clock += dt;
    if (on) {
      const t = (this.clock % CYCLE) / CYCLE;
      const down = t < ON;
      const k = down ? t / ON : 1 - (t - ON) / (1 - ON);
      this.at.lerpVectors(stroke.from, stroke.to, k * k * (3 - 2 * k));
      // Off the fur on the way back.
      if (!down) this.at.addScaledVector(UP, Math.sin(((t - ON) / (1 - ON)) * Math.PI) * (stroke.tall ? 0 : 0.05));
    }
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    upper.updateWorldMatrix(true, true);
    hand.getWorldPosition(_wrist);
    upper.getWorldPosition(_a);
    _fwd.subVectors(this.at, _a).setY(0).normalize();
    if (stroke.under) {
      _fingers.copy(_fwd).addScaledVector(UP, 0.35).normalize();
      _palm.copy(UP).addScaledVector(_fwd, 0.2).normalize();
    } else if (stroke.tall) {
      _fingers.copy(_fwd).multiplyScalar(0.5).addScaledVector(UP, 0.87).normalize();
      _palm.copy(_fwd).addScaledVector(UP, -0.35).normalize();
    } else {
      _fingers.copy(_fwd).addScaledVector(UP, -0.3).normalize();
      _palm.set(0, -1, 0).addScaledVector(_fwd, -0.1).normalize();
    }
    _goal.copy(this.at).addScaledVector(_fingers, -PALM).addScaledVector(_palm, -THICK);
    // Too far for the arm: the back comes down with it, and up again when there is no need.
    lower.getWorldPosition(_b);
    const arm = _a.distanceTo(_b) + _b.distanceTo(_wrist);
    this.bend = Math.min(MOST_BEND, Math.max(0, this.bend + (_a.y - _goal.y > 0.2 ? _a.distanceTo(_goal) - arm * 0.96 : -0.1) * 14 * dt));
    _goal.lerpVectors(_wrist, _goal, w);
    hand.getWorldQuaternion(_was);
    reach(upper, lower, hand, _goal, _pole.set(0.7, -0.6, -0.3).normalize().applyQuaternion(_root));
    if (!index || !middle || !pinky) return;
    // Which way fingers and palm look now; then to where they should, by as much as the hand has arrived.
    hand.getWorldPosition(_wrist);
    middle.getWorldPosition(_a).sub(_wrist).normalize();
    index.getWorldPosition(_b);
    pinky.getWorldPosition(_c);
    _b.sub(_c);
    _palm.normalize();
    const now = _goal.crossVectors(_a, _b).normalize();
    frame(_a, now, _have);
    frame(_fingers, _palm, _want);
    _want.multiply(_have.invert());
    hand.getWorldQuaternion(_have);
    _want.multiply(_have);
    setWorld(hand, _was.slerp(_want, w));
  }
}
