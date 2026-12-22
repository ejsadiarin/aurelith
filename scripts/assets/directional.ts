/**
 * Directional gaits (#76, #48): strafe, backpedal and diagonal loops derived
 * from the CC0 forward clips, because the free UAL packs ship only forward
 * locomotion. Our own work on top of CC0 sources; runs inside build-hero.ts.
 *
 * For a travel direction θ (yaw from the facing, + = the hero's left) each key:
 *  - takes the forward clip at the same phase, or time-reversed for the
 *    backward half (a backpedal is close to a forward stride played backwards),
 *    aligned on the left foot's mid-stance so all directions share one phase;
 *  - turns the hips part of the way toward the travel and turns the chest and
 *    head back to the facing;
 *  - swings the feet along the travel direction with a shorter, lower stride;
 *  - solves both legs for the new ankles (two bones, knee over the toes).
 */
import type { Animation, Document, Node } from '@gltf-transform/core';
import * as THREE from 'three';

export interface Direction {
  /** Suffix in the clip name. */
  id: 'FL' | 'L' | 'LB' | 'BL' | 'B' | 'BR' | 'RB' | 'R' | 'FR';
  /** Travel yaw from the facing, degrees (+ = left). */
  yaw: number;
  /**
   * Stride played backwards, hips turned away from the travel. A pure strafe
   * exists both ways (`L` and `LB`), so the graph can keep one footing across
   * the side and swap the hips once, instead of mixing opposite strides.
   */
  backward: boolean;
}

export const DIRECTIONS: readonly Direction[] = [
  { id: 'FL', yaw: 45, backward: false },
  { id: 'L', yaw: 90, backward: false },
  { id: 'FR', yaw: -45, backward: false },
  { id: 'R', yaw: -90, backward: false },
  { id: 'B', yaw: 180, backward: true },
  { id: 'BL', yaw: 135, backward: true },
  { id: 'LB', yaw: 90, backward: true },
  { id: 'BR', yaw: -135, backward: true },
  { id: 'RB', yaw: -90, backward: true },
];

/** `Jog_Fwd_Loop` + 'L' → `Jog_L_Loop`; `Walk_Loop` + 'L' → `Walk_L_Loop`. */
export function directionalName(source: string, id: Direction['id']): string {
  return `${source.replace(/(_Fwd)?_Loop$/, '')}_${id}_Loop`;
}

export interface GaitShape {
  /** Stride length over the forward clip's, sideways and backward (diagonals sit between). */
  side: number;
  back: number;
  /** Foot lift over the forward clip's. */
  lift: number;
  /** Extra foot height mid-swing, metres. */
  clear: number;
  /** Arm swing left (0..1). */
  arms: number;
  /** Degrees the torso is brought upright when backing away. */
  upright: number;
}

const FPS = 30;
const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

interface Track {
  times: Float32Array;
  values: Float32Array;
}

const wrapDeg = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
const yawQ = (deg: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(UP, deg * DEG);

/** A tilt of `deg` toward the ground direction `yaw` (0 = forward). */
function tiltQ(yaw: number, deg: number): THREE.Quaternion {
  // Axis = up × direction, so a positive angle leans that way.
  const axis = new THREE.Vector3(Math.cos(yaw * DEG), 0, -Math.sin(yaw * DEG));
  return new THREE.Quaternion().setFromAxisAngle(axis, deg * DEG);
}

class Rig {
  readonly bones = new Map<string, THREE.Object3D>();
  readonly order: string[] = [];
  readonly root = new THREE.Group();

  constructor(doc: Document) {
    const visit = (node: Node, parent: THREE.Object3D): void => {
      const object = new THREE.Object3D();
      object.name = node.getName();
      object.position.fromArray(node.getTranslation());
      object.quaternion.fromArray(node.getRotation());
      parent.add(object);
      this.bones.set(object.name, object);
      this.order.push(object.name);
      for (const child of node.listChildren()) visit(child, object);
    };
    for (const node of doc.getRoot().listScenes()[0].listChildren()) visit(node, this.root);
    this.root.updateMatrixWorld(true);
  }

  get(name: string): THREE.Object3D {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`directional: bone ${name} missing`);
    return bone;
  }

  position(name: string): THREE.Vector3 {
    return this.get(name).getWorldPosition(new THREE.Vector3());
  }

  rotation(name: string): THREE.Quaternion {
    return this.get(name).getWorldQuaternion(new THREE.Quaternion());
  }

  setRotation(name: string, world: THREE.Quaternion): void {
    const bone = this.get(name);
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parent.invert().multiply(world));
    bone.updateMatrixWorld(true);
  }

  /** Turn `name` so the world direction `from` points along `to`. */
  aim(name: string, from: THREE.Vector3, to: THREE.Vector3): void {
    const turn = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
    this.setRotation(name, turn.multiply(this.rotation(name)));
  }
}

function tracksOf(animation: Animation): { rotation: Map<string, Track>; translation: Map<string, Track>; duration: number } {
  const rotation = new Map<string, Track>();
  const translation = new Map<string, Track>();
  let duration = 0;
  for (const channel of animation.listChannels()) {
    const node = channel.getTargetNode();
    const sampler = channel.getSampler();
    const input = sampler?.getInput()?.getArray();
    const output = sampler?.getOutput()?.getArray();
    if (!node || !input || !output) continue;
    const track = { times: Float32Array.from(input), values: Float32Array.from(output) };
    duration = Math.max(duration, track.times[track.times.length - 1]);
    if (channel.getTargetPath() === 'rotation') rotation.set(node.getName(), track);
    else if (channel.getTargetPath() === 'translation') translation.set(node.getName(), track);
  }
  return { rotation, translation, duration };
}

function keyAt(track: Track, t: number): { i: number; j: number; k: number } {
  const n = track.times.length;
  let i = 0;
  while (i < n - 2 && track.times[i + 1] <= t) i++;
  const j = Math.min(n - 1, i + 1);
  const span = track.times[j] - track.times[i];
  return { i, j, k: span > 0 ? Math.min(1, Math.max(0, (t - track.times[i]) / span)) : 0 };
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();

/** Pose the rig from the source clip at `t` seconds (hips translation only, like the shipped clips). */
function pose(rig: Rig, tracks: ReturnType<typeof tracksOf>, t: number): void {
  for (const [name, track] of tracks.rotation) {
    const bone = rig.bones.get(name);
    if (!bone) continue;
    const { i, j, k } = keyAt(track, t);
    _qa.fromArray(track.values, i * 4);
    _qb.fromArray(track.values, j * 4);
    bone.quaternion.copy(_qa.slerp(_qb, k));
  }
  const hips = tracks.translation.get('pelvis');
  if (hips) {
    const { i, j, k } = keyAt(hips, t);
    rig
      .get('pelvis')
      .position.fromArray(hips.values, i * 3)
      .lerp(new THREE.Vector3().fromArray(hips.values, j * 3), k);
  }
  rig.root.updateMatrixWorld(true);
}

/** Time of the left foot's mid-stance (circular mean of its lowest frames). */
function midStance(rig: Rig, tracks: ReturnType<typeof tracksOf>): number {
  const n = 96;
  const heights: number[] = [];
  for (let i = 0; i < n; i++) {
    pose(rig, tracks, (i / n) * tracks.duration);
    heights.push(rig.position('ball_l').y);
  }
  const low = Math.min(...heights) + 0.02;
  let sin = 0;
  let cos = 0;
  heights.forEach((y, i) => {
    if (y > low) return;
    sin += Math.sin((i / n) * Math.PI * 2);
    cos += Math.cos((i / n) * Math.PI * 2);
  });
  const angle = Math.atan2(sin, cos);
  return ((angle < 0 ? angle + Math.PI * 2 : angle) / (Math.PI * 2)) * tracks.duration;
}

const ARMS = ['clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r'];

/** Add one directional loop to `doc`, derived from the forward clip `source`. */
export function addDirectional(doc: Document, source: string, direction: Direction, shape: GaitShape): Animation {
  const animation = doc.getRoot().listAnimations().find((a) => a.getName() === source);
  if (!animation) throw new Error(`directional: clip ${source} missing`);
  const rig = new Rig(doc);
  const tracks = tracksOf(animation);
  const { duration } = tracks;
  const { backward } = direction;
  /** Travel relative to the stride being played: ±90 at most. */
  const psi = backward ? wrapDeg(direction.yaw - 180) : direction.yaw;
  const sideways = Math.abs(Math.sin(direction.yaw * DEG));
  const stride = backward ? THREE.MathUtils.lerp(shape.back, shape.side, sideways) : THREE.MathUtils.lerp(1, shape.side, sideways);
  const lift = THREE.MathUtils.lerp(1, shape.lift, backward ? 1 : sideways);
  const arms = THREE.MathUtils.lerp(1, shape.arms, backward ? 1 : sideways);
  const hipYaw = psi * 0.5;
  const footYaw = psi * 0.62;
  const stanceL = midStance(rig, tracks);

  // Mean arm pose over the cycle: the swing is damped toward it.
  const mean = new Map<string, THREE.Quaternion>();
  const samples = 32;
  for (let i = 0; i < samples; i++) {
    pose(rig, tracks, (i / samples) * duration);
    for (const name of ARMS) {
      const q = rig.get(name).quaternion;
      const m = mean.get(name);
      if (!m) mean.set(name, q.clone());
      else m.slerp(q, 1 / (i + 1));
    }
  }
  // How far the forward clip leans: chest over hips, averaged.
  pose(rig, tracks, stanceL);
  const spine = rig.position('neck_01').sub(rig.position('pelvis'));
  const lean = Math.atan2(spine.z, spine.y) / DEG;
  const ankleRest = Math.min(rig.position('foot_l').y, rig.position('foot_r').y);

  // Swing speed of each foot over the cycle: the derived strides are shorter, so
  // the foot gets a little extra height while it swings through.
  const swing = (side: 'l' | 'r', t: number): number => {
    const h = duration / 60;
    const at = (x: number): number => {
      pose(rig, tracks, ((x % duration) + duration) % duration);
      return rig.position(`foot_${side}`).z;
    };
    return Math.max(0, (at(t + h) - at(t - h)) / (2 * h));
  };
  let fastest = 0;
  for (let i = 0; i < 60; i++) fastest = Math.max(fastest, swing('l', (i / 60) * duration));

  const frames = Math.max(2, Math.round(duration * FPS));
  const out = new Map<string, number[]>();
  const hipsOut: number[] = [];
  const times: number[] = [];
  const rotate = (v: THREE.Vector3, deg: number): THREE.Vector3 => v.applyAxisAngle(UP, deg * DEG);

  for (let f = 0; f <= frames; f++) {
    const t = (f / frames) * duration;
    times.push(t);
    let s = backward ? 2 * stanceL - t : t;
    s = ((s % duration) + duration) % duration;
    // The last key repeats the first exactly.
    if (f === frames) s = backward ? (((2 * stanceL) % duration) + duration) % duration : 0;
    const bump = { l: swing('l', s) / fastest, r: swing('r', s) / fastest };
    pose(rig, tracks, s);

    const legs = (['l', 'r'] as const).map((side) => ({
      side,
      hip: rig.position(`thigh_${side}`),
      knee: rig.position(`calf_${side}`),
      ankle: rig.position(`foot_${side}`),
      thighQ: rig.rotation(`thigh_${side}`),
      calfQ: rig.rotation(`calf_${side}`),
      footQ: rig.rotation(`foot_${side}`),
    }));
    const upper = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'].map((name) => ({ name, q: rig.rotation(name) }));
    const hips = rig.position('pelvis');
    const hipsQ = rig.rotation('pelvis');

    // Hips: turned part of the way toward the travel; the sway turns with them.
    const hipsAt = rotate(new THREE.Vector3(hips.x, 0, hips.z), hipYaw).setY(hips.y);
    const pelvis = rig.get('pelvis');
    pelvis.position.copy(pelvis.parent!.worldToLocal(hipsAt.clone()));
    const settle = backward ? tiltQ(0, -shape.upright * 0.4) : new THREE.Quaternion();
    rig.setRotation('pelvis', settle.clone().multiply(yawQ(hipYaw)).multiply(hipsQ));

    // Spine: unwind back to the facing; keep the lean pointing along the travel.
    const unwind = [0.72, 0.42, 0.2, 0.08, 0];
    upper.forEach(({ name, q }, i) => {
      const yaw = hipYaw * unwind[i];
      const share = i / (upper.length - 1);
      const world = yawQ(yaw).multiply(q);
      if (backward) {
        world.premultiply(tiltQ(0, -THREE.MathUtils.lerp(shape.upright * 0.6, shape.upright, share)));
        world.premultiply(tiltQ(psi + 180, lean * 0.3 * sideways * (1 - share)));
      } else {
        // Move part of the lean from the facing to the travel.
        world.premultiply(tiltQ(yaw, -lean * 0.45 * sideways));
        world.premultiply(tiltQ(psi, lean * 0.4 * sideways * (1 - share * 0.8)));
      }
      rig.setRotation(name, world);
    });
    for (const name of ARMS) {
      const bone = rig.get(name);
      bone.quaternion.copy(mean.get(name)!.clone().slerp(bone.quaternion, arms));
    }
    rig.root.updateMatrixWorld(true);

    // Legs: the stride runs along the travel, the stance width stays under the hips.
    for (const leg of legs) {
      const ankle = rotate(new THREE.Vector3(0, 0, leg.ankle.z * stride), psi).add(rotate(new THREE.Vector3(leg.ankle.x * (1 + 0.25 * sideways), 0, 0), hipYaw));
      ankle.y = ankleRest + (leg.ankle.y - ankleRest) * lift + bump[leg.side] ** 2 * shape.clear * (backward ? 1 : sideways);
      const hip = rig.position(`thigh_${leg.side}`);
      const l1 = leg.hip.distanceTo(leg.knee);
      const l2 = leg.knee.distanceTo(leg.ankle);
      const axis = ankle.clone().sub(hip);
      const d = Math.min(axis.length(), (l1 + l2) * 0.997);
      axis.normalize();
      const target = hip.clone().addScaledVector(axis, d);
      // Knee over the toes: the forward clip's bend direction, turned with the foot.
      const srcAxis = leg.ankle.clone().sub(leg.hip).normalize();
      const bend = leg.knee.clone().sub(leg.hip);
      bend.addScaledVector(srcAxis, -bend.dot(srcAxis));
      const forward = new THREE.Vector3(0, 0, 1);
      bend.normalize().lerp(forward, 0.35);
      rotate(bend, footYaw);
      bend.addScaledVector(axis, -bend.dot(axis)).normalize();
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      const knee = hip.clone().addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
      rig.setRotation(`thigh_${leg.side}`, yawQ(footYaw).multiply(leg.thighQ));
      rig.aim(`thigh_${leg.side}`, rig.position(`calf_${leg.side}`).sub(hip), knee.clone().sub(hip));
      rig.setRotation(`calf_${leg.side}`, yawQ(footYaw).multiply(leg.calfQ));
      const kneeAt = rig.position(`calf_${leg.side}`);
      rig.aim(`calf_${leg.side}`, rig.position(`foot_${leg.side}`).sub(kneeAt), target.sub(kneeAt));
      rig.setRotation(`foot_${leg.side}`, yawQ(footYaw).multiply(leg.footQ));
    }

    hipsOut.push(...pelvis.position.toArray());
    for (const name of tracks.rotation.keys()) {
      const bone = rig.bones.get(name);
      if (!bone) continue;
      let list = out.get(name);
      if (!list) out.set(name, (list = []));
      const q = bone.quaternion;
      // Keep neighbouring keys on the same side of the 4-sphere.
      const n = list.length;
      const flip = n >= 4 && list[n - 4] * q.x + list[n - 3] * q.y + list[n - 2] * q.z + list[n - 1] * q.w < 0 ? -1 : 1;
      list.push(q.x * flip, q.y * flip, q.z * flip, q.w * flip);
    }
  }

  const buffer = doc.getRoot().listBuffers()[0];
  const nodes = new Map(doc.getRoot().listSkins()[0].listJoints().map((joint) => [joint.getName(), joint]));
  const clip = doc.createAnimation(directionalName(source, direction.id));
  const input = doc.createAccessor().setType('SCALAR').setArray(Float32Array.from(times)).setBuffer(buffer);
  const add = (name: string, path: 'rotation' | 'translation', values: number[]): void => {
    const node = nodes.get(name);
    if (!node) return;
    const output = doc
      .createAccessor()
      .setType(path === 'rotation' ? 'VEC4' : 'VEC3')
      .setArray(Float32Array.from(values))
      .setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  add('pelvis', 'translation', hipsOut);
  for (const [name, values] of out) add(name, 'rotation', values);
  return clip;
}
