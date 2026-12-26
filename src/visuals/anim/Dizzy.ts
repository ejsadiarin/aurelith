/**
 * Stunned: the upper body goes round in a small circle over the hips, the head
 * a little behind it; feet, arms and weapon stay with the clip. Goes on top of
 * whatever plays, on the heroes and on the Hollow alike (one skeleton, UAL names).
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';

/** Radians a second of the circle. */
const PACE = 3.6;
/** How far each bone leans out (radians), and how far it runs behind the hips. */
const BENT = [['spine_01', 0.07, 0], ['spine_02', 0.07, 0.15], ['spine_03', 0.06, 0.3], ['neck_01', 0.09, 0.7], ['Head', 0.15, 1]] as const;

export class DizzyPose {
  /** 0 steady … 1 reeling. */
  weight = 0;
  private readonly bent: { bone: THREE.Object3D; far: number; lag: number; was: THREE.Quaternion }[] = [];
  private laid = false;

  constructor(bone: (name: string) => THREE.Object3D | undefined) {
    for (const [name, far, lag] of BENT) {
      const b = bone(name);
      if (b) this.bent.push({ bone: b, far, lag, was: new THREE.Quaternion() });
    }
  }

  /** Give the bones back as the clip had them. Before the clip moves on, where it does not write every bone every frame. */
  lift(): void {
    if (!this.laid) return;
    this.laid = false;
    for (const { bone, was } of this.bent) bone.quaternion.copy(was);
  }

  lay(dt: number, on: boolean, clock: number): void {
    this.weight = damp(this.weight, on ? 1 : 0, on ? 7 : 5, dt);
    if (this.weight < 0.01) return;
    this.laid = true;
    for (const { bone, far, lag, was } of this.bent) {
      was.copy(bone.quaternion);
      const a = clock * PACE - lag;
      // Hanging forward a little, so it reads as faint, not as a dance.
      bone.rotateX(this.weight * far * (0.45 + Math.cos(a)));
      bone.rotateZ(this.weight * far * Math.sin(a));
    }
  }
}
