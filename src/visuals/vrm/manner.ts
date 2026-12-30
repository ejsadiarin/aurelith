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
  /** How high the swinging foot is lifted, against the clip's: below 1 it is set down, not stamped. */
  lift: number;
  /** 0..1 of the pitch taken out of the foot while it swings: it goes low and nearly level instead of kicking up behind. */
  calm: number;
  /** Off the ground: how far below the hip the ankle hangs, of the leg's length, and the toes pointed (radians). */
  hang: number | null;
  point: number;
  /** Stand on the body's own straight leg, the sole flat: nothing of the clip's crouch or turned knee is kept. */
  flat: boolean;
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
  /** How much of the hero's shaping this clip still needs: a clip of their own brings its sway along. */
  much = 1;
  readonly pelvis = new THREE.Vector3();
  readonly feet: Record<Side, FootStyle> = { l: { at: null, dy: 0, dz: 0, out: 0, knee: 0, lift: 1, calm: 0, hang: null, point: 0, flat: false }, r: { at: null, dy: 0, dz: 0, out: 0, knee: 0, lift: 1, calm: 0, hang: null, point: 0, flat: false } };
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
      foot.flat = false;
      foot.lift = 1;
      foot.calm = 0;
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

  /**
   * Stand as the body was made: hips, back, neck and head go back to their rest by `k`,
   * the legs straight and side by side. What is left of the clip is its breath.
   */
  straight(k: number, wide: number): void {
    this.pelvis.lerp((this.rest.get('pelvis') as RestBone).position, k);
    for (const [name, q] of this.world) {
      if (!/^(pelvis|spine_0\d|neck_01|Head|clavicle_[lr])$/.test(name)) continue;
      q.slerp((this.rest.get(name) as RestBone).rotation, k);
    }
    for (const side of ['l', 'r'] as const) {
      const ankle = this.rest.get(`foot_${side}`)?.position;
      const foot = this.feet[side];
      foot.flat = true;
      if (ankle) foot.at = [(side === 'l' ? 1 : -1) * wide, ankle.z];
    }
  }

  /** The hips turn, roll and travel sideways less than the clip has them; what they carry stays as it is. */
  calmHips(turn: number, side: number): void {
    const rest = this.rest.get('pelvis') as RestBone;
    this.world.get('pelvis')?.slerp(rest.rotation, turn);
    this.pelvis.x += (rest.position.x - this.pelvis.x) * side;
  }

  /** The shoulders swing round less than the clip has them (`k`) and lie back where they grew instead of being carried ahead (`back`); the head keeps its look. */
  quietShoulders(k: number, back: number): void {
    const spine = this.rest.get('spine_03') as RestBone;
    const chest = this.world.get('spine_03');
    if (!chest) return;
    _own.copy(spine.rotation).invert().premultiply(chest);
    const yaw = Math.atan2(2 * (_own.w * _own.y + _own.x * _own.z), 1 - 2 * (_own.y * _own.y + _own.z * _own.z));
    this.turn('chest', 'y', -yaw * k);
    this.turn('neck', 'y', yaw * k);
    for (const side of ['l', 'r'] as const) {
      const own = this.rest.get(`clavicle_${side}`);
      const q = this.world.get(`clavicle_${side}`);
      if (own && q) q.slerp(_step2.copy(spine.rotation).invert().premultiply(chest).multiply(own.rotation), back);
    }
  }

  /** A walk set down, not stamped (`SOFT`). */
  soft(s: { level: number; height: number; lift: number; calm: number; back: number }): void {
    const carried = (this.rest.get('pelvis') as RestBone).position.y * s.height;
    this.pelvis.y += (carried - this.pelvis.y) * s.level;
    for (const foot of [this.feet.l, this.feet.r]) {
      foot.lift = s.lift;
      foot.calm = s.calm;
      foot.dz = -s.back;
    }
  }

  /** The back stood up out of a sprinter's crouch by `by` radians, the eyes staying where they look. */
  straighten(by: number): void {
    this.turn('pelvis', 'x', -by * 0.3);
    this.turn('trunk', 'x', -by * 0.7);
    this.turn('neck', 'x', by * 0.8);
  }

  /** Ready with a blade: upright, one foot ahead of the other, the knees soft over the toes, the eyes level. */
  guard(wide: number, stride: number, crouch: number, waiting: boolean): void {
    const hips = (this.rest.get('pelvis') as RestBone).position;
    this.pelvis.lerp(_step.copy(hips).setY(hips.y - crouch), 0.92);
    const ease: Record<string, number> = { pelvis: 0.75, neck_01: 0.75, Head: 0.9 };
    // The swings were set on this clip's own chest: straightened, the sword arm's elbow would change sides in them.
    const back = waiting ? 0.6 : 0;
    for (const [name, q] of this.world) {
      const k = ease[name] ?? (name.startsWith('spine_0') ? back : 0);
      if (k > 0) q.slerp((this.rest.get(name) as RestBone).rotation, k);
    }
    for (const side of ['l', 'r'] as const) {
      const ankle = this.rest.get(`foot_${side}`)?.position;
      const ahead = side === 'l' ? 1 : -1;
      const foot = this.feet[side];
      foot.flat = true;
      foot.out = ahead > 0 ? 0.12 : 0.5;
      foot.knee = foot.out * 0.7;
      if (ankle) foot.at = [ahead * wide, ankle.z + ahead * stride];
    }
  }

  /** The arm hangs from the shoulder, `out` of its length to the side and `ahead` of it; the palm to the thigh, the fingers at ease. */
  hangArm(side: Side, out: number, ahead: number, w = 1): void {
    const get = (b: string): THREE.Vector3 | undefined => this.rest.get(`${b}_${side}`)?.position;
    const [upper, lower, wrist] = [get('upperarm'), get('lowerarm'), get('hand')];
    if (!upper || !lower || !wrist || w <= 0) return;
    const s = side === 'l' ? 1 : -1;
    const long = (upper.distanceTo(lower) + lower.distanceTo(wrist)) * 0.985;
    const way = new THREE.Vector3(s * out, -1, ahead).normalize();
    this.hand(side, this.at(`upperarm_${side}`).addScaledVector(way, long), new THREE.Vector3(s * 0.3, 0, -1), new THREE.Vector3(s * 0.05, -1, 0.1), new THREE.Vector3(-s, 0, -0.18), w);
    this.easeFingers(side, w);
  }

  /** An empty hand: every finger a little more curled than the one before it. */
  private easeFingers(side: Side, w: number): void {
    const hand = this.world.get(`hand_${side}`);
    if (!hand) return;
    const turned = this.turned(`hand_${side}`, new THREE.Quaternion());
    const s = side === 'l' ? 1 : -1;
    // At rest the fingers are spread: hanging, they lie side by side.
    const fan = (finger: string): number => {
      const [a, b] = [1, 2].map((k) => this.rest.get(`${finger}_0${k}_${side}`)?.position);
      return a && b ? Math.atan2(b.z - a.z, s * (b.x - a.x)) : 0;
    };
    const middle = fan('middle');
    for (const [finger, curl] of FINGER_EASE) {
      const close = finger === 'thumb' ? 0 : (fan(finger) - middle) * 0.75;
      for (let k = 1; k <= 3; k++) {
        const name = `${finger}_0${k}_${side}`;
        const q = this.world.get(name);
        const own = this.rest.get(name);
        if (!q || !own) continue;
        _turn.setFromAxisAngle(AXES.z, -s * curl * k).multiply(_step3.setFromAxisAngle(AXES.y, s * close));
        q.slerp(_step2.copy(turned).multiply(_turn).multiply(own.rotation), w);
      }
    }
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
    const d = THREE.MathUtils.clamp(line.length(), Math.abs(a - b) + 0.01, (a + b) * 0.99);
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
const _step2 = new THREE.Quaternion();
const _step3 = new THREE.Quaternion();
const FINGER_EASE: ReadonlyArray<[string, number]> = [['thumb', 0.06], ['index', 0.16], ['middle', 0.21], ['ring', 0.25], ['pinky', 0.28]];
const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export interface Manner {
  pose(f: PoseFrame): void;
  /** Clips of their own, made from another: name → source and length. */
  extra: Record<string, { from: string; seconds?: number }>;
  /**
   * Clips of their own played in place of the shared ones: ours → theirs, how much of `pose`'s shaping goes on top,
   * and how much longer they step than the clip does (a clip made for a slower pace would patter at ours).
   */
  takes: Record<string, { from: string; much: number; stride?: number; seconds?: number }>;
  /** The idle once the weapon is put away, and what they do when left standing. */
  rest: string;
  fidgets: readonly string[];
  feel: Feel;
  /** How far the knees may open to the side from where the hips face, radians: she keeps them close, he stands wider. */
  knees: number;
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
/** A breath at rest, -1 let out to 1 drawn in: in over two fifths of it, out unhurried over the rest. `late`: how far a part follows the chest. */
const air = (u: number, late = 0): number => {
  const t = (((u - late) % 1) + 1) % 1;
  return t < 0.4 ? -Math.cos((Math.PI * t) / 0.4) : Math.cos((Math.PI * (t - 0.4)) / 0.6);
};
/** Seconds of Seraphine's breath. */
const HER_BREATH = 4;
/** How much of the walk clip's hips is taken back: their turning and rolling, and the way from side to side. */
const CALM = { turn: 0.62, side: 0.6 } as const;
/**
 * #243: a walk that is set down, not stamped. `level`: how much of the hips' rise and fall is taken out; `height`: how high
 * they are carried (of standing; too high and a long step pulls them down with a jolt); `lift`, `calm`: how low and level a
 * foot swings; `back`: the whole step moved under the body (m), for a clip that reaches far ahead.
 */
const SOFT = {
  her: { level: 0.75, height: 0.975, lift: 0.55, calm: 0.4, back: 0 },
  him: { level: 0.4, height: 0.98, lift: 0.55, calm: 0.4, back: 0.09 },
} as const;
/**
 * #243: the forward walk is the townsfolk's (owner, 2026-12-29: theirs "look much cleaner and much more natural"): the shared
 * recording with a trace of each hero. `stride`: how much longer the steps are than the clip's, which was made for 1.1 m/s: at
 * our 1.5 it would patter, and that is what reads as marching. `stance`: how far apart the feet go, against the clip; `level`:
 * how much of the hips' rise and fall is taken out, `height`: how high they are carried (of standing); `lift`: how high a foot
 * swings as it passes the other, `low`: how much less ahead and more behind; `hip`: its rise over the leg that carries; `chest`: the shoulders' answer; `arms`: how far they
 * hang off the body, `back`: how far the back is stood up, radians. What makes hers a woman's (owner, 2026-12-29: the recording is
 * "too masculine … the shoulders are going in front"; "just make it subtle"): `quiet`: how much of the shoulders' turning is
 * taken out; `sway`, `twist`: the hips go over the leg that carries (m) and round with the one that leads; `swing`: shorter arms, `hang`: that
 * swing as far behind the body as before it.
 */
const STROLL = {
  her: { sway: 0.012, twist: 0.12, quiet: 0.6, swing: 0.1, hang: 0.09, stride: 1.14, stance: 0.58, level: 0.75, height: 0.975, lift: 0.62, low: 0.36, hip: 0.07, chest: 0, arms: 0.045, toes: 0.03, back: 0.1 },
  /** The women of the towns: the same ease at the clip's own pace; long skirts hide the rest. */
  folk: { sway: 0.01, twist: 0.1, quiet: 0.6, swing: 0.08, hang: 0.1, stride: 1, stance: 0.8, level: 0, height: 1, lift: 0.8, low: 0.2, hip: 0.055, chest: 0, arms: 0, toes: 0.03, back: 0.07 },
  him: { sway: 0, twist: 0, quiet: 0, swing: 0, hang: 0, stride: 1.14, stance: 0.8, level: 0.75, height: 0.975, lift: 0.62, low: 0.36, hip: 0, chest: 0.05, arms: 0.05, toes: 0.08, back: 0.05 },
} as const;

function stroll(f: PoseFrame, s: (typeof STROLL)[keyof typeof STROLL]): void {
  f.stance = s.stance;
  f.soft({ level: s.level, height: s.height, lift: 1, calm: 0, back: 0 });
  // Behind, the foot comes up freely; going ahead it is carried low, or the knee rises as in a march.
  f.feet.l.lift = s.lift - s.low * f.lead;
  f.feet.r.lift = s.lift + s.low * f.lead;
  if (s.quiet > 0) f.quietShoulders(s.quiet, s.quiet);
  f.pelvis.x += s.sway * f.load;
  f.turn('pelvis', 'y', -s.twist * f.lead);
  f.turn('pelvis', 'z', s.hip * f.load);
  f.turn('trunk', 'z', -s.hip * 0.1 * f.load);
  f.turn('arm_l', 'x', s.hang - s.swing * f.lead);
  f.turn('arm_r', 'x', s.hang + s.swing * f.lead);
  f.turn('trunk', 'x', -s.back);
  f.turn('neck', 'x', s.back);
  f.turn('chest', 'y', s.chest * f.lead);
  f.turn('neck', 'y', -s.chest * f.lead);
  f.turn('arm_l', 'z', s.arms);
  f.turn('arm_r', 'z', -s.arms);
  f.feet.l.out = f.feet.r.out = f.feet.l.knee = f.feet.r.knee = s.toes;
}

const FORWARD_GAIT = /^(Walk|Jog_Fwd|Sprint|Walk_B|Jog_B)_Loop$/;
const GAIT = /^(Walk|Jog|Sprint)_/;
const STANDING = /^(Idle_Loop|Idle_Rest|Idle_Hair|Idle_Roll|Idle_Talking_Loop|Yes)$/;
const AIR = /^(Jump_Loop|NinjaJump_Idle_Loop)$/;

/** Seraphine: long lines, the weight on one hip, one foot before the other. */
const GRACE: Manner = {
  // The clips bring the sway of the hips along; the run is upright and light, the elbows close.
  takes: { Idle_Loop: { from: 'Idle_Loop', much: 1, seconds: HER_BREATH }, Walk_Loop: { from: 'Walk_Loop', much: 1, stride: STROLL.her.stride }, Jog_Fwd_Loop: { from: 'Run_Her', much: 0.35, stride: 1.3 } },
  extra: { Idle_Rest: { from: 'Idle_Loop', seconds: HER_BREATH }, Sword_Ready: { from: 'Sword_Idle' }, Idle_Hair: { from: 'Idle_Loop', seconds: 3.4 } },
  rest: 'Idle_Rest',
  fidgets: ['Idle_Hair', 'Idle_Talking_Loop', 'Yes'],
  feel: { sway: 1.45, push: 0.7, pace: 0.86, weight: 0.6 },
  knees: 0.16,
  pose(f) {
    f.stance = 0.66;
    if (f.clip === 'Walk_Loop') return stroll(f, STROLL.her);
    if (GAIT.test(f.clip)) {
      const run = f.clip.startsWith('Walk') ? 0 : f.clip.startsWith('Jog') ? 1 : 2;
      const ahead = FORWARD_GAIT.test(f.clip);
      const k = (ahead ? 1 : 0.45) * f.much;
      if (ahead) f.stance = [0.3, 0.4, 0.5][run];
      // The hip rises over the leg that carries her and swings out over it.
      const roll = [0.13, 0.085, 0.055][run] * k * f.load;
      const twist = [0.13, 0.1, 0.08][run] * k * f.lead;
      f.pelvis.x += [0.03, 0.02, 0.012][run] * k * f.load;
      f.turn('pelvis', 'z', roll);
      f.turn('pelvis', 'y', -twist);
      // The walk she is taken from swings its hips 37° round: a catwalk. A quiet stroll has a third of that (owner, 2026-12-29).
      if (run === 0 && ahead) {
        f.calmHips(CALM.turn, CALM.side);
        f.stance = 0.5;
        f.soft(SOFT.her);
      }
      // The ribs answer the other way, the head stays quiet.
      f.turn('trunk', 'z', -roll * 0.45);
      f.turn('chest', 'y', twist * 0.6);
      f.turn('neck', 'z', roll * 0.4);
      f.turn('neck', 'y', -twist * 0.6);
      f.turn('trunk', 'x', [-0.03, -0.07, -0.1][run]);
      f.turn('chest', 'x', -0.05);
      f.turn('neck', 'x', 0.05);
      if (ahead && run === 2) f.straighten(0.34);
      // Elbows close, wrists loose.
      f.turn('arm_l', 'z', -0.1);
      f.turn('arm_r', 'z', 0.1);
      f.turn('hand_l', 'z', 0.3);
      f.feet.l.out = f.feet.r.out = 0.05;
      f.feet.l.knee = f.feet.r.knee = -0.05;
      return;
    }
    if (STANDING.test(f.clip)) {
      // Straight and at ease, as she is drawn: the weight on both feet, the shoulders level (owner, 2026-12-25). Her grace is in the breath and the narrow stand.
      // Chest first, then shoulders and throat, the gaze held level (Astra's study; the owner: a bit stronger, still subtle).
      const calm = f.clip === 'Idle_Rest' || f.clip === 'Idle_Loop';
      const breath = calm ? air(f.u) : wave(f.u);
      f.straight(f.clip === 'Yes' || f.clip === 'Idle_Talking_Loop' ? 0.7 : 0.94, 0.066);
      f.feet.l.out = f.feet.r.out = 0.09;
      f.turn('chest', 'x', -0.012 - 0.01 * breath);
      f.turn('neck', 'x', 0.012 + 0.008 * breath);
      if (calm) {
        f.turn('chest', 'x', -0.039 * breath);
        f.turn('neck', 'x', 0.0355 * air(f.u, 0.025));
        f.turn('shoulder_l', 'z', 0.016 * air(f.u, 0.035));
        // The hand on the staff rests: it does not rise and fall with the chest (and does not jerk when she sets off).
        if (f.clip === 'Idle_Loop') f.turn('arm_r', 'x', 0.049 * breath);
        else f.turn('shoulder_r', 'z', -0.016 * air(f.u, 0.035));
      }
      if (f.clip === 'Yes' || f.clip === 'Idle_Talking_Loop') return;
      f.hangArm('l', 0.235, 0.01 + 0.006 * breath);
      // The right one only when it holds nothing.
      if (f.clip !== 'Idle_Loop') f.hangArm('r', 0.235, 0.01 - 0.006 * breath);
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
    if (f.clip === 'Jump_Land') {
      // Down on the balls of her feet, one before the other, the knees soft; the arms open for balance and sink.
      const down = 1 - smooth(0.3, 0.75, f.u);
      f.pelvis.y += 0.13 * down;
      f.stance = 0.45;
      f.feet.l.dz = 0.09 * down;
      f.feet.r.dz = -0.1 * down;
      f.turn('trunk', 'x', -0.3 * down);
      f.turn('neck', 'x', 0.12 * down);
      f.turn('arm_l', 'z', 0.42 * down);
      f.turn('arm_r', 'z', -0.42 * down);
      f.turn('hand_l', 'z', 0.35 * down);
      f.turn('hand_r', 'z', -0.2 * down);
      return;
    }
    if (AIR.test(f.clip)) {
      // A dancer in the air: one leg long, the other drawn up beside it, toes pointed, the arms low and soft.
      const drift = f.clip === 'Jump_Loop' ? 1 : 0;
      const sway = wave(f.u);
      f.feet.l = { at: [0.035, -0.05 - 0.13 * drift], dy: 0, dz: 0, out: 0.05, knee: -0.05, lift: 1, calm: 0, hang: 0.965, point: 0.75, flat: false };
      f.feet.r = { at: [-0.035, -0.13 - 0.17 * drift], dy: 0, dz: 0, out: 0, knee: 0.04, lift: 1, calm: 0, hang: 0.7 + 0.012 * sway, point: 0.85, flat: false };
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
    if (f.clip === 'Sword_Idle' || f.clip === 'Sword_Ready') {
      f.guard(0.07, 0.14, 0.04, f.clip === 'Sword_Ready');
      return;
    }
    if (!f.clip.startsWith('Death') && !f.clip.startsWith('Hit_Kn') && !f.clip.startsWith('Lay')) {
      f.turn('chest', 'x', -0.04);
      f.turn('neck', 'x', 0.03);
    }
  },
};

/** Elian: upright and at ease, legs straight under him, the shoulders doing the walking. */
const POWER: Manner = {
  // A long unhurried stride with quiet arms. The run is the shared one: Sprint_Him, stretched to our pace, did the splits bent double (#213).
  takes: { Walk_Loop: { from: 'Walk_Loop', much: 1, stride: STROLL.him.stride } },
  extra: { Idle_Rest: { from: 'Idle_Loop' }, Sword_Ready: { from: 'Sword_Idle' }, Idle_Roll: { from: 'Idle_Loop', seconds: 2.8 } },
  rest: 'Idle_Rest',
  fidgets: ['Idle_Roll', 'Idle_FoldArms_Loop', 'Yes'],
  feel: { sway: 0.7, push: 1.35, pace: 1.12, weight: 1.45 },
  knees: 0.36,
  pose(f) {
    f.stance = 0.98;
    if (f.clip === 'Walk_Loop') return stroll(f, STROLL.him);
    if (GAIT.test(f.clip)) {
      const run = f.clip.startsWith('Walk') ? 0 : f.clip.startsWith('Jog') ? 1 : 2;
      const ahead = FORWARD_GAIT.test(f.clip);
      const k = (ahead ? 1 : 0.5) * f.much;
      if (ahead) f.stance = [0.8, 0.85, 0.85][run];
      // Level hips; the shoulders roll over the planted leg and drive round.
      f.pelvis.x += 0.014 * k * f.load;
      f.pelvis.y -= [0.012, 0.01, 0][run];
      f.turn('trunk', 'z', -[0.055, 0.05, 0.035][run] * k * f.load);
      f.turn('chest', 'y', [0.13, 0.1, 0.08][run] * k * f.lead);
      f.turn('neck', 'y', -[0.13, 0.1, 0.08][run] * k * f.lead);
      f.turn('neck', 'z', [0.055, 0.05, 0.035][run] * k * f.load);
      f.turn('chest', 'x', [-0.03, -0.01, 0.02][run]);
      f.turn('neck', 'x', [0.02, 0.01, 0][run]);
      if (ahead && run === 2) f.straighten(0.42);
      if (ahead && run === 0) {
        f.soft(SOFT.him);
      }
      // Arms carried off a broad back; running, the elbows stay by the ribs (#243).
      const wide = [0.09, -0.05, -0.06][run];
      f.turn('arm_l', 'z', wide);
      f.turn('arm_r', 'z', -wide);
      f.feet.l.out = f.feet.r.out = f.feet.l.knee = f.feet.r.knee = [0.05, 0.04, 0.02][run];
      return;
    }
    if (STANDING.test(f.clip) || f.clip === 'Idle_FoldArms_Loop') {
      const breath = wave(f.u);
      // Straight, a hip's width apart, the weight on both feet (#149, and the owner on 2026-12-25).
      const own = f.clip === 'Yes' || f.clip === 'Idle_Talking_Loop' || f.clip === 'Idle_FoldArms_Loop';
      f.straight(own ? 0.7 : 0.94, 0.105);
      f.feet.l.out = f.feet.r.out = 0.16;
      f.turn('chest', 'x', -0.015 - 0.014 * breath);
      f.turn('neck', 'x', 0.015 + 0.01 * breath);
      if (own) return;
      f.hangArm('l', 0.27, 0.03 + 0.006 * breath);
      if (f.clip !== 'Idle_Loop') f.hangArm('r', 0.27, 0.03 - 0.006 * breath);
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
    if (f.clip === 'Jump_Land') {
      // He drops into it: feet wide and flat, the knees over them, the shoulders over the knees.
      const down = 1 - smooth(0.35, 0.8, f.u);
      f.stance = 1.25;
      f.pelvis.y -= 0.05 * down;
      f.turn('trunk', 'x', 0.1 * down);
      f.turn('neck', 'x', -0.16 * down);
      f.turn('arm_l', 'z', 0.16 * down);
      f.turn('arm_r', 'z', -0.16 * down);
      f.feet.l.out = f.feet.r.out = f.feet.l.knee = f.feet.r.knee = 0.22;
      return;
    }
    if (AIR.test(f.clip)) {
      // He stands on the air: legs apart, one a little behind, the chest open.
      const drift = f.clip === 'Jump_Loop' ? 1 : 0;
      f.feet.l = { at: [0.14, 0.04 - 0.14 * drift], dy: 0, dz: 0, out: 0.2, knee: 0.16, lift: 1, calm: 0, hang: 0.93, point: 0.42, flat: false };
      f.feet.r = { at: [-0.14, -0.1 - 0.16 * drift], dy: 0, dz: 0, out: 0.24, knee: 0.18, lift: 1, calm: 0, hang: 0.82, point: 0.5, flat: false };
      f.turn('chest', 'x', -0.08);
      f.turn('arm_l', 'z', -0.3);
      f.turn('arm_r', 'z', 0.2);
      return;
    }
    if (f.clip === 'Sword_Idle' || f.clip === 'Sword_Ready') {
      f.guard(0.14, 0.17, 0.06, f.clip === 'Sword_Ready');
      return;
    }
    if (!f.clip.startsWith('Death') && !f.clip.startsWith('Hit_Kn') && !f.clip.startsWith('Lay')) f.turn('chest', 'x', -0.03);
  },
};

export const MANNERS = { seraphine: GRACE, elian: POWER } as const;

/** #243: women who are no heroes walk with a trace of it too; all else they do as recorded. */
export const TOWNSWOMAN: Manner = {
  takes: {},
  extra: {},
  rest: 'Idle_Loop',
  fidgets: [],
  feel: { sway: 1, push: 1, pace: 1, weight: 1 },
  knees: 0.5,
  pose(f) {
    f.stance = 0.95;
    if (f.clip === 'Walk_Loop') stroll(f, STROLL.folk);
  },
};
