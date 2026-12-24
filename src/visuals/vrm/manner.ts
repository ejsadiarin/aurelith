/**
 * How each hero carries themselves (#132). Both play the same CC0 clips; a
 * manner reshapes every frame of them while they are retargeted, so it costs
 * nothing while the game runs. The feet are solved after it, so hips can sway
 * and settle without the soles leaving the ground.
 *
 * Hero space: facing +Z, the hero's left is +X.
 */
import * as THREE from 'three';
import { frame, type RestBone, type RestPose } from './retarget';

export type Side = 'l' | 'r';
type Axis = 'x' | 'y' | 'z';

export interface FootStyle {
  /** Where the ankle stands (hero space), or null for the clip's own place. */
  at: [x: number, z: number] | null;
  /** Added to the clip's own place, m. */
  dy: number;
  dz: number;
  /** Foot and knee turned outward (+), radians. */
  out: number;
  knee: number;
  /** Off the ground: how far below the hip the ankle hangs, of the leg's length, and the toes pointed (radians). */
  hang: number | null;
  point: number;
}

/** One frame of one clip, in the target's own bones, open to change. */
export class PoseFrame {
  clip = '';
  /** 0..1 through the clip, and seconds. */
  u = 0;
  time = 0;
  /** −1..1: which leg carries the body (+ the left) and which foot leads (+ the left). */
  load = 0;
  lead = 0;
  /** Width of the stance against the clip's. */
  stance = 1;
  readonly pelvis = new THREE.Vector3();
  readonly feet: Record<Side, FootStyle> = { l: { at: null, dy: 0, dz: 0, out: 0, knee: 0, hang: null, point: 0 }, r: { at: null, dy: 0, dz: 0, out: 0, knee: 0, hang: null, point: 0 } };
  private readonly groups: Record<string, THREE.Quaternion[]> = {};

  constructor(
    readonly world: ReadonlyMap<string, THREE.Quaternion>,
    private readonly rest: RestPose,
  ) {
    const pick = (test: RegExp): THREE.Quaternion[] => [...world].filter(([name]) => test.test(name)).map(([, q]) => q);
    const arm = (s: Side): string => `clavicle_${s}|upperarm_${s}|lowerarm_${s}|hand_${s}|(thumb|index|middle|ring|pinky)_0\\d_${s}`;
    const make = (name: string, parts: string): void => { this.groups[name] = pick(new RegExp(`^(${parts})$`)); };
    make('pelvis', 'pelvis');
    make('trunk', `spine_0\\d|neck_01|Head|${arm('l')}|${arm('r')}`);
    make('chest', `spine_03|neck_01|Head|${arm('l')}|${arm('r')}`);
    make('neck', 'neck_01|Head');
    make('head', 'Head');
    for (const s of ['l', 'r'] as const) {
      make(`shoulder_${s}`, arm(s));
      make(`arm_${s}`, arm(s).replace(`clavicle_${s}|`, ''));
      make(`forearm_${s}`, arm(s).replace(`clavicle_${s}|upperarm_${s}|`, ''));
      make(`hand_${s}`, arm(s).replace(`clavicle_${s}|upperarm_${s}|lowerarm_${s}|`, ''));
    }
  }

  begin(clip: string, time: number, duration: number): void {
    this.clip = clip;
    this.time = time;
    this.u = duration > 0 ? time / duration : 0;
    this.stance = 1;
    for (const foot of [this.feet.l, this.feet.r]) {
      foot.at = foot.hang = null;
      foot.dy = foot.dz = foot.out = foot.knee = foot.point = 0;
    }
  }

  /** Turn a part of the body, and all that hangs from it, about one of the hero's axes. */
  turn(part: string, axis: Axis, angle: number): void {
    _turn.setFromAxisAngle(AXES[axis], angle);
    for (const q of this.groups[part]) q.premultiply(_turn);
  }

  /** How far a bone has turned from rest. */
  private turned(name: string, out: THREE.Quaternion): THREE.Quaternion {
    return out.copy((this.rest.get(name) as RestBone).rotation).invert().premultiply(this.world.get(name) as THREE.Quaternion);
  }

  /** Where a joint above the waist is now. */
  at(name: string, out = new THREE.Vector3()): THREE.Vector3 {
    const path = ['pelvis', 'spine_01', 'spine_02', 'spine_03'];
    if (/Head|neck/.test(name)) path.push('neck_01', 'Head');
    else path.push(`clavicle_${name.slice(-1)}`, `upperarm_${name.slice(-1)}`);
    const bones = path.filter((b) => this.world.has(b));
    out.copy(this.pelvis);
    for (let i = 0; bones[i] !== name && i + 1 < bones.length; i++) {
      _step.copy((this.rest.get(bones[i + 1]) as RestBone).position).sub((this.rest.get(bones[i]) as RestBone).position);
      out.add(_step.applyQuaternion(this.turned(bones[i], _own)));
    }
    return out;
  }

  /** A point fixed to the hips. */
  onHips(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyQuaternion(this.turned('pelvis', _own)).add(this.pelvis);
  }

  /** Put a wrist at `goal`, its fingers along `fingers` and its palm toward `palm`; `w` blends from the clip. */
  hand(side: Side, goal: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, w: number): void {
    const get = (b: string): RestBone | undefined => this.rest.get(`${b}_${side}`);
    const [upper, lower, hand] = [get('upperarm'), get('lowerarm'), get('hand')];
    if (!upper || !lower || !hand || w <= 0) return;
    const toElbow = lower.position.clone().sub(upper.position);
    const toWrist = hand.position.clone().sub(lower.position);
    const [a, b] = [toElbow.length(), toWrist.length()];
    const shoulder = this.at(`upperarm_${side}`);
    const line = goal.clone().sub(shoulder);
    const d = THREE.MathUtils.clamp(line.length(), Math.abs(a - b) + 0.01, (a + b) * 0.985);
    line.normalize();
    const bend = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    const elbow = line.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    const wrist = line.multiplyScalar(d).sub(elbow);
    const upperTurn = new THREE.Quaternion().setFromUnitVectors(toElbow.normalize(), elbow.normalize());
    const lowerTurn = new THREE.Quaternion().setFromUnitVectors(toWrist.normalize().applyQuaternion(upperTurn), wrist.normalize()).multiply(upperTurn);
    // At rest the arm is held out sideways, the palm down.
    const out = new THREE.Vector3(side === 'l' ? 1 : -1, 0, 0);
    const handTurn = frame(fingers, palm).multiply(frame(out, new THREE.Vector3(0, -1, 0)).invert());
    const blend = (name: string, turn: THREE.Quaternion): void => {
      const own = this.rest.get(name);
      const q = this.world.get(name);
      if (own && q) q.slerp(turn.clone().multiply(own.rotation), w);
    };
    const before = (this.world.get(`hand_${side}`) as THREE.Quaternion).clone();
    blend(`upperarm_${side}`, upperTurn);
    blend(`lowerarm_${side}`, lowerTurn);
    blend(`hand_${side}`, handTurn);
    // The fingers keep the clip's own curl.
    const carried = before.invert().premultiply(this.world.get(`hand_${side}`) as THREE.Quaternion);
    for (const q of this.groups[`hand_${side}`]) if (q !== this.world.get(`hand_${side}`)) q.premultiply(carried);
  }
}

const AXES: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _turn = new THREE.Quaternion();
const _own = new THREE.Quaternion();
const _step = new THREE.Vector3();
const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export interface Manner {
  pose(f: PoseFrame): void;
  /** Clips of their own, made from another: name → source and length. */
  extra: Record<string, { from: string; seconds?: number }>;
  /** The idle once the weapon is put away, and what they do when left standing. */
  rest: string;
  fidgets: readonly string[];
  feel: Feel;
}

/** How the moving body answers (`AnimGraph`'s springs). */
export interface Feel {
  /** Lean into a turn and into a change of speed. */
  sway: number;
  push: number;
  /** Springs: quicker and firmer, or slower and softer. */
  pace: number;
  /** How deep a landing goes. */
  weight: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wave = (u: number, turns = 1, phase = 0): number => Math.sin((u * turns + phase) * Math.PI * 2);
const FORWARD_GAIT = /^(Walk|Jog_Fwd|Sprint|Walk_B|Jog_B)_Loop$/;
const GAIT = /^(Walk|Jog|Sprint)_/;
const STANDING = /^(Idle_Loop|Idle_Rest|Idle_Hair|Idle_Roll|Idle_Talking_Loop|Yes)$/;
const AIR = /^(Jump_Loop|NinjaJump_Idle_Loop)$/;

/** Seraphine: long lines, the weight on one hip, one foot before the other. */
const GRACE: Manner = {
  extra: { Idle_Rest: { from: 'Idle_Loop' }, Idle_Hair: { from: 'Idle_Loop', seconds: 3.4 } },
  rest: 'Idle_Rest',
  fidgets: ['Idle_Hair', 'Idle_Talking_Loop', 'Yes'],
  feel: { sway: 1.3, push: 0.8, pace: 0.86, weight: 0.75 },
  pose(f) {
    f.stance = 0.66;
    if (GAIT.test(f.clip)) {
      const run = f.clip.startsWith('Walk') ? 0 : f.clip.startsWith('Jog') ? 1 : 2;
      const ahead = FORWARD_GAIT.test(f.clip);
      const k = ahead ? 1 : 0.45;
      if (ahead) f.stance = [0.3, 0.4, 0.5][run];
      // The hip rises over the leg that carries her and swings out over it.
      const roll = [0.13, 0.085, 0.055][run] * k * f.load;
      const twist = [0.13, 0.1, 0.08][run] * k * f.lead;
      f.pelvis.x += [0.03, 0.02, 0.012][run] * k * f.load;
      f.turn('pelvis', 'z', roll);
      f.turn('pelvis', 'y', -twist);
      // The ribs answer the other way, the head stays quiet.
      f.turn('trunk', 'z', -roll * 0.45);
      f.turn('chest', 'y', twist * 0.6);
      f.turn('neck', 'z', roll * 0.4);
      f.turn('neck', 'y', -twist * 0.6);
      f.turn('trunk', 'x', [-0.03, -0.07, -0.1][run]);
      f.turn('chest', 'x', -0.05);
      f.turn('neck', 'x', 0.05);
      // Elbows close, wrists loose.
      f.turn('arm_l', 'z', -0.1);
      f.turn('arm_r', 'z', 0.1);
      f.turn('hand_l', 'z', 0.3);
      f.feet.l.out = f.feet.r.out = 0.05;
      f.feet.l.knee = f.feet.r.knee = -0.05;
      return;
    }
    if (STANDING.test(f.clip)) {
      const breath = wave(f.u);
      f.pelvis.x = -0.052 + 0.005 * breath;
      f.pelvis.z += 0.012;
      // The straight leg holds her; the other rests, its knee turned in.
      f.pelvis.y += 0.04;
      f.turn('pelvis', 'z', -0.15);
      f.turn('pelvis', 'y', -0.14);
      f.turn('trunk', 'y', -0.05);
      f.turn('trunk', 'z', 0.075 + 0.006 * breath);
      f.turn('chest', 'z', 0.035);
      f.turn('chest', 'x', -0.075);
      f.turn('neck', 'x', 0.045);
      f.turn('neck', 'y', 0.06);
      f.turn('head', 'z', -0.15);
      f.feet.r = { at: [-0.058, -0.045], dy: 0, dz: 0, out: 0.22, knee: 0.02, hang: null, point: 0 };
      f.feet.l = { at: [0.05, 0.135], dy: 0, dz: 0, out: 0.2, knee: -0.34, hang: null, point: 0 };
      f.turn('arm_l', 'z', -0.06);
      f.turn('hand_l', 'z', 0.35);
      const rest = f.clip === 'Idle_Rest' ? 1 : f.clip === 'Idle_Hair' ? 1 - smooth(0.02, 0.2, f.u) + smooth(0.74, 0.97, f.u) : 0;
      if (rest > 0) f.hand('l', f.onHips(0.168, 0.075, -0.005), v(1, -0.05, -0.62), v(-0.12, -0.62, 0.78), v(-0.95, -0.1, -0.1), rest);
      if (f.clip === 'Idle_Hair') {
        // Fingers through the hair, from the temple down behind the shoulder.
        const up = smooth(0.04, 0.24, f.u) * (1 - smooth(0.7, 0.92, f.u));
        const down = smooth(0.3, 0.68, f.u);
        const head = f.at('Head');
        const goal = head.add(v(0.135 + 0.07 * Math.sin(down * Math.PI), 0.05 - 0.2 * down, 0.055 - 0.13 * down));
        f.turn('head', 'z', -0.12 * up);
        f.turn('head', 'y', 0.16 * up);
        f.hand('l', goal, v(1, -0.55, 0.35), v(-0.45, 0.75 - 1.1 * down, -0.5), v(-0.8, -0.2, -0.35), up);
      }
      return;
    }
    if (AIR.test(f.clip)) {
      // A dancer in the air: one leg long, the other drawn up beside it, toes pointed, the arms low and soft.
      const drift = f.clip === 'Jump_Loop' ? 1 : 0;
      const sway = wave(f.u);
      f.feet.l = { at: [0.035, -0.05 - 0.13 * drift], dy: 0, dz: 0, out: 0.05, knee: -0.05, hang: 0.965, point: 0.75 };
      f.feet.r = { at: [-0.035, -0.13 - 0.17 * drift], dy: 0, dz: 0, out: 0, knee: 0.04, hang: 0.7 + 0.012 * sway, point: 0.85 };
      f.turn('pelvis', 'z', -0.05);
      f.turn('chest', 'x', -0.1);
      f.turn('neck', 'x', 0.06);
      f.turn('head', 'z', -0.06);
      f.turn('arm_l', 'z', drift ? -0.42 : -0.5);
      f.turn('arm_r', 'z', drift ? 0.3 : 0.38);
      f.turn('arm_l', 'y', 0.2);
      f.turn('hand_l', 'z', 0.4);
      return;
    }
    if (f.clip === 'Sword_Idle') {
      f.stance = 0.62;
      f.pelvis.x -= 0.02;
      f.turn('pelvis', 'z', -0.075);
      f.turn('trunk', 'z', 0.03);
    }
    if (!f.clip.startsWith('Death') && !f.clip.startsWith('Hit_Kn') && !f.clip.startsWith('Lay')) {
      f.turn('chest', 'x', -0.04);
      f.turn('neck', 'x', 0.03);
    }
  },
};

/** Elian: upright and at ease, legs straight under him, the shoulders doing the walking. */
const POWER: Manner = {
  extra: { Idle_Rest: { from: 'Idle_Loop' }, Idle_Roll: { from: 'Idle_Loop', seconds: 2.8 } },
  rest: 'Idle_Rest',
  fidgets: ['Idle_Roll', 'Idle_FoldArms_Loop', 'Yes'],
  feel: { sway: 0.8, push: 1.2, pace: 1.12, weight: 1.35 },
  pose(f) {
    f.stance = 0.98;
    if (GAIT.test(f.clip)) {
      const run = f.clip.startsWith('Walk') ? 0 : f.clip.startsWith('Jog') ? 1 : 2;
      const k = FORWARD_GAIT.test(f.clip) ? 1 : 0.5;
      if (k === 1) f.stance = [0.8, 0.85, 0.85][run];
      // Level hips; the shoulders roll over the planted leg and drive round.
      f.pelvis.x += 0.014 * k * f.load;
      f.pelvis.y -= [0.012, 0.01, 0][run];
      f.turn('trunk', 'z', -[0.055, 0.05, 0.035][run] * k * f.load);
      f.turn('chest', 'y', [0.13, 0.1, 0.08][run] * k * f.lead);
      f.turn('neck', 'y', -[0.13, 0.1, 0.08][run] * k * f.lead);
      f.turn('neck', 'z', [0.055, 0.05, 0.035][run] * k * f.load);
      f.turn('chest', 'x', [-0.03, -0.01, 0.02][run]);
      f.turn('neck', 'x', [0.02, 0.01, 0][run]);
      // Arms carried off a broad back.
      const wide = [0.09, 0.1, 0.08][run];
      f.turn('arm_l', 'z', wide);
      f.turn('arm_r', 'z', -wide);
      f.feet.l.out = f.feet.r.out = f.feet.l.knee = f.feet.r.knee = [0.05, 0.04, 0.02][run];
      return;
    }
    if (STANDING.test(f.clip) || f.clip === 'Idle_FoldArms_Loop') {
      const breath = wave(f.u);
      // Straight legs a hip's width apart, a little more weight on the right one (#149: no wide squat, no bowed knees).
      f.pelvis.x = -0.018 + 0.003 * breath;
      f.pelvis.y += 0.045;
      f.turn('pelvis', 'z', -0.035);
      f.turn('trunk', 'z', 0.03);
      f.feet.r = { at: [-0.098, -0.025], dy: 0, dz: 0, out: 0.14, knee: 0.02, hang: null, point: 0 };
      f.feet.l = { at: [0.112, 0.05], dy: 0, dz: 0, out: 0.2, knee: 0.05, hang: null, point: 0 };
      f.turn('chest', 'x', -0.025 - 0.012 * breath);
      f.turn('neck', 'x', 0.03);
      if (f.clip === 'Idle_FoldArms_Loop') return;
      f.turn('shoulder_l', 'y', -0.07);
      f.turn('shoulder_r', 'y', 0.07);
      // Arms hang loose beside him, elbows a little back. The right one only when it holds nothing.
      if (/^Idle_(Loop|Rest|Roll)$/.test(f.clip)) {
        const sway = 0.006 * breath;
        f.hand('l', f.onHips(0.268, -0.075, 0.035 + sway), v(0.35, 0, -1), v(-0.1, -1, 0.16), v(-1, 0.05, -0.12), 1);
        if (f.clip !== 'Idle_Loop') f.hand('r', f.onHips(-0.268, -0.075, 0.03 - sway), v(-0.35, 0, -1), v(0.1, -1, 0.16), v(1, 0.05, -0.12), 1);
      }
      if (f.clip === 'Idle_Roll') {
        // Loosens the neck and the shoulders, as before a fight.
        const on = smooth(0, 0.15, f.u) * (1 - smooth(0.85, 1, f.u));
        const round = f.u * Math.PI * 2 * 1.5;
        f.turn('neck', 'z', 0.24 * on * Math.sin(round));
        f.turn('neck', 'x', 0.12 * on * (1 - Math.cos(round * 2)));
        f.turn('shoulder_l', 'z', 0.13 * on * Math.sin(round * 1.33));
        f.turn('shoulder_r', 'z', -0.13 * on * Math.sin(round * 1.33 + 1));
        f.turn('chest', 'y', 0.09 * on * Math.sin(round));
      }
      return;
    }
    if (AIR.test(f.clip)) {
      // He stands on the air: legs apart, one a little behind, the chest open.
      const drift = f.clip === 'Jump_Loop' ? 1 : 0;
      f.feet.l = { at: [0.14, 0.04 - 0.14 * drift], dy: 0, dz: 0, out: 0.2, knee: 0.16, hang: 0.93, point: 0.42 };
      f.feet.r = { at: [-0.14, -0.1 - 0.16 * drift], dy: 0, dz: 0, out: 0.24, knee: 0.18, hang: 0.82, point: 0.5 };
      f.turn('chest', 'x', -0.08);
      f.turn('arm_l', 'z', -0.3);
      f.turn('arm_r', 'z', 0.2);
      return;
    }
    if (f.clip === 'Sword_Idle') {
      f.stance = 1.2;
      f.pelvis.y -= 0.025;
    }
    if (!f.clip.startsWith('Death') && !f.clip.startsWith('Hit_Kn') && !f.clip.startsWith('Lay')) f.turn('chest', 'x', -0.03);
  },
};

export const MANNERS = { seraphine: GRACE, elian: POWER } as const;
