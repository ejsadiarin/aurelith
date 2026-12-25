/**
 * The katana's scabbard (#83): it hangs at the left hip (#95), and while a skill says
 * the blade is home (`SwingSpec.sheathed`) it follows the blade, so the two
 * always fit however the hips turn. Built in the katana's own frame.
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import type { Arm } from './procedural/Arms';
import type { SwingState } from './WeaponPose';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _way = new THREE.Vector3();
const _rest = new THREE.Vector3();
const _s = new THREE.Vector3();

export class ScabbardHold {
  private home = 0;

  /** Call when both arms are final. */
  update(dt: number, arm: Arm, swing: SwingState | null): void {
    const scabbard = arm.scabbard;
    const hip = scabbard?.object.parent; // its rest place
    if (!scabbard || !hip || scabbard.busy) return;
    const sheathed = swing !== null && swing.time < (swing.path.spec.sheathed ?? 0);
    if (!sheathed && this.home < 0.002) {
      this.home = 0;
      scabbard.object.position.copy(scabbard.position);
      scabbard.object.quaternion.copy(scabbard.rest);
      return;
    }
    const blade = arm.held[0].object;
    blade.updateWorldMatrix(true, false);
    hip.updateWorldMatrix(true, false);
    _m.copy(hip.matrixWorld).invert().multiply(blade.matrixWorld).decompose(_p, _q, _s);
    // It waits at the hip until the blade comes round to it: never waved about on the way.
    const near = _way.set(0, 1, 0).applyQuaternion(_q).dot(_rest.set(0, 1, 0).applyQuaternion(scabbard.rest)) > 0.72;
    this.home = damp(this.home, sheathed && near ? 1 : 0, near ? 40 : 60, dt);
    scabbard.object.position.lerpVectors(scabbard.position, _p, this.home);
    scabbard.object.quaternion.slerpQuaternions(scabbard.rest, _q, this.home);
  }
}
