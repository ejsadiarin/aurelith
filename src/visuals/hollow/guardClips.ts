/**
 * #283: how a knight keeps watch and marches, as clips made here from numbers: three ways to stand (a hand on the sword at
 * the hip, both hands on the drawn sword planted before them, at ease with the hands behind the back), each with breath, a
 * slow look to both sides and a little shift of weight; a march in step out of the walk; a salute. They are baked onto each
 * body's own proportions beside the library's clips, so the bodies near by and the crowd's drawings play the same ones.
 * The body's axes as in `RestPose.ts`: +x its left, +y up, +z ahead.
 */
import * as THREE from 'three';
import { BonePose, X, Z } from '../hero/BonePose';
import type { Seat } from '../hero/RestPose';
import { setWorld } from '../hero/WeaponPose';

/** Ways to keep watch, and the clip of each. */
export const WATCH = { hand: 'Watch_Hand', sword: 'Watch_Sword', ease: 'Watch_Ease' } as const;
export type Watch = keyof typeof WATCH;
export const MARCH = 'March';
/** What each answers a hero with. */
export const SALUTE: Readonly<Record<Watch, string>> = { hand: 'Salute_Hand', sword: 'Salute_Sword', ease: 'Salute_Ease' };
/** The sword of a knight has a bone of its own (`sideSword` in `scripts/assets/lib/caldrath.ts`): from the grip, the blade along `blade`. */
export const SWORD_BONE = 'J_Sec_Sword';

const LONG = 9;
export const SALUTE_LONG = 2.6;
const Y = new THREE.Vector3(0, 1, 0);

/** Trunk straight, chin up: laid over the bind pose, whose knees and feet look ahead. */
const STAND = (wide: number, out: number): Seat => ({
  turns: { spine_01: [-0.02, 0, 0], spine_02: [-0.035, 0, 0], spine_03: [-0.05, 0, 0], neck_01: [0.05, 0, 0], Head: [0.01, 0, 0] },
  limbs: {
    thigh_l: ['calf_l', wide, -1, 0.012], calf_l: ['foot_l', wide * 0.55, -1, -0.03], foot_l: ['ball_l', out, -0.5, 0.9],
    thigh_r: ['calf_r', -wide, -1, 0.012], calf_r: ['foot_r', -wide * 0.55, -1, -0.03], foot_r: ['ball_r', -out, -0.5, 0.9],
  },
});
const LEGS: Readonly<Record<Watch, Seat>> = { hand: STAND(0.05, 0.24), sword: STAND(0.12, 0.3), ease: STAND(0.13, 0.26) };

/** A look to one side and the other within a loop: over, held, back. */
const smooth = (a: number, b: number, v: number): number => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const held = (t: number, from: number, to: number): number => smooth(from, from + 0.9, t) * (1 - smooth(to - 0.9, to, t));
const LOOK: Readonly<Record<Watch, (t: number) => number>> = {
  hand: (t) => 0.5 * held(t, 1.6, 4.2) - 0.42 * held(t, 5.4, 8),
  sword: (t) => 0.3 * held(t, 5, 8.2),
  ease: (t) => -0.45 * held(t, 1.2, 4) + 0.36 * held(t, 5.8, 8.4),
};

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

/** A body to be posed, bone by bone, for a clip. */
export class Drill extends BonePose {
  private readonly model: THREE.Object3D;
  private readonly soles: number;
  private readonly bind = new Map<string, [THREE.Quaternion, THREE.Vector3]>();
  private readonly sword: THREE.Object3D | null;
  /** The sword from its grip, in the body's axes as it hangs at the hip. */
  private readonly blade = new THREE.Vector3();

  constructor(model: THREE.Object3D, bones: ReadonlyMap<string, THREE.Bone>) {
    super(bones);
    this.model = model;
    this.sword = model.getObjectByName(SWORD_BONE) ?? null;
    for (const [name, bone] of bones) this.bind.set(name, [new THREE.Quaternion(), bone.position.clone()]);
    if (this.sword) this.blade.set(0.13, -0.9, -0.42).normalize();
    this.toBind(null);
    this.soles = this.at('foot_l', _a).y;
  }

  at(name: string, out: THREE.Vector3): THREE.Vector3 {
    return (this.bones.get(name) as THREE.Bone).getWorldPosition(out);
  }

  /** The bind pose; fingers from `clip`, if there is one. */
  toBind(clip: THREE.AnimationClip | null): void {
    for (const [name, [q, p]] of this.bind) {
      const bone = this.bones.get(name) as THREE.Bone;
      bone.quaternion.copy(q);
      bone.position.copy(p);
    }
    if (clip) for (const track of clip.tracks) {
      const [name, property] = track.name.split('.');
      if (property === 'quaternion' && /thumb|index|middle|ring|pinky/.test(name)) this.bones.get(name)?.quaternion.fromArray(track.values, 0);
    }
    if (this.sword) {
      this.sword.quaternion.identity();
      if (this.sheathed) this.sword.position.copy(this.sheathed);
      else this.sheathed = this.sword.position.clone();
    }
    this.begin(this.model);
  }

  private sheathed: THREE.Vector3 | null = null;

  seat(seat: Seat): void {
    for (const name in seat.turns) {
      const [x, y, z] = seat.turns[name];
      this.turn(name, Y, y);
      this.turn(name, X, x);
      this.turn(name, Z, z);
    }
    for (const name in seat.limbs) {
      const [child, x, y, z] = seat.limbs[name];
      this.aim(name, child, _d.set(x, y, z), 1);
    }
  }

  look(yaw: number, down = 0): void {
    this.turn('spine_03', Y, yaw * 0.12);
    this.turn('neck_01', Y, yaw * 0.38);
    this.turn('Head', Y, yaw * 0.5);
    this.turn('Head', X, down);
  }

  breathe(k: number): void {
    this.turn('spine_02', X, -0.012 * k);
    this.turn('spine_03', X, -0.014 * k);
    this.turn('Head', X, 0.02 * k);
    for (const [side, s] of [['l', 1], ['r', -1]] as const) this.turn(`clavicle_${side}`, Z, 0.02 * k * s);
  }

  /** Hips to where the soles stand on the ground, a little to one side with the weight; the feet stay. */
  settle(shift: number): void {
    const hips = this.bones.get('pelvis') as THREE.Bone;
    const parent = hips.parent as THREE.Object3D;
    const feet = (['l', 'r'] as const).map((s) => this.at(`foot_${s}`, new THREE.Vector3()));
    const drop = this.soles - Math.min(feet[0].y, feet[1].y) - Math.abs(shift) * 0.12 - 0.002;
    hips.position.copy(parent.worldToLocal(hips.getWorldPosition(_a).add(_b.set(shift, drop, 0))));
    hips.updateWorldMatrix(false, true);
    for (const [i, side] of (['l', 'r'] as const).entries()) {
      this.bones.get(`foot_${side}`)!.getWorldQuaternion(_q2);
      const keep = _q2.clone();
      feet[i].y = this.soles;
      this.reach(`thigh_${side}`, `calf_${side}`, `foot_${side}`, feet[i], _e.set(0, 0, 1));
      setWorld(this.bones.get(`foot_${side}`) as THREE.Bone, keep);
      this.bones.get(`foot_${side}`)!.updateWorldMatrix(false, true);
    }
  }

  /** Two bones to a place, the middle joint bent toward `out`. */
  reach(upper: string, lower: string, end: string, to: THREE.Vector3, out: THREE.Vector3): void {
    const [p, m, e] = [this.at(upper, new THREE.Vector3()), this.at(lower, new THREE.Vector3()), this.at(end, new THREE.Vector3())];
    const [l1, l2] = [p.distanceTo(m), m.distanceTo(e)];
    const line = to.clone().sub(p);
    const d = Math.min(line.length(), (l1 + l2) * 0.9995);
    line.normalize();
    const bend = out.clone().addScaledVector(line, -out.dot(line)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const knee = p.clone().addScaledVector(line, along).addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    this.aim(upper, lower, knee.clone().sub(p), 1);
    this.aim(lower, end, p.clone().addScaledVector(line, d).sub(knee), 1);
  }

  /** The hand's own direction, and which way its back looks. */
  hand(side: 'l' | 'r', along: THREE.Vector3, back: THREE.Vector3): void {
    const name = `hand_${side}`;
    this.aim(name, `middle_01_${side}`, along.clone(), 1);
    const bone = this.bones.get(name) as THREE.Bone;
    const [w, i, p] = [this.at(name, _a), this.at(`index_01_${side}`, _b), this.at(`pinky_01_${side}`, _c)];
    // In the bind pose the palms look down.
    const now = i.sub(w).cross(p.sub(w)).multiplyScalar(side === 'l' ? 1 : -1).normalize();
    if (now.lengthSq() < 0.5) return;
    const axis = along.clone().normalize();
    const flat = (v: THREE.Vector3): THREE.Vector3 => v.clone().addScaledVector(axis, -v.dot(axis)).normalize();
    const [f, t] = [flat(now), flat(back)];
    const angle = Math.atan2(_d.crossVectors(f, t).dot(axis), f.dot(t));
    setWorld(bone, bone.getWorldQuaternion(_q).premultiply(_q2.setFromAxisAngle(axis, angle)));
    bone.updateWorldMatrix(false, true);
  }

  /** A frame of a clip, straight into the bones. */
  play(clip: THREE.AnimationClip, i: number): void {
    for (const track of clip.tracks) {
      const [name, property] = track.name.split('.');
      const bone = this.bones.get(name);
      if (property === 'quaternion') bone?.quaternion.fromArray(track.values, i * 4);
      else bone?.position.fromArray(track.values, i * 3);
    }
    this.begin(this.model);
  }

  /** How much higher the hips may be in a walk so that its legs are all but straight and every sole that carries stays where it is. */
  riseOf(clip: THREE.AnimationClip, steps: number): number {
    let rise = Infinity;
    for (let i = 0; i <= steps; i++) {
      this.toBind(null);
      this.play(clip, i);
      for (const side of ['l', 'r'] as const) {
        const [hip, knee, foot] = [`thigh_${side}`, `calf_${side}`, `foot_${side}`].map((n) => this.at(n, new THREE.Vector3()));
        if (foot.y > this.soles + 0.06) continue;
        const long = (hip.distanceTo(knee) + knee.distanceTo(foot)) * 0.997;
        rise = Math.min(rise, Math.sqrt(Math.max(0, long * long - (hip.x - foot.x) ** 2 - (hip.z - foot.z) ** 2)) - (hip.y - foot.y));
      }
    }
    return THREE.MathUtils.clamp(rise, 0, 0.06);
  }

  /**
   * The walk made a march: hips higher, so the legs are straighter; the trunk upright and still, the right arm straight, measured,
   * against its leg. The feet go exactly where the walk sets them: what touches the ground must not slide.
   */
  march(rise: number): void {
    const feet = (['l', 'r'] as const).map((side) => ({ side, at: this.at(`foot_${side}`, new THREE.Vector3()), turn: this.bones.get(`foot_${side}`)!.getWorldQuaternion(new THREE.Quaternion()) }));
    for (const name of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head']) this.bones.get(name)?.quaternion.slerp(_q.identity(), 0.7);
    for (const side of ['l', 'r']) for (const name of ['clavicle', 'upperarm', 'lowerarm', 'hand']) this.bones.get(`${name}_${side}`)?.quaternion.identity();
    const hips = this.bones.get('pelvis') as THREE.Bone;
    hips.updateWorldMatrix(true, false);
    hips.position.copy((hips.parent as THREE.Object3D).worldToLocal(hips.getWorldPosition(_a).add(_b.set(0, rise, 0))));
    this.begin(this.model);
    this.seat({ turns: { spine_02: [-0.03, 0, 0], spine_03: [-0.05, 0, 0], neck_01: [0.05, 0, 0] }, limbs: {} });
    for (const { side, at, turn } of feet) {
      // The leg that swings is stretched once it is ahead of the body; the closer to the ground, the less, and never lower than the walk has it.
      const hip = this.at(`thigh_${side}`, new THREE.Vector3());
      const air = smooth(0.02, 0.1, at.y - this.soles) * smooth(0.12, 0.38, at.z - hip.z);
      if (air > 0) {
        const knee = this.at(`calf_${side}`, new THREE.Vector3());
        const calf = at.clone().sub(knee);
        const low = at.y;
        at.copy(knee).addScaledVector(calf.clone().normalize().lerp(knee.clone().sub(hip).normalize(), 0.45 * air).normalize(), calf.length());
        at.y = Math.max(at.y, low);
      }
      this.reach(`thigh_${side}`, `calf_${side}`, `foot_${side}`, at, _e.set(0, 0, 1));
      const foot = this.bones.get(`foot_${side}`) as THREE.Bone;
      setWorld(foot, turn);
      foot.updateWorldMatrix(false, true);
    }
    const leg = this.at('calf_l', new THREE.Vector3()).sub(this.at('thigh_l', _b));
    const swing = Math.sin(Math.atan2(leg.z, -leg.y)) * 0.95;
    this.aim('upperarm_r', 'lowerarm_r', new THREE.Vector3(-0.12, -1, swing), 1);
    this.aim('lowerarm_r', 'hand_r', new THREE.Vector3(-0.03, -1, swing + 0.16 + 0.1 * swing), 1);
    this.hand('r', new THREE.Vector3(0.03, -1, swing + 0.2), new THREE.Vector3(-1, 0, 0.1));
    this.fist('r', 0.85);
  }

  /** Forward about the body's side axis. */
  turnBy(name: string, angle: number): void {
    this.turn(name, X, angle);
  }

  /** Fingers closed by a share; the thumb less. */
  fist(side: 'l' | 'r', k: number): void {
    const s = side === 'l' ? 1 : -1;
    for (const finger of ['index', 'middle', 'ring', 'pinky']) for (const n of [1, 2, 3]) this.bones.get(`${finger}_0${n}_${side}`)?.quaternion.setFromAxisAngle(Z, s * k * (n === 2 ? 1.5 : 1.15));
    this.model.updateWorldMatrix(false, true);
  }

  get armed(): boolean {
    return this.sword !== null;
  }

  /** The pommel's place while the sword hangs at the hip. */
  hilt(out: THREE.Vector3, up: number): THREE.Vector3 {
    if (!this.sword) return this.at('pelvis', out).add(_b.set(0.24, 0.02, 0.1));
    return this.sword.localToWorld(out.set(0, 0, 0)).addScaledVector(this.blade, -up);
  }

  /** The sword upright, its point at (0, `ground`, `ahead`). Returns where the pommel is. */
  plant(ahead: number, lean: number, long: number, out: THREE.Vector3): THREE.Vector3 {
    const { sword } = this;
    if (!sword?.parent) return out;
    const down = new THREE.Vector3(0, -1, lean).normalize();
    const grip = new THREE.Vector3(0, 0.004, ahead).addScaledVector(down, -long);
    // The flat of the blade to the front.
    _q.setFromUnitVectors(this.blade, down);
    const flat = new THREE.Vector3(0, 0, 1).cross(this.blade).normalize().applyQuaternion(_q);
    _q.premultiply(_q2.setFromAxisAngle(down, Math.atan2(_a.crossVectors(flat, X).dot(down), flat.dot(X))));
    sword.position.copy(sword.parent.worldToLocal(grip.clone()));
    // Its bind has no turn of its own; the body looks along +z in the world, the raw bones along −z.
    const root = this.model.children[0].getWorldQuaternion(new THREE.Quaternion());
    sword.quaternion.copy(sword.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(_q).multiply(root));
    sword.updateWorldMatrix(false, true);
    return out.copy(grip).addScaledVector(down, -0.2);
  }
}

/** How long the sword is from the grip's bone to its point, in the body's own size. */
const BLADE = 0.72;

/** Write clips for one body into `clips`. `walk`: the clip the march is made of. */
export function guardClips(model: THREE.Object3D, bones: ReadonlyMap<string, THREE.Bone>, clips: Map<string, THREE.AnimationClip>, walk: string, idle: string): void {
  const drill = new Drill(model, bones);
  const base = clips.get(idle) ?? null;
  const sword = model.getObjectByName(SWORD_BONE);

  const lower = (n: number): number => Math.min(1, Math.max(0, n));
  /** One moment of standing; `bow` 0…1 of the salute. */
  const stand = (how: Watch, t: number, bow: number): void => {
    drill.toBind(base);
    drill.seat(LEGS[how]);
    const sway = Math.sin((t / LONG) * Math.PI * 2);
    drill.settle(how === 'ease' ? 0.016 * sway : how === 'hand' ? 0.007 * sway : 0);
    drill.breathe(Math.sin((t / LONG) * Math.PI * 2 * 3));
    drill.look(bow > 0 ? 0 : LOOK[how](t), 0.3 * bow);
    if (bow > 0) for (const name of ['spine_01', 'spine_02', 'spine_03']) drill.turnBy(name, 0.05 * bow);
    const chest = drill.at('spine_03', new THREE.Vector3());
    const hips = drill.at('pelvis', new THREE.Vector3());
    if (how === 'sword' && drill.armed) {
      const pommel = drill.plant(0.3, 0.03, BLADE, new THREE.Vector3());
      // The left hand lies on the pommel, the right over it.
      for (const [side, s, up, dx] of [['l', 1, 0.022, 0.05], ['r', -1, 0.05, 0.045]] as const) {
        drill.reach(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, pommel.clone().add(new THREE.Vector3(s * dx, up, -0.055)), new THREE.Vector3(s, -0.25, -0.1));
        drill.hand(side, new THREE.Vector3(-s * 0.72, -0.12, 0.62), new THREE.Vector3(s * 0.1, 1, 0.3));
        drill.fist(side, 0.32);
      }
      return;
    }
    if (how === 'ease') {
      for (const [side, s] of [['l', 1], ['r', -1]] as const) {
        const behind = new THREE.Vector3(s * 0.035, hips.y + 0.05 - (s < 0 ? 0.035 : 0), hips.z - 0.215 - (s < 0 ? 0.03 : 0));
        if (side === 'r' && bow > 0) behind.lerp(new THREE.Vector3(0.05, chest.y + 0.07, chest.z + 0.2), smooth(0, 1, bow));
        const front = side === 'r' ? bow : 0;
        drill.reach(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, behind, new THREE.Vector3(s, -0.1, -0.5 + front * 0.3));
        drill.hand(side, new THREE.Vector3(-s, -0.25, front > 0.5 ? 0.15 : -0.1), new THREE.Vector3(0, 0.1, front > 0.5 ? 1 : -1));
        drill.fist(side, 0.4 + 0.5 * front);
      }
      return;
    }
    resting(drill);
    // The right arm hangs straight, the hand closed at the seam; to salute the fist goes to the heart.
    const s = -1;
    const down = drill.at('upperarm_r', new THREE.Vector3()).add(new THREE.Vector3(-0.075, -0.6, 0.03));
    down.lerp(new THREE.Vector3(0.05, chest.y + 0.07, chest.z + 0.2), smooth(0, 1, bow));
    drill.reach('upperarm_r', 'lowerarm_r', 'hand_r', down, new THREE.Vector3(s, 0, -0.8 + 0.7 * bow));
    drill.hand('r', new THREE.Vector3(0.02 + bow * 0.98, -1 + bow * 0.95, 0.06 + bow * 0.1), new THREE.Vector3(s * (1 - bow), 0.05, bow));
    drill.fist('r', 0.55 + 0.35 * bow);
  };

  const record = (name: string, seconds: number, n: number, at: (t: number) => void): void => {
    const times = Float32Array.from({ length: n + 1 }, (_, i) => (i / n) * seconds);
    const names = [...bones.keys()];
    const turns = names.map(() => new Float32Array((n + 1) * 4));
    const hips = new Float32Array((n + 1) * 3);
    const [sq, sp] = [new Float32Array((n + 1) * 4), new Float32Array((n + 1) * 3)];
    for (let i = 0; i <= n; i++) {
      at(times[i]);
      names.forEach((bone, k) => bones.get(bone)!.quaternion.toArray(turns[k], i * 4));
      bones.get('pelvis')!.position.toArray(hips, i * 3);
      sword?.quaternion.toArray(sq, i * 4);
      sword?.position.toArray(sp, i * 3);
    }
    const tracks: THREE.KeyframeTrack[] = names.map((bone, k) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times as unknown as number[], turns[k] as unknown as number[]));
    tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times as unknown as number[], hips as unknown as number[]));
    if (sword && /Sword/.test(name)) tracks.push(new THREE.QuaternionKeyframeTrack(`${SWORD_BONE}.quaternion`, times as unknown as number[], sq as unknown as number[]), new THREE.VectorKeyframeTrack(`${SWORD_BONE}.position`, times as unknown as number[], sp as unknown as number[]));
    clips.set(name, new THREE.AnimationClip(name, seconds, tracks));
  };

  for (const how of Object.keys(WATCH) as Watch[]) {
    record(WATCH[how], LONG, 96, (t) => stand(how, t, 0));
    record(SALUTE[how], SALUTE_LONG, 40, (t) => stand(how, 0, lower(held(t, 0.05, SALUTE_LONG - 0.05))));
  }

  const step = clips.get(walk);
  if (!step) return;
  const steps = step.tracks[0].times.length - 1;
  const rise = drill.riseOf(step, steps);
  record(MARCH, step.duration, steps, (t) => {
    drill.toBind(null);
    drill.play(step, Math.round((t / step.duration) * steps));
    drill.march(rise);
    resting(drill);
  });
  drill.toBind(null);
}

/** The left hand on the pommel of the sword at the hip, the elbow a little out and behind. */
function resting(drill: Drill): void {
  const hilt = drill.hilt(new THREE.Vector3(), 0.17);
  drill.reach('upperarm_l', 'lowerarm_l', 'hand_l', hilt.clone().add(new THREE.Vector3(0.012, 0.045, -0.06)), new THREE.Vector3(0.8, 0, -0.75));
  drill.hand('l', new THREE.Vector3(-0.1, -0.35, 0.93), new THREE.Vector3(0.35, 0.93, 0.3));
  drill.fist('l', 0.42);
}
