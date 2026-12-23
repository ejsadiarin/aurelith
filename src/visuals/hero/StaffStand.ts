/**
 * A hero who stands still holds a long shaft out beside them, its foot on the
 * ground (#132). The clips let the arm hang, which put the staff through the
 * arm, the hip and the coat. Runs before `UprightHold`, which then finds the
 * shaft already upright.
 */
import * as THREE from 'three';
import type { WeaponFamily } from '../../game/builds';
import { damp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import { reach, setWorld } from './WeaponPose';
import type { Held } from './procedural/Arms';

const _root = new THREE.Quaternion();
const _at = new THREE.Vector3();
const _goal = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _hand = new THREE.Quaternion();
const _was = new THREE.Quaternion();
const _shaft = new THREE.Vector3();
const _up = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _none = new THREE.Quaternion();

/** Of the arm's length: how far out, down and forward of the shoulder the hand holds it. */
const REST: Record<'seraphine' | 'elian', [out: number, down: number, ahead: number]> = {
  seraphine: [0.6, 0.5, 0.36],
  elian: [0.62, 0.48, 0.46],
};
/** How far the shaft may slide through the hand to stand on the ground, m. */
const SLIDE = 0.55;

export class StaffStand {
  weight = 0;
  private readonly length: number;
  private readonly home = new Map<THREE.Object3D, { at: THREE.Vector3; foot: number }>();

  constructor(
    private readonly hero: 'seraphine' | 'elian',
    private readonly upper: THREE.Bone,
    private readonly lower: THREE.Bone,
    private readonly hand: THREE.Bone,
  ) {
    const at = (b: THREE.Object3D): THREE.Vector3 => b.getWorldPosition(new THREE.Vector3());
    this.length = at(upper).distanceTo(at(lower)) + at(lower).distanceTo(at(hand));
  }

  private homeOf(object: THREE.Object3D): { at: THREE.Vector3; foot: number } {
    let home = this.home.get(object);
    if (!home) {
      // The lowest point of the shaft along its own axis.
      let foot = 0;
      object.updateWorldMatrix(true, true);
      const inverse = object.matrixWorld.clone().invert();
      const box = new THREE.Box3();
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.computeBoundingBox();
        box.copy(mesh.geometry.boundingBox as THREE.Box3).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
        foot = Math.min(foot, box.min.y);
      });
      home = { at: object.position.clone(), foot };
      this.home.set(object, home);
    }
    return home;
  }

  /** `taken`: how far a two-handed stance or a swing has the arms already. */
  update(dt: number, held: Held | undefined, family: WeaponFamily, graph: AnimGraph, root: THREE.Object3D, speed: number, taken: number): void {
    const long = family === 'staff' || family === 'spear';
    const quiet = long && (graph.state === 'loco' || graph.state === 'fidget' || graph.state === 'land' || graph.state === 'interact') && !graph.upperActive;
    const want = quiet ? (1 - taken) * (1 - THREE.MathUtils.smoothstep(speed, 0.6, 3.4)) : 0;
    this.weight = damp(this.weight, want, want < this.weight ? 13 : 7, dt);
    if (!held) return;
    const object = held.object;
    const home = this.homeOf(object);
    if (this.weight < 0.002 || !long) {
      if (long) object.position.copy(home.at);
      return;
    }
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    this.hand.updateWorldMatrix(true, false);
    this.hand.getWorldPosition(_at);
    const [out, down, ahead] = REST[this.hero];
    this.upper.getWorldPosition(_goal).add(_pole.set(-out, -down, ahead).multiplyScalar(this.length).applyQuaternion(_root));
    // Swung round in front of the hip, not through it.
    _goal.lerpVectors(_at, _goal, w).add(_pole.set(-0.09, 0, 0.05).multiplyScalar(Math.sin(Math.PI * w)).applyQuaternion(_root));
    this.hand.getWorldQuaternion(_was);
    reach(this.upper, this.lower, this.hand, _goal, _pole.set(-0.75, -0.55, -0.35).normalize().applyQuaternion(_root));
    // The fist turns with the forearm, then the wrist brings the shaft upright.
    this.hand.getWorldQuaternion(_hand);
    _shaft.set(0, 1, 0).applyQuaternion(_was.copy(_hand).multiply(held.rest));
    _up.set(-0.09, 1, 0.03).normalize().applyQuaternion(_root);
    _turn.setFromUnitVectors(_shaft, _up).slerp(_none, 1 - w);
    setWorld(this.hand, _hand.premultiply(_turn));

    // The foot of the shaft on the ground under it.
    const scale = object.getWorldScale(_pole).y;
    this.hand.getWorldPosition(_at);
    const foot = root.getWorldPosition(_goal).y - _at.y;
    const slide = THREE.MathUtils.clamp(foot / _up.y / scale - home.foot, -SLIDE, SLIDE) * w;
    _shaft.set(0, slide, 0).applyQuaternion(held.rest);
    object.position.copy(home.at).add(_shaft);
  }
}
