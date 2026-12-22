/**
 * Eases what is held toward its carry angle in character space, so a staff or a
 * long haft doesn't swing with every arm pump (#10), and lays weapons flat
 * beside a fallen hero (#88).
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import type { Arm } from './procedural/Arms';
import type { Upright } from './procedural/Gear';

const _hand = new THREE.Quaternion();
const _rigid = new THREE.Quaternion();
const _upright = new THREE.Quaternion();
const _flat = new THREE.Quaternion();
const _none = new THREE.Quaternion();
const _shaft = new THREE.Vector3();
const _level = new THREE.Vector3();

export class UprightHold {
  private weight = 0;
  private laid = 0;

  /** `taken` is how far a two-handed stance has the arms: the hand is already where it should be. */
  update(dt: number, arm: Arm, graph: AnimGraph, root: THREE.Object3D, taken: number): void {
    const lying = graph.state === 'death' || graph.state === 'knockdown';
    const weight = arm.uprights[0]?.weight ?? 0;
    const target = lying ? 0 : weight * (graph.upperActive ? 0.3 : 1);
    this.weight = damp(this.weight, target, 8, dt);
    this.laid = damp(this.laid, lying ? 1 : 0, 6, dt);
    for (const held of arm.held) {
      const hand = held.object.parent;
      if (!hand) continue;
      let upright: Upright | undefined;
      for (const candidate of arm.uprights) if (candidate.object === held.object) upright = candidate;
      const carried = upright ? this.weight * (1 - taken) : 0;
      if (carried < 0.001 && this.laid < 0.001) {
        held.object.quaternion.copy(held.rest);
        continue;
      }
      hand.getWorldQuaternion(_hand);
      _rigid.copy(_hand).multiply(held.rest);
      if (upright && carried > 0) {
        root.getWorldQuaternion(_upright).multiply(upright.target);
        _rigid.slerp(_upright, carried);
      }
      if (this.laid >= 0.001) {
        _shaft.set(0, 1, 0).applyQuaternion(_rigid);
        _level.set(_shaft.x, 0, _shaft.z);
        if (_level.lengthSq() < 1e-6) _level.set(1, 0, 0);
        _flat.setFromUnitVectors(_shaft, _level.normalize()).slerp(_none, 1 - this.laid);
        _rigid.premultiply(_flat);
      }
      held.object.quaternion.copy(_hand.invert()).multiply(_rigid);
    }
  }
}
