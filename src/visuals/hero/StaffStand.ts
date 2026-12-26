/**
 * A hero who stands still holds a long shaft out beside them, its foot on the
 * ground (#132). The clips let the arm hang, which put the staff through the
 * arm, the hip and the coat. Runs before `UprightHold`, which then finds the
 * shaft already upright.
 */
import * as THREE from 'three';
import type { WeaponFamily } from '../../game/builds';
import { spring, stepSpring } from '../anim/springs';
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
  seraphine: [0.4, 0.64, 0.38],
  elian: [0.42, 0.64, 0.42],
};
/** Her arm hangs against the skirt: a wand is held a little out and forward, or its grip goes through the leg (#152). */
const WAND: [out: number, down: number, ahead: number] = [0.34, 0.74, 0.42];
/** Which way each points, in hero space: the shaft upright, the wand at its carry angle (`Arms.CARRY`). */
const SHAFT_UP = new THREE.Vector3(-0.03, 1, 0.02).normalize();
const WAND_UP = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(0.75, 0, 0.15));
/** How far the shaft may slide through the hand to stand on the ground, m. */
const SLIDE = 0.55;

/** How quickly the arm goes out to its hold and leaves it, Hz: springs, so it neither starts nor stops with a jerk. */
const TAKE = { long: 1.75, wand: 0.9 };
const LEAVE = { long: 2.4, wand: 1.7 };

export class StaffStand {
  private readonly held = spring();
  /** How far the shaft is slid through the hand now, m. */
  private slide = 0;
  private readonly length: number;
  private readonly arm: readonly THREE.Bone[];
  /** The clip's own pose of the arm this frame. */
  private readonly clip = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly home = new Map<THREE.Object3D, { at: THREE.Vector3; foot: number }>();

  constructor(
    private readonly hero: 'seraphine' | 'elian',
    private readonly upper: THREE.Bone,
    private readonly lower: THREE.Bone,
    private readonly hand: THREE.Bone,
  ) {
    this.arm = [upper, lower, hand];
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

  get weight(): number {
    return THREE.MathUtils.clamp(this.held.x, 0, 1);
  }

  /** `taken`: how far a two-handed stance or a swing has the arms already. */
  update(dt: number, held: Held | undefined, family: WeaponFamily, graph: AnimGraph, root: THREE.Object3D, speed: number, taken: number): void {
    const long = family === 'staff' || family === 'spear';
    const wand = family === 'wand' && this.hero === 'seraphine';
    const quiet = (long || (wand && !graph.relaxed)) && (graph.state === 'loco' || graph.state === 'fidget' || graph.state === 'land' || graph.state === 'interact') && !graph.upperActive;
    const want = quiet ? (1 - taken) * (1 - THREE.MathUtils.smoothstep(speed, 0.6, 3.4)) : 0;
    this.slide = 0;
    // A swing that has the arms already leads them: let go sooner, or two hands pull.
    const hz = want >= this.held.x ? TAKE : LEAVE;
    stepSpring(this.held, want, long && taken > 0.1 && hz === LEAVE ? 4.5 : hz[wand ? 'wand' : 'long'], 1, dt);
    if (!held) return;
    const object = held.object;
    const home = this.homeOf(object);
    if (this.weight < 0.002 || !(long || wand)) {
      if (long) object.position.copy(home.at);
      return;
    }
    const w = this.weight;
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    this.hand.updateWorldMatrix(true, false);
    this.hand.getWorldPosition(_at);
    const [out, down, ahead] = wand ? WAND : REST[this.hero];
    this.upper.getWorldPosition(_goal).add(_pole.set(-out, -down, ahead).multiplyScalar(this.length).applyQuaternion(_root));
    // Swung round in front of the hip, not through it.
    _goal.lerpVectors(_at, _goal, w).add(_pole.set(-0.09, 0, 0.05).multiplyScalar(Math.sin(Math.PI * w)).applyQuaternion(_root));
    const arm = this.arm;
    for (let i = 0; i < 3; i++) this.clip[i].copy(arm[i].quaternion);
    this.hand.getWorldQuaternion(_was);
    reach(this.upper, this.lower, this.hand, _goal, _pole.set(-0.45, -0.5, -0.75).normalize().applyQuaternion(_root));
    // The fist turns with the forearm, then the wrist brings the shaft upright.
    this.hand.getWorldQuaternion(_hand);
    _shaft.set(0, 1, 0).applyQuaternion(_was.copy(_hand).multiply(held.rest));
    _up.copy(wand ? WAND_UP : SHAFT_UP).applyQuaternion(_root);
    _turn.setFromUnitVectors(_shaft, _up).slerp(_none, 1 - w);
    setWorld(this.hand, _hand.premultiply(_turn));
    // The elbow's own way round comes in with the pose: taken whole from the first frame, the arm snapped into it.
    const own = 1 - THREE.MathUtils.smoothstep(this.weight, 0, 0.6);
    if (own > 0) {
      for (let i = 0; i < 3; i++) arm[i].quaternion.slerp(this.clip[i], own);
      this.upper.updateWorldMatrix(false, true);
    }

    if (wand) return;
    // The foot of the shaft on the ground under it.
    const scale = object.getWorldScale(_pole).y;
    this.hand.getWorldPosition(_at);
    const foot = root.getWorldPosition(_goal).y - _at.y;
    const slide = THREE.MathUtils.clamp(foot / _up.y / scale - home.foot, -SLIDE, SLIDE) * w;
    this.slide = slide;
    this.seat(held);
  }

  /** Call again once the shaft's turn is final: it is slid along itself, or it leaves the fist (#152). */
  seat(held: Held | undefined): void {
    if (!held || this.slide === 0) return;
    const { object } = held;
    object.position.copy(this.homeOf(object).at).add(_shaft.set(0, this.slide, 0).applyQuaternion(object.quaternion));
  }
}
