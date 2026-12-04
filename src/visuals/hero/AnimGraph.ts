/**
 * Hero animation graph (#10): a small state machine over THREE.AnimationMixer.
 *
 * Layers
 *   base      full-body states (locomotion blend space, jump, land, dash,
 *             flight, knockdown, death, victory, fidgets). States crossfade
 *             through a weight stack with per-transition durations.
 *   upper     one-shots masked from spine_01 up (casts, attacks, hurt). Every
 *             clip is split into lower/upper actions at load, so the upper
 *             layer overrides the torso while the legs keep the base state.
 *   additive  procedural offsets applied after the mixer: turn lean, breath,
 *             hurt flinch and weapon finger grips.
 *
 * All clip times are driven manually (timeScale 0): gait clips share one
 * phase advanced by real ground speed over the measured stride, so feet plant
 * at every speed between the walk, jog and sprint anchors.
 */
import * as THREE from 'three';
import type { ClassId } from '../../game/types';
import { clamp, damp, smoothstep } from '../characters/ProceduralKit';
import {
  advanceGaitPhase,
  gaitWeights,
  measureNativeSpeed,
  type GaitClip,
  type GaitId,
  type GaitWeights,
} from './locomotionBlend';

export type CastKind = 'bolt' | 'nova' | 'beam' | 'heal';

/** Named graph one-shots (ability actions go through `setAction`, #12). */
export type GraphActionId =
  | 'hurt'
  | 'knockdown'
  | 'death'
  | 'victory'
  | 'fidget'
  | 'interact'
  | 'idle';

/** The ability action pose, driven by the Mage's ActionTimeline (#12). */
export interface ActionPose {
  clip: string;
  time: number;
  layer: 'upper' | 'full';
  /** Changes for every new action (and stage), so re-casts crossfade. */
  key: number;
}

export interface PlayOptions {
  /** Playback speed multiplier (default 1). */
  speed?: number;
  /** Crossfade-in seconds (default per action). */
  fade?: number;
}

export interface GraphInput {
  /** Horizontal ground speed, m/s. */
  speed: number;
  grounded: boolean;
  /** Vertical speed (m/s, + rising) while airborne. */
  verticalSpeed: number;
  /** 0..1 levitation blend. */
  flight: number;
  dashing: boolean;
  dead: boolean;
  victory: boolean;
  /** Turn rate (rad/s), for the additive lean. */
  turnRate: number;
  /** Ground acceleration along travel (m/s²), for the additive lean. */
  accel: number;
}

type BaseState = 'loco' | 'air' | 'land' | 'dash' | 'flight' | 'knockdown' | 'death' | 'victory' | 'fidget' | 'interact';

/** UAL 1 + 2 clip names (Quaternius, CC0). Per-class overrides below. */
const CLIP = {
  idle: 'Idle_Loop',
  walk: 'Walk_Loop',
  jog: 'Jog_Fwd_Loop',
  sprint: 'Sprint_Loop',
  jumpStart: 'Jump_Start',
  air: 'Jump_Loop',
  land: 'Jump_Land',
  dash: 'Sprint_Loop',
  hover: 'NinjaJump_Idle_Loop',
  fly: 'Jump_Loop',
  hurt: 'Hit_Chest',
  knockdown: 'Hit_Knockback',
  getUp: 'LayToIdle',
  death: 'Death01',
  victory: 'Yes',
  // The staff raised to the light (#12).
  victoryLoop: 'Idle_Torch_Loop',
  interact: 'Interact',
} as const;

/** Idle fidgets (one cycle each): gesture while talking, fold the arms, a nod. */
const FIDGETS = ['Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Yes'] as const;

/**
 * Speeds (m/s) where each gait clip has full weight. Jog and sprint sit on the
 * game's LOCOMOTION gaits (5.2, 8.0; the clips natively run ~5.9 and ~9). The
 * UAL walk natively covers only ~1 m/s, so it anchors at 1.6: the Ctrl walk
 * (2.2) is mostly walk with a touch of jog instead of a 200-steps/min shuffle.
 */
export const GAIT_ANCHORS: Record<GaitId, number> = { walk: 1.6, jog: 5.2, sprint: 8.0 };

/** Bones from spine_01 up belong to the upper-body mask. */
const LOWER_BONES = new Set(['root', 'pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'ball_leaf_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r', 'ball_leaf_r']);

const FINGER = /^(index|middle|pinky|ring|thumb)_0[1-3]_(l|r)$/;

interface Slot {
  name: string;
  duration: number;
  lower: THREE.AnimationAction;
  upper: THREE.AnimationAction;
  /** Weights accumulated this frame. */
  baseW: number;
  /** Action/charge/hurt weight on the upper body only. */
  upperW: number;
  /** Action weight on the whole body. */
  fullW: number;
  time: number;
}

interface StateEntry {
  state: BaseState;
  /** Weight share frozen at the moment a newer state took over. */
  share: number;
  /** Ramp 0..1 of the top entry. */
  ramp: number;
  fade: number;
  time: number;
  effective: number;
  /** State-specific data (landing hardness, flags). */
  param: number;
}

interface Shot {
  slot: Slot;
  layer: 'upper' | 'full';
  /** External shots take their time from setAction(); internal ones run their own clock. */
  external: boolean;
  key: number;
  from: number;
  hold: number;
  rate: number;
  loop: boolean;
  time: number;
  weight: number;
  fadeIn: number;
  fadeOut: number;
  /** Fading out a replaced shot. */
  dying: boolean;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();

export class AnimGraph {
  readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly slots = new Map<string, Slot>();
  private readonly slotList: Slot[] = [];
  private readonly gaits: GaitClip[] = [];
  private readonly gait: GaitWeights = { idle: 1, walk: 0, jog: 0, sprint: 0 };
  private readonly stack: StateEntry[] = [];
  private readonly shots: Shot[] = [];
  /** Alternating slot channel for external shots, so a re-cast of the same clip crossfades. */
  private channel = 0;
  private chargeRatio = 0;
  private readonly flinchDir = new THREE.Vector3(0, 0, -1);
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly grip: Record<'l' | 'r', Array<{ bone: THREE.Object3D; q: THREE.Quaternion }>> = { l: [], r: [] };
  private readonly additiveBones: Array<{ bone: THREE.Object3D; base: THREE.Quaternion }> = [];
  private readonly protectedPositions: Array<{ bone: THREE.Object3D; base: THREE.Vector3 }> = [];
  /** Inverse of the head's bind rotation in hero space (head stabilisation). */
  private readonly headRest = new THREE.Quaternion();
  private headSteady = 0;
  private gripW = { l: 0, r: 0 };
  private gripTarget = { l: 0, r: 0 };
  private classId: ClassId = 'mage';
  private phase = 0;
  private speed = 0;
  private idleTime = 0;
  private nextFidget = 7;
  private fidgetIndex = 0;
  private airborneTime = 0;
  private fallSpeed = 0;
  private lean = 0;
  private pitchLean = 0;
  private breath = 0;
  private flinch = 0;
  private lastInput: GraphInput | null = null;
  private wasGrounded = true;
  private knockdownUntil = 0;
  private clock = 0;
  /** Debug: switch the procedural additive layer off (clip review). */
  additiveEnabled = true;
  /** Measured native gait speeds, m/s (debug/metrics). */
  readonly nativeSpeeds: Partial<Record<GaitId, number>> = {};

  constructor(
    private readonly root: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    /** Hero pelvis rest height over the source mannequin's (scales pelvis translation). */
    pelvisScale: number,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    root.traverse((object) => {
      if ((object as THREE.Bone).isBone) this.bones.set(object.name, object);
    });
    for (const source of clips) this.clips.set(source.name, retargetClip(source, pelvisScale));
    for (const id of ['walk', 'jog', 'sprint'] as const) {
      const clip = this.clips.get(CLIP[id]);
      if (!clip) continue;
      const nativeSpeed = this.measureGait(clip) || GAIT_ANCHORS[id] * 0.8;
      this.nativeSpeeds[id] = nativeSpeed;
      this.gaits.push({ id, anchor: GAIT_ANCHORS[id], duration: clip.duration, nativeSpeed });
    }
    this.captureGrip('r', 'Sword_Idle', 0.2);
    this.captureGrip('l', 'Idle_Shield_Loop', 0.2);
    const touched = new Set<THREE.Object3D>();
    const head = this.bones.get('Head');
    if (head) {
      root.updateMatrixWorld(true);
      root.getWorldQuaternion(_q2).invert();
      head.getWorldQuaternion(this.headRest).premultiply(_q2).invert();
    }
    for (const name of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'upperarm_l', 'upperarm_r']) {
      const bone = this.bones.get(name);
      if (bone) touched.add(bone);
    }
    for (const side of ['l', 'r'] as const) for (const finger of this.grip[side]) touched.add(finger.bone);
    for (const bone of touched) this.additiveBones.push({ bone, base: bone.quaternion.clone() });
    this.push('loco', 0);
  }

  /**
   * Register bones a post-graph solver (foot IK) writes, so their animated
   * pose is restored before every mixer pass instead of accumulating.
   */
  protect(rotations: readonly THREE.Object3D[], positions: readonly THREE.Object3D[] = []): void {
    for (const bone of rotations) {
      if (!this.additiveBones.some((entry) => entry.bone === bone)) this.additiveBones.push({ bone, base: bone.quaternion.clone() });
    }
    for (const bone of positions) {
      if (!this.protectedPositions.some((entry) => entry.bone === bone)) this.protectedPositions.push({ bone, base: bone.position.clone() });
    }
  }

  /** Base states where the feet stand on the ground (foot IK applies). */
  get feetPlanted(): boolean {
    const state = this.state;
    return state === 'loco' || state === 'land' || state === 'fidget' || state === 'interact' || state === 'victory';
  }

  /** Whether the clip library loaded (otherwise the hero stays in bind pose). */
  get ready(): boolean {
    return this.gaits.length === 3 && this.clips.has(CLIP.idle);
  }

  setClass(classId: ClassId): void {
    this.classId = classId;
    // Staff/sword in the right hand; shield and bow in the left.
    this.gripTarget.r = classId === 'ranger' ? 0 : 1;
    this.gripTarget.l = classId === 'mage' ? 0 : 1;
  }

  /** One-shots (hurt) and base overrides (knockdown, death, victory…). */
  play(id: GraphActionId, opts: PlayOptions = {}): void {
    switch (id) {
      case 'hurt':
        this.shoot(CLIP.hurt, 0, 0.33, 1, opts.fade ?? 0.04, 0.2);
        this.flinch = 1;
        break;
      case 'knockdown':
        this.knockdownUntil = this.clock + 2.2;
        this.push('knockdown', opts.fade ?? 0.08);
        break;
      case 'death':
        this.push('death', opts.fade ?? 0.2);
        break;
      case 'victory':
        this.push('victory', opts.fade ?? 0.3);
        break;
      case 'fidget':
        this.push('fidget', opts.fade ?? 0.45);
        break;
      case 'interact':
        this.push('interact', opts.fade ?? 0.2);
        break;
      case 'idle':
        this.stack.length = 0;
        this.shots.length = 0;
        this.chargeRatio = 0;
        this.push('loco', 0);
        break;
    }
  }

  /**
   * Pose the ability action this frame (#12). The Mage's ActionTimeline owns
   * the clock, so release markers and the pose can't drift apart. A new key
   * (new action or stage) crossfades from the old pose in 0.08 s; null fades
   * the action out.
   */
  setAction(pose: ActionPose | null): void {
    const live = this.shots.find((shot) => shot.external && !shot.dying);
    if (!pose) {
      if (live) live.dying = true;
      return;
    }
    if (live && live.key === pose.key && live.slot.name === `${pose.clip}#${live.slot.name.split('#')[1]}`) {
      live.time = pose.time;
      return;
    }
    if (live) live.dying = true;
    this.channel = 1 - this.channel;
    const slot = this.slot(pose.clip, `act${this.channel}`);
    if (!slot) return;
    // A re-cast takes over from a fading copy of the same clip on the other channel.
    for (const shot of this.shots) if (shot.slot === slot) shot.dying = true;
    this.shots.push({
      slot,
      layer: pose.layer,
      external: true,
      key: pose.key,
      from: 0,
      hold: Infinity,
      rate: 1,
      loop: false,
      time: pose.time,
      // Ease in from whatever is showing: no instant jump (pose-pop audit, #12).
      weight: 0,
      fadeIn: live ? 0.1 : 0.14,
      fadeOut: 0.18,
      dying: false,
    });
  }

  /** Held charge (Zoltraak, Rasengan, Thunder): a looping upper-body clip and energy tremble. */
  setCharge(clip: string | null, ratio: number): void {
    this.chargeRatio = clip ? Math.max(0, Math.min(1, ratio)) : 0;
    const live = this.shots.find((shot) => !shot.external && shot.loop && !shot.dying);
    if (!clip) {
      if (live) live.dying = true;
      return;
    }
    if (live && live.slot.name.startsWith(`${clip}#`)) return;
    if (live) live.dying = true;
    const slot = this.slot(clip, 'charge');
    if (!slot) return;
    this.shots.push({ slot, layer: 'upper', external: false, key: -1, from: 0, hold: Infinity, rate: 1, loop: true, time: 0, weight: 0, fadeIn: 0.12, fadeOut: 0.15, dying: false });
  }

  /** Directional flinch: `dir` points from the hit toward the hero, in hero-local x/z. */
  flinchFrom(localX: number, localZ: number): void {
    this.flinchDir.set(localX, 0, localZ);
    if (this.flinchDir.lengthSq() > 1e-6) this.flinchDir.normalize();
    else this.flinchDir.set(0, 0, -1);
  }

  private debugMixer: THREE.AnimationMixer | null = null;

  /** Clip names in the library (clip review). */
  get clipNames(): string[] {
    return [...this.clips.keys()];
  }

  /** Debug/clip review: pose the skeleton at one clip time, outside the graph. */
  samplePose(name: string, time: number): boolean {
    const clip = this.clips.get(name);
    if (!clip) return false;
    // Keep the debug mixer alive: stopping an action restores the original pose.
    this.debugMixer ??= new THREE.AnimationMixer(this.root);
    this.debugMixer.stopAllAction();
    const action = this.debugMixer.clipAction(clip);
    action.play();
    this.debugMixer.setTime(Math.min(clip.duration - 0.001, Math.max(0, time)));
    return true;
  }

  /** Current top base state (debug/metrics). */
  get state(): string {
    return this.stack[this.stack.length - 1]?.state ?? 'loco';
  }

  /** An action, charge or hit reaction currently owns the upper body. */
  get upperActive(): boolean {
    return this.shots.some((shot) => !shot.dying && shot.weight > 0.05);
  }

  /** The charge loop is held (cape and hair lift with it). */
  get charge(): number {
    return this.chargeRatio;
  }

  /** Locomotion phase 0..1 and current blend weights (debug/metrics). */
  debug(): { state: string; phase: number; gait: GaitWeights; native: Partial<Record<GaitId, number>>; shots: number } {
    return { state: this.state, phase: this.phase, gait: { ...this.gait }, native: { ...this.nativeSpeeds }, shots: this.shots.length };
  }

  update(dt: number, input: GraphInput): void {
    if (!this.ready) return;
    this.clock += dt;
    this.lastInput = input;
    this.speed = input.speed;
    this.transitions(dt, input);

    for (const slot of this.slotList) {
      slot.baseW = 0;
      slot.upperW = 0;
      slot.fullW = 0;
    }
    this.evaluateStack(dt, input);
    this.evaluateShots(dt);
    this.applyWeights();
    // The mixer only writes a bone when its mixed value changes, so restore the
    // pre-additive pose first or the procedural offsets would accumulate.
    for (const entry of this.additiveBones) entry.bone.quaternion.copy(entry.base);
    for (const entry of this.protectedPositions) entry.bone.position.copy(entry.base);
    this.mixer.update(0);
    for (const entry of this.additiveBones) entry.base.copy(entry.bone.quaternion);
    for (const entry of this.protectedPositions) entry.base.copy(entry.bone.position);
    if (this.additiveEnabled) this.additive(dt, input);
    this.wasGrounded = input.grounded;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const clip of this.clips.values()) this.mixer.uncacheClip(clip);
    this.mixer.uncacheRoot(this.root);
  }

  /* ------------------------------------------------------------------ */
  /* Base layer                                                           */
  /* ------------------------------------------------------------------ */

  private transitions(dt: number, input: GraphInput): void {
    const top = this.stack[this.stack.length - 1];
    const state = top.state;
    if (input.dead) {
      if (state !== 'death') this.push('death', 0.2);
      return;
    }
    if (state === 'death') {
      this.push('loco', 0.35);
      return;
    }
    if (input.victory) {
      if (state !== 'victory') this.push('victory', 0.3);
      return;
    }
    if (state === 'victory') {
      this.push('loco', 0.3);
      return;
    }
    if (state === 'knockdown') {
      if (this.clock < this.knockdownUntil) return;
      this.push('loco', 0.3);
      return;
    }
    if (input.flight > 0.35) {
      if (state !== 'flight') this.push('flight', 0.3);
      return;
    }
    if (input.dashing) {
      if (state !== 'dash') this.push('dash', 0.05);
      return;
    }
    const airborne = !input.grounded;
    if (airborne) {
      this.airborneTime += dt;
      this.fallSpeed = Math.max(this.fallSpeed, -input.verticalSpeed);
      // Ledge drops shorter than a beat stay in locomotion (no hop pose on stairs).
      if (state !== 'air' && (input.verticalSpeed > 0.5 || this.airborneTime > 0.16)) {
        this.push('air', input.verticalSpeed > 0.5 ? 0.06 : 0.18, input.verticalSpeed > 0.5 ? 1 : 0);
      }
      return;
    }
    if (!this.wasGrounded || state === 'air') {
      const hard = this.fallSpeed > 6 ? 1 : 0;
      if (state === 'air' || state === 'dash' || state === 'flight') this.push('land', 0.05, hard);
      this.airborneTime = 0;
      this.fallSpeed = 0;
      return;
    }
    this.airborneTime = 0;
    this.fallSpeed = 0;
    if (state === 'land') {
      const length = top.param > 0 ? 0.62 : 0.3;
      // Moving lands hand back to locomotion sooner.
      if (top.time > length * (input.speed > 1 ? 0.55 : 1)) this.push('loco', top.param > 0 ? 0.3 : 0.2);
      return;
    }
    if (state === 'dash' || state === 'flight' || state === 'interact') {
      if (state !== 'interact' || top.time > 1.6) this.push('loco', state === 'dash' ? 0.16 : 0.3);
      return;
    }
    // Idle fidgets after a quiet while.
    if (state === 'loco') {
      if (input.speed < 0.05 && !this.upperActive) this.idleTime += dt;
      else this.idleTime = 0;
      if (this.idleTime > this.nextFidget) {
        this.idleTime = 0;
        // 6–10 s between fidgets, cycling through the variants in a shuffled order.
        this.nextFidget = 6 + ((this.clock * 7.31) % 4);
        this.fidgetIndex = (this.fidgetIndex + 1 + Math.floor((this.clock * 3.17) % (FIDGETS.length - 1))) % FIDGETS.length;
        if (this.clips.has(FIDGETS[this.fidgetIndex])) this.push('fidget', 0.45);
      }
      return;
    }
    if (state === 'fidget') {
      const fidget = this.clips.get(FIDGETS[this.fidgetIndex]);
      if (input.speed > 0.2 || this.upperActive || !fidget || top.time > fidget.duration - 0.45) this.push('loco', input.speed > 0.2 ? 0.2 : 0.45);
    }
  }

  private push(state: BaseState, fade: number, param = 0): void {
    const existing = this.stack.findIndex((entry) => entry.state === state);
    // Freeze every live entry's share at its current effective weight.
    for (const entry of this.stack) entry.share = entry.effective;
    let entry: StateEntry;
    if (existing >= 0) {
      entry = this.stack.splice(existing, 1)[0];
      entry.share = 0;
    } else {
      entry = { state, share: 0, ramp: 0, fade, time: 0, effective: 0, param };
    }
    entry.ramp = fade <= 0 ? 1 : 0;
    entry.fade = Math.max(0.0001, fade);
    entry.time = existing >= 0 && state === 'loco' ? entry.time : 0;
    entry.param = param;
    entry.effective = entry.ramp;
    this.stack.push(entry);
  }

  private evaluateStack(dt: number, input: GraphInput): void {
    const top = this.stack[this.stack.length - 1];
    top.ramp = Math.min(1, top.ramp + dt / top.fade);
    // Smooth the linear ramp so crossfades ease in and out.
    const eased = top.ramp * top.ramp * (3 - 2 * top.ramp);
    let rest = 0;
    for (let i = 0; i < this.stack.length - 1; i++) rest += this.stack[i].share;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const entry = this.stack[i];
      entry.effective = i === this.stack.length - 1 ? (rest > 0 ? eased : 1) : rest > 0 ? (entry.share / rest) * (1 - eased) : 0;
      if (i < this.stack.length - 1 && entry.effective < 0.001) {
        this.stack.splice(i, 1);
        continue;
      }
      entry.time += dt;
      this.evaluateState(entry, dt, input);
    }
  }

  private evaluateState(entry: StateEntry, dt: number, input: GraphInput): void {
    const w = entry.effective;
    switch (entry.state) {
      case 'loco': {
        gaitWeights(this.speed, this.gaits, this.gait);
        this.phase = advanceGaitPhase(this.phase, this.speed, dt, this.gait, this.gaits);
        this.loop(this.idleClip(), entry.time, w * this.gait.idle);
        for (const gait of this.gaits) {
          const weight = this.gait[gait.id];
          if (weight > 0.0005) this.at(CLIP[gait.id], this.phase * gait.duration, w * weight);
        }
        break;
      }
      case 'air': {
        const jumped = entry.param > 0;
        const start = this.clips.get(CLIP.jumpStart);
        // UAL Jump_Start crouches first; the game already did its 60 ms wind-up.
        const takeoff = 0.42;
        const startW = jumped && start ? 1 - smoothstep(0.18, 0.42, entry.time) : 0;
        if (startW > 0.001 && start) this.at(CLIP.jumpStart, Math.min(start.duration - 0.01, takeoff + entry.time), w * startW);
        this.loop(CLIP.air, entry.time, w * (1 - startW));
        break;
      }
      case 'land': {
        const hard = entry.param > 0;
        // Jump_Land starts on impact; hard landings hold the crouch longer.
        this.at(CLIP.land, Math.min(1.2, entry.time * (hard ? 0.85 : 1.35)), w);
        break;
      }
      case 'dash': {
        // A held wide stride from the sprint, leaned forward additively.
        const sprint = this.gaits.find((gait) => gait.id === 'sprint');
        this.at(CLIP.dash, (sprint?.duration ?? 0.67) * 0.18, w);
        break;
      }
      case 'flight': {
        const hover = clamp(1 - input.speed / 6, 0, 1);
        this.loop(CLIP.hover, entry.time * 0.8, w * hover);
        this.loop(CLIP.fly, entry.time, w * (1 - hover));
        break;
      }
      case 'knockdown': {
        const knock = this.clips.get(CLIP.knockdown);
        const getUp = this.clips.get(CLIP.getUp);
        const knockLen = knock?.duration ?? 0.8;
        const upW = smoothstep(knockLen + 0.35, knockLen + 0.6, entry.time);
        this.at(CLIP.knockdown, Math.min(knockLen - 0.01, entry.time), w * (1 - upW));
        if (getUp && upW > 0) this.at(CLIP.getUp, Math.min(getUp.duration - 0.01, entry.time - knockLen - 0.35), w * upW);
        break;
      }
      case 'death': {
        const death = this.clips.get(CLIP.death);
        this.at(CLIP.death, Math.min((death?.duration ?? 2.4) - 0.01, entry.time), w);
        break;
      }
      case 'victory': {
        const nod = this.clips.get(CLIP.victory);
        const nodLen = nod?.duration ?? 2.5;
        const loopW = smoothstep(nodLen - 0.5, nodLen, entry.time);
        if (loopW < 1) this.at(CLIP.victory, Math.min(nodLen - 0.01, entry.time), w * (1 - loopW));
        if (loopW > 0) this.loop(CLIP.victoryLoop, entry.time - nodLen + 0.5, w * loopW);
        break;
      }
      case 'fidget':
        this.at(FIDGETS[this.fidgetIndex], entry.time, w);
        break;
      case 'interact': {
        const clip = this.clips.get(CLIP.interact);
        this.at(CLIP.interact, Math.min((clip?.duration ?? 2) - 0.01, entry.time), w);
        break;
      }
    }
  }

  /** The Sunblade stands sword-ready; the others idle relaxed. */
  private idleClip(): string {
    return this.classId === 'warrior' && this.clips.has('Sword_Idle') ? 'Sword_Idle' : CLIP.idle;
  }

  /* ------------------------------------------------------------------ */
  /* Upper layer                                                          */
  /* ------------------------------------------------------------------ */

  private shoot(clipName: string, from: number, hold: number, rate: number, fadeIn: number, fadeOut: number): void {
    const slot = this.slot(clipName, 'hit');
    if (!slot) return;
    for (const shot of this.shots) if (shot.slot === slot) shot.dying = true;
    this.shots.push({ slot, layer: 'upper', external: false, key: -2, from, hold, rate, loop: false, time: 0, weight: 0, fadeIn, fadeOut, dying: false });
  }

  private upperTotal = 0;
  private fullTotal = 0;

  private evaluateShots(dt: number): void {
    let upper = 0;
    let full = 0;
    const top = this.stack[this.stack.length - 1].state;
    // Full-body overrides own the whole body.
    const suppress = top === 'death' || top === 'knockdown' || top === 'victory';
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      if (!shot.external && !shot.dying) shot.time += dt * shot.rate;
      const ending = shot.dying || (!shot.external && !shot.loop && shot.time >= shot.hold) || suppress;
      shot.weight = ending
        ? Math.max(0, shot.weight - dt / shot.fadeOut)
        : Math.min(1, shot.weight + dt / Math.max(0.0001, shot.fadeIn));
      if (ending && shot.weight <= 0) {
        this.shots.splice(i, 1);
        continue;
      }
      const raw = shot.external ? shot.time : shot.from + shot.time;
      shot.slot.time = shot.loop ? raw % shot.slot.duration : Math.min(shot.slot.duration - 0.01, raw);
      const eased = shot.weight * shot.weight * (3 - 2 * shot.weight);
      if (shot.layer === 'full') {
        shot.slot.fullW += eased;
        full += eased;
      } else {
        shot.slot.upperW += eased;
      }
      upper += eased;
    }
    this.upperTotal = Math.min(1, upper);
    this.fullTotal = Math.min(1, full);
  }

  private applyWeights(): void {
    for (const slot of this.slotList) {
      const lowerW = slot.baseW * (1 - this.fullTotal) + slot.fullW;
      const upperW = slot.baseW * (1 - this.upperTotal) + slot.upperW + slot.fullW;
      slot.lower.time = slot.time;
      slot.upper.time = slot.time;
      slot.lower.setEffectiveWeight(lowerW);
      slot.upper.setEffectiveWeight(upperW);
      slot.lower.enabled = lowerW > 0.0005;
      slot.upper.enabled = upperW > 0.0005;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Additive layer                                                       */
  /* ------------------------------------------------------------------ */

  private additive(dt: number, input: GraphInput): void {
    const grounded = input.grounded && input.flight < 0.35;
    this.lean = damp(this.lean, grounded ? clamp(-input.turnRate * Math.min(1, input.speed / 5) * 0.09, -0.22, 0.22) : 0, 8, dt);
    const dashLean = this.state === 'dash' ? 0.32 : 0;
    this.pitchLean = damp(this.pitchLean, (grounded ? clamp(input.accel * 0.012, -0.12, 0.1) : 0) + dashLean, 10, dt);
    this.breath += dt * (1.6 + Math.min(1.4, input.speed * 0.25));
    this.flinch = Math.max(0, this.flinch - dt * 3.2);
    const spine1 = this.bones.get('spine_01');
    const spine2 = this.bones.get('spine_02');
    const spine3 = this.bones.get('spine_03');
    const neck = this.bones.get('neck_01');
    // Bone-local axes differ per joint; rotate about the hero's world axes
    // expressed in each bone's parent frame.
    if (spine1) this.rotateWorld(spine1, 'z', this.lean * 0.5);
    if (spine2) this.rotateWorld(spine2, 'z', this.lean * 0.5);
    if (spine1) this.rotateWorld(spine1, 'x', this.pitchLean * 0.6);
    // Directional flinch: the torso and neck give along the push direction.
    const fx = this.flinchDir.x * this.flinch;
    const fz = this.flinchDir.z * this.flinch;
    if (spine2) this.rotateWorld(spine2, 'x', this.pitchLean * 0.4 + Math.sin(this.breath) * 0.012 + fz * 0.14);
    if (spine2 && Math.abs(fx) > 1e-4) this.rotateWorld(spine2, 'z', -fx * 0.16);
    if (spine3) this.rotateWorld(spine3, 'x', Math.sin(this.breath - 0.6) * 0.01);
    if (neck) this.rotateWorld(neck, 'x', fz * 0.2);
    if (neck && Math.abs(fx) > 1e-4) this.rotateWorld(neck, 'z', -fx * 0.2);

    // Charge tremble: energy shakes the arms harder as the charge fills.
    if (this.chargeRatio > 0.01) {
      const k = this.chargeRatio * this.chargeRatio * 0.06;
      const t = this.clock * 37;
      for (const [name, phase] of [['upperarm_l', 0], ['upperarm_r', 1.7]] as const) {
        const arm = this.bones.get(name);
        if (!arm) continue;
        this.rotateWorld(arm, 'x', Math.sin(t + phase) * k);
        this.rotateWorld(arm, 'z', Math.sin(t * 1.31 + phase * 2) * k);
      }
    }

    // Head stabilisation: while moving, cancel most of the gait's head yaw so
    // the gaze holds the travel direction instead of swinging with the torso.
    const head = this.bones.get('Head');
    this.headSteady = damp(this.headSteady, grounded && input.speed > 0.4 ? 0.65 : 0, 6, dt);
    if (head && this.headSteady > 0.01) {
      this.root.getWorldQuaternion(_q).invert();
      head.getWorldQuaternion(_q2);
      _q.multiply(_q2).multiply(this.headRest);
      _v.set(0, 0, 1).applyQuaternion(_q);
      const yaw = Math.atan2(_v.x, _v.z);
      this.rotateWorld(head, 'y', -yaw * this.headSteady);
    }

    // Finger grips for held weapons.
    for (const side of ['l', 'r'] as const) {
      this.gripW[side] = damp(this.gripW[side], this.gripTarget[side], 10, dt);
      const w = this.gripW[side];
      if (w < 0.01) continue;
      for (const finger of this.grip[side]) finger.bone.quaternion.slerp(finger.q, w);
    }
  }

  /** Rotate `bone` by `angle` about the hero's local X or Z axis. */
  private rotateWorld(bone: THREE.Object3D, axis: 'x' | 'y' | 'z', angle: number): void {
    if (Math.abs(angle) < 1e-5 || !bone.parent) return;
    // Axis in hero-root space → in the bone's parent space.
    this.root.getWorldQuaternion(_q);
    bone.parent.getWorldQuaternion(_q2);
    _v.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0).applyQuaternion(_q).applyQuaternion(_q2.invert());
    _q.setFromAxisAngle(_v.normalize(), angle);
    bone.quaternion.premultiply(_q);
  }

  /* ------------------------------------------------------------------ */
  /* Clips and slots                                                      */
  /* ------------------------------------------------------------------ */

  private slot(name: string, channel = 'base'): Slot | null {
    const key = `${name}#${channel}`;
    const cached = this.slots.get(key);
    if (cached) return cached;
    const clip = this.clips.get(name);
    if (!clip) return null;
    const lowerTracks = clip.tracks.filter((track) => LOWER_BONES.has(track.name.split('.')[0]));
    const upperTracks = clip.tracks.filter((track) => !LOWER_BONES.has(track.name.split('.')[0]));
    const make = (tracks: THREE.KeyframeTrack[], suffix: string): THREE.AnimationAction => {
      const part = new THREE.AnimationClip(`${key}${suffix}`, clip.duration, tracks);
      const action = this.mixer.clipAction(part);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.timeScale = 0;
      action.setEffectiveWeight(0);
      action.play();
      action.enabled = false;
      return action;
    };
    const slot: Slot = {
      name: key,
      duration: clip.duration,
      lower: make(lowerTracks, '#lower'),
      upper: make(upperTracks, '#upper'),
      baseW: 0,
      upperW: 0,
      fullW: 0,
      time: 0,
    };
    this.slots.set(key, slot);
    this.slotList.push(slot);
    return slot;
  }

  /** Contribute `weight` of a clip at an absolute time. */
  private at(name: string, time: number, weight: number): void {
    if (weight <= 0.0005) return;
    const slot = this.slot(name);
    if (!slot) return;
    slot.time = clamp(time, 0, slot.duration - 0.001);
    slot.baseW += weight;
  }

  /** Contribute a looping clip at `time` (wrapped). */
  private loop(name: string, time: number, weight: number): void {
    if (weight <= 0.0005) return;
    const slot = this.slot(name);
    if (!slot) return;
    const t = time % slot.duration;
    slot.time = t < 0 ? t + slot.duration : t;
    slot.baseW += weight;
  }

  /** Sample a gait clip on this skeleton to find its stance-foot ground speed. */
  private measureGait(clip: THREE.AnimationClip): number {
    // The ball of the foot stays planted through push-off; the ankle lifts early.
    const footL = this.bones.get('ball_l') ?? this.bones.get('foot_l');
    const footR = this.bones.get('ball_r') ?? this.bones.get('foot_r');
    if (!footL || !footR) return 0;
    const saved = new Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion }>();
    for (const bone of this.bones.values()) saved.set(bone, { p: bone.position.clone(), q: bone.quaternion.clone() });
    const samples = 48;
    const dt = clip.duration / samples;
    const mixer = new THREE.AnimationMixer(this.root);
    const action = mixer.clipAction(clip);
    action.play();
    const feet = [
      { y: new Float32Array(samples), z: new Float32Array(samples) },
      { y: new Float32Array(samples), z: new Float32Array(samples) },
    ];
    const inverse = new THREE.Matrix4();
    this.root.updateMatrixWorld(true);
    inverse.copy(this.root.matrixWorld).invert();
    for (let i = 0; i < samples; i++) {
      mixer.setTime(i * dt);
      this.root.updateMatrixWorld(true);
      [footL, footR].forEach((foot, k) => {
        foot.getWorldPosition(_v).applyMatrix4(inverse);
        feet[k].y[i] = _v.y;
        feet[k].z[i] = _v.z;
      });
    }
    action.stop();
    mixer.uncacheClip(clip);
    mixer.uncacheRoot(this.root);
    // Back to the node rest pose (not skeleton.pose(): the bind pose differs, and
    // clips leave static bones at rest).
    for (const [bone, rest] of saved) {
      bone.position.copy(rest.p);
      bone.quaternion.copy(rest.q);
    }
    this.root.updateMatrixWorld(true);
    return measureNativeSpeed(feet, dt);
  }

  /** Store a clip frame's finger rotations as a weapon grip for one hand. */
  private captureGrip(side: 'l' | 'r', clipName: string, time: number): void {
    const clip = this.clips.get(clipName);
    if (!clip) return;
    for (const track of clip.tracks) {
      const [boneName, property] = track.name.split('.');
      if (property !== 'quaternion' || !FINGER.test(boneName) || !boneName.endsWith(`_${side}`)) continue;
      const bone = this.bones.get(boneName);
      if (!bone) continue;
      // Nearest keyframe at or after `time` is plenty for a held grip.
      let key = 0;
      while (key < track.times.length - 1 && track.times[key] < time) key++;
      const v = track.values;
      this.grip[side].push({ bone, q: new THREE.Quaternion(v[key * 4], v[key * 4 + 1], v[key * 4 + 2], v[key * 4 + 3]).normalize() });
    }
  }
}

/** Scale pelvis translation to the hero's proportions (clips come from the UAL mannequin). */
function retargetClip(source: THREE.AnimationClip, pelvisScale: number): THREE.AnimationClip {
  const clip = source.clone();
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.position')) continue;
    const bone = track.name.split('.')[0];
    if (bone !== 'pelvis' && bone !== 'root') continue;
    const values = track.values;
    for (let i = 0; i < values.length; i++) values[i] *= pelvisScale;
  }
  return clip;
}
