import type { MoveName } from '../visuals/boss/moves';
import { insideMark, WardenMind, type Beat, type Mark, type WardenHost } from './ai/warden';
import * as THREE from 'three';
import { WALK_BOUNDS } from '../world/bounds';
import { DetailLod, pruneShadowCasters } from '../core/DetailLod';
import type { World } from '../world/World';
import { EnemyModel, type EnemyKind, type EnemyMotion } from '../visuals/EnemyModels';
import {
  DUMMY_TYPES,
  DummyModel,
  mitigateDummyHit,
  type DummyState,
  type DummyType,
} from './Dummy';
import type { SpellVfx } from '../visuals/Vfx';
import type { ShrineId } from './types';
import { rand } from '../core/rng';
import { pickBody } from './pickBody';
import { hitProbe } from '../combat/HitProbe';
import { distToSegment } from '../combat/HitResolver';
import { LAYER, RAPIER, groups, type Physics, type Rapier } from '../physics/Physics';
import { hollowKit } from '../visuals/hollow/HollowKit';
import { SkinnedHollow } from '../visuals/hollow/SkinnedHollow';
import { ProceduralHollow } from '../visuals/hollow/ProceduralHollow';
import { DeathFx } from '../visuals/hollow/DeathFx';
import { bakeBody } from '../visuals/hollow/bakeBody';
import { CutScars } from '../visuals/hollow/CutScars';
import { EnemySigns, SEEN, SIGN, signScale, signShare } from '../visuals/hollow/EnemySigns';
import { HollowProjectiles } from './ai/Projectiles';
import { assignTokens, circlePoint, separation, type Body2, type TokenCandidate } from './ai/tokens';
import type { EnemyVisualState } from '../visuals/EnemyModels';
import { createElementState, type ElementState } from '../combat/elements/status';
import type { ElementSystem } from '../combat/elements/ElementSystem';
import type { EnemyAttackId } from '../combat/elements/table';
import type { Shot } from '../combat/elements/clash';
import { NORMAL, createEffects, stepElements } from '../combat/elements/status';
import { DUEL, type Fighter } from './fighter';

/** What EnemyManager needs from a model: Hollow and training dummies alike. */
export interface EnemyVisual {
  readonly root: THREE.Group;
  readonly height: number;
  update(dt: number, elapsed: number, motion: EnemyMotion): void;
  flash(): void;
  playDeath(dir?: THREE.Vector3): void;
  dispose(): void;
  /** v2 (#14): directional flinch. */
  react?(dir: THREE.Vector3): void;
  /** v2: world positions of the feet (foot-drift measurement). */
  footPositions?(out: THREE.Vector3[]): void;
  /** #124: it falls through its own death clip; no tumbling capsule carries it. */
  readonly falls?: boolean;
  /** #133: seconds from the killing blow until nothing is left (default 1.65). */
  readonly lasts?: number;
  /** Times longer a giant takes over it. */
  readonly slow?: number;
  /** A place on the body, for the ash that comes off it as it burns away. */
  ashPoint?(out: THREE.Vector3): void;
  /** v2: where the base loop is (0..1): instances of a kind must not move in lockstep. */
  readonly clipPhase?: number;
  /** #152: hold a clip at a moment of it (an entrance); null hands the body back to its state. */
  present?(clip: string | null, time?: number, fade?: number): void;
  /** #152: the Warden's own body: begin a move, how hard it burns, places on it, its footfalls. */
  act?(move: MoveName, from?: number): void;
  rage?: number;
  place?(bone: string, out: THREE.Vector3, x?: number, y?: number, z?: number): THREE.Vector3;
  onStep?: ((x: number, z: number, haste: number) => void) | null;
}

/** Metres from the hero beyond which nobody walks. */
const FAR_OFF = 90;
/** Metres from the hero within which walls are felt every frame. */
const FEELS_ALWAYS = 14;
/** #256: frames for which the room somebody has round them is taken as known (a wall may be raised meanwhile). */
const ROOM_KNOWN = 30;
/**
 * #256: one some way off that got nowhere so many times running tries again only every `REST` frames, but then with
 * one long stride (m) the way it wanted meanwhile: a step too small never slides off a corner (`enemy:check`, feet).
 */
const GIVES_UP = 5;
const REST = 12;
const STRIDE = 0.16;

/** #14 AI phases: per-kind state machines over approach/circle/kite → windup → attack → recover. */
export type AiPhase = 'idle' | 'approach' | 'circle' | 'kite' | 'windup' | 'attack' | 'recover';

/** A spawnable kind: the six Hollow kinds plus the elite husk (Hollow Vanguard). */
export type SpawnKind = EnemyKind | 'vanguard';

interface AiTune {
  /** Takes a melee token to engage; the rest circle. */
  melee: boolean;
  windup: number;
  active: number;
  recover: number;
  /** Strike reach (melee) or engage range (ranged). */
  reach: number;
  /** Circling / kiting distance. */
  ring: number;
  /** Anime "!" glint over its head during the windup. */
  glint: boolean;
}

const TUNE: Record<EnemyKind, AiTune> = {
  wisp: { melee: false, windup: 0.45, active: 0.12, recover: 0.45, reach: 7.6, ring: 5.4, glint: false },
  golem: { melee: true, windup: 0.85, active: 0.22, recover: 0.75, reach: 2.5, ring: 6, glint: true },
  warden: { melee: false, windup: 0.85, active: 0.25, recover: 0.8, reach: 4.4, ring: 3.7, glint: true },
  husk: { melee: true, windup: 0.55, active: 0.16, recover: 0.55, reach: 1.9, ring: 4.8, glint: false },
  archer: { melee: false, windup: 0.9, active: 0.15, recover: 0.55, reach: 16, ring: 11, glint: false },
  flyer: { melee: false, windup: 0.65, active: 0.6, recover: 0.9, reach: 10, ring: 6.5, glint: false },
};
/** Rewritten from the move it is in (#152). */
const WARDEN_TUNE: AiTune = { ...TUNE.warden, reach: 11 };
const VANGUARD_TUNE: AiTune = { melee: true, windup: 0.95, active: 0.2, recover: 0.8, reach: 2.5, ring: 5.2, glint: true };
/** At most this many melee Hollows engage at once. */
export const MELEE_TOKENS = 2;
const FLYER_HOVER = 3.2;
/** #77: a shooter without a clear shot looks for one this long, then shoots at what is in the way (s). */
const BLIND_PATIENCE = 3;

export type ActorKind = EnemyKind | 'dummy' | 'fighter';

export interface Enemy {
  id: number;
  kind: ActorKind;
  model: EnemyVisual;
  /** Present on Training Grounds dummies (#7). */
  dummy?: DummyState;
  /** #82: a hero in a duel: this entry only stands for them. */
  fighter?: Fighter;
  groupId: string;
  pos: THREE.Vector3;
  home: THREE.Vector3;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  radius: number;
  attackRange: number;
  attackCooldown: number;
  attackTimer: number;
  detection: number;
  aggro: boolean;
  forcedAggro: boolean;
  alive: boolean;
  dying: boolean;
  deathTimer: number;
  /** Ragdoll-lite (#5): one tumbling capsule that carries the shattering body along the hit. */
  corpse?: { body: Rapier.RigidBody; physics: Physics; lift: number; yaw: THREE.Quaternion } | null;
  /** #60: cut in two by a Cleave: the model is hidden, its halves are slice pieces. */
  severed?: boolean;
  xp: number;
  level: number;
  slowTimer: number;
  slowFactor: number;
  wanderAngle: number;
  wanderTimer: number;
  facing: number;
  state: 'idle' | 'chase' | 'attack' | 'dead';
  isBoss: boolean;
  lod: DetailLod;
  sign?: EnemySign;
  flashTimer: number;
  summons: number;
  specialTimer: number;
  /** #26: the Warden's final-phase eclipse beam (windup, then a slow-turning pour). */
  eclipse: EclipseBeam | null;
  /** #152: the Warden's head. */
  mind: WardenMind | null;
  /** It stands where it is put (its entrance). */
  posed: boolean;
  eclipseTurns: number;
  lastHit?: HitInfo;
  freezeTimer: number;
  knockVX: number;
  knockVZ: number;
  knockTimer: number;
  staggerTimer: number;
  airHeight: number;
  airVelocity: number;
  poise: number;
  maxPoise: number;
  /** #14 AI phase and seconds in it. */
  phase: AiPhase;
  phaseTime: number;
  /** Elite husk (Hollow Vanguard): heavier, glints before its blow. */
  elite: boolean;
  /** Holds one of the melee tokens. */
  token: boolean;
  /** Circling direction (±1). */
  circleSign: number;
  /** In the air from a launcher: lands into a knockdown. */
  launched: boolean;
  /** #15: seconds left of a poise-break stagger (takes 1.3× damage). */
  broken: number;
  /** Seconds left of a stun: it cannot move or act; `unstunnable`: until it can be stunned again. */
  stunned: number;
  unstunnable: number;
  knockdown: number;
  /** Aim point of the current windup (archer bolt, flyer swoop). */
  aim: THREE.Vector3;
  /** Ground speed actually covered last frame (gait matching). */
  groundSpeed: number;
  backward: boolean;
  /** Wall-splat cooldown. */
  splatTimer: number;
  struck: boolean;
  /** #77: burning, soaked, chilled, frozen, charged. */
  elements: ElementState;
  /** #77: movement multiplier of its statuses. */
  statusSlow: number;
  /** #77: held by ice: no thought, no pose, it only falls. */
  frozen: boolean;
  /** #77: on an icy surface: its steps carry on past where it wants to stop. */
  onIce: boolean;
  slideX: number;
  slideZ: number;
  /** #77: seconds without a clear shot at the hero (a wall or steam in the way). */
  blind: number;
  /** Harness: walk to this point at this speed, nothing else (foot-drift runs). */
  drive?: { x: number; z: number; speed: number } | null;
}

export type HitWeight = 'light' | 'medium' | 'heavy' | 'cataclysm';

/** Optional damage context used by feedback, knockback and the event bus. */
export interface HitInfo {
  dir: THREE.Vector3;
  point: THREE.Vector3;
  weight: HitWeight;
  source: string;
}

/** #250: what stands over and under one enemy (`EnemySigns`). The ground is measured where the ring last lay. */
interface EnemySign {
  x: number;
  y: number;
  z: number;
  slopeX: number;
  slopeZ: number;
  /** 0…1: eased from the quiet look to a fight's. */
  fight: number;
}

interface Hazard {
  root: THREE.Group;
  mat: THREE.ShaderMaterial;
  pos: THREE.Vector3;
  radius: number;
  timer: number;
  duration: number;
  damage: number;
  heavy: boolean;
  exploded: boolean;
  owner?: Enemy;
  /** #152: a shape other than a plain disc, and what it leaves. */
  mark?: Mark;
}

/** A ground telegraph as the element rules see it (#77). */
export interface HazardInfo {
  readonly pos: THREE.Vector3;
  readonly radius: number;
  readonly timer: number;
  readonly duration: number;
  damage: number;
}

interface PendingBolt {
  owner: number;
  timer: number;
  damage: number;
  target: THREE.Vector3;
  radius: number;
  /** #77: the bolt in flight: walls and skills can stop it. */
  shot: Shot | null;
  from: THREE.Vector3;
  flight: number;
}

export interface EnemyEvents {
  onPlayerHit: (amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy) => void;
  /** #15: a blow landed within a dodge's reach of the hero but missed (perfect-dodge check). */
  onNearMiss?: (source: THREE.Vector3, radius: number, attacker?: Enemy) => void;
  /** #17: an enemy starts a windup (the audible tell). */
  onWindup?: (enemy: Enemy) => void;
  onEnemyDamaged: (enemy: Enemy, amount: number, crit: boolean) => void;
  onEnemyDeath: (enemy: Enemy) => void;
  onGroupCleared: (groupId: string) => void;
  /** Short world-space status callouts (guard break, interrupted). */
  onStatus?: (enemy: Enemy, text: string) => void;
  /** #14: a soul mote reached the hero (its XP is granted now). */
  onSoulArrive?: (enemy: Enemy) => void;
  /** #14: knocked into a wall (bonus damage dealt; small impact frame). */
  onWallSplat?: (enemy: Enemy) => void;
  /** #152: the Warden strikes, roars, leaps; its feet; a mark of its that has gone off. */
  onBossBeat?: (enemy: Enemy, beat: Beat, x: number, z: number, yaw: number) => void;
  onBossStep?: (enemy: Enemy, x: number, z: number, haste: number) => void;
  onBossMark?: (mark: Mark) => void;
}

/** `halt`: what a boss, or whoever was stunned `rest` seconds ago, feels of it; `full`: what its icon counts as a whole one; `heavy`: the share a golem or an elite takes. */
const STUN = { full: 1.2, halt: 0.35, heavy: 0.6, rest: 3 };
/** Seconds a poise break staggers for (#15); the target takes BROKEN_DAMAGE meanwhile. */
export const BREAK_STAGGER = 2;
export const BROKEN_DAMAGE = 1.3;

interface SpawnDefinition {
  kind: SpawnKind;
  x: number;
  z: number;
}

const AMBIENT_SPAWNS: SpawnDefinition[] = [
  { kind: 'wisp', x: -37, z: 26 },
  { kind: 'wisp', x: -32, z: 20 },
  { kind: 'golem', x: -47, z: 8 },
  { kind: 'wisp', x: 26, z: 7 },
  { kind: 'wisp', x: 31, z: 11 },
  { kind: 'golem', x: 46, z: -19 },
  { kind: 'wisp', x: -9, z: -22 },
  { kind: 'golem', x: 5, z: -34 },
  { kind: 'wisp', x: -28, z: -31 },
  // #14: a husk pack by the western golem, an archer on the north rise, an Ashwing.
  { kind: 'husk', x: -43, z: 12 },
  { kind: 'husk', x: -50, z: 12 },
  { kind: 'husk', x: -44, z: 4 },
  { kind: 'archer', x: 9, z: -38 },
  { kind: 'flyer', x: -24, z: -27 },
];

/** #14: mixed sieges: a husk mob, archers behind it, a golem or a vanguard to anchor it. */
const SHRINE_WAVES: Record<ShrineId, SpawnKind[]> = {
  verdant: ['husk', 'husk', 'husk', 'husk', 'archer', 'wisp'],
  tide: ['husk', 'husk', 'husk', 'archer', 'archer', 'golem'],
  sun: ['husk', 'husk', 'husk', 'vanguard', 'archer', 'archer', 'golem', 'flyer'],
};

let stripeTexture: THREE.CanvasTexture | null = null;

/** Diagonal black/white stripes: readable without relying on hue (#9). */
function telegraphStripes(): THREE.CanvasTexture {
  if (stripeTexture) return stripeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#101010';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 11;
    for (let i = -64; i < 128; i += 22) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.stroke();
    }
  }
  stripeTexture = new THREE.CanvasTexture(canvas);
  stripeTexture.wrapS = THREE.RepeatWrapping;
  stripeTexture.wrapT = THREE.RepeatWrapping;
  stripeTexture.repeat.set(4, 4);
  stripeTexture.colorSpace = THREE.SRGBColorSpace;
  return stripeTexture;
}

/**
 * #14 telegraph: one crisp ring whose fill sweeps out from the centre and
 * brightens toward detonation, with a hot leading edge. High contrast (#9)
 * swaps the hue for moving black/white stripes with a dark keyline.
 */
const HAZARD_VERT = /* glsl */ `
varying vec2 vDisc;
void main() {
  vDisc = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const HAZARD_FRAG = /* glsl */ `
uniform float uProgress;
uniform float uTime;
uniform float uContrast;
uniform vec3 uColor;
/** 0 a disc, 1 a ring, 2 a fan, 3 a lane (#152). */
uniform float uShape;
uniform float uInner;
uniform float uHalf;
/** Half width and length (m) of a lane; the radius twice for the rest. */
uniform vec2 uSize;
varying vec2 vDisc;
float hzHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hzNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hzHash(i), hzHash(i + vec2(1.0, 0.0)), f.x), mix(hzHash(i + vec2(0.0, 1.0)), hzHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vDisc);
  // How far the blow has come (0-1), and metres to the nearest edge of the shape.
  float way = r;
  float edge = (1.0 - r) * uSize.x;
  vec2 m = vDisc * uSize.x;
  if (uShape > 2.5) {
    way = 0.5 - vDisc.y * 0.5;
    m = vec2(vDisc.x * uSize.x, way * uSize.y);
    edge = min((1.0 - abs(vDisc.x)) * uSize.x, min(way, 1.0 - way) * uSize.y);
  } else if (uShape > 1.5) {
    float a = abs(atan(vDisc.x, -vDisc.y));
    edge = min(edge, (uHalf - a) * r * uSize.x);
  } else if (uShape > 0.5) {
    edge = min(edge, (r - uInner) * uSize.x);
    way = (r - uInner) / (1.0 - uInner);
  }
  if (edge < 0.0) discard;
  float aa = max(fwidth(way) * 1.5, 0.002);
  float width = uShape < 0.5 ? 0.08 * uSize.x : 0.2;
  float rim = 1.0 - smoothstep(width * 0.8, width, edge);
  float inside = 1.0 - smoothstep(uProgress - aa, uProgress, way);
  float front = exp(-pow((way - uProgress) / 0.04, 2.0));
  float heat = 0.35 + 0.65 * uProgress * uProgress;
  vec3 col = uColor * (0.7 + heat);
  // Heat crawls under the floor, brightest along the edge it cannot cross.
  float crawl = uShape < 0.5 ? 1.0 : 0.55 + 0.9 * hzNoise(m * 0.9 + vec2(0.0, -uTime * 1.6));
  float a = rim * (0.55 + 0.4 * uProgress) + inside * (0.1 + 0.32 * uProgress) * crawl + front * 0.85 * heat;
  if (uShape > 0.5) a += exp(-edge * 1.6) * (0.12 + 0.2 * uProgress) * crawl;
  if (uContrast > 0.5) {
    float stripe = step(0.5, fract((vDisc.x + vDisc.y) * 3.0 - uTime * 0.6));
    col = mix(vec3(0.04), vec3(1.0), max(stripe * inside, max(rim, front)));
    a = max(rim, inside * 0.6 + front);
    if (edge < width * 0.3) { col = vec3(0.02); a = 0.9; }
  }
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;

const _v1 = new THREE.Vector3();
const _pick = new THREE.Vector3();
const _sep = { x: 0, z: 0 };
const _motion: EnemyMotion = { moving: false, speed: 0 };
const _v2 = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _corpseQ = new THREE.Quaternion();
/** #60: body cuts per frame stop once this much time went to them (at least one runs). */
const CUT_BUDGET_MS = 3;
const _resolved = new THREE.Vector3();
const _facing = new THREE.Vector3();
const _up = new THREE.Vector3();

/** #26: the Hollow Warden's eclipse beam (final phase). The game layer draws it, hurts the hero and runs the clash. */
export interface EclipseBeam {
  t: number;
  windup: number;
  duration: number;
  /** Beam yaw (atan2(x, z)). */
  yaw: number;
}

export const ECLIPSE = { windup: 1.2, duration: 3.2, turnRate: 0.45, range: 30, halfWidth: 1.4 } as const;

const newSign = (): EnemySign => ({ x: Infinity, y: 0, z: 0, slopeX: 0, slopeZ: 0, fight: 0 });

/** What a creature of the Hollow is called, over its head and on the target plate. */
export function enemyName(enemy: Enemy): string {
  if (enemy.kind === 'wisp') return 'Hollow Wisp';
  if (enemy.kind === 'golem') return 'Mossbound Golem';
  if (enemy.kind === 'husk') return enemy.elite ? 'Hollow Vanguard' : 'Hollow Husk';
  if (enemy.kind === 'archer') return 'Hollow Archer';
  if (enemy.kind === 'flyer') return 'Hollow Ashwing';
  return 'The Hollow Warden';
}

function attackIdOf(enemy: Enemy): EnemyAttackId {
  if (enemy.dummy) return 'dummy';
  if (enemy.kind === 'husk') return enemy.elite ? 'vanguard' : 'husk';
  return enemy.kind === 'dummy' || enemy.kind === 'fighter' ? 'dummy' : enemy.kind;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

function distanceXZ(a: THREE.Vector3, b: THREE.Vector3): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

const _fx = createEffects();

/** #82: stands where a fighter's own body is drawn: only the cursor finds it. */
class FighterMark implements EnemyVisual {
  readonly root = new THREE.Group();
  readonly height = 1.75;
  private readonly body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1, 4, 10), new THREE.MeshBasicMaterial());

  constructor() {
    this.body.position.y = 0.92;
    // Never drawn; a ray meets it all the same.
    this.body.visible = false;
    this.root.add(this.body);
  }

  update(): void {}
  flash(): void {}
  playDeath(): void {}

  dispose(): void {
    this.body.geometry.dispose();
    this.body.material.dispose();
  }
}

export class EnemyManager {
  readonly group = new THREE.Group();
  private enemies: Enemy[] = [];
  private hazards: Hazard[] = [];
  private pendingBolts: PendingBolt[] = [];
  /** #60: Cleave body cuts waiting for their frame (see `queueCut`). */
  private readonly pendingCuts: Array<{ enemy: Enemy; nx: number; ny: number; nz: number; d: number; dx: number; dz: number; frame: number }> = [];
  /** Enemy updates so far: a cut waits for the frame after its blow (#60). */
  private frame = 0;
  /** #60: bodies cut so far (harness). */
  cutsDone = 0;
  /** #250 */
  readonly signs = new EnemySigns();
  private selected: Enemy | null = null;
  private boss: Enemy | null = null;
  private nextId = 1;
  private ambientRespawn = 0;
  private clearedGroups = new Set<string>();
  private time = 0;
  /** Ambient Hollow respawn; off in the Training Grounds. */
  ambientEnabled = true;
  /** Training toggle: dummies hold still and stop attacking. */
  dummiesFrozen = false;
  /** Settings → High-contrast telegraphs (#9). */
  highContrastTelegraphs = false;
  /** Harness: Hollows ignore the hero (poses, contact sheets). */
  held = false;
  /** #14: ash, soul motes, arrows, aim streaks, glints. */
  readonly deathFx: DeathFx<Enemy>;
  /** The body whose ash is being let go this step. */
  private burning: Enemy['model'] | null = null;
  private readonly ashFrom = (out: THREE.Vector3): void => this.burning?.ashPoint?.(out);
  /** #60: glowing Cleave scars on Hollow that survived the stroke. */
  readonly scars: CutScars;
  readonly projectiles = new HollowProjectiles();
  /** #77: statuses, surfaces, cover and clashes (set by `ElementSystem`). */
  elements: ElementSystem | null = null;
  private tokenHolders = new Set<number>();
  private tokenTimer = 0;
  private readonly bodies: Array<Body2 & { enemy: Enemy | null }> = [];
  private bodyCount = 0;
  private readonly hazardGeo = new THREE.CircleGeometry(1, 72);
  private readonly laneGeo = new THREE.PlaneGeometry(2, 2);

  constructor(
    private scene: THREE.Scene,
    private world: World,
    private vfx: SpellVfx,
    private events: EnemyEvents,
  ) {
    scene.add(this.group);
    this.deathFx = new DeathFx<Enemy>((enemy) => this.events.onSoulArrive?.(enemy));
    this.scars = new CutScars(this.group);
    this.group.add(this.deathFx.group, this.projectiles.group, this.signs.group);
  }

  get activeBoss(): Enemy | null {
    return this.boss && this.boss.alive ? this.boss : null;
  }

  get all(): readonly Enemy[] {
    return this.enemies;
  }

  get livingCount(): number {
    return this.enemies.filter((enemy) => enemy.alive).length;
  }

  get selectedEnemy(): Enemy | null {
    return this.selected && this.selected.alive ? this.selected : null;
  }

  spawnAmbient(): void {
    for (const definition of AMBIENT_SPAWNS) {
      this.spawn(definition.kind, definition.x, definition.z, 'ambient', 1, false);
    }
  }

  spawnShrineWave(id: ShrineId, level: number): Enemy[] {
    const groupId = `shrine:${id}`;
    this.clearedGroups.delete(groupId);
    const shrine = this.world.locations.shrines[id];
    const kinds = SHRINE_WAVES[id];
    const spawned: Enemy[] = [];
    kinds.forEach((kind, index) => {
      const angle = (index / kinds.length) * Math.PI * 2 + rand() * 0.35;
      const ring = 4.6 + (index % 2) * 2.2;
      const x = shrine.x + Math.cos(angle) * ring;
      const z = shrine.z + Math.sin(angle) * ring;
      // Spawn clear of the stone's centre so the interaction stays readable.
      const safeX = Math.abs(x - shrine.x) < 2 ? x + 3 : x;
      const enemy = this.spawn(kind, safeX, z, groupId, level, true);
      spawned.push(enemy);
    });
    return spawned;
  }

  spawnBoss(level: number, at: { x: number; z: number } = { x: this.world.locations.crown.x, z: this.world.locations.crown.z + 1 }): Enemy {
    if (this.boss && this.activeBoss) return this.boss;
    const boss = this.spawn('warden', at.x, at.z, 'boss', level, true, true);
    this.boss = boss;
    if (boss.model.act) {
      boss.mind = new WardenMind();
      boss.model.onStep = (x, z, haste) => this.events.onBossStep?.(boss, x, z, haste);
    }
    return boss;
  }

  /** Emberwick's raid (#24): Hollows that come for the village, already hunting. */
  spawnRaid(points: ReadonlyArray<{ kind: SpawnKind; x: number; z: number }>, level: number): Enemy[] {
    return points.map((p) => this.spawn(p.kind, p.x, p.z, 'raid:emberwick', level, true));
  }

  /** Harness-only spawn: independent group, not aggroed until the player nears. */
  spawnDebug(kind: SpawnKind, x: number, z: number, level = 1): Enemy {
    return this.spawn(kind, x, z, 'debug', level, false);
  }

  /** Training dummy (#7). Swarm spawns twelve swarmlings around the point. */
  spawnDummy(type: DummyType, x: number, z: number): Enemy[] {
    if (type !== 'swarm') return [this.createDummy(type, x, z, `training:${type}`)];
    const out: Enemy[] = [];
    for (let i = 0; i < 12; i++) {
      const ring = i < 5 ? 2.2 : 4.4;
      const index = i < 5 ? i : i - 5;
      const count = i < 5 ? 5 : 7;
      const angle = (index / count) * Math.PI * 2 + (i < 5 ? 0.3 : 0);
      out.push(
        this.createDummy('swarm', x + Math.sin(angle) * ring, z + Math.cos(angle) * ring, 'training:swarm'),
      );
    }
    return out;
  }

  private createDummy(type: DummyType, x: number, z: number, groupId: string, mark: FighterMark | null = null): Enemy {
    const config = DUMMY_TYPES[type];
    // A fighter's entry borrows only the shape of the record.
    const model = (mark ?? new DummyModel(type)) as DummyModel;
    const lod = new DetailLod(model.root, 0.075);
    const y = this.world.heightAt(x, z);
    model.root.position.set(x, y, z);
    model.root.traverse((child) => {
      child.userData.enemyId = this.nextId;
    });
    this.group.add(model.root);
    const enemy: Enemy = {
      id: this.nextId++,
      kind: 'dummy',
      model,
      dummy: {
        type,
        config,
        model,
        anchor: new THREE.Vector3(x, y, z),
        phase: 0,
        sinceDamage: 0,
        attackTimer: 1.5,
        windup: 0,
        guardBroken: 0,
        poiseIdle: 0,
      },
      groupId,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      hp: config.maxHp,
      maxHp: config.maxHp,
      damage: 9,
      speed: type === 'runner' ? 4 : 0,
      radius: config.radius,
      attackRange: 10,
      attackCooldown: 3,
      attackTimer: 0,
      detection: 0,
      aggro: false,
      forcedAggro: false,
      alive: true,
      dying: false,
      deathTimer: 0,
      xp: 0,
      level: 1,
      slowTimer: 0,
      slowFactor: 1,
      wanderAngle: 0,
      wanderTimer: 0,
      facing: Math.PI,
      state: 'idle',
      isBoss: false,
      lod,
      flashTimer: 0,
      summons: 0,
      specialTimer: 0,
      eclipse: null,
      mind: null,
      posed: false,
      eclipseTurns: 0,
      freezeTimer: 0,
      knockVX: 0,
      knockVZ: 0,
      knockTimer: 0,
      staggerTimer: 0,
      airHeight: config.hover,
      airVelocity: 0,
      poise: config.maxPoise,
      maxPoise: config.maxPoise,
      phase: 'idle',
      phaseTime: 0,
      elite: false,
      token: false,
      circleSign: 1,
      launched: false,
      broken: 0,
      stunned: 0,
      unstunnable: 0,
      knockdown: 0,
      aim: new THREE.Vector3(),
      groundSpeed: 0,
      backward: false,
      splatTimer: 0,
      struck: false,
      elements: createElementState(),
      statusSlow: 1,
      frozen: false,
      onIce: false,
      slideX: 0,
      slideZ: 0,
      blind: 0,
    };
    enemy.sign = newSign();
    this.enemies.push(enemy);
    if (!mark) this.vfx.impact(_v1.set(x, y + config.hover + 0.4, z), 0xffdf9a, 0.5 * config.scale);
    return enemy;
  }

  /** #82: the other fighter of a duel, as this one's skills see them. */
  spawnFighter(fighter: Fighter, state: ElementState, bar = true): Enemy {
    const [enemy] = [this.createDummy('sentinel', fighter.pos.x, fighter.pos.z, 'duel', new FighterMark())];
    delete enemy.dummy;
    Object.assign(enemy, { kind: 'fighter', fighter, elements: state, radius: 0.45, hp: fighter.hp, maxHp: fighter.maxHp, aggro: true, forcedAggro: true, airHeight: 0, poise: 1, maxPoise: 1 });
    enemy.pos.copy(fighter.pos);
    enemy.home.copy(fighter.pos);
    if (!bar) enemy.sign = undefined;
    return enemy;
  }

  /** The duel is over: the entry goes, and whoever aimed at it lets go. */
  removeFighter(enemy: Enemy): void {
    enemy.alive = false;
    this.scars.detach(enemy.model.root);
    enemy.model.dispose();
    this.group.remove(enemy.model.root);
    this.enemies = this.enemies.filter((e) => e !== enemy);
    if (this.selected === enemy) this.selected = null;
  }

  private holdFighter(enemy: Enemy, fighter: Fighter, seconds: number): number {
    const held = fighter.held(seconds);
    if (held > 0) enemy.stunned = Math.max(enemy.stunned, held);
    return held;
  }

  /** What the other one's skills did to the entry is passed on to the fighter; then it stands where they stand. `home` is where that was last. */
  stepFighter(enemy: Enemy, fighter: Fighter, dt: number): void {
    if (enemy.knockTimer > 0) {
      enemy.pos.x += enemy.knockVX * dt;
      enemy.pos.z += enemy.knockVZ * dt;
      const damping = Math.exp(-3.2 * dt);
      enemy.knockVX *= damping;
      enemy.knockVZ *= damping;
      enemy.knockTimer = Math.max(0, enemy.knockTimer - dt);
    }
    const dx = enemy.pos.x - enemy.home.x;
    const dz = enemy.pos.z - enemy.home.z;
    if (dx * dx + dz * dz > 1e-8) fighter.moved(dx, dz);
    if (enemy.airVelocity > enemy.slideX + 0.01 && enemy.airVelocity > 0) fighter.lifted(enemy.airVelocity);
    enemy.stunned = Math.max(0, enemy.stunned - dt);
    enemy.broken = Math.max(0, enemy.broken - dt);
    enemy.staggerTimer = 0;
    enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
    if (enemy.slowTimer === 0) enemy.slowFactor = 1;
    fighter.slowed(Math.min(enemy.slowFactor, enemy.statusSlow), enemy.onIce);
    enemy.pos.copy(fighter.pos);
    enemy.home.copy(fighter.pos);
    enemy.facing = fighter.facing;
    enemy.hp = fighter.hp;
    enemy.maxHp = fighter.maxHp;
    enemy.airHeight = fighter.air;
    // `slideX` remembers the speed it was left at: more than that is a lift.
    enemy.airVelocity = enemy.slideX = fighter.airSpeed;
    enemy.model.root.position.copy(enemy.pos);
    enemy.model.root.rotation.y = enemy.facing;
  }

  /** Remove every training dummy (Clear dummies). */
  clearDummies(): void {
    for (const enemy of this.enemies) {
      if (!enemy.dummy) continue;
      // Whoever still aims at it (target, lock-on) lets go.
      enemy.alive = false;
      this.scars.detach(enemy.model.root);
      enemy.model.dispose();
      this.group.remove(enemy.model.root);
      this.cancelHazardsOf(enemy);
    }
    this.enemies = this.enemies.filter((enemy) => !enemy.dummy);
    if (this.selected?.dummy) this.selected = null;
  }

  /**
   * Armour and guard: how much of a hit lands. Called before damage so the
   * bus, damage numbers and the DPS meter all see the mitigated amount.
   */
  mitigate(enemy: Enemy, amount: number, weight: HitWeight, crit: boolean): number {
    const dummy = enemy.dummy;
    // #15: a poise-broken target takes 1.3× until it recovers.
    if (enemy.broken > 0) amount *= BROKEN_DAMAGE;
    if (!dummy || !enemy.alive) return amount;
    const result = mitigateDummyHit(
      { config: dummy.config, guardBroken: dummy.guardBroken, poise: enemy.poise },
      amount,
      weight,
      crit,
    );
    enemy.poise = result.poise;
    dummy.poiseIdle = 0;
    if (result.broke) {
      this.openGuard(enemy, dummy);
    } else if (dummy.config.maxPoise > 0 && enemy.poise <= 0 && dummy.config.armour === 0) {
      this.breakPoise(enemy, 'STAGGERED');
    }
    return result.amount;
  }

  private openGuard(enemy: Enemy, dummy: DummyState): void {
    dummy.guardBroken = 4;
    dummy.model.guardBroken = true;
    this.breakPoise(enemy, 'GUARD BREAK');
    enemy.poise = 0;
    this.vfx.impact(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.6, enemy.pos.z), 0xcfd8e6, 0.9);
  }

  /** #83: a guard-breaking blow: a raised guard opens at once, whatever poise was left. True when there was one. */
  guardBreak(enemy: Enemy): boolean {
    const dummy = enemy.dummy;
    if (!enemy.alive || !dummy || dummy.config.armour <= 0 || dummy.guardBroken > 0) return false;
    this.openGuard(enemy, dummy);
    return true;
  }

  /** How far a blow moves it: 1 a husk, 0 rooted. */
  resistOf(enemy: Enemy): number {
    if (enemy.fighter) return DUEL.push;
    return enemy.dummy ? enemy.dummy.config.resist : enemy.kind === 'warden' ? 0.22 : enemy.kind === 'golem' ? 0.55 : 1;
  }

  /** #83: borne along to (x, z), helpless. False when a wall holds it back. */
  carry(enemy: Enemy, x: number, z: number): boolean {
    enemy.knockVX = enemy.knockVZ = enemy.knockTimer = 0;
    enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.3);
    this.world.enemyMover(enemy.radius).move(enemy.pos, x - enemy.pos.x, z - enemy.pos.z, _resolved);
    const short = Math.hypot(x - _resolved.x, z - _resolved.z);
    enemy.pos.x = _resolved.x;
    enemy.pos.z = _resolved.z;
    return short < 0.12;
  }

  private cancelHazardsOf(owner: Enemy): boolean {
    let cancelled = false;
    for (const hazard of this.hazards) {
      if (hazard.owner !== owner || hazard.exploded) continue;
      hazard.exploded = true;
      cancelled = true;
    }
    return cancelled;
  }

  /** Behaviour for the seven dummy types; returns movement for the model. */
  private updateDummy(enemy: Enemy, dt: number, player: THREE.Vector3, playerAlive: boolean): EnemyMotion {
    const dummy = enemy.dummy!;
    const config = dummy.config;
    const motion: EnemyMotion = { moving: false, speed: 0 };
    dummy.sinceDamage += dt;
    if (config.immortal && dummy.sinceDamage > 4 && enemy.hp < enemy.maxHp) {
      enemy.hp = enemy.maxHp;
      this.vfx.impact(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.5, enemy.pos.z), 0xa8f0c8, 0.4);
    }
    if (dummy.guardBroken > 0) {
      dummy.guardBroken = Math.max(0, dummy.guardBroken - dt);
      if (dummy.guardBroken === 0) {
        enemy.poise = enemy.maxPoise;
        dummy.model.guardBroken = false;
      }
    } else {
      dummy.poiseIdle += dt;
      if (dummy.poiseIdle > 2.5) {
        enemy.poise = Math.min(enemy.maxPoise, enemy.poise + enemy.maxPoise * 0.5 * dt);
      }
    }

    // Flyers hold their hover on a spring; launches lift them higher.
    if (config.hover > 0) {
      const target = config.hover + Math.sin(this.time * 1.6 + enemy.id) * 0.6;
      enemy.airVelocity += ((target - enemy.airHeight) * 14 - enemy.airVelocity * 3.2) * dt;
      enemy.airHeight = Math.max(0.4, enemy.airHeight + enemy.airVelocity * dt);
    }

    const toPlayerX = player.x - enemy.pos.x;
    const toPlayerZ = player.z - enemy.pos.z;
    const toPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const staggered = enemy.staggerTimer > 0;

    if (dummy.type === 'striker' && dummy.windup > 0) {
      if (staggered) {
        dummy.windup = 0;
        dummy.model.windup = 0;
        if (this.cancelHazardsOf(enemy)) this.events.onStatus?.(enemy, 'INTERRUPTED');
      } else {
        dummy.windup = Math.max(0, dummy.windup - dt);
        dummy.model.windup = Math.min(1, 1 - dummy.windup / 1.1 + 0.25);
        if (dummy.windup === 0) {
          dummy.model.windup = 0;
          dummy.model.swing();
        }
      }
    }

    if (this.dummiesFrozen || staggered) return motion;

    if (dummy.type === 'runner' && enemy.knockTimer <= 0) {
      const radius = 6;
      dummy.phase += (4 / radius) * dt;
      const tx = dummy.anchor.x + Math.sin(dummy.phase) * radius;
      const tz = dummy.anchor.z + Math.cos(dummy.phase) * radius;
      // Tangent velocity plus a correction back onto the circle after knockback.
      let vx = Math.cos(dummy.phase) * 4 + (tx - enemy.pos.x) * 2.5;
      let vz = -Math.sin(dummy.phase) * 4 + (tz - enemy.pos.z) * 2.5;
      const speed = Math.hypot(vx, vz);
      const cap = 7;
      if (speed > cap) {
        vx = (vx / speed) * cap;
        vz = (vz / speed) * cap;
      }
      const slow = Math.min(enemy.slowFactor, enemy.statusSlow);
      enemy.pos.x += vx * slow * dt;
      enemy.pos.z += vz * slow * dt;
      enemy.facing = dampAngle(enemy.facing, Math.atan2(vx, vz), 10, dt);
      motion.moving = true;
      motion.speed = Math.min(speed, 4) * slow;
      return motion;
    }

    if (toPlayer > 0.01) {
      enemy.facing = dampAngle(enemy.facing, Math.atan2(toPlayerX, toPlayerZ), 5, dt);
    }

    if (dummy.type === 'striker' && dummy.windup <= 0) {
      dummy.attackTimer -= dt;
      if (dummy.attackTimer <= 0 && playerAlive && toPlayer < 10) {
        dummy.attackTimer = 3;
        dummy.windup = 1.1;
        this.spawnHazard(player, 2.6, 1.1, enemy.damage, false, 0xff9a68, enemy);
        enemy.state = 'attack';
      }
    }
    return motion;
  }

  /** A dead Hollow tumbles away from the killing blow as one capsule, then dissolves. */
  private spawnCorpse(enemy: Enemy, info?: HitInfo): void {
    if (enemy.dummy || enemy.isBoss) return;
    const physics = this.world.physics;
    const radius = Math.min(1, enemy.radius) * 0.75;
    const half = Math.max(0.05, enemy.model.height * 0.5 - radius);
    const lift = half + radius;
    const dir = info?.dir ?? _v2.set(Math.sin(enemy.facing + Math.PI), 0, Math.cos(enemy.facing + Math.PI));
    const heavy = info?.weight === 'heavy' || info?.weight === 'cataclysm' ? 1.6 : 1;
    const flat = Math.hypot(dir.x, dir.z) || 1;
    const body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(enemy.pos.x, enemy.pos.y + lift + 0.05, enemy.pos.z)
        .setLinvel((dir.x / flat) * 4.5 * heavy, 2.6 * heavy, (dir.z / flat) * 4.5 * heavy)
        // Topple about the axis across the hit.
        .setAngvel({ x: (dir.z / flat) * 5 * heavy, y: (rand() - 0.5) * 2, z: (-dir.x / flat) * 5 * heavy })
        .setLinearDamping(0.4)
        .setAngularDamping(0.8),
    );
    physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(half, radius)
        .setDensity(1.2)
        .setFriction(0.9)
        .setRestitution(0.1)
        .setCollisionGroups(groups(LAYER.ENEMY, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER | LAYER.DEBRIS)),
      body,
    );
    const yaw = new THREE.Quaternion().setFromAxisAngle(_v1.set(0, 1, 0), enemy.facing);
    enemy.corpse = { body, physics, lift, yaw };
  }

  private followCorpse(enemy: Enemy): void {
    const corpse = enemy.corpse;
    if (!corpse) return;
    const t = corpse.body.translation();
    const r = corpse.body.rotation();
    const root = enemy.model.root;
    // Root sits at the capsule's foot: centre minus the rotated half-height.
    _corpseQ.set(r.x, r.y, r.z, r.w);
    _v1.set(0, -corpse.lift, 0).applyQuaternion(_corpseQ);
    root.position.set(t.x + _v1.x, t.y + _v1.y, t.z + _v1.z);
    root.quaternion.copy(_corpseQ).multiply(corpse.yaw);
    enemy.pos.set(t.x, t.y - corpse.lift, t.z);
  }

  /**
   * #60: a Hollow slain by a Cleave comes apart along the stroke's plane
   * (n·p = d): its posed body is baked and cut, the halves part along the cut
   * with molten faces and go to ash after a moment. The death that already
   * ran (ash burst, soul mote with the XP) stands. `dx, dz`: the slash
   * direction. False if the body can't be cut (nothing solid, plane missed).
   */
  cutBody(enemy: Enemy, nx: number, ny: number, nz: number, d: number, dx: number, dz: number): boolean {
    if (!enemy.dying || enemy.severed || enemy.dummy) return false;
    // Gone already (dissolved, cleared, a reset) or nearly so.
    if (enemy.deathTimer > 1.2 || enemy.model.root.parent !== this.group) return false;
    const soup = bakeBody(enemy.model.root);
    if (!soup) return false;
    const heavy = enemy.isBoss || enemy.kind === 'golem';
    const pieces = this.world.slices.cutLoose(soup, nx, ny, nz, d, 'hollow', {
      vx: 0,
      vy: 0,
      vz: 0,
      dx,
      dz,
      life: enemy.isBoss ? 3.4 : heavy ? 2.8 : 2.4,
      spin: heavy ? 0.45 : 1,
    });
    if (pieces.length < 2) {
      for (const piece of pieces) this.world.slices.dropPiece(piece, false);
      return false;
    }
    enemy.severed = true;
    this.releaseCorpse(enemy);
    enemy.model.root.visible = false;
    return true;
  }

  /**
   * #60: queue a body cut. One body is cut per frame (bake + slice + two new
   * bodies is ~4 ms), so a stroke through a crowd never lands in one frame; the
   * rest keep falling for the frame or two they wait.
   */
  queueCut(enemy: Enemy, nx: number, ny: number, nz: number, d: number, dx: number, dz: number): boolean {
    if (!enemy.dying || enemy.severed || enemy.dummy) return false;
    if (this.pendingCuts.some((c) => c.enemy === enemy)) return false;
    this.pendingCuts.push({ enemy, nx, ny, nz, d, dx, dz, frame: this.frame });
    return true;
  }

  /** #60: a Cleave that didn't kill leaves a glowing scar along its line on the body. */
  scarBody(enemy: Enemy, nx: number, ny: number, nz: number, d: number, eye: THREE.Vector3): void {
    if (!enemy.alive || enemy.dummy) return;
    const h = enemy.model.height;
    const base = enemy.model.root.position.y;
    // The body's middle, moved onto the plane (the line the player drew).
    _v1.set(enemy.pos.x, base + h * 0.55, enemy.pos.z);
    const off = nx * _v1.x + ny * _v1.y + nz * _v1.z - d;
    _v1.set(_v1.x - nx * off, THREE.MathUtils.clamp(_v1.y - ny * off, base + h * 0.1, base + h * 0.95), _v1.z - nz * off);
    this.scars.add(enemy.model.root, _v1, Math.max(0.6, enemy.radius * 2.2), nx, ny, nz, eye);
  }

  /** Cuts still waiting for their frame (#60). */
  get cutsPending(): number {
    return this.pendingCuts.length;
  }

  private runCuts(): void {
    const t0 = performance.now();
    // Not in the blow's own frame: it already pays for the deaths, the slash and the ground.
    while (this.pendingCuts.length > 0 && this.pendingCuts[0].frame < this.frame) {
      const c = this.pendingCuts.shift()!;
      if (this.cutBody(c.enemy, c.nx, c.ny, c.nz, c.d, c.dx, c.dz)) this.cutsDone++;
      if (performance.now() - t0 > CUT_BUDGET_MS) break;
    }
  }

  private releaseCorpse(enemy: Enemy): void {
    const corpse = enemy.corpse;
    if (!corpse) return;
    enemy.corpse = null;
    if (corpse.physics.world.bodies.contains(corpse.body.handle)) corpse.physics.world.removeRigidBody(corpse.body);
  }

  /**
   * Physics pass for one enemy's frame of movement (#5): separation from
   * the others (a knocked-back body shoves the ones it hits), then the whole
   * move swept through Rapier's character controller against walls, huts,
   * trunks and pillars, so knockback cannot tunnel through scenery.
   */
  /** Where each one last stood clear of every wall, and the frame's number. */
  private readonly felt = new WeakMap<Enemy, THREE.Vector3>();
  private readonly free = new WeakMap<Enemy, { x: number; z: number; room: number; until: number; tries: number; wantX: number; wantZ: number }>();
  private frameCount = 0;
  /** Where the hero is. */
  private readonly near = new THREE.Vector3();

  private resolveMove(enemy: Enemy, from: THREE.Vector3): void {
    for (const other of this.enemies) {
      if (other === enemy || !other.alive) continue;
      const dx = enemy.pos.x - other.pos.x;
      const dz = enemy.pos.z - other.pos.z;
      const reach = (enemy.radius + other.radius) * 0.8;
      const d2 = dx * dx + dz * dz;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-4 ? dx / d : Math.sin(enemy.id * 2.4);
      const nz = d > 1e-4 ? dz / d : Math.cos(enemy.id * 2.4);
      const overlap = reach - d;
      // The lighter (smaller) body gives way more.
      const share = other.radius / (enemy.radius + other.radius);
      enemy.pos.x += nx * overlap * share;
      enemy.pos.z += nz * overlap * share;
      // A flying body knocks into the ones it meets.
      const push = enemy.knockVX * -nx + enemy.knockVZ * -nz;
      if (enemy.knockTimer > 0 && push > 2 && !other.dummy) {
        other.knockVX += -nx * push * 0.45;
        other.knockVZ += -nz * push * 0.45;
        other.knockTimer = Math.max(other.knockTimer, 0.25);
        enemy.knockVX *= 0.7;
        enemy.knockVZ *= 0.7;
      }
    }
    const dx = enemy.pos.x - from.x;
    const dz = enemy.pos.z - from.z;
    if (dx * dx + dz * dz < 1e-10) return;
    // Out of sight it holds its ground: feeling its way along detailed walls costs too much.
    if (enemy.knockTimer <= 0 && Math.hypot(from.x - this.near.x, from.z - this.near.z) > FAR_OFF) {
      enemy.pos.x = from.x;
      enemy.pos.z = from.z;
      return;
    }
    // #256: with room round it there is nothing to feel for until it has walked that far.
    const free = this.free.get(enemy);
    const rests = free !== undefined && free.tries >= GIVES_UP && enemy.knockTimer <= 0;
    if (rests) {
      free.wantX += dx;
      free.wantZ += dz;
      if (this.frameCount < free.until) {
        enemy.pos.x = from.x;
        enemy.pos.z = from.z;
        return;
      }
      const k = STRIDE / Math.max(0.03, Math.hypot(free.wantX, free.wantZ));
      enemy.pos.x = from.x + free.wantX * k;
      enemy.pos.z = from.z + free.wantZ * k;
    } else if (free && enemy.knockTimer <= 0 && this.frameCount < free.until) {
      if (Math.hypot(enemy.pos.x - free.x, enemy.pos.z - free.z) < free.room) {
        this.felt.get(enemy)?.set(enemy.pos.x, from.y, enemy.pos.z);
        return;
      }
    }
    // Some way off it feels for walls every third frame, over the ground it has covered since (#217).
    const felt = (this.felt.get(enemy) ?? new THREE.Vector3(Infinity, 0, 0)) as THREE.Vector3;
    this.felt.set(enemy, felt);
    const far = enemy.knockTimer <= 0 && Math.hypot(from.x - this.near.x, from.z - this.near.z) > FEELS_ALWAYS;
    const known = Math.hypot(felt.x - from.x, felt.z - from.z) < 1;
    if (far && known && !rests && (this.frameCount + enemy.id) % 3 !== 0) return;
    const start = far && known && !rests ? felt.setY(from.y) : from;
    const mover = this.world.enemyMover(enemy.radius);
    mover.move(start, enemy.pos.x - start.x, enemy.pos.z - start.z, _resolved);
    felt.copy(_resolved);
    const mine = free ?? { x: 0, z: 0, room: 0, until: 0, tries: 0, wantX: 0, wantZ: 0 };
    const wanted = Math.hypot(enemy.pos.x - start.x, enemy.pos.z - start.z);
    const got = Math.hypot(_resolved.x - start.x, _resolved.z - start.z);
    mine.tries = far && got < wanted * 0.08 ? mine.tries + 1 : 0;
    mine.wantX = mine.wantZ = 0;
    const room = mover.blocked ? 0 : mover.room(_resolved);
    mine.x = _resolved.x;
    mine.z = _resolved.z;
    mine.room = room;
    mine.until = mine.tries >= GIVES_UP ? this.frameCount + REST : room > 0 ? this.frameCount + ROOM_KNOWN : 0;
    this.free.set(enemy, mine);
    enemy.pos.x = _resolved.x;
    enemy.pos.z = _resolved.z;
    if (mover.blocked && enemy.knockTimer > 0) {
      // #14: slammed into a wall hard enough: a wall splat (bonus damage, impact frame).
      const impact = Math.hypot(enemy.knockVX, enemy.knockVZ);
      if (impact > 5 && !enemy.dummy && enemy.splatTimer <= 0 && enemy.alive) {
        enemy.splatTimer = 0.8;
        _v2.set(enemy.knockVX / impact, 0, enemy.knockVZ / impact);
        this.events.onStatus?.(enemy, 'WALL SPLAT');
        this.events.onWallSplat?.(enemy);
        this.vfx.impact(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.5, enemy.pos.z), 0xffd27a, 0.8);
        enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.7);
        this.damage(enemy, 8 + enemy.maxHp * 0.06 * Math.min(2, impact / 8), false, {
          dir: _v2.clone(),
          point: enemy.pos.clone(),
          weight: 'medium',
          source: 'wallsplat',
        });
      }
      // The knockback dies there.
      enemy.knockVX *= 0.25;
      enemy.knockVZ *= 0.25;
    }
  }

  private spawn(
    spawnKind: SpawnKind,
    x: number,
    z: number,
    groupId: string,
    level: number,
    forcedAggro: boolean,
    isBoss = false,
  ): Enemy {
    const elite = spawnKind === 'vanguard';
    const kind: EnemyKind = elite ? 'husk' : (spawnKind as EnemyKind);
    const model = this.createVisual(kind, elite, this.nextId);
    const lod = new DetailLod(model.root, kind === 'warden' ? 0.11 : 0.075);
    pruneShadowCasters(model.root, kind === 'wisp' ? 7 : kind === 'golem' ? 18 : kind === 'warden' ? 32 : 6);
    const y = this.world.heightAt(x, z);
    model.root.position.set(x, y, z);
    model.root.userData.enemyId = this.nextId;
    model.root.traverse((child) => {
      child.userData.enemyId = this.nextId;
    });
    this.group.add(model.root);

    const scale = 1 + (level - 1) * 0.13;
    const baseByKind: Record<EnemyKind, { hp: number; damage: number; speed: number; radius: number; range: number; attackCooldown: number; detection: number; xp: number }> = {
      wisp: {
        hp: 38 * scale,
        damage: 7 * scale,
        speed: 2.8,
        radius: 0.6,
        range: 7.6,
        attackCooldown: 2.35,
        detection: 11.5,
        xp: 9,
      },
      golem: {
        hp: 150 * scale,
        damage: 16 * scale,
        speed: 1.65,
        radius: 1.05,
        range: 2.5,
        attackCooldown: 2.9,
        detection: 10.5,
        xp: 27,
      },
      warden: {
        hp: 1380 + level * 90,
        damage: 26 * scale,
        speed: 1.75,
        radius: 2.3,
        range: 4.4,
        attackCooldown: 3.2,
        detection: 32,
        xp: 320,
      },
      // #14: the Hollow mob.
      husk: elite
        ? { hp: 130 * scale, damage: 15 * scale, speed: 2.7, radius: 0.6, range: 2.5, attackCooldown: 2.6, detection: 13, xp: 24 }
        : { hp: 30 * scale, damage: 6 * scale, speed: 3.1, radius: 0.45, range: 1.9, attackCooldown: 1.7, detection: 12, xp: 6 },
      archer: { hp: 26 * scale, damage: 9 * scale, speed: 3, radius: 0.45, range: 16, attackCooldown: 2.8, detection: 18, xp: 9 },
      flyer: { hp: 34 * scale, damage: 8 * scale, speed: 5.2, radius: 0.6, range: 10, attackCooldown: 3.2, detection: 16, xp: 11 },
    };
    // Poise drains by 8 × a blow's stagger (heavy 3.2, cataclysm 9.6) and refills 22 %/s.
    const poiseByKind: Record<EnemyKind, number> = { wisp: 8, golem: 14, warden: 45, husk: elite ? 12 : 4, archer: 4, flyer: 5 };

    const base = baseByKind[kind];
    const enemy: Enemy = {
      id: this.nextId++,
      kind,
      model,
      groupId,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      hp: base.hp,
      maxHp: base.hp,
      damage: base.damage,
      speed: base.speed,
      radius: base.radius,
      attackRange: base.range,
      attackCooldown: base.attackCooldown,
      attackTimer: 0.6 + rand() * 1.2,
      detection: base.detection,
      aggro: forcedAggro,
      forcedAggro,
      alive: true,
      dying: false,
      deathTimer: 0,
      xp: base.xp,
      level,
      slowTimer: 0,
      slowFactor: 1,
      wanderAngle: rand() * Math.PI * 2,
      wanderTimer: rand() * 3,
      facing: rand() * Math.PI * 2,
      state: forcedAggro ? 'chase' : 'idle',
      isBoss,
      lod,
      flashTimer: 0,
      summons: 0,
      specialTimer: 6.5,
      eclipse: null,
      mind: null,
      posed: false,
      eclipseTurns: 0,
      freezeTimer: 0,
      knockVX: 0,
      knockVZ: 0,
      knockTimer: 0,
      staggerTimer: 0,
      airHeight: kind === 'flyer' ? FLYER_HOVER : 0,
      airVelocity: 0,
      poise: poiseByKind[kind],
      maxPoise: poiseByKind[kind],
      phase: forcedAggro ? 'approach' : 'idle',
      phaseTime: 0,
      elite,
      token: false,
      circleSign: rand() < 0.5 ? -1 : 1,
      launched: false,
      broken: 0,
      stunned: 0,
      unstunnable: 0,
      knockdown: 0,
      aim: new THREE.Vector3(),
      groundSpeed: 0,
      backward: false,
      splatTimer: 0,
      struck: false,
      elements: createElementState(),
      statusSlow: 1,
      frozen: false,
      onIce: false,
      slideX: 0,
      slideZ: 0,
      blind: 0,
    };

    if (!isBoss) enemy.sign = newSign();
    this.enemies.push(enemy);

    if (forcedAggro) {
      this.vfx.impact(_v1.set(x, y + 0.4, z), kind === 'wisp' ? 0x8ef3e2 : 0xffcb7a, 0.55);
    }

    return enemy;
  }

  /**
   * #27: shader stand-ins: one body of every procedural kind alive and one
   * dying, parked out of sight at `at` and hidden. A death turns the toon
   * materials transparent, a new program pair (double-sided transparent draws
   * in two passes) that otherwise linked in the frame of the blow: a Cleave
   * through a grove with a wisp in it froze for ~190 ms. The bodies stay (a
   * program is deleted once no material uses it); `show(true)` only around a
   * scene compile.
   */
  createWarmBodies(at: THREE.Vector3): { show: (visible: boolean) => void; dispose: () => void } {
    const make = (): EnemyVisual[] => {
      const body = this.animeBody?.('vanguard', 1);
      // The anime bodies share one pair of programs and cast the heroes' kind of weapon.
      const warden = this.animeBody?.('warden', 1);
      if (body) return warden ? [body, warden] : [body];
      const list: EnemyVisual[] = [
        new EnemyModel(this.scene, 'wisp'),
        new EnemyModel(this.scene, 'golem'),
        new EnemyModel(this.scene, 'warden'),
        new ProceduralHollow(this.scene, 'flyer', 1),
      ];
      if (!hollowKit()) list.push(new ProceduralHollow(this.scene, 'husk', 1), new ProceduralHollow(this.scene, 'vanguard', 1));
      return list;
    };
    const still: EnemyMotion = { moving: false, speed: 0 };
    const alive = make();
    const dying = make();
    const all = [...alive, ...dying];
    for (const visual of all) {
      visual.root.position.copy(at);
      visual.update(1 / 60, 0, still);
    }
    for (const visual of dying) {
      visual.playDeath();
      visual.update(1 / 60, 0, still);
    }
    const show = (visible: boolean): void => {
      for (const visual of all) visual.root.traverse((object) => (object.visible = visible));
    };
    show(false);
    return { show, dispose: () => all.forEach((visual) => visual.dispose()) };
  }

  /** #124: the anime bodies, once their kit is ready; null for a kind that has none. */
  animeBody: ((kind: EnemyKind | 'vanguard', seed: number) => EnemyVisual | null) | null = null;

  /** #14 model factory: skinned KayKit Hollows when the kit loaded, procedural otherwise. */
  private createVisual(kind: EnemyKind, elite: boolean, seed: number): EnemyVisual {
    const anime = this.animeBody?.(elite && kind === 'husk' ? 'vanguard' : kind, seed);
    if (anime) return anime;
    if (kind === 'husk' || kind === 'archer') {
      const variant = elite ? 'vanguard' : kind;
      const kit = hollowKit();
      return kit ? new SkinnedHollow(this.scene, kit, variant, seed) : new ProceduralHollow(this.scene, variant, seed);
    }
    if (kind === 'flyer') return new ProceduralHollow(this.scene, 'flyer', seed);
    return new EnemyModel(this.scene, kind);
  }

  private tune(enemy: Enemy): AiTune {
    if (enemy.mind) {
      // Its windups are its moves' own; `phaseTime` runs from the start of each.
      WARDEN_TUNE.windup = enemy.phaseTime + enemy.mind.windup;
      return WARDEN_TUNE;
    }
    return enemy.elite ? VANGUARD_TUNE : TUNE[enemy.kind as EnemyKind];
  }

  private setPhase(enemy: Enemy, phase: AiPhase): void {
    if (enemy.phase === phase) return;
    enemy.phase = phase;
    enemy.phaseTime = 0;
    if (phase === 'windup') this.events.onWindup?.(enemy);
    if (phase !== 'windup') {
      this.projectiles.clearAim(enemy.id);
      this.projectiles.clearGlint(enemy.id);
    }
  }

  /** A broken windup: its telegraph goes with it. */
  private interrupt(enemy: Enemy): void {
    const was = enemy.phase;
    this.cancelHazardsOf(enemy);
    this.setPhase(enemy, 'recover');
    enemy.attackTimer = Math.max(enemy.attackTimer, enemy.attackCooldown * 0.6);
    if (was === 'windup') this.events.onStatus?.(enemy, 'INTERRUPTED');
  }

  /** Move along (dx, dz) at `speed`, steered apart from the neighbours. */
  private steer(enemy: Enemy, dx: number, dz: number, speed: number, dt: number): void {
    const self = this.bodyOf(enemy);
    if (self) {
      separation(self, this.bodies.slice(0, this.bodyCount), 1.6, _sep);
      dx += _sep.x * 1.4;
      dz += _sep.z * 1.4;
    }
    const len = Math.hypot(dx, dz);
    if (len < 1e-4 && !enemy.onIce) return;
    const inv = len > 1e-4 ? speed / len : 0;
    let vx = dx * inv;
    let vz = dz * inv;
    if (enemy.onIce) {
      // #77: little grip: the old velocity carries on and turns slowly.
      const grip = 1 - Math.exp(-1.3 * dt);
      enemy.slideX += (vx * 1.15 - enemy.slideX) * grip;
      enemy.slideZ += (vz * 1.15 - enemy.slideZ) * grip;
      vx = enemy.slideX;
      vz = enemy.slideZ;
    } else {
      enemy.slideX = vx;
      enemy.slideZ = vz;
    }
    enemy.pos.x += vx * dt;
    enemy.pos.z += vz * dt;
    enemy.pos.x = THREE.MathUtils.clamp(enemy.pos.x, WALK_BOUNDS.xMin + 2, WALK_BOUNDS.x - 2);
    enemy.pos.z = THREE.MathUtils.clamp(enemy.pos.z, WALK_BOUNDS.zMin + 2, WALK_BOUNDS.zMax - 2);
  }

  /** #77: walk toward the hero, around a raised wall when one is in the way. */
  private advance(enemy: Enemy, player: THREE.Vector3, fx: number, fz: number, speed: number, dt: number): void {
    const way = this.elements?.detour(enemy.pos, player.x, player.z, enemy.radius);
    if (way) this.steer(enemy, way.x - enemy.pos.x, way.z - enemy.pos.z, speed, dt);
    else this.steer(enemy, fx, fz, speed, dt);
  }

  private bodyOf(enemy: Enemy): Body2 | null {
    for (let i = 0; i < this.bodyCount; i++) if (this.bodies[i].enemy === enemy) return this.bodies[i];
    return null;
  }

  /** Per frame: the separation bodies; every 0.25 s, the melee tokens. */
  private refreshGroup(dt: number, player: THREE.Vector3): void {
    this.bodyCount = 0;
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.dummy) continue;
      if (this.bodyCount >= this.bodies.length) this.bodies.push({ x: 0, z: 0, radius: 0, enemy: null });
      const b = this.bodies[this.bodyCount++];
      b.x = enemy.pos.x;
      b.z = enemy.pos.z;
      b.radius = enemy.radius;
      b.enemy = enemy;
    }
    this.tokenTimer -= dt;
    if (this.tokenTimer > 0) return;
    this.tokenTimer = 0.25;
    const candidates: TokenCandidate[] = [];
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.dummy || enemy.fighter || !enemy.aggro || !this.tune(enemy).melee) continue;
      const distance = distanceXZ(enemy.pos, player);
      if (distance > 16) continue;
      candidates.push({ id: enemy.id, distance, blocked: enemy.staggerTimer > 0.3 || enemy.airHeight > 0.3 });
    }
    this.tokenHolders = assignTokens(candidates, this.tokenHolders, MELEE_TOKENS);
    for (const enemy of this.enemies) enemy.token = this.tokenHolders.has(enemy.id);
  }

  /** The blow at the end of a windup. */
  private strike(enemy: Enemy, player: THREE.Vector3, playerAlive: boolean, toPlayer: number): void {
    const tune = this.tune(enemy);
    enemy.struck = false;
    const elements = this.elements;
    if (enemy.kind === 'husk' && elements?.sheltered(enemy.pos, _v2.copy(enemy.pos).lerp(player, Math.min(1, (tune.reach + 0.45) / Math.max(0.01, toPlayer))), enemy.elite ? 'vanguard' : 'husk')) {
      // #77: the blow lands on the wall between them.
      enemy.struck = true;
    } else if (enemy.kind === 'husk') {
      const ahead = Math.sin(enemy.facing) * (player.x - enemy.pos.x) + Math.cos(enemy.facing) * (player.z - enemy.pos.z);
      if (playerAlive && toPlayer <= tune.reach + 0.45 && ahead > toPlayer * 0.4) {
        this.damagePlayer(enemy.damage, enemy.elite, enemy.pos, enemy, enemy.elite ? 'vanguard' : 'husk');
        enemy.struck = true;
      } else if (playerAlive && toPlayer <= tune.reach + 5) {
        this.events.onNearMiss?.(enemy.pos, tune.reach + 0.45, enemy);
      }
      this.vfx.impact(_v1.set(enemy.pos.x + Math.sin(enemy.facing) * 1.1, enemy.pos.y + 1, enemy.pos.z + Math.cos(enemy.facing) * 1.1), 0xffa171, enemy.elite ? 0.7 : 0.35);
    } else if (enemy.kind === 'wisp') {
      this.fireWispBolt(enemy, player);
    } else if (enemy.kind === 'archer') {
      _v1.set(enemy.pos.x + Math.sin(enemy.facing) * 0.4, enemy.pos.y + enemy.model.height * 0.72, enemy.pos.z + Math.cos(enemy.facing) * 0.4);
      this.projectiles.fire(_v1, enemy.aim, 26, enemy.damage, elements, enemy.id);
    } else if (enemy.kind === 'flyer') {
      // The swoop aims where the hero stood at release.
      enemy.aim.set(player.x, player.y, player.z);
    }
    // Golem and warden blows land through their ground telegraph (hazard).
  }

  /** #14 behaviour for the Hollow kinds. Moves `enemy.pos`; the frame's physics pass follows. */
  private updateHollow(enemy: Enemy, dt: number, elapsed: number, player: THREE.Vector3, playerAlive: boolean, toPlayer: number, staggered: boolean): void {
    const tune = this.tune(enemy);
    const flyer = enemy.kind === 'flyer';
    enemy.phaseTime += dt;
    enemy.backward = false;
    let hover = FLYER_HOVER;
    const speed = enemy.speed * Math.min(enemy.slowFactor, enemy.statusSlow);
    if (enemy.drive && !staggered) {
      const dx = enemy.drive.x - enemy.pos.x;
      const dz = enemy.drive.z - enemy.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) enemy.drive = null;
      else {
        enemy.pos.x += (dx / d) * Math.min(d, enemy.drive.speed * dt);
        enemy.pos.z += (dz / d) * Math.min(d, enemy.drive.speed * dt);
        enemy.facing = Math.atan2(dx, dz);
      }
      return;
    }
    if (enemy.mind && enemy.aggro && playerAlive && !enemy.posed) return this.updateWarden(enemy, enemy.mind, dt, player, staggered);
    if (staggered) {
      if (enemy.phase === 'windup' || enemy.phase === 'attack') this.interrupt(enemy);
    } else if (!(enemy.aggro && playerAlive)) {
      if (enemy.phase !== 'idle') this.setPhase(enemy, 'idle');
      enemy.state = 'idle';
      if (enemy.posed) return;
      enemy.wanderTimer -= dt;
      if (enemy.wanderTimer <= 0) {
        enemy.wanderTimer = 2.4 + rand() * 4.5;
        enemy.wanderAngle = rand() * Math.PI * 2;
      }
      if (distanceXZ(enemy.pos, enemy.home) > 3.8) {
        enemy.wanderAngle = Math.atan2(enemy.home.x - enemy.pos.x, enemy.home.z - enemy.pos.z);
      }
      // Ambient creatures drift slowly and animatically rather than pacing like guards.
      if (enemy.home.distanceToSquared(enemy.pos) < 12 && Math.sin(elapsed * 0.35 + enemy.id) > -0.55) {
        const idleSpeed = enemy.speed * 0.16;
        enemy.pos.x += Math.sin(enemy.wanderAngle) * idleSpeed * dt;
        enemy.pos.z += Math.cos(enemy.wanderAngle) * idleSpeed * dt;
        enemy.facing = dampAngle(enemy.facing, enemy.wanderAngle, 2.2, dt);
      }
      hover = 2.6;
    } else {
      enemy.state = enemy.phase === 'attack' ? 'attack' : 'chase';
      const dx = player.x - enemy.pos.x;
      const dz = player.z - enemy.pos.z;
      const len = Math.hypot(dx, dz) || 1;
      const fx = dx / len;
      const fz = dz / len;
      const toward = Math.atan2(fx, fz);
      if (enemy.phase === 'windup') {
        // Track the hero through most of the windup, then commit.
        // Steam in the way (#77): it strikes where it last saw the hero.
        if (enemy.phaseTime < tune.windup * 0.75 && !this.elements?.sightBlocked(enemy.pos, player)) {
          enemy.facing = dampAngle(enemy.facing, toward, 8, dt);
          enemy.aim.set(player.x, player.y + 1.1, player.z);
        }
        const k = Math.min(1, enemy.phaseTime / tune.windup);
        if (enemy.kind === 'archer') {
          _v1.set(enemy.pos.x, enemy.pos.y, enemy.pos.z);
          this.projectiles.aim(enemy.id, _v1, enemy.aim, k);
        }
        if (tune.glint) this.projectiles.glint(enemy.id, _v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height + 0.55, enemy.pos.z));
        if (flyer) hover = FLYER_HOVER + 0.8 * k;
        if (enemy.phaseTime >= tune.windup) {
          this.strike(enemy, player, playerAlive, toPlayer);
          this.setPhase(enemy, 'attack');
        }
      } else if (enemy.phase === 'attack') {
        if (flyer) {
          // The swoop: dive through the aim point, then pull up.
          const ax = enemy.aim.x - enemy.pos.x;
          const az = enemy.aim.z - enemy.pos.z;
          const reach = Math.hypot(ax, az);
          if (reach > 0.3) {
            enemy.pos.x += (ax / reach) * Math.min(reach, 14 * dt);
            enemy.pos.z += (az / reach) * Math.min(reach, 14 * dt);
            enemy.facing = Math.atan2(ax, az);
          }
          hover = 0.9;
          if (!enemy.struck && playerAlive && toPlayer < 1.5 && enemy.airHeight < 2) {
            enemy.struck = true;
            this.damagePlayer(enemy.damage, false, enemy.pos, enemy, 'flyer');
          }
        }
        if (enemy.phaseTime >= tune.active) this.setPhase(enemy, 'recover');
      } else if (enemy.phase === 'recover') {
        if (flyer) {
          hover = FLYER_HOVER;
          this.steer(enemy, -fx, -fz, speed * 0.6, dt);
        }
        if (enemy.phaseTime >= tune.recover) {
          enemy.attackTimer = Math.max(enemy.attackTimer, enemy.attackCooldown);
          this.setPhase(enemy, 'approach');
        }
      } else {
        // Locomotion by kind; a windup starts when the blow is ready and in reach.
        const ready = enemy.attackTimer <= 0;
        let begin = false;
        // #77: no clear shot: shooters look for one, then settle for the wall.
        const blind = !tune.melee && this.elements !== null && (this.elements.walled(enemy.pos, player) || this.elements.sightBlocked(enemy.pos, player));
        enemy.blind = blind ? enemy.blind + dt : 0;
        if (tune.melee) {
          if (enemy.token) {
            this.setPhase(enemy, 'approach');
            if (toPlayer > tune.reach * 0.85) this.advance(enemy, player, fx, fz, speed, dt);
            enemy.facing = dampAngle(enemy.facing, toward, 8, dt);
            begin = ready && toPlayer <= tune.reach + 0.3;
          } else {
            // No token: hold the ring and drift around the hero.
            this.setPhase(enemy, 'circle');
            if (rand() < dt * 0.15) enemy.circleSign *= -1;
            const p = circlePoint(player.x, player.z, enemy.pos.x, enemy.pos.z, tune.ring, enemy.circleSign, 0.35);
            const tx = p.x - enemy.pos.x;
            const tz = p.z - enemy.pos.z;
            if (Math.hypot(tx, tz) > 0.4) this.steer(enemy, tx, tz, speed * 0.5, dt);
            enemy.facing = dampAngle(enemy.facing, toward, 6, dt);
          }
        } else if (enemy.kind === 'archer') {
          // Keep the distance: kite back when pressed, close in when far, else strafe.
          if (toPlayer < 7) {
            // Pressed: turn and run for distance, then face back to shoot.
            this.setPhase(enemy, 'kite');
            this.steer(enemy, -fx, -fz, speed * 0.8, dt);
            enemy.facing = dampAngle(enemy.facing, Math.atan2(-fx, -fz), 9, dt);
          } else if (toPlayer > 14) {
            this.setPhase(enemy, 'approach');
            this.advance(enemy, player, fx, fz, speed, dt);
            enemy.facing = dampAngle(enemy.facing, toward, 6, dt);
          } else {
            this.setPhase(enemy, 'circle');
            this.steer(enemy, -fz * enemy.circleSign, fx * enemy.circleSign, speed * (enemy.blind > 0 ? 0.75 : 0.3), dt);
            enemy.facing = dampAngle(enemy.facing, toward, 6, dt);
          }
          begin = ready && toPlayer <= tune.reach && toPlayer >= 4 && (enemy.blind === 0 || enemy.blind > BLIND_PATIENCE);
        } else if (flyer) {
          this.setPhase(enemy, 'circle');
          const p = circlePoint(player.x, player.z, enemy.pos.x, enemy.pos.z, tune.ring, enemy.circleSign, 0.5);
          this.steer(enemy, p.x - enemy.pos.x, p.z - enemy.pos.z, speed, dt);
          enemy.facing = dampAngle(enemy.facing, toward, 5, dt);
          begin = ready && toPlayer < tune.reach;
        } else {
          // Wisp and warden: the original keep-away / close-in.
          this.setPhase(enemy, 'approach');
          const desired = enemy.kind === 'wisp' ? 5.4 : 3.7;
          let dir = 0;
          if (toPlayer > enemy.attackRange + 0.6) dir = 1;
          else if (enemy.kind === 'wisp' && toPlayer < desired - 1.2) dir = -1;
          const way = dir > 0 ? this.elements?.detour(enemy.pos, player.x, player.z, enemy.radius) : null;
          if (way) {
            this.steer(enemy, way.x - enemy.pos.x, way.z - enemy.pos.z, speed, dt);
            enemy.facing = dampAngle(enemy.facing, toward, 7, dt);
          } else if (dir !== 0) {
            const strafe = Math.sin(elapsed * 0.7 + enemy.id) * (enemy.kind === 'wisp' ? 0.42 : 0.1);
            this.steer(enemy, (fx - fz * strafe) * dir, (fz + fx * strafe) * dir, speed, dt);
            enemy.facing = dampAngle(enemy.facing, Math.atan2(fx * dir, fz * dir), 7, dt);
          } else enemy.facing = dampAngle(enemy.facing, toward, 7, dt);
          begin = ready && toPlayer <= enemy.attackRange + 0.5 && (enemy.kind !== 'wisp' || enemy.blind === 0 || enemy.blind > BLIND_PATIENCE);
        }
        if (begin && !enemy.eclipse) {
          this.setPhase(enemy, 'windup');
          enemy.aim.set(player.x, player.y + 1.1, player.z);
          enemy.attackTimer = enemy.attackCooldown;
          if (enemy.kind === 'golem' || enemy.kind === 'warden') {
            // The ground telegraph fills over the windup and detonates as the blow lands.
            const radius = enemy.kind === 'warden' ? 4.1 : 3;
            this.spawnHazard(player, radius, tune.windup, enemy.damage, enemy.kind === 'warden', enemy.kind === 'warden' ? 0xff6f4f : 0xffa171, enemy);
          }
        }
      }
      if (enemy.kind === 'warden') {
        enemy.specialTimer -= dt;
        if (enemy.hp < enemy.maxHp * 0.68 && enemy.summons === 0) {
          enemy.summons = 1;
          this.bossSummon(enemy, 1);
        }
        if (enemy.hp < enemy.maxHp * 0.34 && enemy.summons === 1) {
          enemy.summons = 2;
          enemy.speed *= 1.18;
          this.bossSummon(enemy, 2);
          this.vfx.levelUp(enemy.pos.clone());
        }
        if (enemy.specialTimer <= 0 && toPlayer < 20 && !enemy.eclipse) {
          enemy.specialTimer = 7.8;
          // #26: in the final phase every other special is the eclipse beam.
          if (enemy.summons >= 2 && enemy.eclipseTurns++ % 2 === 0) this.beginEclipse(enemy, player);
          else this.spawnHazard(enemy.pos, 8.2, 1.55, enemy.damage * 1.35, true, 0xff7258, enemy);
          this.projectiles.glint(enemy.id, _v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height + 0.6, enemy.pos.z));
        }
        if (enemy.eclipse) this.updateEclipse(enemy, player, dt);
      }
    }
    if (flyer) enemy.airHeight = THREE.MathUtils.damp(enemy.airHeight, hover, enemy.phase === 'attack' ? 6 : 3, dt);
  }

  /** #152: the Warden's own mind and body (`game/ai/warden.ts`). */
  private updateWarden(enemy: Enemy, mind: WardenMind, dt: number, player: THREE.Vector3, staggered: boolean): void {
    const host = this.wardenHost(enemy);
    if (staggered) {
      if (enemy.phase !== 'idle') {
        this.cancelHazardsOf(enemy);
        mind.stagger(host, enemy.broken > 0);
        this.setPhase(enemy, 'idle');
        enemy.airHeight = 0;
      }
      return;
    }
    const health = enemy.hp / enemy.maxHp;
    if (enemy.model.rage !== undefined) enemy.model.rage = health < 0.34 ? 1.7 : health < 0.67 ? 1.3 : 1;
    if (enemy.eclipse) {
      // While it pours only the breath turns it.
      mind.t += dt;
      this.updateEclipse(enemy, player, dt);
      if (enemy.eclipse) return;
    }
    this.heroAt.copy(player);
    const speed = mind.update(enemy, dt, player, health, Math.min(enemy.slowFactor, enemy.statusSlow), host);
    enemy.state = speed > 0 ? 'chase' : 'attack';
    this.setPhase(enemy, mind.windup > 0 ? 'windup' : mind.busy ? 'recover' : 'approach');
    // Its blows come from the ground marks; nothing else throws it into the air.
    if (enemy.airHeight > 0) enemy.airVelocity = 0;
  }

  private wardenHost(enemy: Enemy): WardenHost {
    return (this.hosts[enemy.id] ??= {
      act: (move, from) => {
        enemy.model.act?.(move, from);
        this.events.onBossBeat?.(enemy, move === 'reel' || move === 'broken' ? 'hurt' : 'move', enemy.pos.x, enemy.pos.z, enemy.facing);
      },
      mark: (mark) => this.layMark(mark, enemy),
      beat: (beat, x, z, yaw) => this.events.onBossBeat?.(enemy, beat, x, z, yaw),
      pour: (windup, duration) => {
        this.beginEclipse(enemy, this.heroAt);
        if (enemy.eclipse) Object.assign(enemy.eclipse, { windup, duration });
      },
      summon: (phase) => this.bossSummon(enemy, phase),
      rand,
    });
  }

  private readonly hosts: Record<number, WardenHost> = {};
  private readonly heroAt = new THREE.Vector3();

  private layMark(mark: Mark, owner: Enemy): void {
    this.spawnHazard(_v1.set(mark.x, 0, mark.z), mark.radius, mark.delay, owner.damage * mark.damage, true, 0xff5a34, owner, mark);
  }

  /** #26: start the Warden's eclipse beam at the hero (also the harness's way in). */
  beginEclipse(enemy: Enemy, player: THREE.Vector3): void {
    const yaw = Math.atan2(player.x - enemy.pos.x, player.z - enemy.pos.z);
    enemy.eclipse = { t: 0, windup: ECLIPSE.windup, duration: ECLIPSE.duration, yaw };
    enemy.facing = yaw;
  }

  private updateEclipse(enemy: Enemy, player: THREE.Vector3, dt: number): void {
    const beam = enemy.eclipse;
    if (!beam) return;
    if (!enemy.alive || enemy.staggerTimer > 0.4) {
      enemy.eclipse = null;
      return;
    }
    beam.t += dt;
    const toward = Math.atan2(player.x - enemy.pos.x, player.z - enemy.pos.z);
    if (beam.t < beam.windup) beam.yaw = toward;
    else {
      let d = toward - beam.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      beam.yaw += THREE.MathUtils.clamp(d, -ECLIPSE.turnRate * dt, ECLIPSE.turnRate * dt);
    }
    enemy.facing = beam.yaw;
    // Rooted while it pours.
    enemy.slowFactor = 0;
    enemy.slowTimer = Math.max(enemy.slowTimer, 0.1);
    if (beam.t >= beam.windup + beam.duration) enemy.eclipse = null;
  }

  /** #97: whose shot is landing right now (set only while the hero is being hit by one). */
  shooter: Enemy | null = null;

  private damagePlayer(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy, attack: EnemyAttackId | null = null, shotBy?: number): void {
    this.shooter = shotBy === undefined ? null : (this.all.find((e) => e.id === shotBy && e.alive) ?? null);
    // #77: the attack's element takes hold only if the blow really hurts.
    this.elements?.incomingAttack(attack);
    this.events.onPlayerHit(amount, heavy, source.clone(), attacker);
    this.elements?.incomingAttack(null);
    this.shooter = null;
  }

  /** #15: a parried blow: the attacker is staggered and broken, its windup and telegraphs cancelled. */
  parried(enemy: Enemy): void {
    if (!enemy.alive) return;
    if (enemy.fighter) {
      enemy.broken = this.holdFighter(enemy, enemy.fighter, DUEL.parried);
      return;
    }
    this.cancelHazardsOf(enemy);
    if (enemy.dummy) {
      enemy.dummy.windup = 0;
      enemy.dummy.model.windup = 0;
    } else if (enemy.phase === 'windup' || enemy.phase === 'attack') {
      this.interrupt(enemy);
    }
    this.breakPoise(enemy, 'PARRIED');
  }

  /** Stunned: it can neither move nor act. Heavier ones shake it off sooner; a boss is only halted for a breath. False: it did not take. */
  stun(enemy: Enemy, seconds: number): boolean {
    if (!enemy.alive || enemy.dying) return false;
    if (enemy.fighter) return this.holdFighter(enemy, enemy.fighter, seconds) > 0;
    if (enemy.isBoss || enemy.unstunnable > 0) {
      enemy.staggerTimer = Math.max(enemy.staggerTimer, STUN.halt);
      return false;
    }
    this.cancelHazardsOf(enemy);
    if (enemy.dummy) enemy.dummy.windup = enemy.dummy.model.windup = 0;
    else if (enemy.phase === 'windup' || enemy.phase === 'attack') this.interrupt(enemy);
    enemy.stunned = Math.max(enemy.stunned, seconds * (enemy.kind === 'golem' || enemy.elite ? STUN.heavy : 1));
    enemy.staggerTimer = Math.max(enemy.staggerTimer, enemy.stunned);
    this.events.onStatus?.(enemy, 'STUNNED');
    return true;
  }

  /** #214: its feet are held; it can still strike and guard. The heaviest only slow down. False: it did not take. */
  root(enemy: Enemy, seconds: number): boolean {
    if (!enemy.alive || enemy.dying) return false;
    if (enemy.fighter) return enemy.fighter.rooted(seconds);
    const heavy = enemy.isBoss || enemy.kind === 'golem';
    enemy.slowFactor = Math.min(enemy.slowTimer > 0 ? enemy.slowFactor : 1, heavy ? 0.6 : 0.03);
    enemy.slowTimer = Math.max(enemy.slowTimer, seconds);
    this.events.onStatus?.(enemy, 'ROOTED');
    return true;
  }

  /** How dizzy it is (0–1) and how long yet: a stun, or its guard broken. */
  private dizzy(enemy: Enemy): number {
    return enemy.isBoss || !enemy.alive ? 0 : Math.max(enemy.stunned, enemy.broken);
  }

  /** Poise broken: a 2 s stagger with 1.3× damage taken (#15). */
  private breakPoise(enemy: Enemy, status: string | null): void {
    enemy.poise = enemy.maxPoise;
    enemy.broken = enemy.isBoss ? BREAK_STAGGER * 0.75 : BREAK_STAGGER;
    enemy.staggerTimer = Math.max(enemy.staggerTimer, enemy.broken);
    if (status) this.events.onStatus?.(enemy, status);
  }

  private spawnHazard(
    at: THREE.Vector3,
    radius: number,
    duration: number,
    damage: number,
    heavy: boolean,
    color = 0xff9a68,
    owner?: Enemy,
    mark?: Mark,
  ): void {
    const y = this.world.heightAt(at.x, at.z) + 0.045;
    const root = new THREE.Group();
    root.position.set(at.x, y, at.z);
    const contrast = this.highContrastTelegraphs;
    const mat = new THREE.ShaderMaterial({
      vertexShader: HAZARD_VERT,
      fragmentShader: HAZARD_FRAG,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uContrast: { value: contrast ? 1 : 0 },
        uColor: { value: new THREE.Color(color) },
        uShape: { value: mark ? ['disc', 'ring', 'fan', 'lane'].indexOf(mark.shape) : 0 },
        uInner: { value: mark?.inner ? mark.inner / mark.radius : 0 },
        uHalf: { value: mark?.half ?? Math.PI },
        uSize: { value: mark?.shape === 'lane' ? new THREE.Vector2((mark.width ?? 2) / 2, mark.radius) : new THREE.Vector2(radius, radius) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: contrast ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false,
    });
    const lane = mark?.shape === 'lane';
    const disc = new THREE.Mesh(lane ? this.laneGeo : this.hazardGeo, mat);
    disc.rotation.x = -Math.PI / 2;
    disc.renderOrder = 7;
    root.add(disc);
    if (lane) {
      root.scale.set((mark.width ?? 2) / 2, 1, radius / 2);
      root.position.x += (Math.sin(mark.yaw ?? 0) * radius) / 2;
      root.position.z += (Math.cos(mark.yaw ?? 0) * radius) / 2;
    } else root.scale.setScalar(radius);
    root.rotation.y = mark?.yaw ?? 0;
    this.group.add(root);
    this.hazards.push({
      root,
      mat,
      pos: new THREE.Vector3(at.x, y, at.z),
      radius,
      timer: 0,
      duration,
      damage,
      heavy,
      exploded: false,
      owner,
      mark,
    });
  }

  /** #152: one of the Warden's marks: the shape itself decides who is in it, and what burns after. */
  private markGoesOff(hazard: Hazard, mark: Mark, owner: Enemy, player: THREE.Vector3, playerAlive: boolean): void {
    this.events.onBossMark?.(mark);
    const at = _v2;
    const slam = (x: number, z: number, r: number): void => this.elements?.slam('warden', owner.id, at.set(x, this.world.heightAt(x, z), z), r);
    if (mark.leaves === 'fire') {
      const yaw = mark.yaw ?? 0;
      if (mark.shape === 'disc') slam(mark.x, mark.z, mark.radius);
      else if (mark.shape === 'lane') for (let d = 2; d < mark.radius; d += 4) slam(mark.x + Math.sin(yaw) * d, mark.z + Math.cos(yaw) * d, (mark.width ?? 2) * 0.7);
      else if (mark.shape === 'ring') {
        const r = ((mark.inner ?? 0) + mark.radius) / 2;
        const n = Math.round(r * 0.9);
        for (let i = 0; i < n; i++) slam(mark.x + Math.sin((i / n) * Math.PI * 2) * r, mark.z + Math.cos((i / n) * Math.PI * 2) * r, (mark.radius - (mark.inner ?? 0)) * 0.42);
      }
    }
    if (!playerAlive) return;
    const from = _v1.set(mark.x, hazard.pos.y, mark.z);
    const sheltered = distanceXZ(player, from) > 0.8 && Boolean(this.elements?.sheltered(from, player, 'warden', false));
    if (sheltered) return;
    if (insideMark(mark, player.x, player.z)) this.damagePlayer(hazard.damage, hazard.heavy, mark.shape === 'lane' ? player.clone().add(at.set(Math.sin(mark.yaw ?? 0), 0, Math.cos(mark.yaw ?? 0)).multiplyScalar(-1)) : from.clone(), owner, 'warden');
    else if (insideMark(mark, player.x, player.z, 4)) this.events.onNearMiss?.(from, mark.radius, owner);
  }

  private fireWispBolt(enemy: Enemy, target: THREE.Vector3): void {
    const from = _v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.72, enemy.pos.z).clone();
    const to = _v2.set(target.x, target.y + 1.1, target.z).clone();
    this.vfx.bolt(from, to, 0x8ef3e2);
    this.pendingBolts.push({
      owner: enemy.id,
      timer: 0.26,
      damage: enemy.damage,
      target: new THREE.Vector3(target.x, target.y, target.z),
      radius: 2.3,
      shot: this.elements?.launchHostile('wisp', enemy.id, from) ?? null,
      from,
      flight: 0.26,
    });
    enemy.state = 'attack';
  }

  /** #14: the Warden calls husks out of the ground; in its last phase, Ashwings too. */
  private bossSummon(boss: Enemy, phase: number): void {
    const kinds: SpawnKind[] = phase === 1 ? ['husk', 'husk', 'husk'] : ['husk', 'husk', 'flyer', 'flyer'];
    kinds.forEach((kind, index) => {
      const angle = (index / kinds.length) * Math.PI * 2 + rand();
      const x = boss.pos.x + Math.cos(angle) * 5.5;
      const z = boss.pos.z + Math.sin(angle) * 5.5;
      const add = this.spawn(kind, x, z, 'boss:adds', boss.level, true);
      add.hp *= 1.15;
      add.maxHp = add.hp;
    });
    this.vfx.nova(_v1.set(boss.pos.x, boss.pos.y + 1, boss.pos.z), 0xff8f6a, 6.5);
  }

  /** Per-entity hitstop: hold pose while the camera keeps moving (#6). */
  freeze(enemy: Enemy, seconds: number): void {
    if (!enemy.alive || enemy.dying) return;
    if (enemy.fighter) {
      // Hitstop never takes a fighter's hands from them; a bind (Chains, Silence) does.
      if (seconds >= DUEL.bindFrom) this.holdFighter(enemy, enemy.fighter, Math.min(DUEL.bindMost, seconds));
      return;
    }
    enemy.freezeTimer = Math.max(enemy.freezeTimer, seconds);
  }

  /** Knockback, launch and stagger from a FeedbackDirector profile. */
  react(
    enemy: Enemy,
    dir: THREE.Vector3,
    knockback: number,
    launch: number,
    stagger: number,
  ): void {
    if (!enemy.alive || enemy.dying) return;
    if (enemy.frozen) {
      // #77: a block of ice: it rocks, it doesn't fly.
      knockback = 0;
      launch = 0;
    }
    const resist = this.resistOf(enemy);
    if (enemy.fighter) {
      if (knockback > 0) {
        enemy.knockVX = dir.x * knockback * resist * 8;
        enemy.knockVZ = dir.z * knockback * resist * 8;
        enemy.knockTimer = Math.max(enemy.knockTimer, 0.4 + knockback * 0.12);
      }
      if (launch > 0) enemy.airVelocity = Math.max(enemy.airVelocity, launch * DUEL.lift);
      if (stagger >= DUEL.reelFrom) this.holdFighter(enemy, enemy.fighter, Math.min(DUEL.reelMost, stagger * DUEL.reel));
      return;
    }
    if (enemy.dummy) {
      enemy.dummy.model.impulse(dir, 1.2 + knockback * 1.1 + launch * 0.25 + stagger * 4);
    }
    if (knockback > 0) {
      enemy.knockVX = dir.x * knockback * resist * 8;
      enemy.knockVZ = dir.z * knockback * resist * 8;
      enemy.knockTimer = Math.max(enemy.knockTimer, 0.4 + knockback * 0.12);
    }
    if (launch > 0) {
      enemy.airHeight = Math.max(enemy.airHeight, 0.05);
      enemy.airVelocity = Math.max(enemy.airVelocity, launch * (enemy.kind === 'warden' ? 0.35 : 1));
    }
    if (enemy.dummy) {
      enemy.poise = Math.max(0, enemy.poise - stagger * 8);
      if (stagger > 0) {
        enemy.staggerTimer = Math.max(enemy.staggerTimer, stagger);
        enemy.model.root.rotation.x = -0.16;
        enemy.model.root.scale.y = 0.94;
      }
      return;
    }
    // #14: poise. A blow that breaks it staggers and interrupts any windup;
    // until then a heavy Hollow mid-windup shrugs small hits off (super armour).
    const winding = enemy.phase === 'windup' || enemy.phase === 'attack';
    const armoured = winding && (enemy.kind === 'golem' || enemy.kind === 'warden' || enemy.elite);
    enemy.poise = Math.max(0, enemy.poise - stagger * 8);
    const broke = stagger > 0 && enemy.poise <= 0;
    if (broke) {
      if (winding) this.interrupt(enemy);
      this.breakPoise(enemy, enemy.maxPoise >= 15 ? 'POISE BREAK' : null);
    } else if (stagger > 0 && !armoured) {
      enemy.staggerTimer = Math.max(enemy.staggerTimer, stagger);
    }
    if (!armoured || broke) {
      enemy.model.react?.(dir);
      if (stagger > 0) {
        enemy.model.root.rotation.x = -0.16;
        enemy.model.root.scale.y = 0.94;
      }
    }
  }

  /** #77: ice took hold: whatever it was doing stops, telegraph included. */
  onFrozen(enemy: Enemy): void {
    if (enemy.fighter) {
      const held = this.holdFighter(enemy, enemy.fighter, enemy.elements.frozen.t);
      // Shaken off (again and again takes less and less): the ice goes with it.
      if (held <= 0) stepElements(enemy.elements, { type: 'clear' }, NORMAL, _fx);
      else enemy.elements.frozen.t = Math.min(enemy.elements.frozen.t, held);
      return;
    }
    this.cancelHazardsOf(enemy);
    if (enemy.dummy) {
      enemy.dummy.windup = 0;
      enemy.dummy.model.windup = 0;
    } else if (enemy.phase === 'windup' || enemy.phase === 'attack') {
      this.setPhase(enemy, 'recover');
      enemy.attackTimer = Math.max(enemy.attackTimer, enemy.attackCooldown * 0.6);
    }
    enemy.knockVX = enemy.knockVZ = enemy.knockTimer = 0;
  }

  /** #77: damage over time: no flash, no flinch, no knockback; it can kill. */
  burn(enemy: Enemy, amount: number, source: 'burning' | 'seep' = 'burning'): number {
    if (!enemy.alive || enemy.dying) return 0;
    if (enemy.fighter) return enemy.fighter.burned(source === 'seep' ? amount * DUEL.damage : amount, source);
    if (enemy.hp <= amount && !enemy.dummy?.config.immortal) {
      const left = enemy.hp;
      this.damage(enemy, enemy.hp, false, { dir: new THREE.Vector3(-Math.sin(enemy.facing), 0, -Math.cos(enemy.facing)), point: enemy.pos.clone(), weight: 'light', source: 'burning' });
      return left;
    }
    enemy.hp = Math.max(enemy.dummy?.config.immortal ? 1 : 0, enemy.hp - amount);
    if (enemy.dummy) enemy.dummy.sinceDamage = 0;
    enemy.aggro = true;
    return amount;
  }

  /** #77: visit the running ground telegraphs; returning false cancels one. */
  eachHazard(visit: (hazard: HazardInfo, attack: EnemyAttackId) => boolean): void {
    for (const hazard of this.hazards) {
      if (hazard.exploded || !hazard.owner) continue;
      if (visit(hazard, attackIdOf(hazard.owner))) continue;
      const owner = hazard.owner;
      hazard.exploded = true;
      if (owner.dummy) {
        owner.dummy.windup = 0;
        owner.dummy.model.windup = 0;
      } else if (owner.phase === 'windup') {
        this.setPhase(owner, 'recover');
        owner.attackTimer = Math.max(owner.attackTimer, owner.attackCooldown * 0.6);
      }
      if (!owner.isBoss) owner.staggerTimer = Math.max(owner.staggerTimer, 0.7);
      this.events.onStatus?.(owner, 'COUNTERED');
    }
  }

  /** #77: its eclipse beam was overpowered. */
  breakEclipse(id: number): void {
    const enemy = this.enemies.find((e) => e.id === id);
    if (!enemy?.eclipse) return;
    enemy.eclipse = null;
    enemy.staggerTimer = Math.max(enemy.staggerTimer, 1.2);
    this.events.onStatus?.(enemy, 'ECLIPSE BROKEN');
  }

  damage(enemy: Enemy, amount: number, crit: boolean, info?: HitInfo): boolean {
    if (!enemy.alive || enemy.dying) return false;
    if (info) enemy.lastHit = info;
    if (enemy.fighter) {
      enemy.fighter.struck({ amount, crit, source: info?.source ?? 'strike', weight: info?.weight ?? 'medium', point: info?.point ?? enemy.pos, attack: null, land: (n) => n });
      return !enemy.fighter.alive;
    }
    const rounded = Math.max(1, Math.round(amount));
    enemy.hp = Math.max(0, enemy.hp - rounded);
    if (enemy.dummy) {
      enemy.dummy.sinceDamage = 0;
      if (enemy.dummy.config.immortal) enemy.hp = Math.max(1, enemy.hp);
    }
    // #83: nine cuts a second would hold the target white: a flurry is read from its steel.
    if (info?.source !== 'reed' || info.weight !== 'light') {
      enemy.flashTimer = 0.13;
      enemy.model.flash();
    }
    enemy.aggro = true;
    this.events.onEnemyDamaged(enemy, rounded, crit);

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.dying = true;
      enemy.state = 'dead';
      enemy.deathTimer = 0;
      this.vfx.enemyDeath(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.5, enemy.pos.z), enemy.model.height, info?.dir);
      enemy.model.playDeath(info?.dir);
      if (!enemy.dummy) {
        // #14, #133: a little ash now, the rest as the body burns away (`shed`); a soul mote carries its XP to the hero.
        const voidTint = enemy.kind === 'wisp' || enemy.kind === 'flyer';
this.deathFx.struck(enemy.pos, enemy.model.height, voidTint);
        this.deathFx.mote(_v1.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.6, enemy.pos.z), enemy);
        this.cancelHazardsOf(enemy);
        this.setPhase(enemy, 'idle');
      }
      // Skinned Hollows fall through their own death clip; the rest tumble (#5).
      if (!enemy.model.falls && enemy.kind !== 'husk' && enemy.kind !== 'archer') this.spawnCorpse(enemy, info);
      this.events.onEnemyDeath(enemy);
      if (this.selected === enemy) this.selected = null;

      if (enemy.groupId.startsWith('shrine:') && !this.clearedGroups.has(enemy.groupId)) {
        const remaining = this.enemies.some(
          (other) => other.alive && other !== enemy && other.groupId === enemy.groupId,
        );
        if (!remaining) {
          this.clearedGroups.add(enemy.groupId);
          this.events.onGroupCleared(enemy.groupId);
        }
      }
      if (enemy.isBoss) this.boss = null;
      return true;
    }
    return false;
  }

  setSelected(enemy: Enemy | null): void {
    this.selected = enemy;
  }

  nearest(pos: THREE.Vector3, maxDistance: number, exclude?: Enemy | null): Enemy | null {
    let best: Enemy | null = null;
    let bestDistance = maxDistance;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (exclude && enemy === exclude) continue;
      const distance = distanceXZ(pos, enemy.pos);
      if (distance < bestDistance) {
        best = enemy;
        bestDistance = distance;
      }
    }
    return best;
  }

  enemiesInRadius(pos: THREE.Vector3, radius: number): Enemy[] {
    hitProbe.circle(pos.x, pos.z, radius);
    return this.enemies.filter((enemy) => enemy.alive && distanceXZ(pos, enemy.pos) <= radius + enemy.radius);
  }

  /** `look`: only a look at who is there, no blow. */
  enemiesAlongLine(from: THREE.Vector3, to: THREE.Vector3, width: number, look = false): Enemy[] {
    if ((to.x - from.x) ** 2 + (to.z - from.z) ** 2 < 0.001) return [];
    if (hitProbe.enabled) hitProbe.path([from, to], width);
    return this.enemies.filter((enemy) => {
      if (!enemy.alive) return false;
      const covers = (x: number, z: number): boolean => distToSegment(x, z, from.x, from.z, to.x, to.z) <= width + enemy.radius;
      if (covers(enemy.pos.x, enemy.pos.z)) return true;
      if (!look) enemy.fighter?.passes((x, _y, z) => covers(x, z));
      return false;
    });
  }

  /** #259: a burst goes off there: a fighter who has only just leapt out of it hears of it. */
  passBy(center: THREE.Vector3, radius: number): void {
    for (const enemy of this.enemies) if (enemy.alive) enemy.fighter?.passes((x, _y, z) => Math.hypot(x - center.x, z - center.z) <= radius + enemy.radius);
  }

  /** The living enemy under the cursor, the nearest one first. */
  raycast(raycaster: THREE.Raycaster): Enemy | null {
    let first: Enemy | null = null;
    let nearest = Infinity;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      // The ray passes far beside most of them. Twice the height leaves room for wings, weapons and a leap.
      const reach = enemy.model.height * 2 + enemy.radius + 2;
      _pick.set(enemy.pos.x, enemy.model.root.position.y + enemy.model.height / 2, enemy.pos.z);
      if (raycaster.ray.distanceSqToPoint(_pick) > reach * reach) continue;
      const distance = pickBody(enemy.model.root, raycaster);
      if (distance < nearest) {
        nearest = distance;
        first = enemy;
      }
    }
    return first;
  }

  clearAllEnemies(includeBoss = true): void {
    for (const enemy of this.enemies) {
      if (!includeBoss && enemy.isBoss) continue;
      this.releaseCorpse(enemy);
      this.scars.detach(enemy.model.root);
      enemy.model.dispose();
      this.group.remove(enemy.model.root);
    }
    this.enemies = includeBoss ? [] : this.enemies.filter((enemy) => enemy.isBoss);
    if (includeBoss) this.boss = null;
    this.selected = null;
    this.clearHazards();
    this.pendingBolts = [];
    this.ambientRespawn = 0;
    this.clearedGroups.clear();
    // Souls in flight land now (their XP is granted); arrows and glints go.
    this.deathFx.flush();
    this.projectiles.clear();
    this.tokenHolders.clear();
  }

  clearHazards(): void {
    for (const hazard of this.hazards) {
      this.disposeHazard(hazard);
    }
    this.hazards = [];
  }

  resetForRespawn(): void {
    if (!this.ambientEnabled) {
      // Training Grounds: keep the dummies, drop anything mid-swing.
      this.clearHazards();
      this.pendingBolts = [];
      this.projectiles.clear();
      this.deathFx.flush();
      return;
    }
    this.clearAllEnemies(true);
    this.spawnAmbient();
    this.ambientRespawn = 0;
  }

  private disposeHazard(hazard: Hazard): void {
    this.group.remove(hazard.root);
    hazard.mat.dispose();
  }

  /** Melee token holders (#14, debug). */
  get tokens(): number[] {
    return [...this.tokenHolders];
  }

  get hazardCount(): number {
    return this.hazards.filter((h) => !h.exploded).length;
  }

  /** Force an AI phase (harness: contact sheets, interrupt tests). */
  forcePhase(enemy: Enemy, phase: AiPhase): void {
    enemy.aggro = true;
    enemy.forcedAggro = true;
    if (phase === 'windup') {
      enemy.attackTimer = 0;
      enemy.aim.set(enemy.pos.x + Math.sin(enemy.facing) * 3, enemy.pos.y + 1.1, enemy.pos.z + Math.cos(enemy.facing) * 3);
    }
    this.setPhase(enemy, phase);
  }

  visualState(enemy: Enemy, staggered = enemy.staggerTimer > 0): EnemyVisualState {
    if (enemy.knockdown > 0) return 'knockdown';
    if (enemy.kind !== 'flyer' && enemy.airHeight > 0.3) return 'airborne';
    if (enemy.phase === 'windup' || enemy.phase === 'attack' || enemy.phase === 'recover') return enemy.phase;
    if (staggered) return 'stagger';
    return enemy.groundSpeed > 0.15 ? 'move' : 'idle';
  }

  update(
    dt: number,
    elapsed: number,
    player: THREE.Vector3,
    playerAlive: boolean,
    camera: THREE.Camera,
  ): void {
    this.time = elapsed;
    this.near.copy(player);
    this.frameCount++;
    this.ambientRespawn += dt;

    this.refreshGroup(dt, player);
    this.elements?.chips.begin(elapsed);
    this.signs.begin();
    this.frame++;
    if (this.pendingCuts.length > 0) this.runCuts();
    for (const enemy of this.enemies) {
      if (enemy.dying) {
        enemy.deathTimer += dt;
        this.followCorpse(enemy);
        _motion.moving = false;
        _motion.speed = 0;
        _motion.state = 'dead';
        _motion.distance = 0;
        enemy.model.update(dt, elapsed, _motion);
        enemy.lod.update(camera.position.distanceTo(enemy.pos));
        if (enemy.model.ashPoint && !enemy.dummy && enemy.model.root.visible) {
          this.burning = enemy.model;
          const tint = enemy.kind === 'wisp';
          if (this.deathFx.shed(dt, enemy.deathTimer / (enemy.model.slow ?? 1), enemy.model.height, tint, this.ashFrom, _v1)) this.vfx.smoulder(_v1, enemy.model.height);
        }
        if (enemy.deathTimer > (enemy.model.lasts ?? 1.65)) {
          this.releaseCorpse(enemy);
          this.scars.detach(enemy.model.root);
          enemy.model.dispose();
          this.group.remove(enemy.model.root);
        }
        continue;
      }

      if (!enemy.alive) continue;
      if (enemy.fighter) {
        this.stepFighter(enemy, enemy.fighter, dt);
        this.updateSign(enemy, camera, dt);
        continue;
      }
      _prev.copy(enemy.pos);

      if (enemy.freezeTimer > 0) {
        enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt);
        enemy.lod.update(camera.position.distanceTo(enemy.pos));
        this.updateSign(enemy, camera, dt);
        continue;
      }
      if (enemy.frozen) {
        // #77: held by ice, pose and all; caught in the air, it drops.
        if (enemy.airHeight > 0) {
          enemy.airVelocity = Math.min(0, enemy.airVelocity) - 20 * dt;
          enemy.airHeight = Math.max(0, enemy.airHeight + enemy.airVelocity * dt);
          if (enemy.airHeight === 0) enemy.airVelocity = 0;
          enemy.launched = false;
        }
        enemy.pos.y = this.world.heightAt(enemy.pos.x, enemy.pos.z) + enemy.airHeight;
        enemy.model.root.position.copy(enemy.pos);
      enemy.model.root.position.y -= this.world.sunkAt(enemy.pos);
        if (enemy.flashTimer > 0) {
          // Only long enough for a blow's white flash to leave the model.
          enemy.flashTimer = Math.max(0, enemy.flashTimer - dt);
          _motion.moving = false;
          _motion.speed = 0;
          _motion.state = 'stagger';
          _motion.stateTime = 0;
          _motion.distance = camera.position.distanceTo(enemy.pos);
          enemy.model.update(dt, elapsed, _motion);
        }
        enemy.lod.update(camera.position.distanceTo(enemy.pos));
        this.updateSign(enemy, camera, dt);
        continue;
      }

      if (enemy.knockTimer > 0) {
        enemy.pos.x += enemy.knockVX * dt;
        enemy.pos.z += enemy.knockVZ * dt;
        const damping = Math.exp(-3.2 * dt);
        enemy.knockVX *= damping;
        enemy.knockVZ *= damping;
        enemy.knockTimer = Math.max(0, enemy.knockTimer - dt);
      }
      const hovering = (Boolean(enemy.dummy && enemy.dummy.config.hover > 0) || enemy.kind === 'flyer');
      if (enemy.broken > 0) enemy.broken = Math.max(0, enemy.broken - dt);
      enemy.unstunnable = Math.max(0, enemy.unstunnable - dt);
      if (enemy.stunned > 0) {
        enemy.stunned = Math.max(0, enemy.stunned - dt);
        enemy.staggerTimer = Math.max(enemy.staggerTimer, enemy.stunned);
        if (enemy.stunned === 0 && !enemy.dummy) enemy.unstunnable = STUN.rest;
      }
      const dizzy = this.dizzy(enemy);
      if (!hovering && (enemy.airHeight > 0 || enemy.airVelocity !== 0)) {
        enemy.airVelocity -= 20 * dt;
        enemy.airHeight += enemy.airVelocity * dt;
        if (enemy.airHeight <= 0) {
          enemy.airHeight = 0;
          enemy.airVelocity = 0;
        }
      }
      const staggered = enemy.staggerTimer > 0;
      if (staggered) enemy.staggerTimer = Math.max(0, enemy.staggerTimer - dt);

      enemy.flashTimer = Math.max(0, enemy.flashTimer - dt);
      enemy.attackTimer = Math.max(0, enemy.attackTimer - dt);
      enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
      if (enemy.slowTimer === 0) enemy.slowFactor = 1;
      // Dummies keep their own idle-based poise regen (updateDummy).
      if (enemy.staggerTimer <= 0 && !enemy.dummy) {
        enemy.poise = Math.min(enemy.maxPoise, enemy.poise + enemy.maxPoise * 0.22 * dt);
      }

      const toPlayer = distanceXZ(enemy.pos, player);
      if (!enemy.forcedAggro && !enemy.aggro && playerAlive && toPlayer < enemy.detection && !this.held) {
        enemy.aggro = true;
      }
      if (!playerAlive || (this.held && !enemy.dummy && !enemy.forcedAggro)) enemy.aggro = false;
      if (!enemy.forcedAggro && enemy.aggro && toPlayer > 28) {
        enemy.aggro = false;
        enemy.state = 'idle';
      }

      let moving = false;
      let speed = enemy.speed * Math.min(enemy.slowFactor, enemy.statusSlow);

      if (enemy.dummy) {
        const motion = this.updateDummy(enemy, dt, player, playerAlive);
        moving = motion.moving;
        speed = motion.speed;
      } else {
        this.updateHollow(enemy, dt, elapsed, player, playerAlive, toPlayer, staggered);
      }

      this.resolveMove(enemy, _prev);
      enemy.pos.y = this.world.heightAt(enemy.pos.x, enemy.pos.z) + enemy.airHeight;
      enemy.model.root.position.copy(enemy.pos);
      enemy.model.root.position.y -= this.world.sunkAt(enemy.pos);
      enemy.model.root.rotation.y = enemy.facing;
      enemy.model.root.rotation.x = THREE.MathUtils.damp(enemy.model.root.rotation.x, 0, 10, dt);
      enemy.model.root.scale.y = THREE.MathUtils.damp(enemy.model.root.scale.y, 1, 8, dt);
      const camDistance = camera.position.distanceTo(enemy.pos);
      if (enemy.dummy) {
        // It reels on its post.
        const reel = Math.min(1, dizzy * 3) * 0.07;
        enemy.model.root.rotation.z = Math.sin(elapsed * 4.2) * reel;
        if (reel > 0) enemy.model.root.rotation.x = Math.cos(elapsed * 4.2) * reel;
        enemy.model.update(dt, elapsed, { moving, speed });
      }
      else {
        // Gait follows the ground actually covered (no foot sliding), knockback excluded.
        const covered = Math.hypot(enemy.pos.x - _prev.x, enemy.pos.z - _prev.z) / Math.max(dt, 1e-4);
        enemy.groundSpeed = enemy.knockTimer > 0 || staggered ? 0 : covered;
        // Launched: airborne, then a knockdown on landing (#15).
        if (enemy.kind !== 'flyer' && enemy.airHeight > 0.6) enemy.launched = true;
        if (enemy.launched && enemy.airHeight <= 0) {
          enemy.launched = false;
          enemy.knockdown = enemy.kind === 'warden' ? 0 : 1.1;
          enemy.staggerTimer = Math.max(enemy.staggerTimer, enemy.knockdown);
        }
        enemy.knockdown = Math.max(0, enemy.knockdown - dt);
        enemy.splatTimer = Math.max(0, enemy.splatTimer - dt);
        _motion.moving = enemy.groundSpeed > 0.15;
        _motion.speed = enemy.groundSpeed;
        _motion.state = this.visualState(enemy, staggered);
        _motion.stateTime = enemy.phaseTime;
        _motion.windup = this.tune(enemy).windup;
        _motion.backward = enemy.backward;
        _motion.distance = camDistance;
        _motion.dizzy = Math.min(1, dizzy * 3);
        enemy.model.update(dt, elapsed, _motion);
      }
      enemy.lod.update(camDistance);

      this.updateSign(enemy, camera, dt);
    }
    this.elements?.chips.end();
    this.signs.end();

    this.deathFx.update(dt, elapsed, player);
    this.scars.update(dt);
    this.projectiles.update(dt, player, playerAlive, (x, z) => this.world.heightAt(x, z), (damage, at, by) => this.damagePlayer(damage, false, at, undefined, 'archer', by), this.elements);

    // Hazards tick after enemies, before cleanup.
    for (const hazard of this.hazards) {
      hazard.timer += dt;
      const progress = THREE.MathUtils.clamp(hazard.timer / hazard.duration, 0, 1);
      hazard.mat.uniforms.uProgress.value = progress;
      hazard.mat.uniforms.uTime.value = elapsed;

      if (!hazard.exploded && progress >= 1) {
        hazard.exploded = true;
        if (hazard.mark && hazard.owner) {
          this.markGoesOff(hazard, hazard.mark, hazard.owner, player, playerAlive);
          continue;
        }
        this.vfx.impact(
          _v2.set(hazard.pos.x, hazard.pos.y + 0.25, hazard.pos.z),
          hazard.heavy ? 0xff7b55 : 0xffb37c,
          hazard.radius * 0.55,
        );
        const attack = hazard.owner ? attackIdOf(hazard.owner) : 'dummy';
        // #77: a wall between the hero and the middle of the slam takes it.
        const sheltered = distanceXZ(player, hazard.pos) > 0.8 && Boolean(this.elements?.sheltered(hazard.pos, player, attack, false));
        this.elements?.slam(attack, hazard.owner?.id ?? 1, hazard.pos, hazard.radius);
        if (sheltered) continue;
        if (playerAlive && distanceXZ(player, hazard.pos) <= hazard.radius) {
          this.damagePlayer(hazard.damage, hazard.heavy, hazard.pos, hazard.owner, attack);
        } else if (playerAlive && distanceXZ(player, hazard.pos) <= hazard.radius + 6) {
          this.events.onNearMiss?.(hazard.pos, hazard.radius, hazard.owner);
        }
      }
    }

    for (const bolt of this.pendingBolts) {
      bolt.timer -= dt;
      if (!bolt.shot) continue;
      const k = THREE.MathUtils.clamp(1 - bolt.timer / bolt.flight, 0, 1);
      _v2.set(bolt.target.x, bolt.target.y + 1.1, bolt.target.z);
      this.elements?.carry(bolt.shot, _v1.lerpVectors(bolt.from, _v2, k));
    }
    const expiredBolts = this.pendingBolts.filter((bolt) => bolt.timer <= 0);
    for (const bolt of expiredBolts) {
      const left = bolt.shot && this.elements ? this.elements.strengthOf(bolt.shot) : 1;
      this.elements?.end(bolt.shot);
      if (left <= 0) continue;
      this.vfx.impact(_v2.set(bolt.target.x, bolt.target.y + 1, bolt.target.z), 0x8ef3e2, 0.5);
      if (playerAlive && distanceXZ(player, bolt.target) <= bolt.radius) {
        this.damagePlayer(bolt.damage * left, false, bolt.target, undefined, 'wisp', bolt.owner);
      }
    }
    this.pendingBolts = this.pendingBolts.filter((bolt) => bolt.timer > 0);

    for (const hazard of this.hazards.filter((entry) => entry.exploded)) {
      this.disposeHazard(hazard);
    }
    this.hazards = this.hazards.filter((hazard) => !hazard.exploded);

    this.enemies = this.enemies.filter((enemy) => {
      if (enemy.dying && enemy.deathTimer > (enemy.model.lasts ?? 1.65)) return false;
      return true;
    });

    // Respawning keeps the meadow feeling inhabited after the player has wandered.
    if (this.ambientEnabled && this.ambientRespawn > 38 && !this.enemies.some((enemy) => enemy.groupId === 'ambient' && enemy.alive)) {
      this.ambientRespawn = 0;
      this.spawnAmbient();
    }
  }

  /** #250: health bar, name and ring; over them the status chips (#77). */
  private updateSign(enemy: Enemy, camera: THREE.Camera, dt: number): void {
    const top = enemy.pos.y + enemy.model.height + 0.3;
    const distance = camera.position.distanceTo(enemy.pos);
    const scale = signScale(distance);
    const named = !enemy.dummy && !enemy.fighter;
    const { sign } = enemy;
    if (sign) {
      const ratio = THREE.MathUtils.clamp(enemy.hp / enemy.maxHp, 0, 1);
      const hurt = enemy.hp < enemy.maxHp;
      const fight = enemy.aggro || hurt || this.selected === enemy;
      const share = signShare(distance, fight);
      const strong = enemy.elite || enemy.kind === 'golem';
      // A dummy is no enemy: its bar comes with the first blow, as ever.
      if (ratio > 0.001 && (fight || named)) {
        this.signs.bar(enemy.pos.x, top, enemy.pos.z, scale, ratio, strong ? 1.15 : 0.92, named ? enemyName(enemy) : null, enemy.dummy ? 'dummy' : strong ? 'strong' : 'plain', share, this.selected === enemy || (fight && distance < SEEN.through));
      }
      if (named && share > 0) {
        sign.fight = THREE.MathUtils.damp(sign.fight, fight ? 1 : 0, 5, dt);
        this.layRing(enemy, sign);
        this.signs.ring(enemy.pos.x, sign.y, enemy.pos.z, enemy.radius + 0.3, sign.slopeX, sign.slopeZ, share * (0.55 + 0.45 * sign.fight));
      }
    }
    // Heroes have a row of their own (`HeadRow`). Over the sign as the eye sees it, from above too.
    if (!enemy.fighter) {
      _up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar((named ? SIGN.height : 0.12) * scale + 0.16).add(enemy.pos);
      this.elements?.chips.add(enemy.elements, _up.x, _up.y + top - enemy.pos.y, _up.z, this.dizzy(enemy) / STUN.full, enemy.slowFactor < 0.95 && enemy.slowTimer > 0);
    }
  }

  /** The ground under an enemy, measured again once it has gone a step. */
  private layRing(enemy: Enemy, sign: EnemySign): void {
    const { x, z } = enemy.pos;
    const dx = x - sign.x;
    const dz = z - sign.z;
    if (dx * dx + dz * dz < 0.04) return;
    const reach = enemy.radius + 0.3;
    const at = (ox: number, oz: number): number => this.world.heightAt(x + ox, z + oz);
    const [east, west, south, north] = [at(reach, 0), at(-reach, 0), at(0, reach), at(0, -reach)];
    sign.x = x;
    sign.z = z;
    sign.y = Math.max(at(0, 0), (east + west + south + north) / 4);
    // Beside an edge the ring stays on the side it stands on.
    sign.slopeX = THREE.MathUtils.clamp((east - west) / (2 * reach), -1, 1);
    sign.slopeZ = THREE.MathUtils.clamp((south - north) / (2 * reach), -1, 1);
  }

  dispose(): void {
    this.clearAllEnemies(true);
    this.deathFx.dispose();
    this.scars.dispose();
    this.signs.dispose();
    this.projectiles.dispose();
    this.hazardGeo.dispose();
    this.laneGeo.dispose();
    this.scene.remove(this.group);
  }
}
