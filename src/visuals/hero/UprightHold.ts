/** Eases a held staff or bow toward upright, so it doesn't swing with every arm pump (#10). */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import type { Upright } from './procedural/Gear';

const _hand = new THREE.Quaternion();
const _rigid = new THREE.Quaternion();
const _upright = new THREE.Quaternion();

export class UprightHold {
  private weight = 0;

  update(dt: number, upright: Upright | undefined, graph: AnimGraph, root: THREE.Object3D): void {
    const hand = upright?.object.parent;
    if (!upright || !hand) return;
    const lying = graph.state === 'death' || graph.state === 'knockdown';
    const target = lying ? 0 : upright.weight * (graph.upperActive ? 0.3 : 1);
    this.weight = damp(this.weight, target, 8, dt);
    hand.getWorldQuaternion(_hand);
    _rigid.copy(_hand).multiply(upright.rest);
    root.getWorldQuaternion(_upright).multiply(upright.target);
    _rigid.slerp(_upright, this.weight);
    upright.object.quaternion.copy(_hand.invert()).multiply(_rigid);
  }
}
