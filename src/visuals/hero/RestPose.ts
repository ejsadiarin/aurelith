import * as THREE from 'three';
import { BonePose, X, Z } from './BonePose';

/** Where the hero has sat or lain down (`EncounterDirector`). */
export interface Rest {
  kind: 'sit' | 'lie';
  /** 0 on their feet … 1 settled. */
  weight: number;
  /** The place of the hips, in the world. */
  readonly at: THREE.Vector3;
  /** #276: a pose of its own in place of the plain sitting one. */
  seat?: Seat;
}

/** A way to sit, as numbers: how far each bone of the trunk turns (about the body's x, y, z, radians), and where each limb points
 * (the body's axes: +x its left, +y up, +z ahead). Laid in the order they stand here. */
export interface Seat {
  turns: Record<string, readonly [number, number, number]>;
  limbs: Record<string, readonly [child: string, x: number, y: number, z: number]>;
}

/** From one way to sit to another; `out` starts as a copy of `a`, both name the same bones. */
export function seatBetween(a: Seat, b: Seat, k: number, out: Seat): Seat {
  for (const name in out.turns) {
    const [p, q, o] = [a.turns[name], b.turns[name], out.turns[name] as [number, number, number]];
    for (let i = 0; i < 3; i++) o[i] = p[i] + (q[i] - p[i]) * k;
  }
  for (const name in out.limbs) {
    const [p, q, o] = [a.limbs[name], b.limbs[name], out.limbs[name] as [string, number, number, number]];
    for (let i = 1; i < 4; i++) o[i] = (p[i] as number) + ((q[i] as number) - (p[i] as number)) * k;
  }
  return out;
}

const _dir = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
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
    if (rest.seat) this.take(rest.seat, w);
    else if (rest.kind === 'sit') this.sit(w);
    else this.lie(w);
  }

  private take(seat: Seat, w: number): void {
    for (const name in seat.turns) {
      const [x, y, z] = seat.turns[name];
      this.turn(name, Y, y * w);
      this.turn(name, X, x * w);
      this.turn(name, Z, z * w);
    }
    for (const name in seat.limbs) {
      const [child, x, y, z] = seat.limbs[name];
      this.aim(name, child, _dir.set(x, y, z), w);
    }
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
