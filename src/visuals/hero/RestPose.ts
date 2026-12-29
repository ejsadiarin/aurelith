import * as THREE from 'three';
import { BonePose, X } from './BonePose';

/** Where the hero has sat or lain down (`EncounterDirector`). */
export interface Rest {
  kind: 'sit' | 'lie';
  /** 0 on their feet … 1 settled. */
  weight: number;
  /** The place of the hips, in the world. */
  readonly at: THREE.Vector3;
}

const _dir = new THREE.Vector3();
const _hips = new THREE.Vector3();

/**
 * #236: sitting on a couch, lying on a bed. The hips go to their place whatever the body's height; the rest is laid
 * over the idle clip, whose breath stays in the back.
 */
export class RestPose extends BonePose {
  lay(rest: Rest, root: THREE.Object3D): void {
    const w = rest.weight * rest.weight * (3 - 2 * rest.weight);
    const hips = this.bones.get('pelvis');
    if (w < 0.004 || !hips?.parent) return;
    this.begin(root);
    hips.getWorldPosition(_hips).lerp(rest.at, w);
    hips.position.copy(hips.parent.worldToLocal(_hips));
    hips.updateWorldMatrix(false, true);
    if (rest.kind === 'sit') this.sit(w);
    else this.lie(w);
  }

  private sit(w: number): void {
    this.turn('pelvis', X, -0.16 * w);
    this.turn('spine_02', X, 0.1 * w);
    this.turn('neck_01', X, 0.05 * w);
    for (const side of ['l', 'r'] as const) {
      const s = this.sideOf(`thigh_${side}`);
      this.aim(`thigh_${side}`, `calf_${side}`, _dir.set(s * 0.1, -0.1, 1), w);
      this.aim(`calf_${side}`, `foot_${side}`, _dir.set(s * 0.02, -1, side === 'l' ? 0.12 : -0.02), w);
      this.aim(`foot_${side}`, `ball_${side}`, _dir.set(s * 0.14, -0.5, 1), w);
      this.aim(`upperarm_${side}`, `lowerarm_${side}`, _dir.set(s * 0.24, -0.95, 0.24), w);
      this.aim(`lowerarm_${side}`, `hand_${side}`, _dir.set(-s * 0.42, -0.34, 0.86), w);
      this.aim(`hand_${side}`, `middle_01_${side}`, _dir.set(-s * 0.3, -0.3, 0.9), w);
    }
  }

  /** On the back, the feet the way the body looked, one hand on the belly. */
  private lie(w: number): void {
    this.turn('pelvis', X, (-Math.PI / 2) * w);
    this.turn('neck_01', X, 0.2 * w);
    this.turn('Head', X, 0.12 * w);
    for (const side of ['l', 'r'] as const) {
      const s = this.sideOf(`thigh_${side}`);
      const over = side === 'l';
      this.aim(`thigh_${side}`, `calf_${side}`, _dir.set(s * 0.05, over ? 0.12 : 0, 1), w);
      this.aim(`calf_${side}`, `foot_${side}`, _dir.set(s * 0.03, over ? -0.14 : -0.02, 1), w);
      this.aim(`foot_${side}`, `ball_${side}`, _dir.set(s * 0.3, 0.7, 0.62), w);
      this.aim(`upperarm_${side}`, `lowerarm_${side}`, over ? _dir.set(s * 0.5, -0.08, 0.84) : _dir.set(s * 0.36, -0.1, 0.92), w);
      this.aim(`lowerarm_${side}`, `hand_${side}`, over ? _dir.set(-s * 0.86, 0.5, 0.2) : _dir.set(s * 0.06, 0, 1), w);
      this.aim(`hand_${side}`, `middle_01_${side}`, over ? _dir.set(-s * 0.95, -0.12, 0.1) : _dir.set(0, -0.05, 1), w);
    }
  }
}
