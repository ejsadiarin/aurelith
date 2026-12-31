import type { Matter } from '../audio/matter';
/**
 * Shared types, constants, math helpers and pooled vectors for the Game
 * subsystem chain (#3). No DOM or game state lives here.
 */
import type { StoreId } from '../game/stores';
import type { ShotPath } from '../game/aimPath';
import * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import type { HitWeight } from './events';
import type { ClassId, HeroId, ShrineId } from '../game/types';
import { TIDAL_FORMS } from '../game/content';
import type { Shot } from '../combat/elements/clash';
import type { ArrowGround } from '../visuals/vfx/arts/arrowArts';

export type GameMode = 'title' | 'intro' | 'arrival' | 'playing' | 'dead' | 'victory';

export type QualityPreset = 'low' | 'med' | 'high';

export interface GameOptions {
  /** Run the first-launch benchmark that picks a graphics preset (#9). */
  autoDetect?: boolean;
  /** Show the perf HUD (`?debug=1`). */
  debugHud?: boolean;
  /** Fixed render-scale preset (`?quality=low|med|high`). */
  quality?: QualityPreset;
  /** Seed gameplay RNG before the world is built. */
  seed?: number;
  /** Boot muted (`?mute=1`). */
  muted?: boolean;
}

export interface GameStateSnapshot {
  mode: GameMode;
  fps: number;
  frameMs: number;
  p50: number;
  p95: number;
  drawCalls: number;
  triangles: number;
  player: {
    pos: { x: number; y: number; z: number };
    hp: number;
    maxHp: number;
    focus: number;
    maxFocus: number;
    xp?: number;
    level: number;
    classId: ClassId | null;
    heroId: HeroId | null;
  } | null;
  enemies: Array<{
    id: number;
    kind: string;
    pos: { x: number; y: number; z: number };
    hp: number;
    maxHp: number;
    state: string;
  }>;
  cooldowns: Record<string, number>;
  /** Seconds of Tidal Breathing left (0 outside the stance). */
  tidal: number;
  timeScale: number;
  seed: number;
  zone: 'valley' | 'training';
  /** Skinned hero rig and AnimGraph state (#10). */
  hero: Record<string, unknown>;
  locomotion: {
    speed: number;
    vx: number;
    vz: number;
    heading: number;
    facing: number;
    gait: string;
    pivoting: boolean;
    airborne: boolean;
    jumpHeight: number;
    windup: number;
    squash: number;
    lean: number;
    dashing: boolean;
    flying: boolean;
    /** #163: on the wind with jump held. */
    gliding: boolean;
    /** A ledge pull-up in progress (#53). */
    mantling: boolean;
  };
  paused: boolean;
  inCombat: boolean;
}

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  p50: number;
  p95: number;
  worst: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  heapMb: number | null;
  samples: number;
}

export interface PendingStrike {
  timer: number;
  kind: 'single' | 'area';
  center: THREE.Vector3;
  radius: number;
  /** #89: hits along this line instead of the radius (a spear's thrust). */
  line?: { from: THREE.Vector3; to: THREE.Vector3; width: number };
  baseDamage: number;
  color: number;
  heavy: boolean;
  enemy?: Enemy;
  crit?: boolean;
  scale?: number;
  frame?: 'hit' | 'heavy' | 'critical' | 'magic';
  nova?: boolean;
  craterRadius?: number;
  craterDepth?: number;
  /** #69: a shot that met nothing: no impact where it ran out. */
  whiff?: boolean;
  /** #96: reaches in 3D (a burst that may be in the air). */
  sphere?: boolean;
  /** A thrown projectile's blast: keep the crater off the hero's footing. */
  spareCaster?: boolean;
  /** Ability id reported on the hit bus (defaults to `strike`). */
  source?: string;
  /** #15: explicit hit weight (combo steps). */
  weight?: HitWeight;
  /** #77: the bolt or orb that carries it: nothing lands if it was stopped on the way. */
  shot?: Shot | null;
  /** #109: the arrow that carries it (`vfx.arrows`), and what it goes into when it meets no body. */
  arrow?: number;
  ground?: ArrowGround;
  /** #153: what a basic shot goes into when it meets no body. */
  into?: Matter;
  /** #153: a basic swing: the way it goes, how far the weapon reaches, and whether it comes down on the ground. */
  swing?: { facing: number; reach: number; down: boolean };
  /** #77: charge ratio of the art (clash power). */
  charge?: number;
  /** #77: damage of an orb that goes off early, against a wall. */
  fullDamage?: number;
}

export interface PendingArt {
  timer: number;
  fire: () => void;
}

export interface ClickRipple {
  mesh: THREE.Mesh;
  timer: number;
  duration: number;
}

export interface PendingBeam {
  timer: number;
  /** #96: the flight the preview showed. */
  path: ShotPath;
  damage: number;
}

export interface PendingNova {
  timer: number;
  radius: number;
  damage: number;
}

export interface InteractTarget {
  /** #236: which find lies there. */
  find?: string;
  kind: 'shrine' | 'crown' | 'restore' | 'loot' | 'pet' | 'stall' | 'market' | 'find' | 'talk' | 'door' | 'sit' | 'lie' | 'rise' | 'store' | 'order';
  /** #284: which shop's wares. */
  store?: StoreId;
  shrine?: ShrineId;
  /** #58: the ground pile to take. */
  lootId?: number;
  label: string;
  distance: number;
  /** #233: who of Lastlight's folk (`FOLK`). */
  folk?: number;
}

export const INTRO_DURATION = 3.25;
/** Live walk bounds for the current zone. */
import { WALK_BOUNDS } from '../world/bounds';
export { WALK_BOUNDS as PLAYER_BOUNDS } from '../world/bounds';
/** The whole walkable world (#136), out over the sea too; at least the old valley's reach. */
export const FLIGHT_BOUNDS = {
  get minX(): number { return Math.min(-300, WALK_BOUNDS.xMin); },
  get maxX(): number { return Math.max(300, WALK_BOUNDS.x); },
  get minZ(): number { return Math.min(-300, WALK_BOUNDS.zMin); },
  get maxZ(): number { return Math.max(300, WALK_BOUNDS.zMax); },
  ceiling: 128,
};
export const FLIGHT_COLOR = 0xd8f7ff;
/** Zoltraak: white light with a deep blue-violet edge. */
export const ARCANE = 0x5b57ff;
export const VOID = 0x8a4dff;
export const AZURE = 0x4adfff;
export const TIDE = 0x6fd8ee;
export const STORM = 0xbfe9ff;
export { CHARGE_MAX } from '../game/aimShapes';
/** #57: in the stance the skill keys and 5–8 cast the eleven forms (defaults; rebindable); the Breath key releases it. */
export const TIDAL_FORM_TOTALS = TIDAL_FORMS.map((form) => form.cooldown);
export const TIDAL_FORM_KEYS: Record<string, number> = {
  KeyQ: 0,
  KeyE: 1,
  KeyR: 2,
  KeyF: 3,
  KeyZ: 4,
  KeyX: 5,
  KeyC: 6,
  Digit1: 7,
  Digit2: 8,
  Digit3: 9,
  Digit4: 10,
};
export const _vecA = new THREE.Vector3();
export const _vecB = new THREE.Vector3();
export const _vecC = new THREE.Vector3();
export const _vecD = new THREE.Vector3();
export const _screen = new THREE.Vector3();

export function smoothstep(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function distanceXZ(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function distanceToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 0.0001 ? ((px - ax) * dx + (pz - az) * dz) / lengthSq : 0;
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * clamped), pz - (az + dz * clamped));
}

export function hexColor(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/** Frame-rate independent angular damping along the shortest arc. */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const delta = ((target - current + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

export function parseShrineGroup(groupId: string): ShrineId | null {
  if (!groupId.startsWith('shrine:')) return null;
  const id = groupId.slice('shrine:'.length);
  if (id === 'verdant' || id === 'tide' || id === 'sun') return id;
  return null;
}


export const RARITY_INDEX: Record<string, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};
