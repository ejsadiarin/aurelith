/**
 * Hero animation graph (#10, #76): one target pose per frame over a
 * THREE.AnimationMixer, reached by inertial blending.
 *
 * Target
 *   base    full-body states (locomotion, jump, land, dash, flight, knockdown,
 *           death, victory, fidgets). Locomotion is a 2D blend: gait by speed,
 *           clip by travel direction relative to the facing, so a locked-on
 *           hero strafes and backs away. All gait clips share one phase driven
 *           by the ground covered, so feet plant at every speed.
 *   action  the ability pose (`setAction`) or a held charge. It owns the torso;
 *           it owns the legs too while the hero stands, jumps or dashes, and
 *           leaves them to the gait while running.
 *   hurt    a short overlay on the torso.
 *
 * Changes of state, clip or leg ownership switch the target at once. What was
 * on screen carries on into the new target and decays (`PoseInertia`): the
 * hips settle first, then the spine, the arms and the head, which is what
 * gives overlap for free. Nothing cross-fades between unrelated clips.
 *
 * On top, not blended: springs for lean, look-ahead, weapon drag, breath,
 * flinch, and the finger grips.
 *
 * Bones are looked up by humanoid role (`BONE`); rotations are applied about
 * the hero's own axes, never a bone's local ones, so any rig that plays the
 * clips can use the graph.
 */
import * as THREE from 'three';
import type { ActionAnim } from '../../combat/AnimEvents';
import type { HandShape } from '../../combat/swings';
import type { ClassId } from '../../game/types';
import { PoseInertia } from '../anim/Inertia';
import { smoothTracks } from '../anim/smoothTracks';
import { spring, stepSpring } from '../anim/springs';
import { clamp, damp, smoothstep } from '../characters/ProceduralKit';
import {
  backwardFooting,
  contactPhase,
  DIRECTION_VECTORS,
  directionWeights,
  GAIT_DIRECTIONS,
  gaitRate,
  gaitWeights,
  measureNativeSpeed,
  strideLength,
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
  | 'kneel'
  | 'idle';

/** The ability action pose, driven by the Mage's ActionTimeline (#12). */
export interface ActionPose {
  clip: string;
  time: number;
  layer: 'upper' | 'full';
  /** Changes for every new action (and stage), so re-casts blend. */
  key: number;
  /** Body turn about the hips toward the travel, radians (flips, #48). */
  turn?: number;
  /** Hips lifted off the ground, metres. */
  hop?: number;
  /** Blend and follow-through hints (#76). */
  spec?: Pick<ActionAnim, 'blend' | 'tail' | 'windup' | 'recovery'>;
}

export interface PlayOptions {
  /** Playback speed multiplier (default 1). */
  speed?: number;
  /** Blend-in seconds (default per action). */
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
  /** #163: gliding: arms spread, legs trailing. */
  glide?: boolean;
  dashing: boolean;
  dead: boolean;
  victory: boolean;
  /** Turn rate (rad/s), for the additive lean. */
  turnRate: number;
  /** Ground acceleration along travel (m/s²), for the additive lean. */
  accel: number;
  /** The speed being run up to, m/s: whoever sets off into a run runs from the first step. */
  wanted?: number;
  /** #153: swimming, 0 upright … 1 stretched out; absent on land. */
  swim?: number;
  /** 0…1 under in a dive. */
  dive?: number;
  /** Velocity in hero space (x = the hero's left, z = forward). Forward travel when absent. */
  localVelocityX?: number;
  localVelocityZ?: number;
}

type BaseState = 'swim' | 'loco' | 'air' | 'land' | 'dash' | 'flight' | 'glide' | 'knockdown' | 'death' | 'victory' | 'fidget' | 'interact' | 'emote';

/** Humanoid roles → bone names of the UAL skeleton. */
const BONE = {
  hips: 'pelvis',
  spine: 'spine_01',
  chest: 'spine_02',
  upperChest: 'spine_03',
  neck: 'neck_01',
  head: 'Head',
  leftShoulder: 'clavicle_l',
  rightShoulder: 'clavicle_r',
  leftUpperArm: 'upperarm_l',
  rightUpperArm: 'upperarm_r',
  leftLowerArm: 'lowerarm_l',
  rightLowerArm: 'lowerarm_r',
  leftHand: 'hand_l',
  rightHand: 'hand_r',
} as const;

/** UAL 1 + 2 clip names (Quaternius, CC0). Per-class overrides below. */
const CLIP = {
  idle: 'Idle_Loop',
  walk: 'Walk_Loop',
  jog: 'Jog_Fwd_Loop',
  sprint: 'Sprint_Loop',
  jumpStart: 'Jump_Start',
  air: 'Jump_Loop',
  tuck: 'NinjaJump_Start',
  land: 'Jump_Land',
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
  kneel: 'Fixing_Kneeling',
  tread: 'Swim_Idle_Loop',
  swim: 'Swim_Fwd_Loop',
} as const;

/** Directional loops derived by scripts/assets/directional.ts, GAIT_DIRECTIONS order after forward. */
const DIRECTIONAL: Record<GaitId, string | null> = { walk: 'Walk', jog: 'Jog', sprint: null };

/** #132: what a hero's own bearing changes in the graph; the defaults are the clips' own. */
export interface GraphManner {
  /** Idle clip with the weapon put away. */
  rest: string;
  fidgets: readonly string[];
  /** Lean into turns and into speed, how quick the springs answer, how deep a landing goes. */
  feel: { sway: number; push: number; pace: number; weight: number };
}

/** Idle fidgets (one cycle each): gesture while talking, fold the arms, a nod. */
const FIDGETS = ['Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Yes'] as const;

/** What they do when someone looks from near: nothing that brings an arm before the face. */
const NEAR_FIDGETS = new Set(['Idle_Roll']);
/** Hands a fidget needs empty. */
const FIDGET_HANDS: Record<string, string> = { Idle_Hair: 'l', Idle_Talking_Loop: 'lr', Idle_FoldArms_Loop: 'lr' };

/**
 * Speeds (m/s) where each gait clip has full weight. Jog and sprint sit on the
 * game's LOCOMOTION gaits (5.2, 8.0; the clips natively run ~5.9 and ~9). The
 * walk is all walk up to 1.8: the Ctrl walk (1.45, a little more with quick feet)
 * has nothing of the jog's high knees in it (#243).
 */
export const GAIT_ANCHORS: Record<GaitId, number> = { walk: 1.8, jog: 5.2, sprint: 8.0 };

/** Bones below spine_01 belong to the legs' half of the mask. */
const LOWER_BONES = new Set(['root', 'pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'ball_leaf_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r', 'ball_leaf_r']);

const FINGER = /^(index|middle|pinky|ring|thumb)_0[1-3]_(l|r)$/;

/**
 * Blend seconds per change of target. Each joint stretches them (`settleOf`):
 * the hips arrive first, the head and hands last.
 */
const BLEND = {
  start: 0.2,
  gait: 0.28,
  stop: 0.38,
  brake: 0.16,
  reverse: 0.26,
  footing: 0.3,
  legs: 0.26,
  jump: 0.12,
  fall: 0.28,
  land: 0.13,
  landed: 0.34,
  dash: 0.09,
  dashEnd: 0.24,
  flight: 0.45,
  glide: 0.4,
  charge: 0.2,
  actionEnd: 0.32,
  actionEndMoving: 0.28,
} as const;

/** Standing still below this speed; moving above MOVE_ON. */
const MOVE_OFF = 0.2;
const MOVE_ON = 0.35;
/** A run shorter than this (s) was a tap. */
const RUN_FOR = 0.3;
/** Slowing hard below this speed is a stop, not a change of gait. */
const BRAKE_BELOW = GAIT_ANCHORS.jog * 0.92;
/** Above this speed an action leaves the legs to the gait; below LEGS_ON it takes them back. */
const LEGS_OFF = 1.3;
const LEGS_ON = 0.6;

/** What an airborne pose starts from (state parameter). */
const AIR = { fall: 0, jump: 1, leap: 2, tuck: 3 } as const;

/** Wrist lag behind the forearm: seconds of its swing, and the most it may bend. */
const DRAG_SECONDS = 0.022;
const DRAG_MAX = 0.42;

/**
 * #163: where the limbs point on a glide, in hero space (x = the hero's left, z = ahead);
 * the whole body leans forward on top of it. Parents before children.
 */
const GLIDE_POSE: ReadonlyArray<{ bone: string; tip: string; x: number; y: number; z: number; sway: number; arm: boolean }> = [
  { bone: 'upperarm_l', tip: 'lowerarm_l', x: 0.93, y: 0.02, z: -0.3, sway: 1, arm: true },
  { bone: 'lowerarm_l', tip: 'hand_l', x: 0.9, y: -0.1, z: -0.42, sway: 1.6, arm: true },
  { bone: 'upperarm_r', tip: 'lowerarm_r', x: -0.93, y: 0.02, z: -0.3, sway: 1, arm: true },
  { bone: 'lowerarm_r', tip: 'hand_r', x: -0.9, y: -0.1, z: -0.42, sway: 1.6, arm: true },
  { bone: 'thigh_l', tip: 'calf_l', x: 0.05, y: -0.97, z: -0.12, sway: 0, arm: false },
  { bone: 'calf_l', tip: 'foot_l', x: 0.02, y: -0.93, z: -0.34, sway: 0.4, arm: false },
  { bone: 'thigh_r', tip: 'calf_r', x: -0.05, y: -0.96, z: 0.16, sway: 0, arm: false },
  { bone: 'calf_r', tip: 'foot_r', x: -0.01, y: -0.8, z: -0.6, sway: 0.6, arm: false },
  { bone: 'foot_l', tip: 'ball_l', x: 0.02, y: -0.9, z: 0.2, sway: 0, arm: false },
  { bone: 'foot_r', tip: 'ball_r', x: -0.02, y: -0.95, z: 0.05, sway: 0, arm: false },
];

const wrap01 = (x: number): number => x - Math.floor(x);
const wrapPi = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Slot {
  name: string;
  duration: number;
  lower: THREE.AnimationAction;
  upper: THREE.AnimationAction;
  /** Hips rotation of the clip, to carry its body turn into the torso while the gait has the hips. */
  hips: THREE.Interpolant | null;
  loops: boolean;
  /** Weight this frame on the legs and on the torso. */
  lowerW: number;
  upperW: number;
  time: number;
  /** Clip seconds per second, for the target's own velocity at a switch. */
  rate: number;
}

interface Gait extends GaitClip {
  /** One clip per GAIT_DIRECTIONS entry (the forward clip where none exists). */
  clips: string[];
  /** Metres per cycle and clip seconds in each direction. */
  strides: number[];
  durations: number[];
}

/** The ability pose, or its follow-through once the timeline let go of it. */
interface ActiveAction {
  key: number;
  clip: string;
  time: number;
  rate: number;
  layer: 'upper' | 'full';
  turn: number;
  hop: number;
  tail: NonNullable<ActionAnim['tail']> | null;
  /** Seconds into the follow-through; −1 while the timeline drives. */
  tailTime: number;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _aim = new THREE.Vector3();

/** How much longer than the hips each joint takes to settle: overlap from the root outward. */
function settleOf(name: string): number {
  if (LOWER_BONES.has(name)) return 1;
  if (name.startsWith('spine')) return 1.08;
  if (name.startsWith('clavicle') || name.startsWith('upperarm')) return 1.18;
  if (name.startsWith('lowerarm') || name === BONE.neck) return 1.28;
  if (name.startsWith('hand') || name === BONE.head) return 1.4;
  return 1.3;
}

export class AnimGraph {
  readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly slots = new Map<string, Slot>();
  private readonly slotList: Slot[] = [];
  private readonly gaits: Gait[] = [];
  private readonly gait: GaitWeights = { idle: 1, walk: 0, jog: 0, sprint: 0 };
  private readonly heading = new Float32Array(GAIT_DIRECTIONS.length);
  /** Hips turned away from the travel (backing off), and how far past its clips the travel has gone. */
  private backward = false;
  private warp = 0;
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly grip: Record<'l' | 'r', Array<{ bone: THREE.Object3D; q: THREE.Quaternion; flat: THREE.Quaternion; lead: boolean }>> = { l: [], r: [] };

  // --- Pose buffers (parent space), one entry per animated joint.
  private readonly joints: THREE.Object3D[] = [];
  private readonly settle: number[] = [];
  private readonly isLower: boolean[] = [];
  /** The hips among the joints: all of the upper body hangs on them. */
  private pelvisAt = -1;
  private raw = new Float32Array(0);
  private before = new Float32Array(0);
  private pose = new Float32Array(0);
  private readonly rawHips = new Float32Array(3);
  private readonly beforeHips = new Float32Array(3);
  private readonly poseHips = new Float32Array(3);
  private inertia: PoseInertia;
  private readonly hips: THREE.Object3D | null;
  private readonly spineIndex: number;
  private readonly hipsIndex: number;
  /** The hero's up axis in the hips' parent space. */
  private readonly hipsUp = new THREE.Vector3(0, 1, 0);

  // --- Base state
  private state_: BaseState = 'loco';
  /** #283: share of a flat step the feet take on the slope they are on (`FootIk.slope`). */
  stepLength = 1;
  private stateTime = 0;
  /** The one-shot is the kneel, not the reach. */
  private kneeling = false;
  private stateParam = 0;
  private moving = false;
  private braking = false;
  private brakeSpeed = 0;
  private upright = 0;
  /** Travel direction in hero space, smoothed. */
  private dirX = 0;
  private dirZ = 1;
  private readonly heading_ = spring();
  private travelWant = 0;
  private phase = 0;
  private phaseRate = 0;
  private speed = 0;
  /** Speed the gait mix follows: a step behind, so a jump in speed never jumps the pose. */
  private readonly shown = spring();
  private readonly rising = spring();
  /** Foot contact phases of the jog (left, right). */
  private contact: [number, number] = [0, 0.5];
  /** 0..1 crouch left over from a running landing. */
  private dip = 0;
  private lastVertical = 0;
  /** Clip seconds of the swimming stroke. */
  private stroke = 0;

  // --- Blend requests of this frame, seconds (0 = none).
  private blendLower = 0;
  private blendUpper = 0;

  // --- Overlays
  private action: ActiveAction | null = null;
  private legsFree = false;
  private chargeClip: string | null = null;
  private chargeTime = 0;
  private chargeRatio = 0;
  private hurtTime = Infinity;
  private readonly flinchDir = new THREE.Vector3(0, 0, -1);
  private readonly flinch = spring();

  /** Inverse of the head's bind rotation in hero space (head stabilisation). */
  private readonly headRest = new THREE.Quaternion();
  private headSteady = 0;
  private gripTarget = { l: 0, r: 0 };
  /** #89: what a swing does with each hand's fingers; null = the weapon's own grip. */
  private handShape: { l: HandShape | null; r: HandShape | null } = { l: null, r: null };
  /** Shown weight of the fist and the open hand: index and middle fingers, then the rest. */
  private readonly fingers = { l: new Float32Array(4), r: new Float32Array(4) };
  private classId: ClassId = 'mage';
  private idleTime = 0;
  private nextFidget = 7;
  private fidgetIndex = 0;
  /** Seconds since the last step off. */
  private movingFor = 0;
  /** Let go of before it was a run: she stands while the last of the speed runs out. */
  private tapped = false;
  /** Someone looks at the face from near: no arm goes up before it. */
  watched = false;
  private airborneTime = 0;
  private fallSpeed = 0;
  private breath = 0;
  private wasGrounded = true;
  private knockdownUntil = 0;
  private clock = 0;

  // --- Springs (secondary motion)
  private readonly leanRoll = spring();
  private readonly leanPitch = spring();
  private readonly look = spring();
  private readonly drag = {
    l: { x: spring(), y: spring(), z: spring(), last: new THREE.Quaternion(), fresh: true },
    r: { x: spring(), y: spring(), z: spring(), last: new THREE.Quaternion(), fresh: true },
  };

  /** #95: the weapon is put away, so the body stands at ease. */
  set relaxed(value: boolean) {
    if (value === this.relaxed_) return;
    this.relaxed_ = value;
    if (this.state_ !== 'loco' && this.state_ !== 'land') return;
    this.request(this.overlaid && !this.legsFree ? 0 : BLEND.stop, this.overlaid ? 0 : BLEND.stop);
  }

  get relaxed(): boolean {
    return this.relaxed_;
  }

  private relaxed_ = false;
  manner: GraphManner = { rest: CLIP.idle, fidgets: FIDGETS, feel: { sway: 1, push: 1, pace: 1, weight: 1 } };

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
    for (const source of clips) this.clips.set(source.name, smoothTracks(retargetClip(source, pelvisScale), source.name.endsWith('_Loop')));
    this.hips = this.bones.get(BONE.hips) ?? null;
    for (const id of ['walk', 'jog', 'sprint'] as const) this.measure(id);
    this.captureGrip('r', 'Sword_Idle', 0.2);
    this.captureGrip('l', 'Idle_Shield_Loop', 0.2);
    const head = this.bones.get(BONE.head);
    if (head) {
      root.updateMatrixWorld(true);
      root.getWorldQuaternion(_q2).invert();
      head.getWorldQuaternion(this.headRest).premultiply(_q2).invert();
    }
    if (this.hips?.parent) {
      root.getWorldQuaternion(_q);
      this.hips.parent.getWorldQuaternion(_q2).invert();
      this.hipsUp.applyQuaternion(_q).applyQuaternion(_q2);
    }
    // Every joint a clip can turn, plus the ones the additive layer touches.
    const names = new Set<string>(Object.values(BONE));
    for (const clip of this.clips.values()) for (const track of clip.tracks) names.add(track.name.split('.')[0]);
    for (const [name, bone] of this.bones) if (names.has(name)) this.joints.push(bone);
    this.inertia = new PoseInertia(0);
    this.allocate();
    this.hipsIndex = this.hips ? this.joints.indexOf(this.hips) : -1;
    this.spineIndex = this.joints.findIndex((bone) => bone.name === BONE.spine);
  }

  private allocate(): void {
    const n = this.joints.length;
    this.settle.length = 0;
    this.isLower.length = 0;
    this.raw = new Float32Array(n * 4);
    this.before = new Float32Array(n * 4);
    this.pose = new Float32Array(n * 4);
    this.joints.forEach((bone, i) => {
      this.settle.push(settleOf(bone.name));
      if (bone.name === 'pelvis') this.pelvisAt = this.isLower.length;
      this.isLower.push(LOWER_BONES.has(bone.name));
      bone.quaternion.toArray(this.raw, i * 4);
    });
    if (this.hips) this.hips.position.toArray(this.rawHips);
    this.inertia = new PoseInertia(n);
  }

  /**
   * Register bones a post-graph solver (foot IK) writes, so their animated
   * pose is restored before every mixer pass instead of accumulating. The
   * hips' position is always restored.
   */
  protect(rotations: readonly THREE.Object3D[], _positions: readonly THREE.Object3D[] = []): void {
    const missing = rotations.filter((bone) => !this.joints.includes(bone));
    if (missing.length === 0) return;
    this.joints.push(...missing);
    this.allocate();
  }

  /** Base states where the feet stand on the ground (foot IK applies). */
  get feetPlanted(): boolean {
    if (this.action && (this.action.hop > 0.02 || this.action.turn > 0.01)) return false;
    const state = this.state;
    if (state === 'emote') return !this.gesture?.steps;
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

  /** #88: which hands close round what they actually hold (after `setClass`). */
  setGrip(right: boolean, left: boolean): void {
    this.gripTarget.r = right ? 1 : 0;
    this.gripTarget.l = left ? 1 : 0;
  }

  /** #89: a swing's own hand shapes for this frame (null: back to the grip). */
  shapeHands(right: HandShape | null, left: HandShape | null): void {
    this.handShape.r = right;
    this.handShape.l = left;
  }

  /** The feet are the hero's own to place: standing, not running, jumping or falling. */
  get standing(): boolean {
    return (this.state_ === 'loco' || this.state_ === 'fidget') && (this.overlaid ? !this.legsFree : !this.moving);
  }

  private gesture: { clip: string; loop?: boolean; steps?: boolean } | null = null;

  /** A gesture of the emote wheel (#207), while standing: until it ends, or the hero moves, acts or is struck. */
  emote(gesture: { clip: string; loop?: boolean; steps?: boolean }): boolean {
    const free = this.state_ === 'loco' || this.state_ === 'fidget' || this.state_ === 'interact' || this.state_ === 'emote';
    if (!free || this.overlaid || !this.clips.has(gesture.clip)) return false;
    this.gesture = gesture;
    this.moving = false;
    this.enter('emote', 0.35);
    return true;
  }

  /** One-shots (hurt) and base overrides (knockdown, death, victory…). */
  play(id: GraphActionId, opts: PlayOptions = {}): void {
    switch (id) {
      case 'hurt':
        this.hurtTime = 0;
        break;
      case 'knockdown':
        this.knockdownUntil = this.clock + 2.2;
        this.enter('knockdown', opts.fade ?? 0.12);
        break;
      case 'death':
        this.enter('death', opts.fade ?? 0.24);
        break;
      case 'victory':
        this.enter('victory', opts.fade ?? 0.4);
        break;
      case 'fidget':
        this.enter('fidget', opts.fade ?? 0.6);
        break;
      case 'interact':
      case 'kneel':
        this.kneeling = id === 'kneel';
        this.enter('interact', opts.fade ?? (id === 'kneel' ? 0.42 : 0.28));
        break;
      case 'idle':
        this.action = null;
        this.chargeClip = null;
        this.chargeRatio = 0;
        this.hurtTime = Infinity;
        this.flinch.x = this.flinch.v = 0;
        this.dip = 0;
        this.moving = false;
        this.braking = false;
        this.state_ = 'loco';
        this.stateTime = 0;
        this.blendLower = 0;
        this.blendUpper = 0;
        this.inertia.reset();
        break;
    }
  }

  /**
   * Pose the ability action this frame (#12). The Mage's ActionTimeline owns
   * the clock, so release markers and the pose can't drift apart. A new key
   * (new action or stage) blends in inertially; null hands over to the
   * follow-through, then to the base.
   */
  setAction(pose: ActionPose | null): void {
    const live = this.action;
    if (!pose) {
      if (!live || live.tailTime >= 0) return;
      live.turn = 0;
      live.hop = 0;
      if (live.tail) {
        live.tailTime = 0;
        const { clip, from } = live.tail;
        if (clip && this.clips.has(clip)) {
          live.clip = clip;
          live.time = from ?? 0;
          this.blendAction(0.16);
        }
        live.rate = Math.max(0, (live.tail.to - live.time) / live.tail.seconds);
      } else this.endAction();
      return;
    }
    if (!this.clips.has(pose.clip) && !this.withArms(pose.clip)) return;
    if (live && live.tailTime < 0 && live.key === pose.key) {
      live.time = pose.time;
      live.turn = pose.turn ?? 0;
      live.hop = pose.hop ?? 0;
      return;
    }
    // Quick arts snap into their anticipation, slow ones ease into it.
    const seconds = pose.spec?.blend ?? clamp((pose.spec?.windup ?? 0.2) * 1.05, 0.16, 0.2);
    this.action = {
      key: pose.key,
      clip: pose.clip,
      time: pose.time,
      rate: 0,
      layer: pose.layer,
      turn: pose.turn ?? 0,
      hop: pose.hop ?? 0,
      tail: pose.spec?.tail ?? null,
      tailTime: -1,
    };
    this.legsFree = this.legsWanted();
    this.blendAction(seconds);
  }

  /** Held charge (Zoltraak, Rasengan, Thunder): a looping clip and energy tremble. */
  setCharge(clip: string | null, ratio: number): void {
    this.chargeRatio = clip ? Math.max(0, Math.min(1, ratio)) : 0;
    const next = clip && this.clips.has(clip) ? clip : null;
    if (next === this.chargeClip) return;
    this.chargeClip = next;
    this.chargeTime = 0;
    if (next && this.action && this.action.tailTime >= 0) this.action = null;
    if (!this.action) {
      this.legsFree = this.legsWanted();
      this.blendAction(next ? BLEND.charge : BLEND.actionEnd);
    }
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

  /** Shares of walk, jog and sprint, and the place in their cycle (motion probe). */
  get gaitShares(): number[] {
    return [this.gait.walk, this.gait.jog, this.gait.sprint, this.phase];
  }

  /** 0…1 how much of the legs walks, and how much runs, while nothing brakes them. */
  get strolls(): number {
    return this.braking ? 0 : this.gait.walk;
  }

  /** 0…1 how much of the way goes ahead, not to the side or back. */
  get ahead(): number {
    return clamp(this.dirZ, 0, 1);
  }

  get runs(): number {
    return this.braking ? 0 : this.gait.jog + this.gait.sprint;
  }

  /** Current base state (debug/metrics). */
  get state(): string {
    return this.state_;
  }

  /** An action, charge or hit reaction currently owns the upper body. */
  get upperActive(): boolean {
    return (this.action !== null && this.action.tailTime < 0) || this.chargeClip !== null || this.hurtTime < 0.25;
  }

  /** An action or a charge has it; a flinch alone passes through without the hands letting go (#238). */
  get armsTaken(): boolean {
    return (this.action !== null && this.action.tailTime < 0) || this.chargeClip !== null;
  }

  /** The charge loop is held (cape and hair lift with it). */
  get charge(): number {
    return this.chargeRatio;
  }

  /** Locomotion phase 0..1 and current blend weights (debug/metrics). */
  debug(): { state: string; phase: number; gait: GaitWeights; native: Partial<Record<GaitId, number>>; shots: number; travel: number; braking: boolean } {
    return {
      state: this.state,
      phase: this.phase,
      gait: { ...this.gait },
      native: { ...this.nativeSpeeds },
      shots: (this.action ? 1 : 0) + (this.chargeClip ? 1 : 0) + (this.hurtTime < 0.33 ? 1 : 0),
      travel: Math.atan2(this.dirX, this.dirZ),
      braking: this.braking,
    };
  }

  update(dt: number, input: GraphInput): void {
    if (!this.ready) return;
    this.clock += dt;
    this.speed = input.speed;
    this.stateTime += dt;
    this.travel(dt, input);
    this.transitions(dt, input);
    this.advanceAction(dt, input);

    for (const slot of this.slotList) {
      slot.lowerW = 0;
      slot.upperW = 0;
    }
    this.compose(dt, input);
    this.sample(dt);
    this.present(dt);
    if (this.additiveEnabled) this.additive(dt, input);
    this.wasGrounded = input.grounded;
    this.lastVertical = input.verticalSpeed;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const clip of this.clips.values()) this.mixer.uncacheClip(clip);
    this.mixer.uncacheRoot(this.root);
  }

  /* ------------------------------------------------------------------ */
  /* Target changes                                                       */
  /* ------------------------------------------------------------------ */

  /** Ask for an inertial blend on this frame's switch (the shortest request wins). */
  private request(lower: number, upper: number): void {
    if (lower > 0) this.blendLower = this.blendLower > 0 ? Math.min(this.blendLower, lower) : lower;
    if (upper > 0) this.blendUpper = this.blendUpper > 0 ? Math.min(this.blendUpper, upper) : upper;
  }

  private enter(state: BaseState, seconds: number, param = 0): void {
    this.state_ = state;
    this.stateTime = 0;
    this.stateParam = param;
    const torso = this.overlaid && state !== 'knockdown' && state !== 'death' && state !== 'victory';
    this.request(seconds, torso ? 0 : seconds);
  }

  /** An action or a charge holds the torso. */
  private get overlaid(): boolean {
    return this.action !== null || this.chargeClip !== null;
  }

  private blendAction(seconds: number): void {
    this.request(this.legsFree ? 0 : seconds, seconds);
  }

  private endAction(): void {
    if (!this.action) return;
    this.action = null;
    const seconds = this.moving ? BLEND.actionEndMoving : BLEND.actionEnd;
    this.request(this.legsFree ? 0 : seconds, seconds);
    this.legsFree = false;
  }

  /** Whether the legs should run under this action instead of playing its own footwork. */
  private legsWanted(): boolean {
    if (this.state_ === 'loco') return this.speed > (this.legsFree ? LEGS_ON : LEGS_OFF);
    // Off the ground a torso action keeps the air, flight or lunge legs.
    return this.action?.layer !== 'full';
  }

  private advanceAction(dt: number, input: GraphInput): void {
    const top = this.state_;
    if (top === 'death' || top === 'knockdown' || top === 'victory') {
      this.action = null;
      this.hurtTime = Infinity;
      return;
    }
    const action = this.action;
    if (action && action.tailTime >= 0) {
      // Moving off frees the legs at once; the torso swings through, only quicker.
      const pace = this.legsFree ? 1.7 : 1;
      action.tailTime += dt * pace;
      action.time += action.rate * dt * pace;
      const interrupted = !input.grounded || input.dashing || top !== 'loco';
      if (interrupted || action.tailTime >= action.tail!.seconds) this.endAction();
    }
    if (this.overlaid) {
      const free = this.legsWanted();
      if (free !== this.legsFree) {
        this.legsFree = free;
        this.request(BLEND.legs, BLEND.legs);
      }
    } else this.legsFree = false;
    if (this.chargeClip) this.chargeTime += dt;
    this.hurtTime += dt;
  }

  /** Travel direction relative to the facing, start/stop and braking. */
  private travel(dt: number, input: GraphInput): void {
    const lx = input.localVelocityX ?? 0;
    const lz = input.localVelocityZ ?? input.speed;
    const length = Math.hypot(lx, lz);
    if (length > 0.3 && input.speed > 0.15) {
      const want = Math.atan2(lx, lz);
      const jump = Math.abs(wrapPi(want - this.travelWant));
      this.travelWant = want;
      if (!this.moving || jump > 1.7) {
        // A reversal: the new stride takes over at once and the blend carries the hips round.
        if (this.moving && this.state_ === 'loco') this.request(this.overlaid && !this.legsFree ? 0 : BLEND.reverse, this.overlaid ? 0 : BLEND.reverse);
        this.heading_.x = want;
        this.heading_.v = 0;
      } else {
        // Follow on the short way round.
        stepSpring(this.heading_, this.heading_.x + wrapPi(want - this.heading_.x), 3.4, 1, dt);
      }
      this.dirX = Math.sin(this.heading_.x);
      this.dirZ = Math.cos(this.heading_.x);
    }
    if (this.state_ !== 'loco') {
      this.braking = false;
      if (this.state_ !== 'dash') this.moving = input.speed > MOVE_ON;
      return;
    }
    // A key only tapped (#235): the step hardly begun goes straight back to standing. Running the whole stride
    // down from a sprint in a few frames threw the legs into a split.
    const letGo = input.wanted === 0;
    this.movingFor = this.moving ? this.movingFor + dt : 0;
    if (!letGo || input.speed < MOVE_OFF) this.tapped = false;
    else if (this.moving && this.movingFor < RUN_FOR) this.tapped = true;
    if (this.moving ? input.speed < MOVE_OFF || this.tapped : input.speed > MOVE_ON && !this.tapped) {
      this.moving = !this.moving;
      this.braking = false;
      const seconds = this.moving ? BLEND.start : BLEND.stop;
      this.request(this.overlaid && !this.legsFree ? 0 : seconds, this.overlaid ? 0 : seconds);
      // Step off with the foot that has just left the ground.
      if (this.moving) this.phase = wrap01(this.contact[this.fidgetIndex & 1] - 0.16);
    }
    // Braking (not just easing down from a sprint): the leading foot plants ahead of the body and takes the weight.
    if (!this.braking && this.moving && input.accel < -11 && input.speed > 2.4 && input.speed < BRAKE_BELOW && this.stateTime > this.stateParam) {
      this.braking = true;
      this.brakeSpeed = input.speed;
      const [a, b] = this.contact;
      const toA = wrap01(a - this.phase);
      const toB = wrap01(b - this.phase);
      this.phase = toA < toB ? a : b;
      const legs = !this.overlaid || this.legsFree;
      this.request(legs ? BLEND.brake : 0, this.overlaid ? 0 : BLEND.brake);
    } else if (this.braking && input.accel > -2) {
      this.braking = false;
      this.shown.x = Math.max(this.speed, input.wanted ?? 0);
      this.shown.v = 0;
      this.request(this.overlaid && !this.legsFree ? 0 : BLEND.start, this.overlaid ? 0 : BLEND.start);
    }
  }

  private transitions(dt: number, input: GraphInput): void {
    const state = this.state_;
    if (input.dead) {
      if (state !== 'death') this.enter('death', 0.24);
      return;
    }
    if (state === 'death') {
      this.enter('loco', 0.45);
      return;
    }
    if (input.victory) {
      if (state !== 'victory') this.enter('victory', 0.4);
      return;
    }
    if (state === 'victory') {
      this.enter('loco', 0.4);
      return;
    }
    if (state === 'knockdown') {
      if (this.clock < this.knockdownUntil) return;
      this.enter('loco', 0.36);
      return;
    }
    if (input.swim !== undefined) {
      if (state !== 'swim') {
        this.enter('swim', 0.42);
        this.stroke = 0;
      }
      return;
    }
    if (state === 'swim') {
      this.airborneTime = 0;
      this.fallSpeed = 0;
      // Out of it by a leap, or feet on the ground again.
      if (!input.grounded) this.enter('air', 0.2, AIR.jump);
      else {
        this.moving = input.speed > MOVE_ON;
        this.enter('loco', 0.4);
      }
      return;
    }
    if (input.flight > 0.35) {
      if (state !== 'flight') this.enter('flight', BLEND.flight);
      return;
    }
    if (input.dashing) {
      if (state !== 'dash') this.enter('dash', BLEND.dash);
      return;
    }
    if (!input.grounded && input.glide) {
      if (state !== 'glide') this.enter('glide', BLEND.glide);
      this.airborneTime = 1;
      this.fallSpeed = -input.verticalSpeed;
      return;
    }
    if (!input.grounded) {
      this.airborneTime += dt;
      this.fallSpeed = Math.max(this.fallSpeed, -input.verticalSpeed);
      const rising = input.verticalSpeed > 0.5;
      if (state === 'air') {
        // #64: a sudden new rise is the double jump: tuck for its flip.
        if (input.verticalSpeed > this.lastVertical + 2.5) this.enter('air', BLEND.jump, AIR.tuck);
      } else if (rising || this.airborneTime > 0.16) {
        // Ledge drops shorter than a beat stay in locomotion (no hop pose on stairs).
        this.enter('air', rising ? BLEND.jump : BLEND.fall, rising ? (input.speed > 3 ? AIR.leap : AIR.jump) : AIR.fall);
      }
      return;
    }
    if (!this.wasGrounded || state === 'air') {
      if (state === 'air' || state === 'flight' || state === 'glide') this.touchDown(input);
      this.airborneTime = 0;
      this.fallSpeed = 0;
      if (state !== 'dash') return;
    }
    this.airborneTime = 0;
    this.fallSpeed = 0;
    if (state === 'land') {
      const length = 0.2 + 0.55 * this.stateParam;
      if (input.speed > 1) {
        // Running off a landing: the crouch rides on into the stride.
        this.dip = Math.max(this.dip, 0.35 + 0.4 * this.stateParam);
        this.phase = this.contact[0];
        this.enter('loco', 0.24);
      } else if (this.stateTime > length) this.enter('loco', BLEND.landed + 0.12 * this.stateParam);
      return;
    }
    if (state === 'dash' || state === 'flight' || state === 'interact') {
      if (state === 'dash') {
        // Out of the lunge on the leg that is already reaching.
        this.phase = wrap01(this.contact[0] + 0.02);
        this.moving = input.speed > MOVE_OFF;
      }
      if (state !== 'interact' || this.stateTime > (this.kneeling ? 3.6 : 1.6) || input.speed > MOVE_ON) this.enter('loco', state === 'dash' ? BLEND.dashEnd : 0.36, state === 'dash' ? 0.35 : 0);
      return;
    }
    if (state === 'emote') {
      const length = this.clips.get(this.gesture?.clip ?? '')?.duration ?? 0;
      if (input.speed > 0.2 || this.overlaid || this.hurtTime < 0.36 || (!this.gesture?.loop && this.stateTime > length - 0.45)) {
        this.moving = input.speed > MOVE_OFF;
        this.idleTime = 0;
        this.enter('loco', input.speed > 0.2 ? 0.24 : 0.5);
      }
      return;
    }
    // Idle fidgets after a quiet while.
    if (state === 'loco') {
      if (input.speed < 0.05 && !this.overlaid && this.hurtTime > 1) this.idleTime += dt;
      else this.idleTime = 0;
      if (this.idleTime > this.nextFidget) {
        this.idleTime = 0;
        const { fidgets } = this.manner;
        // 6–10 s between fidgets, cycling through the variants in a shuffled order.
        this.nextFidget = 6 + ((this.clock * 7.31) % 4);
        const step = 1 + Math.floor((this.clock * 3.17) % Math.max(1, fidgets.length - 1));
        // Only with a hand that is free: nobody combs their hair with a bow in it.
        for (let k = 0; k < fidgets.length; k++) {
          const at = (this.fidgetIndex + step + k) % fidgets.length;
          const hands = FIDGET_HANDS[fidgets[at]] ?? '';
          if ((this.watched && !NEAR_FIDGETS.has(fidgets[at])) || !this.clips.has(fidgets[at]) || (hands.includes('l') && this.gripTarget.l > 0) || (hands.includes('r') && this.gripTarget.r > 0)) continue;
          this.fidgetIndex = at;
          this.enter('fidget', 0.6);
          break;
        }
      }
      return;
    }
    if (state === 'fidget') {
      const fidget = this.clips.get(this.manner.fidgets[this.fidgetIndex]);
      const inTheWay = this.watched && !NEAR_FIDGETS.has(this.manner.fidgets[this.fidgetIndex]);
      if (input.speed > 0.2 || this.overlaid || !fidget || inTheWay || this.stateTime > fidget.duration - 0.45) {
        this.moving = input.speed > MOVE_OFF;
        this.enter('loco', input.speed > 0.2 ? 0.24 : 0.6);
      }
    }
  }

  /** Landing: the deeper the fall, the deeper and longer the crouch. */
  private touchDown(input: GraphInput): void {
    const impact = clamp(((this.fallSpeed - 4) / 9) * this.manner.feel.weight, 0, 1);
    if (input.speed > 1 && impact < 0.75) {
      this.dip = Math.min(1, (0.4 + 0.6 * impact) * this.manner.feel.weight);
      // Come down on a leading foot.
      this.phase = this.contact[this.phase < 0.5 ? 1 : 0];
      this.moving = true;
      this.enter('loco', 0.17);
    } else this.enter('land', BLEND.land, impact);
  }

  /* ------------------------------------------------------------------ */
  /* Target pose                                                          */
  /* ------------------------------------------------------------------ */

  /** Weights and times of every clip in this frame's target. */
  private compose(dt: number, input: GraphInput): void {
    const action = this.action;
    const overlay = action ? action.clip : this.chargeClip;
    const hurt = this.hurtTime < 0.36 ? smoothstep(0, 0.07, this.hurtTime) * (1 - smoothstep(0.1, 0.36, this.hurtTime)) * (overlay ? 0.25 : 0.85) : 0;
    const legs = overlay && !this.legsFree ? 0 : 1;
    const torso = (overlay ? 0 : 1) * (1 - hurt);
    this.base(dt, input, legs, torso);
    if (overlay) {
      const time = action ? action.time : this.chargeTime;
      const rate = action ? action.rate : 1;
      if (action) this.at(overlay, time, 1 - legs, 1 - hurt, 'act', rate);
      else this.loop(overlay, time, 1 - legs, 1 - hurt, 'act', rate);
    }
    if (hurt > 0) this.at(CLIP.hurt, this.hurtTime, 0, hurt, 'hit', 1);
  }

  private base(dt: number, input: GraphInput, legs: number, torso: number): void {
    const time = this.stateTime;
    switch (this.state_) {
      case 'loco':
        this.locomotion(dt, input.wanted ?? 0, legs, torso);
        break;
      case 'air':
        this.airborne(input, legs, torso);
        break;
      case 'land': {
        // Jump_Land meets the ground at ~0.08 s and bottoms out at ~0.25 s.
        const deep = 0.4 + 0.6 * this.stateParam;
        const at = Math.min(0.95, 0.08 + time * (1.5 - 0.5 * this.stateParam));
        this.at(CLIP.land, at, legs * deep, torso * deep, 'base', 1);
        this.loop(this.idleClip(), this.clock, legs * (1 - deep), torso * (1 - deep), 'base', 1);
        break;
      }
      case 'dash': {
        // A held wide stride along the lunge, leaned into it additively.
        this.directional(legs, torso, 0.3);
        break;
      }
      case 'swim': {
        const along = input.swim ?? 0;
        const under = input.dive ?? 0;
        // The arms pull quicker the faster it goes; in a dive the body glides, arms back.
        this.stroke += dt * (0.62 + 0.17 * input.speed) * (1 - 0.75 * under);
        this.loop(CLIP.tread, time * 0.9, legs * (1 - along), torso * (1 - along), 'base', 0.9);
        this.loop(CLIP.swim, this.stroke, legs * along, torso * along, 'swim', 1);
        break;
      }
      case 'flight': {
        const hover = clamp(1 - input.speed / 6, 0, 1);
        this.loop(CLIP.hover, time * 0.8, legs * hover, torso * hover, 'base', 0.8);
        this.loop(CLIP.fly, time, legs * (1 - hover), torso * (1 - hover), 'fly', 1);
        break;
      }
      case 'glide':
        this.loop(CLIP.fly, time * 0.5, legs, torso, 'base', 0.5);
        break;
      case 'knockdown': {
        const knock = this.clips.get(CLIP.knockdown)?.duration ?? 0.8;
        const up = smoothstep(knock + 0.05, knock + 0.4, time);
        this.at(CLIP.knockdown, time, legs * (1 - up), torso * (1 - up), 'base', 1);
        this.at(CLIP.getUp, (time - knock - 0.05) * 1.25, legs * up, torso * up, 'base', 1.25);
        break;
      }
      case 'death':
        this.at(CLIP.death, time, legs, torso, 'base', 1);
        break;
      case 'victory': {
        const nod = this.clips.get(CLIP.victory)?.duration ?? 2.5;
        const hold = smoothstep(nod - 0.5, nod, time);
        this.at(CLIP.victory, time, legs * (1 - hold), torso * (1 - hold), 'base', 1);
        this.loop(CLIP.victoryLoop, Math.max(0, time - nod + 0.5), legs * hold, torso * hold, 'base', 1);
        break;
      }
      case 'fidget':
        this.at(this.manner.fidgets[this.fidgetIndex], time, legs, torso, 'base', 1);
        break;
      case 'emote':
        if (this.gesture?.loop) this.loop(this.gesture.clip, time, legs, torso, 'base', 1);
        else if (this.gesture) this.at(this.gesture.clip, time, legs, torso, 'base', 1);
        break;
      case 'interact':
        if (this.kneeling) this.loop(CLIP.kneel, time, legs, torso, 'base', 1);
        else this.at(CLIP.interact, time, legs, torso, 'base', 1);
        break;
    }
  }

  private locomotion(dt: number, wanted: number, legs: number, torso: number): void {
    if (!this.moving) {
      this.shown.x = this.shown.v = 0;
      this.warp = 0;
      this.gait.idle = 1;
      this.gait.walk = this.gait.jog = this.gait.sprint = 0;
      this.phaseRate = 0;
      this.dip = 0;
      this.loop(this.idleClip(), this.clock, legs, torso, 'base', 1);
      return;
    }
    // While braking the stride keeps its shape: only the body slows over it.
    const toward = this.braking ? this.speed : Math.max(this.speed, wanted);
    // The first step already has the gait it is going to: passing through walk and jog in 0.3 s threw the elbows about.
    if (this.shown.x <= 0) this.shown.x = toward;
    else if (toward - this.shown.x > 2.5 && !this.braking) {
      // From a walk into a run: the same, carried over like a start.
      this.shown.x = toward;
      this.shown.v = 0;
      this.request(this.overlaid && !this.legsFree ? 0 : BLEND.gait, this.overlaid ? 0 : BLEND.gait);
    }
    stepSpring(this.shown, toward, 3, 1, dt);
    const shown = this.braking ? Math.max(this.brakeSpeed, this.speed) : Math.max(this.shown.x, GAIT_ANCHORS.walk * 0.6);
    gaitWeights(shown, this.gaits, this.gait);
    this.face(true);
    let stride = 0;
    let duration = 0;
    for (const gait of this.gaits) {
      const w = this.gait[gait.id];
      if (w <= 0) continue;
      duration += w * gait.duration;
      for (let d = 0; d < GAIT_DIRECTIONS.length; d++) stride += w * this.heading[d] * gait.strides[d];
    }
    this.phaseRate = gaitRate(this.speed, stride * this.stepLength, duration, this.braking ? 0 : 0.35);
    this.phase = wrap01(this.phase + this.phaseRate * dt);
    this.dip *= Math.exp(-9 * dt);
    // The body comes upright over the braking leg as it slows.
    // A pivot speeds up again before the brake lets go: hold what was reached.
    this.upright = this.braking ? Math.max(this.upright, 1 - this.speed / this.brakeSpeed) : 0;
    // Through a spring: where the skid turns into a run the climb stops from one frame to the next.
    if (!this.braking) this.rising.x = this.rising.v = 0;
    const upright = clamp(stepSpring(this.rising, smoothstep(0, 1, this.upright) * 0.85, 4, 1, dt), 0, 1);
    if (upright > 0) {
      this.loop(this.idleClip(), this.clock, legs * upright, torso * upright, 'base', 1);
      legs *= 1 - upright;
      torso *= 1 - upright;
    }
    const dip = this.dip > 0.01 ? this.dip : 0;
    if (dip > 0) this.at(CLIP.land, 0.2, legs * dip * 0.7, torso * dip, 'base', 0);
    this.stride(this.phase, this.phaseRate, legs * (1 - dip * 0.7), torso * (1 - dip));
  }

  /** Direction weights; swapping footing swings the hips over inertially. */
  private face(blend: boolean): void {
    const angle = Math.atan2(this.dirX, this.dirZ);
    const backward = backwardFooting(angle, this.backward);
    if (backward !== this.backward) {
      this.backward = backward;
      if (blend) this.request(BLEND.footing, this.overlaid ? 0 : BLEND.footing);
    }
    this.warp = directionWeights(angle, backward, this.heading);
  }

  /** The gait blend at one phase, all directions. */
  private stride(phase: number, rate: number, legs: number, torso: number): void {
    for (const gait of this.gaits) {
      const w = this.gait[gait.id];
      if (w <= 0.0005) continue;
      for (let d = 0; d < GAIT_DIRECTIONS.length; d++) {
        const share = w * this.heading[d];
        if (share > 0.0005) this.loop(gait.clips[d], phase * gait.durations[d], legs * share, torso * share, 'base', rate * gait.durations[d]);
      }
    }
  }

  /** A frozen full-speed stride along the travel (dash). */
  private directional(legs: number, torso: number, ahead: number): void {
    this.gait.idle = this.gait.walk = this.gait.jog = 0;
    this.gait.sprint = 1;
    this.shown.x = GAIT_ANCHORS.sprint;
    this.shown.v = 0;
    this.face(false);
    this.stride(wrap01(this.contact[0] - ahead * 0.2), 0, legs, torso);
  }

  private airborne(input: GraphInput, legs: number, torso: number): void {
    const time = this.stateTime;
    // Reach for the ground on the way down.
    const reach = smoothstep(3.5, 8, -input.verticalSpeed) * 0.75;
    let start = 0;
    if (this.stateParam === AIR.tuck) {
      start = 1 - smoothstep(0.4, 0.62, time);
      this.at(CLIP.tuck, 0.1 + time * 1.1, legs * start * (1 - reach), torso * start * (1 - reach), 'base', 1.1);
    } else if (this.stateParam !== AIR.fall) {
      // Jump_Start leaves the ground at ~0.2 s; the crouch before it is the game's own wind-up.
      start = 1 - smoothstep(0.24, 0.52, time);
      this.at(CLIP.jumpStart, 0.2 + time, legs * start * (1 - reach), torso * start * (1 - reach), 'base', 1);
    }
    const rest = 1 - start;
    this.loop(CLIP.air, time, legs * rest * (1 - reach), torso * rest * (1 - reach), 'base', 1);
    this.at(CLIP.land, 0.02, legs * reach, torso * reach, 'base', 0);
  }

  /** The Sunblade stands sword-ready; the others, and anyone at rest, idle relaxed. */
  private idleClip(): string {
    if (this.relaxed_ && this.gripTarget.l === 0 && this.clips.has(this.manner.rest)) return this.manner.rest;
    if (this.classId !== 'warrior' || this.relaxed_) return CLIP.idle;
    return this.clips.has('Sword_Ready') ? 'Sword_Ready' : this.clips.has('Sword_Idle') ? 'Sword_Idle' : CLIP.idle;
  }

  /** Read the target pose from the mixer; on a switch, also where it was one step ago. */
  private sample(dt: number): void {
    const switched = this.blendLower > 0 || this.blendUpper > 0;
    // The mixer only writes a joint when its mixed value changes, so put its
    // own last output back before every pass.
    this.restore();
    if (switched && this.inertia.ready) {
      this.evaluate(-dt);
      this.read(this.before, this.beforeHips);
    }
    this.evaluate(0);
    this.read(this.raw, this.rawHips);
    this.pose.set(this.raw);
    this.poseHips.set(this.rawHips);
    this.warpHips(this.pose, this.warp);
    this.counterTurn(this.pose);
    if (!switched) return;
    if (this.inertia.ready) {
      this.warpHips(this.before, this.warp);
      this.counterTurn(this.before);
      for (let j = 0; j < this.joints.length; j++) {
        const seconds = this.isLower[j] ? this.blendLower : this.blendUpper;
        if (seconds > 0) this.inertia.blendJoint(j, seconds * this.settle[j], this.before, this.pose, dt, this.isLower[j] && j !== this.pelvisAt);
      }
      if (this.blendLower > 0) this.inertia.blendPosition(this.blendLower, this.beforeHips, this.poseHips, dt);
    }
    this.blendLower = 0;
    this.blendUpper = 0;
  }

  private evaluate(shift: number): void {
    for (const slot of this.slotList) {
      let time = slot.time + shift * slot.rate;
      if (slot.loops) time = ((time % slot.duration) + slot.duration) % slot.duration;
      else time = clamp(time, 0, slot.duration - 0.001);
      slot.lower.time = time;
      slot.upper.time = time;
      slot.lower.setEffectiveWeight(slot.lowerW);
      slot.upper.setEffectiveWeight(slot.upperW);
      slot.lower.enabled = slot.lowerW > 0.0005;
      slot.upper.enabled = slot.upperW > 0.0005;
    }
    this.mixer.update(0);
  }

  private restore(): void {
    for (let j = 0; j < this.joints.length; j++) this.joints[j].quaternion.fromArray(this.raw, j * 4);
    if (this.hips) this.hips.position.fromArray(this.rawHips);
  }

  private read(q: Float32Array, p: Float32Array): void {
    for (let j = 0; j < this.joints.length; j++) this.joints[j].quaternion.toArray(q, j * 4);
    if (this.hips) this.hips.position.toArray(p);
  }

  /**
   * While the gait has the hips and an action the torso, the clip's own hip
   * turn would be lost and the blow would land weak and off-line. Give it to
   * the spine: spine' = gaitHips⁻¹ · clipHips · spine.
   */
  private counterTurn(q: Float32Array): void {
    const clip = this.action?.clip ?? this.chargeClip;
    if (!clip || !this.legsFree || this.hipsIndex < 0 || this.spineIndex < 0) return;
    const slot = this.slot(clip, 'act');
    if (!slot?.hips) return;
    const own = slot.hips.evaluate(slot.upper.time) as Float32Array;
    _q.fromArray(q, this.hipsIndex * 4).invert();
    _q2.fromArray(own as unknown as number[]);
    _q3.fromArray(q, this.spineIndex * 4);
    _q.multiply(_q2).multiply(_q3).toArray(q, this.spineIndex * 4);
  }

  /** Turn the hips (and legs) by `yaw` under a torso that keeps its direction. */
  private warpHips(q: Float32Array, yaw: number): void {
    if (Math.abs(yaw) < 1e-4 || this.hipsIndex < 0 || this.spineIndex < 0) return;
    _q.fromArray(q, this.hipsIndex * 4);
    _q2.setFromAxisAngle(this.hipsUp, yaw).multiply(_q);
    _q2.toArray(q, this.hipsIndex * 4);
    _q3.fromArray(q, this.spineIndex * 4);
    _q2.invert().multiply(_q).multiply(_q3).toArray(q, this.spineIndex * 4);
  }

  /** #83: the running flip in hero space, for what is held through it; false when upright. */
  flip(out: THREE.Quaternion): boolean {
    const length = Math.hypot(this.dirX, this.dirZ);
    if (!this.action || this.action.turn < 1e-4 || length < 1e-3) return false;
    out.setFromAxisAngle(_v.set(this.dirZ / length, 0, -this.dirX / length), this.action.turn);
    return true;
  }

  /** Target + decaying offsets → the skeleton. */
  private present(dt: number): void {
    this.inertia.apply(this.pose, this.poseHips, dt);
    for (let j = 0; j < this.joints.length; j++) this.joints[j].quaternion.fromArray(this.pose, j * 4);
    if (!this.hips) return;
    this.hips.position.fromArray(this.poseHips);
    const action = this.action;
    if (!action || (action.turn < 1e-4 && action.hop < 1e-4)) return;
    // Flip (#48): the whole body about the hips, over the axis square to the travel.
    if (action.hop > 0 && this.hips.parent) {
      this.root.getWorldQuaternion(_q);
      this.hips.parent.getWorldQuaternion(_q2);
      this.hips.position.add(_v.set(0, action.hop, 0).applyQuaternion(_q).applyQuaternion(_q2.invert()));
    }
    const length = Math.hypot(this.dirX, this.dirZ);
    if (length < 1e-3) return;
    this.turnHero(this.hips, _v.set(this.dirZ / length, 0, -this.dirX / length), action.turn);
  }

  /* ------------------------------------------------------------------ */
  /* Secondary motion                                                     */
  /* ------------------------------------------------------------------ */

  private additive(dt: number, input: GraphInput): void {
    const { feel } = this.manner;
    const grounded = input.grounded && input.flight < 0.35;
    const standing = this.state_ === 'loco' && !this.moving;
    const pace = Math.min(1, input.speed / 5);
    // Into the turn, and into the change of speed along the travel. Springs with
    // a little overshoot, so the torso catches up and settles.
    const roll = stepSpring(this.leanRoll, grounded ? clamp(-input.turnRate * pace * 0.075 * feel.sway, -0.24, 0.24) : 0, 2.2 * feel.pace, 0.6, dt);
    const push = grounded ? clamp(input.accel * 0.011 * feel.push, -0.22, 0.2) : 0;
    const pitch = stepSpring(this.leanPitch, push + (this.state_ === 'dash' ? 0.3 : 0), 2.6 * feel.pace, 0.5, dt);
    // Eyes, then shoulders, go where the body is turning.
    const look = stepSpring(this.look, clamp(input.turnRate * 0.055, -0.42, 0.42), 3.2, 0.75, dt);
    this.breath += dt * (1.6 + Math.min(1.4, input.speed * 0.25));
    // A blow snaps the torso along its push; it rocks back past upright.
    const flinch = stepSpring(this.flinch, this.hurtTime < 0.09 ? 1.25 : 0, this.hurtTime < 0.09 ? 5 : 2.6, 0.55, dt);

    const b = this.bones;
    const spine = b.get(BONE.spine);
    const chest = b.get(BONE.chest);
    const upperChest = b.get(BONE.upperChest);
    const neck = b.get(BONE.neck);
    const head = b.get(BONE.head);
    // Pitch leans along the travel (backpedalling, it leans the other way).
    const px = pitch * this.dirZ;
    const pz = -pitch * this.dirX;
    const fx = this.flinchDir.x * flinch;
    const fz = this.flinchDir.z * flinch;
    if (spine) {
      this.lean(spine, px * 0.55, pz * 0.55 + roll * 0.5);
    }
    if (chest) {
      this.lean(chest, px * 0.45 + Math.sin(this.breath) * (standing ? 0.016 : 0.01) + fz * 0.16, pz * 0.45 + roll * 0.5 - fx * 0.18);
      this.rotateHero(chest, 'y', look * 0.18);
    }
    if (upperChest) {
      this.rotateHero(upperChest, 'x', Math.sin(this.breath - 0.6) * 0.012);
      this.rotateHero(upperChest, 'y', look * 0.22);
    }
    if (neck) {
      this.lean(neck, fz * 0.24 - px * 0.3, -fx * 0.24 - roll * 0.35);
      this.rotateHero(neck, 'y', look * 0.3);
    }

    // Charge tremble: energy shakes the arms harder as the charge fills.
    if (this.chargeRatio > 0.01) {
      const k = this.chargeRatio * this.chargeRatio * 0.06;
      const t = this.clock * 37;
      const left = b.get(BONE.leftUpperArm);
      const right = b.get(BONE.rightUpperArm);
      if (left) this.lean(left, Math.sin(t) * k, Math.sin(t * 1.31) * k);
      if (right) this.lean(right, Math.sin(t + 1.7) * k, Math.sin(t * 1.31 + 3.4) * k);
    }

    this.spread(dt);

    // Head stabilisation: while moving, cancel most of the gait's head yaw so
    // the gaze holds the facing instead of swinging with the torso.
    this.headSteady = damp(this.headSteady, grounded && input.speed > 0.4 && this.state_ === 'loco' ? 0.7 : 0, 6, dt);
    if (head && this.headSteady > 0.01) {
      this.root.getWorldQuaternion(_q).invert();
      head.getWorldQuaternion(_q2);
      _q.multiply(_q2).multiply(this.headRest);
      _v.set(0, 0, 1).applyQuaternion(_q);
      const yaw = Math.atan2(_v.x, _v.z) - look * 0.9;
      this.rotateHero(head, 'y', clamp(-yaw * this.headSteady, -0.9, 0.9));
    } else if (head) this.rotateHero(head, 'y', look * 0.3);

    this.dragHand('l', dt);
    this.dragHand('r', dt);

    // Finger grips for held weapons.
    for (const side of ['l', 'r'] as const) {
      const shape = this.handShape[side];
      const w = this.fingers[side];
      const fist = shape === null ? this.gripTarget[side] : shape === 'fist' || shape === 'point' ? 1 : 0;
      const rate = shape === null ? 10 : 22;
      w[0] = damp(w[0], shape === 'point' ? 0 : fist, rate, dt);
      w[1] = damp(w[1], shape === 'open' || shape === 'point' ? 0.85 : 0, rate, dt);
      w[2] = damp(w[2], fist, rate, dt);
      w[3] = damp(w[3], shape === 'open' ? 0.85 : 0, rate, dt);
      for (const finger of this.grip[side]) {
        const at = finger.lead ? 0 : 2;
        if (w[at] > 0.01) finger.bone.quaternion.slerp(finger.q, w[at]);
        if (w[at + 1] > 0.01) finger.bone.quaternion.slerp(finger.flat, w[at + 1]);
      }
    }
  }

  /**
   * Weapon drag: the wrist trails the forearm's swing on an underdamped
   * spring, so a blade lags into a cut and swings through when the arm stops.
   */
  private dragHand(side: 'l' | 'r', dt: number): void {
    const arm = this.bones.get(side === 'l' ? BONE.leftLowerArm : BONE.rightLowerArm);
    const hand = this.bones.get(side === 'l' ? BONE.leftHand : BONE.rightHand);
    const drag = this.drag[side];
    if (!arm || !hand || dt <= 0) return;
    arm.getWorldQuaternion(_q3);
    this.root.getWorldQuaternion(_q).invert();
    _q3.premultiply(_q);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (!drag.fresh) {
      // Forearm turn since the last frame, in hero space.
      _q2.copy(drag.last).invert().premultiply(_q3);
      if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
      const k = (2 / dt) * DRAG_SECONDS * (side === 'r' ? 1 : 0.6);
      sx = clamp(-_q2.x * k, -DRAG_MAX, DRAG_MAX);
      sy = clamp(-_q2.y * k, -DRAG_MAX, DRAG_MAX);
      sz = clamp(-_q2.z * k, -DRAG_MAX, DRAG_MAX);
    }
    drag.last.copy(_q3);
    drag.fresh = false;
    const x = stepSpring(drag.x, sx, 5.5, 0.5, dt);
    const y = stepSpring(drag.y, sy, 5.5, 0.5, dt);
    const z = stepSpring(drag.z, sz, 5.5, 0.5, dt);
    const angle = Math.hypot(x, y, z);
    if (angle > 1e-4) this.turnHero(hand, _v.set(x / angle, y / angle, z / angle), angle);
  }

  /** #163: 0..1 of the glide's own arms and legs. */
  private spreadArms = 0;
  private spreadLegs = 0;

  /** The glide: arms out and a little back like wings, legs long behind, looking ahead. */
  private spread(dt: number): void {
    const on = this.state_ === 'glide';
    this.spreadArms = damp(this.spreadArms, on && !this.overlaid ? 1 : 0, on ? 6 : 10, dt);
    this.spreadLegs = damp(this.spreadLegs, on ? 1 : 0, on ? 5 : 10, dt);
    const { spreadArms: arms, spreadLegs: legs } = this;
    if (arms < 0.004 && legs < 0.004) return;
    const b = this.bones;
    // The wind is never even: the wings give and take.
    const sway = Math.sin(this.clock * 2.3) * 0.05 + Math.sin(this.clock * 3.9) * 0.03;
    // A light bearing sweeps them back, a heavy one holds them wide.
    const soft = clamp(1 - this.manner.feel.weight, -0.1, 0.4) * 1.4;
    for (const limb of GLIDE_POSE) {
      const from = b.get(limb.bone);
      const to = b.get(limb.tip);
      if (from && to) this.aimBone(from, to, limb.x, limb.y + sway * limb.sway, limb.z - (limb.arm ? soft : 0), limb.arm ? arms : legs);
    }
    const chest = b.get(BONE.upperChest);
    const neck = b.get(BONE.neck);
    const head = b.get(BONE.head);
    if (chest) this.rotateHero(chest, 'x', -0.18 * legs);
    if (neck) this.rotateHero(neck, 'x', -0.3 * legs);
    if (head) this.rotateHero(head, 'x', -0.38 * legs);
  }

  /** Turn `bone` so that `tip` lies along (x, y, z) in hero space, by share `w`. */
  private aimBone(bone: THREE.Object3D, tip: THREE.Object3D, x: number, y: number, z: number, w: number): void {
    if (w < 0.004) return;
    bone.getWorldPosition(_v);
    tip.getWorldPosition(_aim).sub(_v);
    this.root.getWorldQuaternion(_q).invert();
    _aim.applyQuaternion(_q).normalize();
    _v.set(x, y, z).normalize();
    const angle = _aim.angleTo(_v);
    _aim.cross(_v);
    if (angle > 1e-3 && _aim.lengthSq() > 1e-8) this.turnHero(bone, _aim.normalize(), angle * w);
  }

  /** Tilt a joint about the hero's X (pitch) and Z (roll). */
  private lean(bone: THREE.Object3D, pitch: number, roll: number): void {
    const angle = Math.hypot(pitch, roll);
    if (angle < 1e-5) return;
    this.turnHero(bone, _v.set(pitch / angle, 0, roll / angle), angle);
  }

  private rotateHero(bone: THREE.Object3D, axis: 'x' | 'y' | 'z', angle: number): void {
    if (Math.abs(angle) < 1e-5) return;
    this.turnHero(bone, _v.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0), angle);
  }

  /** Rotate `bone` by `angle` about a unit axis given in hero space. */
  private turnHero(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
    if (!bone.parent) return;
    this.root.getWorldQuaternion(_q);
    bone.parent.getWorldQuaternion(_q2);
    axis.applyQuaternion(_q).applyQuaternion(_q2.invert());
    _q.setFromAxisAngle(axis.normalize(), angle);
    bone.quaternion.premultiply(_q);
  }

  /* ------------------------------------------------------------------ */
  /* Clips and slots                                                      */
  /* ------------------------------------------------------------------ */

  /**
   * #99: `Body@Arms` is the clip `Body` with the arms resting as `Arms` starts. For
   * swings, whose arms go along their own path: the reach starts from a quiet
   * arm, so nothing of the clip's own arm shows as a twist or at letting go.
   */
  private withArms(name: string): boolean {
    const [body, arms] = name.split('@').map((part) => this.clips.get(part));
    if (!body || !arms) return false;
    const isArm = (track: THREE.KeyframeTrack): boolean => /_[lr]$/.test(track.name.split('.')[0]) && !LOWER_BONES.has(track.name.split('.')[0]);
    const resting = arms.tracks.filter(isArm).map((track) => {
      const still = track.clone();
      still.times = track.times.slice(0, 1);
      still.values = track.values.slice(0, track.getValueSize());
      return still;
    });
    this.clips.set(name, new THREE.AnimationClip(name, body.duration, [...body.tracks.filter((track) => !isArm(track)), ...resting]));
    return true;
  }

  /** A clip on one channel: the same clip can sit in the base and in an action. */
  private slot(name: string, channel: string): Slot | null {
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
    const hips = clip.tracks.find((track) => track.name === `${BONE.hips}.quaternion`);
    const slot: Slot = {
      name: key,
      duration: clip.duration,
      lower: make(lowerTracks, '#lower'),
      upper: make(upperTracks, '#upper'),
      hips: hips ? (hips as unknown as { createInterpolant: (result: Float32Array) => THREE.Interpolant }).createInterpolant(new Float32Array(4)) : null,
      loops: false,
      lowerW: 0,
      upperW: 0,
      time: 0,
      rate: 0,
    };
    this.slots.set(key, slot);
    this.slotList.push(slot);
    return slot;
  }

  /** Contribute a clip at an absolute time, held at its ends. */
  private at(name: string, time: number, lower: number, upper: number, channel: string, rate: number): void {
    if (lower <= 0.0005 && upper <= 0.0005) return;
    const slot = this.slot(name, channel);
    if (!slot) return;
    slot.loops = false;
    slot.time = clamp(time, 0, slot.duration - 0.001);
    slot.rate = rate;
    slot.lowerW += Math.max(0, lower);
    slot.upperW += Math.max(0, upper);
  }

  /** Contribute a looping clip at `time` (wrapped). */
  private loop(name: string, time: number, lower: number, upper: number, channel: string, rate: number): void {
    if (lower <= 0.0005 && upper <= 0.0005) return;
    const slot = this.slot(name, channel);
    if (!slot) return;
    slot.loops = true;
    slot.time = ((time % slot.duration) + slot.duration) % slot.duration;
    slot.rate = rate;
    slot.lowerW += Math.max(0, lower);
    slot.upperW += Math.max(0, upper);
  }

  /** Native speed, strides per direction and foot contacts of one gait. */
  private measure(id: GaitId): void {
    const clip = this.clips.get(CLIP[id]);
    if (!clip) return;
    const own = this.sampleFeet(clip, 0);
    const nativeSpeed = own.speed || GAIT_ANCHORS[id] * 0.8;
    this.nativeSpeeds[id] = nativeSpeed;
    const gait: Gait = { id, anchor: GAIT_ANCHORS[id], duration: clip.duration, nativeSpeed, clips: [], strides: [], durations: [] };
    if (id === 'jog') this.contact = [own.contactL, own.contactR];
    for (let d = 0; d < GAIT_DIRECTIONS.length; d++) {
      // Sprinting sideways or backward runs the jog's loops at a higher cadence.
      const family = DIRECTIONAL[id] ?? DIRECTIONAL.jog;
      const name = d === 0 ? CLIP[id] : `${family}_${GAIT_DIRECTIONS[d]}_Loop`;
      const directional = this.clips.get(name);
      if (d === 0 || !directional) {
        gait.clips.push(CLIP[id]);
        gait.strides.push(strideLength(gait));
        gait.durations.push(clip.duration);
        continue;
      }
      gait.clips.push(name);
      const speed = this.sampleFeet(directional, d).speed || nativeSpeed * 0.75;
      gait.strides.push(speed * directional.duration);
      gait.durations.push(directional.duration);
    }
    this.gaits.push(gait);
  }

  /** Sample a gait clip on this skeleton: stance-foot ground speed along direction `d`, and foot contacts. */
  private sampleFeet(clip: THREE.AnimationClip, d: number): { speed: number; contactL: number; contactR: number } {
    // The ball of the foot stays planted through push-off; the ankle lifts early.
    const footL = this.bones.get('ball_l') ?? this.bones.get('foot_l');
    const footR = this.bones.get('ball_r') ?? this.bones.get('foot_r');
    if (!footL || !footR) return { speed: 0, contactL: 0, contactR: 0.5 };
    const [dx, dz] = DIRECTION_VECTORS[d];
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
        feet[k].z[i] = _v.x * dx + _v.z * dz;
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
    return { speed: measureNativeSpeed(feet, dt), contactL: contactPhase(feet[0].y), contactR: contactPhase(feet[1].y) };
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
      this.grip[side].push({ bone, q: new THREE.Quaternion(v[key * 4], v[key * 4 + 1], v[key * 4 + 2], v[key * 4 + 3]).normalize(), flat: bone.quaternion.clone(), lead: /^(index|middle)/.test(boneName) });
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
