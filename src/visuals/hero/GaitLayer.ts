/**
 * #238: the upper body answers the legs. The run clips fold the arms at the belt and hold the shoulders square, which
 * reads as stiff; here the shoulders turn against the hips, each arm swings from the shoulder against its own leg,
 * the elbow closes on the way forward and opens behind, and the head stays level over it. Read off the thighs as they
 * are posed, so it fits every gait, direction and pace. After a while of running the body settles into it (`ease`):
 * lower, looser arms, a deeper breath, a glance to the side. Goes on after the torso of a swing and before foot IK;
 * `WeaponPose.arms` then puts a hand that holds something near its place.
 */
import * as THREE from 'three';
import { spring, stepSpring } from '../anim/springs';
import { clamp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import { leanOn } from './SlopeGait';
import { setWorld } from './WeaponPose';

/** What a hero's own bearing makes of it. */
export interface GaitManner {
  /** Swing of the arms, turn of the shoulders, sway of the hips. */
  arms: number;
  shoulders: number;
  hips: number;
  /** How far running arms are held off the body, radians. */
  wide: number;
  /** #283: how much of a slope shows in the trunk and the arms. */
  climb: number;
  /** The same at a walk, added to what the walk clip already does: below 0 calms the clip. */
  walk: { arms: number; shoulders: number; hips: number };
}

export const GAIT_MANNER: Record<'seraphine' | 'elian', GaitManner> = {
  // Light: the hips and wrists carry it. Broad: the shoulders do (#124).
  // At a walk the townsfolk's clip swings by itself (`STROLL` in `manner.ts`).
  seraphine: { arms: 0.92, shoulders: 0.85, hips: 1.2, wide: 0.05, climb: 0.85, walk: { arms: 0, shoulders: 0, hips: 0 } },
  elian: { arms: 0.8, shoulders: 1.15, hips: 0.7, wide: -0.04, climb: 1.1, walk: { arms: 0, shoulders: 0, hips: 0 } },
};

/** Seconds of running until the body starts to settle into it, and until it has. */
export const LONG_RUN = { from: 7, full: 12 } as const;
/** Between two glances on a long run, s; how long one lasts, and how far it turns. */
const GLANCE = { every: 6.5, lasts: 1.9, turn: 0.42 } as const;

/** How long a runner has been at it: a short stop or a corner does not start it anew, a rest does. Pure. */
export function runFor(held: number, running: boolean, dt: number): number {
  return running ? Math.min(LONG_RUN.full + 60, held + dt) : Math.max(0, Math.min(held, LONG_RUN.full) - dt * 4);
}

/** 0…1 how far the body has settled into a run of `seconds`. */
export function ease(seconds: number): number {
  const u = clamp((seconds - LONG_RUN.from) / (LONG_RUN.full - LONG_RUN.from), 0, 1);
  return u * u * (3 - 2 * u);
}

/** The glance's turn (radians to the hero's left) at a moment of a long run: now to one side, now to the other. */
export function glance(seconds: number): number {
  const t = seconds - LONG_RUN.full;
  if (t < 0) return 0;
  const n = Math.floor(t / GLANCE.every);
  const u = (t - n * GLANCE.every) / GLANCE.lasts;
  if (u >= 1) return 0;
  // Over quickly, held, and back.
  const there = clamp(u / 0.28, 0, 1);
  const back = clamp((1 - u) / 0.34, 0, 1);
  const w = Math.min(there * there * (3 - 2 * there), back * back * (3 - 2 * back));
  return GLANCE.turn * w * (n % 2 === 0 ? 1 : -1);
}

const _root = new THREE.Quaternion();
const _inv = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export class GaitLayer {
  /** Right leg ahead of the left, eased a little behind the legs as arms are. */
  private readonly swing = spring();
  /** On springs: let go from one frame to the next, a swinging arm jerks. */
  private readonly run = spring();
  private readonly walk = spring();
  private seconds = 0;
  /** An empty scabbard hangs at the left hip: that arm goes wide of it at a walk. */
  scabbard = false;
  /** #283: rise of the way (`SlopeGait.grade`). */
  grade = 0;
  private clock = 0;

  constructor(
    private readonly bones: ReadonlyMap<string, THREE.Bone>,
    private readonly manner: GaitManner,
  ) {}

  /** `free`: nothing else has the torso and arms. */
  update(dt: number, graph: AnimGraph, root: THREE.Object3D, free: boolean): void {
    const on = free && graph.state === 'loco' && !graph.armsTaken;
    // Sidestepping and backing off the arms stay nearer the body.
    const ahead = on ? 0.4 + 0.6 * graph.ahead : 0;
    // A brisk walk has a little of the jog in it: that is no run yet.
    const runs = clamp((graph.runs - 0.35) / 0.5, 0, 1);
    const run = clamp(stepSpring(this.run, ahead * runs, on ? 0.8 : 2.4, 1, dt), 0, 1);
    const stroll = clamp(stepSpring(this.walk, ahead * graph.strolls, on ? 0.8 : 2.4, 1, dt), 0, 1);
    this.seconds = runFor(this.seconds, graph.state === 'loco' && graph.runs > 0.6, dt);
    if (run + stroll < 0.004) {
      this.swing.x = this.swing.v = 0;
      return;
    }
    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(_root);
    _inv.copy(_root).invert();
    const apart = clamp((this.forward('r') - this.forward('l')) / 2, -0.8, 0.8);
    const s = stepSpring(this.swing, apart, 5, 0.9, dt);
    const { shoulders, hips, walk, climb } = this.manner;
    // Uphill the arms work and the trunk leans in, the eyes stay on the way; downhill both hold back.
    const up = Math.max(-0.5, Math.min(0.7, this.grade)) * climb;
    const arms = this.manner.arms * (1 + up * (up > 0 ? 0.55 : 0.3));
    const lean = leanOn(this.grade) * climb * Math.min(1, run + stroll);
    this.turn('spine_01', X, lean * 0.6);
    this.turn('spine_02', X, lean * 0.4);
    this.turn('neck_01', X, -lean * 0.55);
    const long = ease(this.seconds) * run;
    this.clock += dt;
    const breath = Math.sin(this.clock * 3.4) * long;

    // Right leg ahead: the left shoulder comes forward, the hips sink over the leg behind.
    const yaw = -s * shoulders * 0.42 * run - s * walk.shoulders * stroll;
    const roll = s * (hips * 0.05 * run + walk.hips * stroll);
    this.turn('spine_01', Z, -roll * 0.6);
    this.turn('spine_02', Y, yaw * 0.4);
    this.turn('spine_03', Y, yaw * 0.6);
    this.turn('spine_03', X, -0.05 * long + breath * 0.028);
    const look = glance(this.seconds) * long;
    this.turn('neck_01', Y, -yaw * 0.45 + look * 0.4);
    this.turn('Head', Y, -yaw * 0.45 + look * 0.6);
    this.turn('Head', X, 0.03 * long);

    for (const side of ['l', 'r'] as const) {
      // Ahead with the other leg.
      const fore = side === 'l' ? s : -s;
      const out = side === 'l' ? 1 : -1;
      // Less far behind than ahead: a shoulder does not go further back.
      const much = arms * ((fore > 0 ? 0.88 : 0.56) * run * (1 - 0.2 * long)) + walk.arms * stroll;
      this.turn(`clavicle_${side}`, X, -fore * 0.12 * run);
      // Swung about an axis a little inward: ahead the hand comes before the body, behind it goes out past the hip.
      _axis.set(1, -0.2 * out, 0).normalize();
      this.turn(`upperarm_${side}`, _axis, -fore * much);
      this.turn(`upperarm_${side}`, Z, out * (this.manner.wide * run - 0.03 * long + (this.scabbard && side === 'l' ? 0.15 * stroll : 0)));
      const elbow = fore > 0 ? -fore * 0.4 : -fore * 1.25;
      this.turn(`lowerarm_${side}`, X, elbow * arms * run + 0.3 * long);
      // The hand trails its forearm.
      this.turn(`hand_${side}`, X, clamp(this.swing.v * (side === 'l' ? 1 : -1) * 0.028, -0.3, 0.3) * run);
    }
  }

  /** How far ahead of the hip a knee is, radians. */
  private forward(side: 'l' | 'r'): number {
    const thigh = this.bones.get(`thigh_${side}`);
    const calf = this.bones.get(`calf_${side}`);
    if (!thigh || !calf) return 0;
    _a.setFromMatrixPosition(calf.matrixWorld).sub(_b.setFromMatrixPosition(thigh.matrixWorld)).applyQuaternion(_inv);
    return Math.atan2(_a.z, -_a.y);
  }

  private turn(name: string, axis: THREE.Vector3, angle: number): void {
    const bone = this.bones.get(name);
    if (!bone || Math.abs(angle) < 1e-5) return;
    bone.getWorldQuaternion(_q);
    setWorld(bone, _q.premultiply(_turn.setFromAxisAngle(_b.copy(axis).applyQuaternion(_root), angle)));
  }
}
