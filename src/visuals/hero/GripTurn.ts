/**
 * The left of two blades turned over in the grip (#176) while its hand casts, so
 * the point leads away from the body (`SwingSpec.turned`). Runs when the arms
 * are final and the carry has set the blade.
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import type { Held } from './procedural/Arms';
import type { SwingState } from './WeaponPose';

const _turn = new THREE.Quaternion();
const _flat = new THREE.Vector3(0, 0, 1);

export class GripTurn {
  private over = 0;

  update(dt: number, held: Held | undefined, swing: SwingState | null): void {
    this.over = damp(this.over, held && swing?.path.spec.turned ? 1 : 0, 16, dt);
    if (this.over < 0.002) this.over = 0;
    else held?.object.quaternion.multiply(_turn.setFromAxisAngle(_flat, Math.PI * this.over));
  }
}
