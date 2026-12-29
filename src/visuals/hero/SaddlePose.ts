import * as THREE from 'three';
import { BonePose, X, Z } from './BonePose';

/** What the horse under the hero is doing (`PlayerController`). */
export interface Saddle {
  /** On the horse, or on the way up; false from the moment they get off. */
  mounted: boolean;
  /** 0 on foot … 1 seated. */
  weight: number;
  /** Its speed over a gallop, 0…1. */
  pace: number;
  /** Lean into a bend, rad. */
  bend: number;
  /** The back's rise and fall just now, −1…1. */
  swing: number;
  /** Left and right hand, from the hero's own place (written by the pose). */
  hands: [THREE.Vector3, THREE.Vector3];
}

const _a = new THREE.Vector3();
const _dir = new THREE.Vector3();
/** How the left forearm rises over a katana's hilt; more as the back bends at a gallop. */
const OVER_HILT = 0.14;

/**
 * #239: a hero in the saddle. Thighs along the horse's sides, heels down, hands
 * low at the reins, the back upright at a walk and bent over the neck at a
 * gallop, giving with every stride. Goes on over whatever the legs did, and
 * before the weapons are put in their places (#247).
 */
export class SaddlePose extends BonePose {
  /** `hilt`: the sword at the left hip. A longsword's stands where that elbow would be, a katana's points at the hand, which goes over it. */
  lay(saddle: Saddle, root: THREE.Object3D, hilt: 'katana' | 'longsword' | null = null): void {
    const w = saddle.weight * saddle.weight * (3 - 2 * saddle.weight);
    if (w < 0.004) return;
    this.begin(root);
    const { pace, swing } = saddle;
    this.turn('pelvis', X, (-0.1 + 0.16 * pace + swing * 0.05) * w);
    this.turn('spine_01', X, (0.04 + 0.2 * pace - swing * 0.04) * w);
    this.turn('spine_02', X, (0.02 + 0.17 * pace - swing * 0.03) * w);
    this.turn('spine_01', Z, -saddle.bend * 0.5 * w);
    this.turn('neck_01', X, -0.26 * pace * w);
    this.turn('Head', X, (-0.18 * pace + swing * 0.02) * w);
    for (const side of ['l', 'r'] as const) {
      const s = this.sideOf(`thigh_${side}`);
      this.aim(`thigh_${side}`, `calf_${side}`, _dir.set(s * 0.66, -0.56 + swing * 0.03, 0.62), w);
      this.aim(`calf_${side}`, `foot_${side}`, _dir.set(s * 0.07, -0.92, -0.3 - 0.2 * pace), w);
      this.aim(`foot_${side}`, `ball_${side}`, _dir.set(s * 0.2, -0.22, 0.95), w);
      this.aim(`upperarm_${side}`, `lowerarm_${side}`, _dir.set(s * (hilt === 'longsword' && side === 'l' ? 0.5 : 0.3), -0.9, 0.22 + 0.3 * pace), w);
      this.aim(`lowerarm_${side}`, `hand_${side}`, _dir.set(-s * 0.34, (hilt === 'katana' && side === 'l' ? OVER_HILT + 0.56 * pace : -0.2 - 0.12 * pace) + swing * 0.05, 0.92), w);
      // The bones' sides: +x is the body's left, as on the horse.
      this.bones.get(`hand_${side}`)?.getWorldPosition(saddle.hands[s > 0 ? 0 : 1]).sub(root.getWorldPosition(_a));
    }
  }
}
