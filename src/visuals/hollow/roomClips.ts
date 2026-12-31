/**
 * #286: what people do in a room, as clips made here from numbers, like a knight's watch (`guardClips.ts`): they sit and talk with
 * their hands, drink, lean on the table, perch on a stool at the bar, wipe a counter. Baked onto each body's own proportions. The
 * hips rest over the body's own place, `SEAT` over the floor it is set down on; whoever sits higher is set down higher.
 */
import * as THREE from 'three';
import type { Seat } from '../hero/RestPose';
import { Drill } from './guardClips';

export const ROOM_POSE = { talk: 'Room_Talk', drink: 'Room_Drink', lean: 'Room_Lean', perch: 'Room_Perch', serve: 'Room_Serve' } as const;
export type RoomPose = keyof typeof ROOM_POSE;

/** The board of a chair or a bench over the floor, and the one of a stool at the bar, metres. */
export const SEAT = { low: 0.475, high: 0.76 } as const;
/** The hips' joint over the board; a table's top over it; a counter's over the floor. */
const HIPS = 0.1;
const TABLE = 0.302;
const COUNTER = 1.08;

const LONG = 9;
const FRAMES = 54;

const ease = (a: number, b: number, v: number): number => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const held = (t: number, from: number, to: number, soft = 0.9): number => ease(from, from + soft, t) * (1 - ease(to - soft, to, t));

const sitting = (high: boolean, lean: number): Seat => ({
  turns: { pelvis: [high ? -0.04 : -0.08, 0, 0], spine_01: [lean * 0.4, 0, 0], spine_02: [0.05 + lean * 0.4, 0, 0], spine_03: [lean * 0.3, 0, 0], neck_01: [-lean * 0.35, 0, 0] },
  limbs: {
    thigh_l: ['calf_l', 0.14, high ? -0.38 : -0.08, 1], calf_l: ['foot_l', 0.02, -1, high ? -0.12 : 0.1], foot_l: ['ball_l', 0.14, -0.45, 1],
    thigh_r: ['calf_r', -0.16, high ? -0.44 : -0.08, 1], calf_r: ['foot_r', -0.02, -1, high ? -0.2 : -0.06], foot_r: ['ball_r', -0.16, -0.45, 1],
  },
});
const STANDING: Seat = {
  turns: { spine_01: [0.05, 0, 0], spine_02: [0.06, 0, 0], spine_03: [0.04, 0, 0], neck_01: [0.06, 0, 0] },
  limbs: {
    thigh_l: ['calf_l', 0.07, -1, 0.02], calf_l: ['foot_l', 0.03, -1, -0.03], foot_l: ['ball_l', 0.2, -0.5, 0.9],
    thigh_r: ['calf_r', -0.07, -1, 0.02], calf_r: ['foot_r', -0.03, -1, -0.03], foot_r: ['ball_r', -0.2, -0.5, 0.9],
  },
};

/** Writes the poses into `clips`. `scale`: metres a unit of the model is. */
export function roomClips(model: THREE.Object3D, bones: ReadonlyMap<string, THREE.Bone>, clips: Map<string, THREE.AnimationClip>, idle: string, scale: number): void {
  const was = [...bones.values()].map((b) => [b, b.quaternion.clone(), b.position.clone()] as const);
  const drill = new Drill(model, bones);
  const fingers = clips.get(idle) ?? null;
  const u = 1 / scale;
  const pelvis = bones.get('pelvis') as THREE.Bone;
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const _w = v(0, 0, 0);

  /** A hand at (x, y, z) metres from the body's place, its own direction, the way its back looks, how far it is closed. */
  const hand = (side: 'l' | 'r', at: THREE.Vector3, along: THREE.Vector3, back: THREE.Vector3, fist: number, elbow = v(side === 'l' ? 1 : -1, -0.55, -0.25)): void => {
    drill.reach(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, at.multiplyScalar(u), elbow);
    drill.hand(side, along, back);
    drill.fist(side, fist);
  };

  const POSES: Readonly<Record<RoomPose, (t: number) => void>> = {
    talk: (t) => {
      const top = sit(false, 0.04 + 0.03 * Math.sin((t / LONG) * Math.PI * 2), t, 0.34 * held(t, 0.4, 4.6) - 0.4 * held(t, 4.8, 8.8), 0.05 * Math.sin(t * 2.0944) * held(t, 0.4, 4.6));
      // The right hand tells the story, the left lies by the plate.
      const k = held(t, 0.6, 7.6, 1.1);
      const [x, y, z] = [-0.2 - 0.05 * Math.sin(t * 1.3963), top + 0.05 + k * (0.15 + 0.05 * Math.sin(t * 2.8)), 0.36 + 0.05 * Math.sin(t * 1.9)];
      hand('r', v(x, y, z), v(0.25, 0.1 + 0.35 * k, 1), v(-0.7 - 0.3 * k, 0.75 - 1.1 * k, 0.1), 0.25 - 0.1 * k);
      hand('l', v(0.17, top + 0.035, 0.36), v(-0.5, -0.02, 1), v(0.1, 1, 0.05), 0.18);
    },
    drink: (t) => {
      const k = held(t, 2.2, 5.9, 1.2);
      const top = sit(false, 0.06 - 0.07 * k, t, 0.36 * held(t, 0, 2.2) - 0.36 * held(t, 6, 9), -0.16 * held(t, 3.2, 5.4, 0.7));
      sip(top, k);
      hand('l', v(0.18, top + 0.035, 0.34), v(-0.6, -0.02, 1), v(0.1, 1, 0.05), 0.2);
    },
    lean: (t) => {
      const top = sit(false, 0.2, t, 0.28 * held(t, 1, 4) - 0.32 * held(t, 5, 8.4), 0.06);
      hand('l', v(-0.02, top + 0.04, 0.33), v(-1, -0.02, 0.35), v(0.1, 1, 0.1), 0.2);
      hand('r', v(0.04, top + 0.065, 0.38), v(1, -0.02, 0.3), v(-0.1, 1, 0.1), 0.2);
    },
    perch: (t) => {
      const k = held(t, 4.4, 8, 1.2);
      const top = sit(true, 0.12 - 0.12 * k, t, 0.5 * held(t, 0.5, 3.9), -0.16 * held(t, 5.4, 7.4, 0.7));
      sip(top, k);
      hand('l', v(0.12, top + 0.04, 0.34), v(-0.9, -0.02, 0.5), v(0.1, 1, 0.1), 0.25);
    },
    serve: (t) => {
      drill.toBind(fingers);
      drill.seat(STANDING);
      drill.settle(0.012 * Math.sin((t / LONG) * Math.PI * 2));
      drill.breathe(Math.sin((t / LONG) * Math.PI * 6));
      const up = held(t, 5.2, 8.6);
      drill.look(0.3 * held(t, 5.4, 8.4), 0.32 * (1 - up));
      // Round and round on the wood; now and then a look into the room.
      const a = t * 2.0944;
      hand('r', v(-0.14 + 0.1 * Math.cos(a), COUNTER + 0.045, 0.4 + 0.06 * Math.sin(a)), v(0.35, -0.05, 1), v(0, 1, 0.05), 0.12);
      hand('l', v(0.2, COUNTER + 0.04, 0.3), v(-0.35, -0.1, 1), v(0.15, 1, 0.1), 0.2);
    },
  };

  /** Down on the seat; returns the height of the table before them. */
  function sit(high: boolean, lean: number, t: number, yaw: number, down: number): number {
    const board = high ? SEAT.high : SEAT.low;
    drill.toBind(fingers);
    pelvis.position.copy((pelvis.parent as THREE.Object3D).worldToLocal(_w.set(0, (board + HIPS) * u, 0)));
    pelvis.updateWorldMatrix(false, true);
    drill.seat(sitting(high, lean));
    drill.breathe(Math.sin((t / LONG) * Math.PI * 6));
    drill.look(yaw, down);
    return board + TABLE;
  }

  /** The right hand round a mug: on the table (0) … at the mouth (1). */
  function sip(top: number, k: number): void {
    const mouth = drill.at('Head', v(0, 0, 0)).multiplyScalar(scale).add(v(-0.045, -0.035, 0.155));
    const at = v(-0.17, top + 0.075, 0.37).lerp(mouth, k);
    at.z += 0.07 * Math.sin(Math.PI * k);
    hand('r', at, v(0.3 + 0.45 * k, 0.02 + 0.62 * k, 1 - 0.4 * k), v(-1, 0.02, 0.3 + 0.3 * k), 0.62, v(-1, -0.75, 0));
  }

  for (const name of Object.keys(ROOM_POSE) as RoomPose[]) {
    if (clips.has(ROOM_POSE[name])) continue;
    const times = Array.from({ length: FRAMES + 1 }, (_, i) => (i / FRAMES) * LONG);
    const names = [...bones.keys()];
    const turns = names.map(() => new Float32Array((FRAMES + 1) * 4));
    const hips = new Float32Array((FRAMES + 1) * 3);
    times.forEach((t, i) => {
      POSES[name](t);
      names.forEach((bone, k) => bones.get(bone)!.quaternion.toArray(turns[k], i * 4));
      pelvis.position.toArray(hips, i * 3);
    });
    clips.set(ROOM_POSE[name], new THREE.AnimationClip(ROOM_POSE[name], LONG, [
      ...names.map((bone, k) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, turns[k] as unknown as number[])),
      new THREE.VectorKeyframeTrack('pelvis.position', times, hips as unknown as number[]),
    ]));
  }
  for (const [bone, q, p] of was) {
    bone.quaternion.copy(q);
    bone.position.copy(p);
  }
  model.updateMatrixWorld(true);
}

/** The bones a clip names, of a model prepared by `AnimeKit`. */
export function clipBones(model: THREE.Object3D, clip: THREE.AnimationClip | undefined): Map<string, THREE.Bone> {
  const out = new Map<string, THREE.Bone>();
  for (const track of clip?.tracks ?? []) {
    const name = track.name.split('.')[0];
    const bone = out.has(name) ? null : model.getObjectByName(name);
    if (bone) out.set(name, bone as THREE.Bone);
  }
  return out;
}
