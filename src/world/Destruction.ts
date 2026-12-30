import { COURT, courtDistance } from './court';
import { mark } from './anime/made';
import { gust } from './anime/gust';
import { Scars } from './terrain/Scars';
import { rand } from '../core/rng';
import type { StrokeSample } from '../destruction/SliceField';
import * as THREE from 'three';
import { withRockGrain } from './rockGrain';
import { seatFoot, withSoftEdges } from './softShade';
import { leavesFor } from './foliage';
import { PAL } from './palette';
import type { OpenCut, Terrain } from './Terrain';
import { isUpright, type CutBlade } from '../destruction/cutBlade';
import { DebrisField } from './Debris';
import { LAYER, SLIGHT, type Physics, type Rapier } from '../physics/Physics';
import {
  MeshBuilder,
  takeSolids,
  drumGeometry,
  wornRock,
  taperedLimbGeometry,
  trs,
} from './geometry';
import { distToSegment, hash1, hash3, mulberry32, smoothstep, TAU } from './noise';
import { SliceField, type Interior } from '../destruction/SliceField';
import { Structures } from '../destruction/Structures';
import { wholeSoup } from '../destruction/Slicer';
import type { VoxelTerrain } from './VoxelTerrain';
import type { ScatterDamage, ScatterHost } from './scatter/ScatterField';
import type { ScatterKind } from './scatter/rules';
import { isVillageKind, PREFABS, type VillageKind } from './village/prefabs';

/** Debris for a cut or a dissolving piece, by interior (#21). */
const VOXEL_DEBRIS = [0xe6d4b4, 0xd5bd98, 0xf3e7cf, 0xb39676];
const COURT_CHIPS = [0x4a4440, 0x5e5650, 0x38343a, 0x6b5a50];
const SLICE_DEBRIS: Record<Interior, { colors: number[]; material: 'wood' | 'stone' | 'earth' | 'leaf' }> = {
  wood: { colors: [0xd9b07a, 0xa36c3c, 0x6d5243], material: 'wood' },
  stone: { colors: [PAL.stone, PAL.stoneWarm, PAL.stoneLight], material: 'stone' },
  thatch: { colors: [0xd8b860, 0xb48e3e, 0x8a6a3a], material: 'leaf' },
  foliage: { colors: [PAL.leafGreen, PAL.leafOlive, PAL.leafGold], material: 'leaf' },
  earth: { colors: [PAL.soil, 0x8d6b49, PAL.stone], material: 'earth' },
  // A cut Hollow's halves go to ash (#60).
  hollow: { colors: [0x2c2630, 0x4a3c44, 0xd8692c], material: 'leaf' },
  // Frost Nova's spikes (#77).
  ice: { colors: [0xdff5ff, 0xa9dff2, 0x7cc4e4], material: 'stone' },
};
/** Sliced pieces alive per debris cap: Low 40 / Med 80 / High 150 / Ultra 250 (#21). */
export function sliceBudgetFor(debrisCap: number): number {
  const xs = [120, 250, 400, 700];
  const ys = [40, 80, 150, 250];
  if (debrisCap <= xs[0]) return Math.max(12, Math.round((ys[0] * debrisCap) / xs[0]));
  for (let i = 1; i < xs.length; i++) {
    if (debrisCap <= xs[i]) return Math.round(ys[i - 1] + ((ys[i] - ys[i - 1]) * (debrisCap - xs[i - 1])) / (xs[i] - xs[i - 1]));
  }
  return Math.min(300, Math.round(ys[3] + ((debrisCap - xs[3]) * 50) / 100));
}

const PROP_INTERIOR: Record<LegacyKind, Interior> = { tree: 'wood', hut: 'wood', boulder: 'stone', pillar: 'stone', wall: 'stone', slab: 'stone' };

type LegacyKind = 'tree' | 'boulder' | 'pillar' | 'hut' | 'wall' | 'slab';
/** Valley and Grounds props, plus Emberwick's buildings and street props (#24). */
export type DestructibleKind = LegacyKind | VillageKind;
/** How a prop breaks and what it throws: the legacy kinds, or a small street `prop` (#24). */
type PropStyle = LegacyKind | 'prop';

export interface DestructionEvent {
  kind: 'propHit' | 'propBreak' | 'crater';
  x: number;
  y: number;
  z: number;
  color: number;
  dustColor: number;
  scale: number;
  shake: number;
  shakeDuration: number;
  kick: number;
  big: boolean;
  material: 'wood' | 'leaf' | 'stone' | 'thatch' | 'earth';
  /** #22: a landing thud: dust and a little shake, no impact feedback or hit-stop. */
  quiet?: boolean;
  /** #107: ground or rock opened by a slash, one of many in a row: it shakes and sounds, the screen doesn't flash. */
  slash?: boolean;
  /** #24: Emberwick's chapel bell came down with its belfry (it tolls). */
  bell?: boolean;
  /** #24: a lantern fell: a small cosmetic fire burns out where it lies. */
  fire?: boolean;
}

/** #100: destruction that travels; `step` takes metres along the flight and says whether ground moved. */
export interface Erasure {
  step(from: number, to: number): boolean;
}

export interface DestructionOptions {
  heavy?: boolean;
  color?: number;
  craterRadius?: number;
  craterDepth?: number;
  /** Depth of a carved slash; falls back to craterDepth, then 0.55. */
  cutDepth?: number;
  /** Extra forward push applied to debris, for directional arts. */
  pushX?: number;
  pushZ?: number;
  /** #21: also slice what the line crosses (cuts fall away from `from`). */
  slice?: { from: { x: number; z: number }; width?: number; blade?: CutBlade };
  /** #23: bore a tunnel of this radius at height y along the path through voxel formations. */
  tunnel?: { y: number; radius: number; path?: ReadonlyArray<{ x: number; y: number; z: number }> };
  /**
   * The caster's footing: a projectile or beam fired from here never digs out
   * the ground under the hero. Trenches fade to nothing inside `inner` (full
   * depth by `outer`), craters shrink to stay clear of it, and a tunnel near
   * the hero keeps its floor at the hero's feet (`y`).
   */
  spare?: Footing;
}

/** Where the caster stands (see `DestructionOptions.spare`). */
export interface Footing {
  x: number;
  y: number;
  z: number;
  /** Untouched radius (m); default `FOOTING_INNER`. */
  inner?: number;
  /** Full effect from this radius (m); default `FOOTING_OUTER`. */
  outer?: number;
}

export const FOOTING_INNER = 1.6;
export const FOOTING_OUTER = 4;
/** A crater's lip reaches past its radius. */
const CRATER_REACH = 1.3;
/** The footing a blast centred on the hero keeps: smaller than a projectile's, so the ring reads. */
export const RING_INNER = 0.9;
export const RING_OUTER = 1.7;
/** How far a ring crater reaches past the footing at least (m). */
const RING_WIDTH = 1.8;

/**
 * #66: when a blast is centred on the caster (inside its footing), the footing
 * it keeps (tighter than a projectile's): the crater becomes a ring around it.
 */
export function ringAround(spare: Footing | undefined, x: number, z: number): Footing | null {
  if (!spare) return null;
  if (Math.hypot(x - spare.x, z - spare.z) >= (spare.inner ?? FOOTING_INNER)) return null;
  return { x: spare.x, y: spare.y, z: spare.z, inner: RING_INNER, outer: RING_OUTER };
}

/**
 * The largest crater radius at (x, z) that stays clear of the footing: the
 * wanted radius when far enough, smaller near it, 0 when no crater fits.
 */
export function spareCraterRadius(spare: Footing | undefined, x: number, z: number, radius: number, min = 1.2): number {
  if (!spare) return radius;
  const room = (Math.hypot(x - spare.x, z - spare.z) - (spare.inner ?? FOOTING_INNER)) / CRATER_REACH;
  if (room >= radius) return radius;
  return room >= min ? room : 0;
}

export interface BreakableTarget {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface Placement {
  kind: DestructibleKind;
  variant: number;
  x: number;
  z: number;
  scale: number;
  yaw: number;
  seed: number;
}

export const VALLEY_PLACEMENTS: Placement[] = [
  // The first ruin is visible from the spawn: a broken round cottage to the west.
  { kind: 'hut', variant: 0, x: -13.8, z: 19.0, scale: 1, yaw: 0.55, seed: 2101 },
  { kind: 'hut', variant: 1, x: -21.5, z: -36.5, scale: 0.9, yaw: -0.7, seed: 2117 },
  // Standalone trees in the clearing, along the road and near the shrines.
  { kind: 'tree', variant: 0, x: 6.2, z: 3.6, scale: 1.02, yaw: 0.4, seed: 2203 },
  { kind: 'tree', variant: 1, x: -8.5, z: 24.5, scale: 0.94, yaw: 1.3, seed: 2213 },
  { kind: 'tree', variant: 2, x: 10.8, z: 21.0, scale: 0.86, yaw: 2.1, seed: 2221 },
  { kind: 'tree', variant: 0, x: -16.5, z: 5.5, scale: 0.88, yaw: 4.0, seed: 2237 },
  { kind: 'tree', variant: 1, x: 7.5, z: -12.5, scale: 0.9, yaw: 0.8, seed: 2243 },
  // Boulders: one right at the player's feet, others framing the clearing/road.
  { kind: 'boulder', variant: 0, x: -3.6, z: 7.6, scale: 1.0, yaw: 0.2, seed: 2309 },
  { kind: 'boulder', variant: 1, x: 4.6, z: 18.4, scale: 1.15, yaw: 1.7, seed: 2311 },
  { kind: 'boulder', variant: 2, x: -17.0, z: 25.0, scale: 1.2, yaw: 3.4, seed: 2333 },
  { kind: 'boulder', variant: 0, x: 19.5, z: -1.0, scale: 0.9, yaw: 2.5, seed: 2341 },
  // Broken columns along the pilgrim road and the sun steps.
  { kind: 'pillar', variant: 0, x: -5.2, z: 22.5, scale: 1.0, yaw: 0.2, seed: 2401 },
  { kind: 'pillar', variant: 1, x: 11.0, z: -9.0, scale: 0.95, yaw: 1.1, seed: 2411 },
  { kind: 'pillar', variant: 2, x: -20.0, z: -48.5, scale: 1.05, yaw: 2.7, seed: 2417 },
  { kind: 'pillar', variant: 0, x: 33.5, z: 16.0, scale: 0.9, yaw: 0.85, seed: 2423 },
];

const MAX_PATH_POINTS = 48;
const _pathT = [0];

/** Finite, deduplicated and point-bounded copy of a drawn path. */
function cleanPath(points: Array<{ x: number; z: number }>): Array<{ x: number; z: number }> {
  const raw: Array<{ x: number; z: number }> = [];
  for (const p of points) {
    if (raw.length >= 512) break;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const last = raw[raw.length - 1];
    if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.05) continue;
    raw.push({ x: p.x, z: p.z });
  }
  if (raw.length <= MAX_PATH_POINTS) return raw;

  // Resample rather than truncate: a dense gesture must still reach its
  // endpoint for props, scorch and debris, matching the terrain cut.
  const lengths = [0];
  for (let i = 1; i < raw.length; i++) {
    lengths.push(
      lengths[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z),
    );
  }
  const total = lengths[lengths.length - 1];
  if (total < 1e-5) return [raw[0]];
  const out: Array<{ x: number; z: number }> = [];
  let segment = 0;
  for (let i = 0; i < MAX_PATH_POINTS; i++) {
    const target = (total * i) / (MAX_PATH_POINTS - 1);
    while (segment < raw.length - 2 && lengths[segment + 1] < target) segment++;
    const span = lengths[segment + 1] - lengths[segment];
    const t = span > 1e-6 ? (target - lengths[segment]) / span : 0;
    out.push({
      x: raw[segment].x + (raw[segment + 1].x - raw[segment].x) * t,
      z: raw[segment].z + (raw[segment + 1].z - raw[segment].z) * t,
    });
  }
  return out;
}

function pathLength(points: Array<{ x: number; z: number }>): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return total;
}

function pointAlongPath(
  points: Array<{ x: number; z: number }>,
  t: number,
): { x: number; z: number } {
  if (points.length === 0) return { x: 0, z: 0 };
  if (points.length === 1) return points[0];
  const target = THREE.MathUtils.clamp(t, 0, 1) * pathLength(points);
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const seg = Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    if (travelled + seg >= target) {
      const f = seg > 1e-6 ? (target - travelled) / seg : 0;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * f,
        z: points[i - 1].z + (points[i].z - points[i - 1].z) * f,
      };
    }
    travelled += seg;
  }
  return points[points.length - 1];
}

interface Prop {
  kind: DestructibleKind;
  style: PropStyle;
  /** Stands as members (#22): huts and Emberwick's buildings (#24). */
  building: boolean;
  interior: Interior;
  sound: 'wood' | 'stone' | 'thatch';
  /** Windmill sails (#24): spin while the building stands. */
  rotor: THREE.Mesh | null;
  /** The chapel bell has rung for this collapse (#24). */
  tolled: boolean;
  variant: number;
  scale: number;
  seed: number;
  x: number;
  z: number;
  yaw: number;
  radius: number;
  height: number;
  maxHp: number;
  hp: number;
  stage: number;
  mesh: THREE.Mesh;
  rubble: THREE.Mesh;
  debrisColors: number[];
  debrisCount: number;
  dustColor: number;
  accent: number;
  hitTime: number;
  hitTilt: number;
  hitWobble: number;
  alive: boolean;
  /** A house from Blender: its own triangles block the way. */
  shell?: { points: Float32Array; index: Uint32Array };
  /** Small things only wear their Blender model: this, their closed parts, is what breaks. */
  core?: THREE.BufferGeometry;
  /** World-space collision hulls (#5); empty for trees (trunk cylinder instead). */
  solids: Float32Array[];
  colliders: Rapier.Collider[];
  /** Takes back those not made yet. */
  waiting?: () => void;
  /** A queued slice owns it (#21). */
  reserved: boolean;
  /** Its slice-field source index (#21/#22). */
  sliceIndex: number;
  /** A building promoted into members (#22): blows go to its structure. */
  structural: boolean;
}

/** Where a blow lands on a prop (#22): fracture seeds, push, structural falloff. */
const _at = { x: 0, y: 0, z: 0 };

const _moss = new THREE.Color(PAL.moss);
const _stoneLight = new THREE.Color(PAL.stoneLight);
const _ash = new THREE.Color(0x2f2922);
const _leafDeep = new THREE.Color(PAL.leafDeep);
const _leafBright = new THREE.Color(PAL.leafGold);
const _blossomDeep = new THREE.Color(PAL.blossomDeep);
const _blossomBright = new THREE.Color(PAL.blossomPale);
const _oliveDeep = new THREE.Color(PAL.leafGreen);
const _oliveBright = new THREE.Color(PAL.grassGold);

const LEAF_PALETTES: THREE.Color[][] = [
  [new THREE.Color(PAL.blossom), new THREE.Color(PAL.blossomPale), new THREE.Color(PAL.blossomDeep)],
  [new THREE.Color(PAL.leafOlive), new THREE.Color(PAL.leafGold), new THREE.Color(PAL.leafAmber)],
  [new THREE.Color(PAL.leafGreen), new THREE.Color(PAL.leafOlive), new THREE.Color(PAL.leafDeep)],
];

function mossPaint(c: THREE.Color, n: THREE.Vector3, center: THREE.Vector3, rnd: number): void {
  const up = Math.max(0, n.y);
  const patch = smoothstep(0.34, 0.86, up * 0.72 + hash3(center.x, center.y, center.z, 17) * 0.5);
  c.lerp(_moss, patch * 0.34);
  c.lerp(_stoneLight, up * 0.12 + (rnd - 0.5) * 0.05);
  c.multiplyScalar(0.9 + up * 0.12);
}

function addLeafBlob(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  palette: THREE.Color[],
  seed: number,
  brightColor: THREE.Color,
  deepColor: THREE.Color,
): void {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vy = p.getY(i);
    const vz = p.getZ(i);
    const j = 1 + (hash3(vx, vy, vz, seed) - 0.5) * 0.32;
    p.setXYZ(i, vx * j, vy * j, vz * j);
  }
  b.add(geo, palette[0].getHex(), {
    matrix: trs(x, y, z, hash1(seed) * TAU, 0, 0, rx, ry, rz),
    variation: 0.12,
    painter: (c, n, _center, rnd) => {
      const up = Math.max(-0.4, n.y);
      c.copy(palette[(hash1(seed + rnd * 31) * palette.length) | 0]);
      c.lerp(deepColor, Math.max(0, 0.26 - up * 0.6));
      c.lerp(brightColor, Math.max(0, up * 0.5 + 0.12) * (0.6 + rnd * 0.4));
    },
  });
}

function buildTree(scale: number, variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const height = (4.8 + hash1(seed) * 0.8) * scale;
  const lean = (hash1(seed + 2) - 0.5) * 0.9;
  const lean2 = (hash1(seed + 5) - 0.5) * 0.7;
  const woodColor = variant === 0 ? 0x6d5243 : variant === 1 ? PAL.bark : PAL.barkDeep;
  const trunk = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.25, height * 0.3, lean2 * 0.25),
    new THREE.Vector3(lean * 0.45, height * 0.62, lean2 * 0.4),
    new THREE.Vector3(lean * 0.8, height * 0.9, lean2 * 0.7),
  ]);
  b.add(taperedLimbGeometry(trunk, height * 0.078, height * 0.024, 8, 6), woodColor, {
    variation: 0.15,
    painter: (c, n) => {
      c.lerp(_moss, smoothstep(0.2, 0.9, n.y) * 0.3);
      c.lerp(new THREE.Color(PAL.barkLight), Math.max(0, n.x) * 0.16);
    },
  });
  // Roots flare into the turf.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + seed * 0.1;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, height * 0.06, 0),
      new THREE.Vector3(Math.cos(a) * 0.36, 0.02, Math.sin(a) * 0.36),
      new THREE.Vector3(Math.cos(a + 0.1) * 0.72, -0.16, Math.sin(a + 0.1) * 0.72),
    ]);
    b.add(taperedLimbGeometry(curve, 0.11, 0.03, 5, 4), 0x5b4433, { variation: 0.14 });
  }

  const branchCount = 4;
  const tips: Array<[number, number, number]> = [];
  for (let i = 0; i < branchCount; i++) {
    const a = (i / branchCount) * TAU + seed;
    const startY = height * (0.5 + hash1(seed + i) * 0.16);
    const reach = height * (0.34 + hash1(seed + i * 7) * 0.16);
    const start = new THREE.Vector3(lean * 0.3, startY, lean2 * 0.3);
    const mid = new THREE.Vector3(Math.cos(a) * reach * 0.55, startY + height * 0.16, Math.sin(a) * reach * 0.55);
    const end = new THREE.Vector3(Math.cos(a) * reach, startY + height * 0.32, Math.sin(a) * reach);
    b.add(taperedLimbGeometry(new THREE.CatmullRomCurve3([start, mid, end]), height * 0.026, height * 0.006, 6, 5), woodColor, {
      variation: 0.14,
      painter: (c, n) => c.lerp(_moss, smoothstep(0.3, 0.9, n.y) * 0.3),
    });
    tips.push([end.x, end.y, end.z]);
  }
  tips.push([lean * 0.7, height * 0.96, lean2 * 0.6]);
  tips.push([lean * 0.3, height * 0.82, lean2 * 0.3]);

  const palette = LEAF_PALETTES[variant] ?? LEAF_PALETTES[2];
  const bright = variant === 0 ? _blossomBright : variant === 1 ? _leafBright : _oliveBright;
  const deep = variant === 0 ? _blossomDeep : variant === 1 ? _leafDeep : _oliveDeep;
  for (let i = 0; i < tips.length; i++) {
    const tip = tips[i];
    const blobs = 3;
    for (let k = 0; k < blobs; k++) {
      const a = hash1(seed + i * 13 + k) * TAU;
      const rr = hash1(seed + i * 17 + k + 4) * height * 0.12;
      const rx = height * (0.16 + hash1(seed + i * 19 + k) * 0.075);
      addLeafBlob(
        b,
        tip[0] + Math.cos(a) * rr,
        tip[1] + height * (0.03 + k * 0.045),
        tip[2] + Math.sin(a) * rr,
        rx,
        rx * (0.62 + hash1(seed + i * 23 + k) * 0.15),
        rx * (0.85 + hash1(seed + i + k) * 0.25),
        palette,
        seed + i * 31 + k,
        bright,
        deep,
      );
    }
  }
  // A few blossom/leaf cards catch the rim light.
  for (let i = 0; i < 12; i++) {
    const tip = tips[(i * 7) % tips.length];
    const a = hash1(seed + i * 5);
    b.add(new THREE.TetrahedronGeometry(0.1 + hash1(i + seed) * 0.1, 0), palette[i % 3].getHex(), {
      matrix: trs(
        tip[0] + (a - 0.5) * height * 0.5,
        tip[1] + (hash1(i + 4) - 0.2) * height * 0.32,
        tip[2] + (hash1(i + 9) - 0.5) * height * 0.5,
        a * TAU,
        a * 2,
        0,
      ),
      variation: 0.12,
      bakeLight: 0.12,
    });
  }
  return b.build();
}

function buildBoulder(scale: number, variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3 });
  const rnd = mulberry32(seed);
  const count = variant === 1 ? 3 : variant === 2 ? 4 : 2;
  for (let i = 0; i < count; i++) {
    const a = rnd() * TAU;
    const r = i === 0 ? 0 : 0.5 + rnd() * 0.45;
    const s = (i === 0 ? 0.9 : 0.35 + rnd() * 0.35) * scale;
    b.add(wornRock(seed + i * 17, i === 0 ? 1 : 0, 0.38), i % 3 === 0 ? PAL.stoneWarm : PAL.stone, {
      matrix: trs(
        Math.cos(a) * r * scale,
        s * 0.48,
        Math.sin(a) * r * scale,
        rnd() * TAU,
        0,
        0,
        s * (1.15 + rnd() * 0.35),
        s * (0.66 + rnd() * 0.24),
        s,
      ),
      variation: 0.14,
      painter: mossPaint,
    });
  }
  return b.build();
}

function buildPillar(scale: number, variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3 });
  const drums = variant === 2 ? 2 : 3;
  b.add(new THREE.BoxGeometry(1.35, 0.28, 1.35), PAL.stoneWarm, {
    matrix: trs(0, 0.14, 0, seed * 0.4),
    variation: 0.09,
    painter: mossPaint,
  });
  let y = 0.28;
  for (let i = 0; i < drums; i++) {
    const h = (0.7 + hash1(seed + i * 3) * 0.18) * scale;
    const rr = (0.46 - i * 0.015) * scale;
    const tilt = variant === 2 && i === drums - 1 ? 0.16 : (hash1(seed + i) - 0.5) * 0.035;
    b.add(drumGeometry(rr, h, seed + i * 11, 10, i === drums - 1 && variant !== 1), PAL.stone, {
      matrix: trs((hash1(seed + i * 5) - 0.5) * 0.08, y, (hash1(seed + i * 7) - 0.5) * 0.08, seed * 0.3 + i * 0.18, tilt, tilt * 0.6),
      variation: 0.11,
      painter: mossPaint,
    });
    y += h * 0.92;
  }
  if (variant === 0) {
    // A toppled top drum leaning against the base.
    b.add(drumGeometry(0.44 * scale, 1.0 * scale, seed + 91, 10, true), PAL.stone, {
      matrix: trs(1.05 * scale, 0.42 * scale, 0.35 * scale, 1.8, 0, 1.32),
      variation: 0.12,
      painter: mossPaint,
    });
  } else if (variant === 1) {
    b.add(new THREE.BoxGeometry(0.3, 1.15, 0.3), PAL.stoneWarm, {
      matrix: trs(-0.95 * scale, 0.22 * scale, 0.55 * scale, 0.9, 0, Math.PI / 2.15),
      variation: 0.1,
      painter: mossPaint,
    });
  } else {
    // A chunk of broken lintel at the foot.
    b.add(new THREE.BoxGeometry(1.2, 0.4, 0.55), PAL.stoneWarm, {
      matrix: trs(-0.7 * scale, 0.2 * scale, 0.65 * scale, 0.7, 0.1, 0.06),
      variation: 0.1,
      painter: mossPaint,
    });
  }
  return b.build();
}

/**
 * The mountain-slab test block (#21): an 8 m monolith of stacked, roughly
 * squared bedrock, the Training Grounds stand-in for a crag spire.
 */
function buildSlab(scale: number, _variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3 });
  const rnd = mulberry32(seed);
  const courses = [
    { y: 0, h: 2.2, w: 6.2, d: 3.6 },
    { y: 2.2, h: 2.0, w: 5.6, d: 3.2 },
    { y: 4.2, h: 1.9, w: 4.8, d: 2.9 },
    { y: 6.1, h: 1.8, w: 3.6, d: 2.4 },
  ];
  for (const c of courses) {
    // Two or three blocks per course, offset like split strata.
    const blocks = c.w > 5 ? 3 : 2;
    for (let i = 0; i < blocks; i++) {
      const w = (c.w / blocks) * (0.96 + rnd() * 0.08);
      const x = -c.w / 2 + (i + 0.5) * (c.w / blocks) + (rnd() - 0.5) * 0.12;
      const block = new THREE.BoxGeometry(w * scale, c.h * scale, c.d * scale * (0.92 + rnd() * 0.1), 1, 1, 1);
      b.add(block, i % 2 === 0 ? PAL.stone : PAL.stoneWarm, {
        matrix: trs(x * scale, (c.y + c.h / 2) * scale, (rnd() - 0.5) * 0.2 * scale, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.03),
        variation: 0.1,
        painter: mossPaint,
      });
    }
  }
  // A capstone ridge.
  b.add(wornRock(seed + 9, 1, 0.3), PAL.stone, {
    matrix: trs(0, 8.2 * scale, 0, rnd() * TAU, 0, 0, 1.8 * scale, 0.7 * scale, 1.1 * scale),
    variation: 0.12,
    painter: mossPaint,
  });
  return b.build();
}

/** A dry-stone wall bay: coursed blocks on a footing, one capstone row. */
function buildWall(scale: number, variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3 });
  const rnd = mulberry32(seed);
  const length = 3.4 * scale;
  const depth = 0.72 * scale;
  b.add(new THREE.BoxGeometry(length + 0.3, 0.26, depth + 0.24), PAL.stoneWarm, {
    matrix: trs(0, 0.13, 0),
    variation: 0.08,
    painter: mossPaint,
  });
  const courses = 4;
  let y = 0.26;
  for (let c = 0; c < courses; c++) {
    const h = (0.36 + rnd() * 0.06) * scale;
    let x = -length / 2 + (c % 2 ? 0.28 : 0);
    while (x < length / 2 - 0.12) {
      const w = Math.min(length / 2 - x, (0.62 + rnd() * 0.42) * scale);
      const missing = variant === 1 && c === courses - 1 && x > 0.4;
      if (!missing) {
        b.add(new THREE.BoxGeometry(w - 0.05, h - 0.03, depth * (0.92 + rnd() * 0.1)), rnd() > 0.5 ? PAL.stone : PAL.stoneWarm, {
          matrix: trs(x + w / 2, y + h / 2, (rnd() - 0.5) * 0.06, 0, (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.03),
          variation: 0.12,
          painter: mossPaint,
        });
      }
      x += w;
    }
    y += h;
  }
  b.add(new THREE.BoxGeometry(length * (variant === 1 ? 0.55 : 1) + 0.08, 0.16 * scale, depth + 0.14), PAL.stoneLight, {
    matrix: trs(variant === 1 ? -length * 0.22 : 0, y + 0.08 * scale, 0),
    variation: 0.07,
    painter: mossPaint,
  });
  return b.build();
}

function buildHut(scale: number, variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3 });
  const rnd = mulberry32(seed);
  if (variant === 0) {
    // Round stone-and-thatch cottage, one wall bay collapsed.
    b.add(new THREE.CylinderGeometry(2.55 * scale, 2.8 * scale, 0.52 * scale, 10, 1), PAL.stoneWarm, {
      matrix: trs(0, 0.24 * scale, 0),
      variation: 0.1,
      painter: mossPaint,
    });
    const bays = 10;
    for (let i = 0; i < bays; i++) {
      if (i === 2 || i === 3) continue; // doorway
      const a = (i / bays) * TAU + 0.16;
      const broken = i === 7 || i === 8;
      const h = (broken ? 0.55 + rnd() * 0.3 : 1.05 + rnd() * 0.6) * scale;
      b.add(new THREE.BoxGeometry(1.32 * scale, h, 0.32 * scale), i % 2 ? PAL.stone : PAL.stoneWarm, {
        matrix: trs(
          Math.cos(a) * 2.15 * scale,
          0.48 * scale + h * 0.5,
          Math.sin(a) * 2.15 * scale,
          -a - Math.PI / 2,
          0,
          (rnd() - 0.5) * 0.025,
        ),
        variation: 0.11,
        painter: mossPaint,
      });
    }
    // Timber door posts and lintel.
    const doorA = 2.5 / bays * TAU + 0.16;
    for (const off of [-0.45, 0.45]) {
      const a = doorA + off;
      b.add(new THREE.CylinderGeometry(0.11 * scale, 0.14 * scale, 2.05 * scale, 6), PAL.barkDeep, {
        matrix: trs(Math.cos(a) * 2.17 * scale, 1.05 * scale, Math.sin(a) * 2.17 * scale),
        variation: 0.12,
      });
    }
    b.add(new THREE.BoxGeometry(1.55 * scale, 0.22 * scale, 0.3 * scale), PAL.bark, {
      matrix: trs(Math.cos(doorA) * 2.2 * scale, 2.05 * scale, Math.sin(doorA) * 2.2 * scale, -doorA - Math.PI / 2),
      variation: 0.11,
    });
    // Visible charred interior.
    b.add(new THREE.BoxGeometry(1.45 * scale, 1.6 * scale, 0.18 * scale), 0x2c2620, {
      matrix: trs(Math.cos(doorA) * 1.55 * scale, 0.85 * scale, Math.sin(doorA) * 1.55 * scale, -doorA - Math.PI / 2),
      variation: 0.05,
    });
    // Stone footing and a broken threshold.
    b.add(new THREE.BoxGeometry(1.8 * scale, 0.2 * scale, 0.7 * scale), PAL.stone, {
      matrix: trs(Math.cos(doorA) * 2.25 * scale, 0.12 * scale, Math.sin(doorA) * 2.25 * scale, -doorA - Math.PI / 2),
      variation: 0.08,
      painter: mossPaint,
    });
    // Roof ring of rafters.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 2.1 * scale, 2.35 * scale, Math.sin(a) * 2.1 * scale),
        new THREE.Vector3(Math.cos(a) * 2.5 * scale, 2.85 * scale, Math.sin(a) * 2.5 * scale),
        new THREE.Vector3(Math.cos(a) * 1.7 * scale, 3.45 * scale, Math.sin(a) * 1.7 * scale),
      ]);
      b.add(taperedLimbGeometry(curve, 0.075 * scale, 0.045 * scale, 4, 4), PAL.barkDeep, {
        variation: 0.12,
      });
    }
    // Half-collapsed conical thatch.
    b.add(new THREE.ConeGeometry(2.95 * scale, 1.55 * scale, 10, 1, true, 0.35, Math.PI * 1.55), PAL.leafAmber, {
      matrix: trs(0, 3.18 * scale, 0, 0.2),
      variation: 0.13,
      painter: (c, n, center, rnd2) => {
        c.lerp(new THREE.Color(PAL.barkLight), Math.max(0, n.y) * 0.3 + rnd2 * 0.12);
        if (center.y < 0.1) c.lerp(_ash, 0.25);
      },
    });
    // Torn thatch and fallen rafters on the ground.
    b.add(new THREE.BoxGeometry(1.7 * scale, 0.18 * scale, 0.85 * scale), PAL.leafAmber, {
      matrix: trs(2.2 * scale, 0.16 * scale, -0.4 * scale, 0.7, 0.05, 0.12),
      variation: 0.14,
    });
    b.add(taperedLimbGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.1 * scale, 0.1, 0.4 * scale),
      new THREE.Vector3(2.2 * scale, 0.16, 0.9 * scale),
      new THREE.Vector3(3.0 * scale, 0.08, 1.1 * scale),
    ]), 0.06 * scale, 0.03 * scale, 5, 4), PAL.barkDeep, { variation: 0.12 });
  } else {
    // Rectangular cottage reduced to a gable and one surviving roof slope.
    b.add(new THREE.BoxGeometry(5.2 * scale, 0.3 * scale, 3.7 * scale), PAL.stoneWarm, {
      matrix: trs(0, 0.15 * scale, 0),
      variation: 0.09,
      painter: mossPaint,
    });
    // Back wall, deliberately broken into three heights.
    const backSegments = [
      { x: -1.75, h: 1.75 },
      { x: 0, h: 1.05 },
      { x: 1.75, h: 2.15 },
    ];
    for (const seg of backSegments) {
      b.add(new THREE.BoxGeometry(1.7 * scale, seg.h * scale, 0.38 * scale), PAL.stone, {
        matrix: trs(seg.x * scale, 0.3 * scale + seg.h * 0.5 * scale, -1.72 * scale, 0, 0, (rnd() - 0.5) * 0.02),
        variation: 0.11,
        painter: mossPaint,
      });
    }
    // Side walls.
    b.add(new THREE.BoxGeometry(0.4 * scale, 1.65 * scale, 3.0 * scale), PAL.stone, {
      matrix: trs(-2.42 * scale, 1.0 * scale, 0.1 * scale, 0, 0, 0.02),
      variation: 0.11,
      painter: mossPaint,
    });
    b.add(new THREE.BoxGeometry(0.4 * scale, 0.9 * scale, 1.8 * scale), PAL.stone, {
      matrix: trs(2.42 * scale, 0.62 * scale, 0.75 * scale, 0, 0, -0.015),
      variation: 0.11,
      painter: mossPaint,
    });
    // Front wall stubs with a doorway gap.
    b.add(new THREE.BoxGeometry(1.65 * scale, 0.78 * scale, 0.38 * scale), PAL.stone, {
      matrix: trs(-1.72 * scale, 0.57 * scale, 1.72 * scale, 0, 0, 0.008),
      variation: 0.1,
      painter: mossPaint,
    });
    b.add(new THREE.BoxGeometry(0.9 * scale, 1.3 * scale, 0.38 * scale), PAL.stoneWarm, {
      matrix: trs(2.0 * scale, 0.84 * scale, 1.72 * scale, 0, 0, -0.012),
      variation: 0.1,
      painter: mossPaint,
    });
    // Gable timber frame.
    const posts = [
      { x: -2.15, z: -1.55, h: 2.8, tilt: 0.02 },
      { x: 2.15, z: -1.55, h: 2.45, tilt: -0.03 },
      { x: -2.15, z: 1.55, h: 1.2, tilt: 0.06 },
      { x: 2.15, z: 1.55, h: 2.05, tilt: -0.04 },
    ];
    for (const post of posts) {
      b.add(new THREE.CylinderGeometry(0.105 * scale, 0.14 * scale, post.h * scale, 6), PAL.barkDeep, {
        matrix: trs(post.x * scale, 0.3 * scale + post.h * 0.5 * scale, post.z * scale, 0.2, post.tilt, 0),
        variation: 0.12,
      });
    }
    b.add(new THREE.BoxGeometry(4.9 * scale, 0.18 * scale, 0.2 * scale), PAL.bark, {
      matrix: trs(0, 2.95 * scale, -1.55 * scale, 0, 0.01, 0.01),
      variation: 0.1,
    });
    const roofY = 2.9 * scale;
    const slope = 0.62;
    // One roof plane remains, the other is a broken stub.
    b.add(new THREE.BoxGeometry(4.8 * scale, 0.16 * scale, 2.0 * scale), PAL.leafAmber, {
      matrix: trs(0, roofY - 0.35 * scale, -0.95 * scale, 0, slope, 0.01),
      variation: 0.14,
      painter: (c, n, _center, rnd2) => {
        c.lerp(new THREE.Color(PAL.barkLight), Math.max(0, n.y) * 0.24 + rnd2 * 0.1);
      },
    });
    b.add(new THREE.BoxGeometry(2.1 * scale, 0.14 * scale, 1.7 * scale), PAL.leafAmber, {
      matrix: trs(1.2 * scale, roofY - 0.5 * scale, 1.05 * scale, 0, -slope, 0.02),
      variation: 0.14,
    });
    // Exposed rafters.
    for (let i = 0; i < 4; i++) {
      const x = (-1.8 + i * 1.2) * scale;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, roofY + 0.1 * scale, 1.6 * scale),
        new THREE.Vector3(x * 0.92, roofY + 0.5 * scale, 0),
        new THREE.Vector3(x * 0.86, roofY + 0.1 * scale, -1.8 * scale),
      ]);
      b.add(taperedLimbGeometry(curve, 0.06 * scale, 0.05 * scale, 4, 4), PAL.barkDeep, { variation: 0.1 });
    }
    // Chimney stub and charred hearth.
    b.add(new THREE.BoxGeometry(0.7 * scale, 1.7 * scale, 0.7 * scale), PAL.stoneWarm, {
      matrix: trs(-1.8 * scale, 1.1 * scale, -1.35 * scale, 0.1, 0, 0.02),
      variation: 0.1,
      painter: mossPaint,
    });
    b.add(new THREE.BoxGeometry(1.2 * scale, 0.7 * scale, 1.0 * scale), 0x2c2620, {
      matrix: trs(1.8 * scale, 0.35 * scale, -0.4 * scale, -0.2),
      variation: 0.04,
    });
  }
  return b.build();
}

function buildRubble(kind: PropStyle, radius: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const rnd = mulberry32(seed + 700);
  // A dark scorch disc anchors every ruin in the meadow.
  b.add(new THREE.CylinderGeometry(radius * 1.15, radius * 1.28, 0.035, 12, 1), 0x2b241d, {
    matrix: trs(0, 0.02, 0),
    variation: 0.03,
  });
  const rocks = kind === 'hut' ? 9 : kind === 'tree' ? 5 : kind === 'boulder' ? 7 : 6;
  for (let i = 0; i < rocks; i++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * radius * 0.95;
    const s = (0.14 + rnd() * 0.38) * (kind === 'hut' ? 1.3 : 1);
    b.add(wornRock(seed + i * 13, 0, 0.42), i % 3 === 0 ? PAL.stoneWarm : PAL.stone, {
      matrix: trs(
        Math.cos(a) * r,
        0.08 + s * 0.3,
        Math.sin(a) * r,
        rnd() * TAU,
        0,
        0,
        s * 1.3,
        s * 0.55,
        s,
      ),
      variation: 0.12,
      painter: mossPaint,
    });
  }
  // Charred timber and thatch scraps.
  const wood = kind === 'tree' ? 5 : kind === 'hut' || kind === 'pillar' ? 5 : 2;
  for (let i = 0; i < wood; i++) {
    const a = rnd() * TAU;
    const r = rnd() * radius * 0.85;
    b.add(new THREE.BoxGeometry(0.1 + rnd() * 0.16, 0.05 + rnd() * 0.07, 0.5 + rnd() * 1.1), PAL.barkDeep, {
      matrix: trs(Math.cos(a) * r, 0.07 + rnd() * 0.08, Math.sin(a) * r, rnd() * TAU, 0, (rnd() - 0.5) * 0.2),
      variation: 0.14,
    });
  }
  if (kind === 'tree') {
    b.add(new THREE.CylinderGeometry(0.24, 0.32, 0.55, 7), PAL.barkDeep, {
      matrix: trs(0, 0.3, 0, seed * 0.3, 0.02, 0.03),
      variation: 0.1,
    });
  }
  if (kind === 'hut') {
    b.add(new THREE.BoxGeometry(1.8, 0.16, 0.9), PAL.leafAmber, {
      matrix: trs(radius * 0.35, 0.14, -radius * 0.25, 0.8, 0.06, 0.1),
      variation: 0.14,
    });
  }
  return b.build();
}

function debrisPalette(kind: LegacyKind, variant: number): number[] {
  if (kind === 'tree') {
    return variant === 0
      ? [PAL.bark, PAL.barkDeep, PAL.barkLight, PAL.blossom, PAL.blossomPale, PAL.leafDeep]
      : variant === 1
        ? [PAL.bark, PAL.barkDeep, PAL.leafOlive, PAL.leafGold, PAL.leafAmber]
        : [PAL.barkDeep, PAL.bark, PAL.leafGreen, PAL.leafOlive, PAL.leafGold];
  }
  if (kind === 'boulder') return [PAL.stone, PAL.stoneWarm, PAL.stoneShadow, PAL.moss, PAL.stoneLight];
  if (kind === 'pillar' || kind === 'wall') return [PAL.stone, PAL.stoneLight, PAL.stoneWarm, PAL.moss, PAL.stoneShadow];
  return [PAL.bark, PAL.barkDeep, PAL.barkLight, PAL.stoneWarm, PAL.stone, PAL.leafAmber, 0x7c6240];
}

/** Ground dressing that scorches under impacts (the valley's grass and flowers). */
export interface GroundDecor {
  scorchGround(x: number, z: number, radius: number): void;
  /** Clear ground cover within `radius` of a whole path, in one pass (#22). */
  scorchPath?(points: ReadonlyArray<{ x: number; z: number }>, radius: number): void;
  restoreGround(): void;
}

/** What breaks (and comes back) in the healing world; the rest stands. */
const _from = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _met = new THREE.Vector3();
const _c = new THREE.Color();

const MORTAL = new Set<DestructibleKind>(['tree', 'boulder', 'barrel', 'crate', 'cart', 'stall', 'lantern', 'fence'] as DestructibleKind[]);
/** #255: a dash goes straight through these. */
const PASSED = new Set<DestructibleKind>(['barrel', 'crate', 'lantern', 'fence'] as DestructibleKind[]);
/** Seconds until a felled tree, a boulder or a crate is back. */
const REGROW = 90;

const NO_DECOR: GroundDecor = {
  scorchGround: () => undefined,
  restoreGround: () => undefined,
};

export class Destruction {
  readonly group = new THREE.Group();
  readonly debris: DebrisField;
  /** Plane slicing (#21): props and promoted scenery become sliced pieces. */
  readonly slices: SliceField;
  readonly structures: Structures;
  /** Volumetric formations in this zone (#23). */
  voxels: VoxelTerrain | null = null;
  private landWindow = 0;
  private thudWindow = 0;
  private thuds = 0;
  private landDents = 0;
  private readonly terrain: Terrain;
  private readonly physics: Physics;
  private scatter: ScatterDamage | null = null;
  private readonly decor: GroundDecor;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly props: Prop[] = [];
  private events: DestructionEvent[] = [];
  private quality = 1;
  private healing: boolean;

  /**
   * The healing world (owner decision, 2026-12-24): the open world shows every
   * blow and closes again. Houses, ruins and cliffs stand; trees, boulders and
   * street props break and come back. False: destruction is real and lasts
   * (Training Grounds, a battle arena, the checks of the engine itself).
   */
  get heals(): boolean {
    return this.healing;
  }

  set heals(on: boolean) {
    this.healing = on;
    this.terrain.scars = on ? (this.terrain.scars ?? new Scars()) : null;
    this.slices.heal = on ? { after: REGROW, pieces: 8, occupied: (x, z, radius) => this.occupied(x, z, radius) } : null;
    if (this.voxels) this.voxels.stands = on;
  }

  /** Is a character standing there? Set by the world. */
  occupied: (x: number, z: number, radius: number) => boolean = () => false;

  /** What skills do to the ground cover: nothing that lasts in a healing world. */
  private get flora(): GroundDecor {
    return this.healing ? NO_DECOR : this.decor;
  }

  /** Does this prop shrug everything off here? */
  private stands(prop: Prop): boolean {
    return this.healing && !MORTAL.has(prop.kind);
  }

  /** Blows on what stands: when each last rang, so a flurry is one answer. */
  private readonly rang = new Map<Prop, number>();

  constructor(
    terrain: Terrain,
    physics: Physics,
    flora: GroundDecor | null,
    placements: readonly Placement[] = VALLEY_PLACEMENTS,
    heals = false,
  ) {
    this.healing = heals;
    this.terrain = terrain;
    this.physics = physics;
    this.decor = flora ?? NO_DECOR;
    this.group.name = 'DestructibleValley';
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.015,
      dithering: true,
    });
    withSoftEdges(withRockGrain(this.material, { scale: 2.6, strength: 0.24, built: true }), { radius: 0.035, wear: 0.14, foot: 0.6, climb: 0.35 });
    this.debris = new DebrisField(terrain, physics);
    this.group.add(this.debris.group);
    this.slices = new SliceField(physics, this.material, (x, z) => terrain.heightAt(x, z));
    this.group.add(this.slices.group);
    this.slices.onDust = (x, y, z, interior, size) => {
      const look = SLICE_DEBRIS[interior];
      this.debris.spawn({
        x,
        y,
        z,
        count: Math.round(Math.min(26, 6 + size * 6) * this.quality),
        colors: look.colors,
        speed: 2.4,
        up: 2.6,
        size: 0.14 + Math.min(0.2, size * 0.04),
        spread: Math.min(2.5, size * 0.6),
        height: 0.2,
        life: 5,
        splinter: interior === 'wood' ? 0.7 : 0.2,
        material: look.material,
      });
    };

    // Before the props: they ask what stands here.
    this.heals = heals;
    this.structures = new Structures(this.slices, (x, z) => terrain.heightAt(x, z));
    // Big pieces landing hard dent the ground and shake it (#22).
    this.slices.onLand = (x, y, z, radius, energy, interior) => {
      if (energy < 25) return;
      // A felled grove lands all at once: at most four thuds per 0.1 s.
      const at = performance.now();
      if (at - this.thudWindow > 100) {
        this.thudWindow = at;
        this.thuds = 0;
      }
      if (++this.thuds > 4) return;
      // Stone and earth dent the turf (at most two dents per 0.1 s: a grove
      // felled by one Cleave lands all at once); timber only shakes it.
      const now = performance.now();
      if ((interior === 'stone' || interior === 'earth') && (now - this.landWindow > 100 || this.landDents < 2)) {
        if (now - this.landWindow > 100) {
          this.landWindow = now;
          this.landDents = 0;
        }
        this.landDents++;
        const r = Math.min(2.2, 0.5 + radius * 0.45);
        const depth = Math.min(0.28, 0.06 + energy * 0.0006);
        if (this.terrain.carveCrater(x, z, r, depth)) this.flora.scorchGround(x, z, r);
      }
      const look = SLICE_DEBRIS[interior];
      this.events.push({
        kind: 'propHit',
        x,
        y,
        z,
        color: 0xd8bd8a,
        dustColor: 0xb39570,
        scale: Math.min(2.2, 0.5 + radius * 0.4),
        shake: Math.min(0.32, 0.05 + energy * 0.0007),
        shakeDuration: 0.3,
        kick: Math.min(2.4, energy * 0.006),
        big: energy > 300,
        material: look.material === 'leaf' ? 'wood' : look.material,
        quiet: true,
      });
    };

    for (const p of placements) this.props.push(this.makeProp(p));
    for (const prop of this.props) this.addColliders(prop);
    for (const prop of this.props) this.registerProp(prop);
  }

  /** Build one prop (mesh, rubble, hulls); `registerProp` makes it sliceable. */
  private makeProp(p: Placement): Prop {
    const gy = this.terrain.heightAt(p.x, p.z);
    let geometry: THREE.BufferGeometry;
    let radius: number;
    let height: number;
    let maxHp: number;
    let debrisCount: number;
    let dustColor: number;
    let accent: number;
    if (p.kind === 'tree') {
      geometry = buildTree(p.scale, p.variant, p.seed);
      radius = 0.95 * p.scale;
      height = 4.7 * p.scale;
      maxHp = 34;
      debrisCount = 46;
      dustColor = 0xb99672;
      accent = p.variant === 0 ? 0xf0b9b0 : 0xd8b85e;
    } else if (p.kind === 'boulder') {
      geometry = buildBoulder(p.scale, p.variant, p.seed);
      radius = 1.25 * p.scale;
      height = 1.55 * p.scale;
      maxHp = 56;
      debrisCount = 48;
      dustColor = 0xb0a58e;
      accent = 0xcfc3a9;
    } else if (p.kind === 'wall') {
      geometry = buildWall(p.scale, p.variant, p.seed);
      radius = 1.75 * p.scale;
      height = 1.9 * p.scale;
      maxHp = 64;
      debrisCount = 54;
      dustColor = 0xb7ab93;
      accent = 0xe0d0ad;
    } else if (p.kind === 'slab') {
      geometry = buildSlab(p.scale, p.variant, p.seed);
      radius = 3.3 * p.scale;
      height = 8.6 * p.scale;
      maxHp = 260;
      debrisCount = 80;
      dustColor = 0xb0a58e;
      accent = 0xcfc3a9;
    } else if (p.kind === 'pillar') {
      geometry = buildPillar(p.scale, p.variant, p.seed);
      radius = 1.05 * p.scale;
      height = 3.1 * p.scale;
      maxHp = 50;
      debrisCount = 46;
      dustColor = 0xb7ab93;
      accent = 0xe0d0ad;
    } else if (p.kind === 'hut') {
      geometry = buildHut(p.scale, p.variant, p.seed);
      radius = (p.variant === 0 ? 3.0 : 3.4) * p.scale;
      height = (p.variant === 0 ? 3.4 : 3.4) * p.scale;
      maxHp = 96;
      debrisCount = 104;
      dustColor = 0xaa8b63;
      accent = 0xf0c98d;
    } else {
      // Emberwick's buildings and street props (#24).
      const f = PREFABS[p.kind];
      geometry = f.build(p.scale, p.variant, p.seed);
      radius = f.radius(p.variant) * p.scale;
      height = f.height(p.variant) * p.scale;
      maxHp = f.hp;
      debrisCount = f.debris;
      dustColor = f.dust;
      accent = f.accent;
    }
    const village = isVillageKind(p.kind) ? PREFABS[p.kind] : null;
    const style: PropStyle = village ? (village.building ? 'hut' : 'prop') : (p.kind as LegacyKind);
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.set(p.x, gy - 0.04, p.z);
    mesh.rotation.y = p.yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `destructible-${p.kind}-${p.seed}`;
    this.group.add(mesh);
    if (p.kind === 'tree') {
      const leaves = leavesFor(geometry, 60, p.seed);
      if (leaves) mesh.add(leaves);
    }
    mesh.updateMatrix();
    seatFoot(geometry, mesh.matrix, (x, z) => this.terrain.heightAt(x, z));
    const solids = takeSolids(geometry, mesh.matrix);

    const rubbleGeo = buildRubble(style, radius, p.seed);
    const rubble = new THREE.Mesh(rubbleGeo, this.material);
    rubble.position.set(p.x, gy + 0.01, p.z);
    rubble.rotation.y = p.yaw;
    rubble.visible = false;
    rubble.receiveShadow = true;
    rubble.castShadow = false;
    rubble.name = `rubble-${p.kind}-${p.seed}`;
    this.group.add(rubble);

    let rotor: THREE.Mesh | null = null;
    if (village?.rotor) {
      rotor = new THREE.Mesh(village.rotor.build(p.scale), this.material);
      const [rx, ry, rz] = village.rotor.at;
      rotor.position.set(rx * p.scale, ry * p.scale, rz * p.scale);
      rotor.castShadow = true;
      rotor.name = `rotor-${p.seed}`;
      mesh.add(rotor);
    }
    return {
      kind: p.kind,
      style,
      building: village ? village.building : p.kind === 'hut',
      interior: village ? village.interior : PROP_INTERIOR[p.kind as LegacyKind],
      sound: village ? village.sound : p.kind === 'tree' ? 'wood' : p.kind === 'hut' ? 'thatch' : 'stone',
      rotor,
      tolled: false,
      variant: p.variant,
      scale: p.scale,
      seed: p.seed,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      radius,
      height,
      maxHp,
      hp: maxHp,
      stage: 0,
      mesh,
      rubble,
      debrisColors: village ? village.palette : debrisPalette(p.kind as LegacyKind, p.variant),
      debrisCount,
      dustColor,
      accent,
      hitTime: 0,
      hitTilt: 0,
      hitWobble: 0,
      alive: true,
      solids,
      colliders: [],
      reserved: false,
      sliceIndex: -1,
      structural: false,
    };
  }

  /** Its slice source (#21) and, for a building, its structure (#22). */
  private registerProp(prop: Prop): void {
    prop.sliceIndex = this.slices.register({
      id: prop.mesh.name,
      soup: () => {
        const g = prop.core ?? prop.mesh.geometry;
        return wholeSoup(
          (g.getAttribute('position') as THREE.BufferAttribute).array as Float32Array,
          (g.getAttribute('color') as THREE.BufferAttribute).array as Float32Array,
          g.userData.parts as Int32Array | undefined,
        );
      },
      matrix: (out) => {
        prop.mesh.updateMatrix();
        return out.copy(prop.mesh.matrix);
      },
      x: prop.x,
      z: prop.z,
      radius: prop.radius,
      height: prop.height,
      interior: prop.interior,
      available: () => prop.alive,
      stands: () => this.stands(prop),
      reserve: (on) => {
        prop.reserved = on;
      },
      promote: () => {
        this.dropRotor(prop);
        prop.alive = false;
        prop.hp = 0;
        prop.mesh.visible = false;
        prop.rubble.visible = false;
        this.removeColliders(prop);
      },
      // Reset world restores props itself.
      restore: () => {
        if (this.healing) this.standBack(prop);
      },
    });
    if (prop.building && !(this.healing && MORTAL.has(prop.kind))) {
      this.structures.register(prop.sliceIndex, prop.x, prop.z, {
        promoted: () => {
          prop.structural = true;
          this.flora.scorchGround(prop.x, prop.z, prop.radius * 0.9);
        },
        creak: (x, y, z, big) => {
          // The chapel's belfry (≥ 6.5 m up: the top course, beam, bell, spire) letting go brings the bell down, once.
          if (prop.kind === 'chapel' && !prop.tolled && y - this.terrain.heightAt(prop.x, prop.z) > 6.5) {
            prop.tolled = true;
            this.events.push({ kind: 'propHit', x, y, z, color: 0xffdd8e, dustColor: prop.dustColor, scale: 1, shake: 0, shakeDuration: 0, kick: 0, big: false, material: 'stone', quiet: true, bell: true });
          }
          this.events.push({
            kind: 'propHit',
            x,
            y,
            z,
            color: prop.accent,
            dustColor: prop.dustColor,
            scale: big ? 1.6 : 0.8,
            shake: big ? 0.14 : 0,
            shakeDuration: big ? 0.3 : 0,
            kick: big ? 1.2 : 0,
            big: false,
            material: prop.sound === 'stone' ? 'stone' : 'wood',
          });
        },
      });
    }
  }

  /**
   * Add a prop at runtime (#24: the Training Grounds' "Spawn cottage / tower /
   * tree row"). Returns its index; Reset world stands it back up like the rest.
   */
  spawn(p: Placement): number {
    const prop = this.makeProp(p);
    this.props.push(prop);
    this.addColliders(prop);
    this.registerProp(prop);
    return this.props.length - 1;
  }

  /**
   * Rebuild every prop of `kind`: its Blender model arrived after the world was
   * built (`PropKit`). Pieces already cut from the old mesh stay as they are.
   */
  rebuildKind(kind: VillageKind): void {
    for (const prop of this.props) {
      if (prop.kind !== kind) continue;
      const { mesh } = prop;
      const geometry = PREFABS[kind].build(prop.scale, prop.variant, prop.seed);
      prop.solids = takeSolids(geometry, trs(mesh.position.x, mesh.position.y, mesh.position.z, prop.yaw));
      if (prop.core) {
        prop.core.dispose();
        prop.core = geometry;
        if (prop.alive) this.addColliders(prop);
        continue;
      }
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      mesh.updateMatrix();
      seatFoot(geometry, mesh.matrix, (x, z) => this.terrain.heightAt(x, z));
      if (prop.alive) this.addColliders(prop);
    }
  }

  /** Take every prop of these kinds out for good (the flora kit grows better ones there). Returns where they stood. */
  retire(kinds: readonly DestructibleKind[]): Array<{ kind: string; x: number; z: number; yaw: number; scale: number; variant: number; seed: number }> {
    const out = [];
    for (let i = this.props.length - 1; i >= 0; i--) {
      const prop = this.props[i];
      if (!kinds.includes(prop.kind)) continue;
      out.push({ kind: prop.kind, x: prop.x, z: prop.z, yaw: prop.yaw, scale: prop.scale, variant: prop.variant, seed: prop.seed });
      prop.alive = false;
      this.removeColliders(prop);
      prop.mesh.removeFromParent();
      prop.rubble.removeFromParent();
      this.props.splice(i, 1);
    }
    return out;
  }

  /**
   * The healing world: what stands wears its Blender model (houses.py), a mesh
   * that never has to come apart. `find` gives the model of a kind and variant.
   */
  clothe(find: (kind: string, variant: number) => { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry | null; chimneys: number[]; lamps: number[] } | null, made: THREE.Material, glow: THREE.Material): number {
    let n = 0;
    for (const prop of this.props) {
      if (!this.healing || prop.shell || prop.core) continue;
      const model = find(prop.kind, prop.variant);
      if (!model) continue;
      const { mesh } = prop;
      const own = (g: THREE.BufferGeometry): THREE.BufferGeometry => (prop.scale === 1 ? g : g.clone().scale(prop.scale, prop.scale, prop.scale));
      if (this.stands(prop)) mesh.geometry.dispose();
      else prop.core = mesh.geometry;
      mesh.geometry = own(model.solid);
      mesh.material = made;
      if (model.glow) {
        const lit = new THREE.Mesh(own(model.glow), glow);
        lit.name = `${mesh.name}-glow`;
        mesh.add(lit);
      }
      // Blender's z is up and its −y is our front.
      const marks: Array<[string, number, number, number]> = [];
      for (const [kind, list] of [['chimney', model.chimneys], ['window', model.lamps]] as const) for (let i = 0; i + 2 < list.length; i += 3) marks.push([kind, list[i] * prop.scale, list[i + 2] * prop.scale, -list[i + 1] * prop.scale]);
      mesh.geometry.userData = { marks };
      n++;
      if (prop.core) continue;
      mesh.updateMatrix();
      const src = mesh.geometry.getAttribute('position');
      const points = new Float32Array(src.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrix).toArray(points, i * 3);
      prop.shell = { points, index: Uint32Array.from(mesh.geometry.index!.array) };
      this.addColliders(prop);
    }
    return n;
  }

  /** The windmill's sails come loose as one tumbling piece when it breaks. */
  private dropRotor(prop: Prop): void {
    const rotor = prop.rotor;
    if (!rotor || !rotor.visible) return;
    rotor.visible = false;
    rotor.updateWorldMatrix(true, false);
    const g = rotor.geometry;
    const pos = (g.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    const world = new Float32Array(pos.length);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 3) {
      v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(rotor.matrixWorld);
      world[i] = v.x;
      world[i + 1] = v.y;
      world[i + 2] = v.z;
    }
    const colors = (g.getAttribute('color') as THREE.BufferAttribute).array as Float32Array;
    this.slices.addLoose(wholeSoup(world, colors.slice()), 'wood', Math.sin(prop.yaw) * 2, 1, Math.cos(prop.yaw) * 2);
  }

  /** Cleave and other slicing arts (#21): queue plane cuts along a drawn path. */
  /** #55: a screen-drawn Cleave: cut what the stroke touched, along its camera plane. */
  sliceStroke(samples: ReadonlyArray<StrokeSample>, eye: THREE.Vector3, seen?: Set<string>): number {
    const formations = this.voxels?.sliceStroke(samples, eye, seen) ?? 0;
    return this.slices.cutStroke(samples, eye, seen) + formations;
  }

  slicePath(points: ReadonlyArray<{ x: number; z: number }>, width: number, from: { x: number; z: number }, eye: THREE.Vector3 | null = null, blade: CutBlade | null = null): number {
    let formations = 0;
    if (blade && isUpright(blade)) {
      const a = points[0];
      const b = points[points.length - 1];
      if (blade.rock) formations = this.voxels?.slot(a.x, a.z, b.x, b.z, blade.top) ?? 0;
    } else if (!blade || blade.rock) formations = this.voxels?.slicePath(points, from, eye) ?? 0;
    return this.slices.cutPath(points, width, from, eye, blade) + formations;
  }

  /** #102: a blade too weak for rock leaves a groove in the face it meets. */
  scratch(x: number, z: number, dx: number, dz: number, top: number): boolean {
    return this.voxels?.scratch(x, z, dx, dz, top) ?? false;
  }

  /**
   * Volumetric formations (#23): carved, bored and sliced here; severed tops
   * become slice-field pieces, edits feed the destruction events.
   */
  /** The scattered landscape (#20): blasts, lines and cones reach it too. */
  attachScatter(scatter: ScatterDamage): void {
    this.scatter = scatter;
  }

  /** What the scatter field needs from the valley's destruction (#20). */
  /** Where every standing prop's marks of a kind are in the world (chimney mouths, lit windows). */
  marks(kind: string): Array<{ x: number; y: number; z: number }> {
    const out: Array<{ x: number; y: number; z: number }> = [];
    const v = new THREE.Vector3();
    for (const { mesh } of this.props) {
      for (const [k, x, y, z] of (mesh.geometry.userData.marks as Array<[string, number, number, number]> | undefined) ?? []) {
        if (k !== kind) continue;
        mesh.updateMatrixWorld();
        v.set(x, y, z).applyMatrix4(mesh.matrixWorld);
        out.push({ x: v.x, y: v.y, z: v.z });
      }
    }
    return out;
  }

  scatterHost(): ScatterHost {
    return {
      physics: this.physics,
      slices: this.slices,
      heightAt: (x, z) => this.terrain.surfaceAt(x, z),
      hit: (x, y, z, kind, broke, color) => this.scatterHit(x, y, z, kind, broke, color),
    };
  }

  private scatterHit(x: number, y: number, z: number, kind: ScatterKind, broke: boolean, color: number): void {
    const wood = kind === 'tree';
    const stone = kind === 'rock';
    this.events.push({
      kind: 'propHit',
      x,
      y,
      z,
      color,
      dustColor: stone ? 0xb39570 : 0x9a8a5a,
      scale: wood ? 0.8 : stone ? 0.65 : 0.45,
      shake: 0,
      shakeDuration: 0,
      kick: 0,
      big: false,
      material: wood ? 'wood' : stone ? 'stone' : 'leaf',
    });
    // Bushes and mushrooms burst into leaves; trees and rocks break in the slice field.
    if (broke && !wood && !stone) {
      this.debris.spawn({
        x,
        y,
        z,
        count: Math.round(10 * this.quality),
        colors: kind === 'mushroom' ? [color, 0xf1e2c4, 0xd8c39a] : [color, PAL.leafGreen, PAL.leafOlive],
        speed: 3.2,
        up: 3.6,
        size: 0.2,
        spread: 0.5,
        height: 0.4,
        life: 6,
        material: 'leaf',
      });
    }
  }

  attachVoxels(voxels: VoxelTerrain): void {
    this.voxels = voxels;
    voxels.stands = this.healing;
    voxels.onStrike = (x, y, z, size) => {
      this.events.push({ kind: 'crater', x, y, z, color: 0xe8c9a0, dustColor: 0xc9a77e, scale: Math.min(2.6, 0.7 + size * 0.35), shake: Math.min(0.3, 0.06 + size * 0.03), shakeDuration: 0.3, kick: 1, big: false, material: 'stone', slash: true });
      this.debris.spawn({ x, y, z, count: Math.min(14, 4 + Math.round(size * 2)), colors: VOXEL_DEBRIS, material: 'stone', spread: Math.min(3, size * 0.7), height: 1.5, life: 5 });
    };
    this.group.add(voxels.group);
    voxels.onDetach = ({ soup, shade }, vx, vy, vz) => {
      this.slices.addLoose(soup, 'stone', vx, vy, vz, shade);
    };
    voxels.onEdit = (edit) => {
      const size = Math.cbrt(Math.max(1, edit.removed));
      this.events.push({
        kind: 'crater',
        x: edit.x,
        y: edit.y,
        z: edit.z,
        color: 0xe8c9a0,
        dustColor: 0xc9a77e,
        scale: THREE.MathUtils.clamp(size * 0.5, 0.8, 5),
        shake: THREE.MathUtils.clamp(0.12 + size * 0.03 + edit.detached * 0.2, 0.12, 0.6),
        shakeDuration: edit.detached > 0 ? 0.7 : 0.36,
        kick: 1.4,
        big: edit.removed > 60 || edit.detached > 0,
        material: 'stone',
        slash: edit.kind === 'slice',
      });
      if (edit.kind !== 'slice') this.debris.spawn({ x: edit.x, y: edit.y, z: edit.z, count: Math.min(18, 4 + Math.round(size * 1.5)), colors: VOXEL_DEBRIS, material: 'stone', spread: Math.min(6, 1 + size * 0.5), height: 4 });
    };
  }

  /**
   * A blast on or beside a formation carves it: on its top (Starfall into a
   * mountain digs straight down, no depth clamp) or into its flank at the
   * blast's height. Returns true when the blast landed on the formation
   * (the meadow under it isn't cratered then).
   */
  private carveVoxels(center: THREE.Vector3, craterRadius: number, heavy: boolean, spare?: Footing): boolean {
    const voxels = this.voxels;
    if (!voxels) return false;
    let r = THREE.MathUtils.clamp(craterRadius * (heavy ? 1.75 : 1.3), 1.5, 12);
    if (spare) {
      // A bite out of a formation stays off the rock the hero stands on.
      const room = Math.hypot(center.x - spare.x, center.z - spare.z) - (spare.inner ?? FOOTING_INNER);
      if (room < 1.5) return false;
      r = Math.min(r, room);
    }
    const gy = this.terrain.heightAt(center.x, center.z);
    const top = voxels.topAt(center.x, center.z);
    if (top !== null && top > gy + 0.8) {
      voxels.carveSphere(center.x, top + r * 0.3, center.z, r);
      return true;
    }
    const y = Number.isFinite(center.y) ? Math.max(center.y, gy + 0.5) : gy + 0.5;
    voxels.carveSphere(center.x, y, center.z, r * 0.8);
    return false;
  }

  /**
   * #107: tear a hole of radius `r` out of whatever rock stands at `at`, there
   * and nowhere else, with a ragged rim. True when it met rock.
   */
  breakRock(at: { x: number; y: number; z: number }, r: number, spare?: Footing): boolean {
    const voxels = this.voxels;
    if (!voxels) return false;
    const room = spare ? Math.hypot(at.x - spare.x, at.z - spare.z) - (spare.inner ?? FOOTING_INNER) : Infinity;
    const reach = Math.min(r, room);
    if (reach < 1.5 || voxels.carveSphere(at.x, at.y, at.z, reach) === 0) return false;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rand();
      const up = (rand() - 0.35) * reach;
      const out = reach * (0.8 + rand() * 0.25);
      const x = at.x + Math.cos(a) * out;
      const z = at.z + Math.sin(a) * out;
      const bite = Math.min(reach * (0.3 + rand() * 0.22), spare ? Math.hypot(x - spare.x, z - spare.z) - (spare.inner ?? FOOTING_INNER) : Infinity);
      if (bite > 0.8) voxels.carveSphere(x, at.y + up, z, bite);
    }
    this.debris.blast(at.x, at.y, at.z, reach + 2, 11);
    return true;
  }

  /**
   * #66: a ring of bites out of a formation's top around the hero (a blast
   * centred on it); false when the hero isn't standing on a formation.
   */
  private carveVoxelRing(center: THREE.Vector3, craterRadius: number, ring: Footing): boolean {
    const voxels = this.voxels;
    if (!voxels) return false;
    const gy = this.terrain.heightAt(center.x, center.z);
    const top = voxels.topAt(center.x, center.z);
    if (top === null || top <= gy + 0.8) return false;
    const inner = ring.outer ?? RING_OUTER;
    const r = THREE.MathUtils.clamp((craterRadius - inner) * 0.8, 1.2, 3);
    const reach = inner + r;
    const count = Math.max(8, Math.ceil((2 * Math.PI * reach) / (r * 0.9)));
    // Each bite's sphere stays clear of the feet: centred `reach` out, radius r.
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const x = center.x + Math.cos(a) * reach;
      const z = center.z + Math.sin(a) * reach;
      const t = voxels.topAt(x, z);
      if (t === null) continue;
      voxels.carveSphere(x, t, z, r);
    }
    return true;
  }

  /** Standing props block walkers and debris (#5): hulls, or a trunk for trees. */
  private addColliders(prop: Prop): void {
    this.removeColliders(prop);
    if (prop.kind === 'tree') {
      const gy = this.terrain.heightAt(prop.x, prop.z);
      prop.colliders.push(this.physics.addCylinder(prop.x, gy - 0.3, prop.z, 0.36 * (prop.radius / 0.95), prop.height * 0.55 + 0.3, LAYER.PROP));
      return;
    }
    if (prop.shell) {
      const { points, index } = prop.shell;
      prop.waiting = this.physics.addTrimeshLater({ x: prop.x, z: prop.z, r: prop.radius * 1.5 }, () => ({ v: points, index }), LAYER.PROP, (collider) => prop.colliders.push(collider));
      return;
    }
    for (const points of prop.solids) {
      const collider = this.physics.addHull(points, LAYER.PROP, 0.8, PASSED.has(prop.kind) ? SLIGHT : undefined);
      if (collider) prop.colliders.push(collider);
    }
  }

  private removeColliders(prop: Prop): void {
    prop.waiting?.();
    prop.waiting = undefined;
    for (const collider of prop.colliders) this.physics.removeCollider(collider);
    prop.colliders.length = 0;
  }

  setQuality(scale: number): void {
    this.quality = THREE.MathUtils.clamp(scale, 0.45, 1);
    this.debris.setQuality(scale);
  }

  setDebrisBudget(maxActive: number): void {
    this.debris.setBudget(maxActive);
    this.slices.setBudget(sliceBudgetFor(maxActive));
  }

  get propCount(): number {
    return this.props.length;
  }

  get alivePropCount(): number {
    let n = 0;
    for (const p of this.props) if (p.alive) n++;
    return n;
  }

  get activeDebris(): number {
    return this.debris.activeCount;
  }

  /** #109: what the prop standing there is made of, if one does. */
  matterAt(x: number, z: number): 'wood' | 'stone' | 'thatch' | null {
    for (const prop of this.props) if (prop.alive && (prop.x - x) ** 2 + (prop.z - z) ** 2 <= (prop.radius + 0.4) ** 2) return prop.sound;
    return null;
  }

  /** Every prop's ground disc (#20: the scatter keeps clear of huts, pillars and boulders). */
  propFootprints(): Array<{ x: number; z: number; r: number }> {
    return this.props.map((prop) => ({ x: prop.x, z: prop.z, r: prop.radius }));
  }

  /**
   * World AABBs of every prop's colliders in the body band (debug/tests, #5):
   * hull points between a step (0.45 m) and 1.8 m above the prop's base.
   * Roof eaves overhead and fallen thatch underfoot (both passable) don't count.
   */
  propBounds(): Array<{ kind: string; alive: boolean; min: number[]; max: number[] }> {
    return this.props.map((prop) => {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      const base = this.terrain.heightAt(prop.x, prop.z);
      for (const points of prop.solids) {
        for (let i = 0; i < points.length; i += 3) {
          if (points[i + 1] > base + 1.8 || points[i + 1] < base + 0.45) continue;
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], points[i + k]);
            max[k] = Math.max(max[k], points[i + k]);
          }
        }
      }
      if (prop.kind === 'tree') {
        const r = 0.36 * (prop.radius / 0.95);
        min.splice(0, 3, prop.x - r, -Infinity, prop.z - r);
        max.splice(0, 3, prop.x + r, Infinity, prop.z + r);
      }
      return { kind: prop.kind, alive: prop.alive, min, max };
    });
  }

  /** The nearest standing prop under a ground click, if any. */
  findProp(x: number, z: number, tolerance = 1.35): BreakableTarget | null {
    let best: Prop | null = null;
    let bestDistance = Infinity;
    for (const prop of this.props) {
      if (!prop.alive) continue;
      const distance = Math.hypot(prop.x - x, prop.z - z);
      if (distance > prop.radius + tolerance) continue;
      if (distance < bestDistance) {
        best = prop;
        bestDistance = distance;
      }
    }
    return best ? { x: best.x, z: best.z, radius: best.radius, height: best.height } : null;
  }

  drainEvents(): DestructionEvent[] {
    if (this.events.length === 0) return this.events;
    const out = this.events;
    this.events = [];
    return out;
  }

  /**
   * Damage props in a horizontal radius and optionally carve the ground.
   * Called by area strikes, novas and heavy impacts.
   */
  damageAt(
    center: THREE.Vector3,
    radius: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    gust(center.x, center.z, radius * 2.2 + 5, 0.35 + Math.min(0.65, amount / 90));
    let hits = 0;
    // Existing rubble scatters from the blast (Starfall, Purple, Rasengan, novas).
    this.debris.blast(
      center.x,
      this.terrain.heightAt(center.x, center.z) + 0.2,
      center.z,
      radius * 1.35 + 1,
      options.heavy ? 9 : 5,
      options.pushX ?? 0,
      options.pushZ ?? 0,
    );
    for (const prop of this.props) {
      if (!prop.alive && !prop.structural) continue;
      const dx = prop.x - center.x;
      const dz = prop.z - center.z;
      const distance = Math.hypot(dx, dz);
      if (distance > radius + prop.radius) continue;
      const falloff = 1 - 0.35 * THREE.MathUtils.clamp(distance / (radius + prop.radius + 0.001), 0, 1);
      const gy = this.terrain.heightAt(center.x, center.z);
      _at.x = center.x;
      _at.y = Number.isFinite(center.y) ? Math.max(center.y, gy + 0.3) : gy + 0.3;
      _at.z = center.z;
      this.applyDamage(prop, amount * falloff, Boolean(options.heavy), options.color ?? prop.accent, radius);
      hits++;
    }
    if (this.scatter) hits += this.scatter.damageCircle(center.x, center.z, radius, amount, Boolean(options.heavy), center.y);
    // #66: a blast centred on the hero digs a ring around its footing.
    const ring = ringAround(options.spare, center.x, center.z);
    const craterRadius = ring
      ? (options.craterRadius ?? 0) > 0.01
        ? Math.max(options.craterRadius ?? 0, (ring.outer ?? FOOTING_OUTER) + RING_WIDTH)
        : 0
      : spareCraterRadius(options.spare, center.x, center.z, options.craterRadius ?? 0);
    if (craterRadius > 0.01 && this.voxels) {
      const onRock = ring ? this.carveVoxelRing(center, craterRadius, ring) : this.carveVoxels(center, craterRadius, Boolean(options.heavy), options.spare);
      if (onRock) return hits;
    }
    if (craterRadius > 0.01) {
      const carved = this.terrain.carveCrater(
        center.x,
        center.z,
        craterRadius,
        options.craterDepth ?? 0.45,
        ring ?? undefined,
      );
      if (carved) {
        this.flora.scorchGround(center.x, center.z, (craterRadius) * 1.05);
        this.craterDebris(center.x, center.z, craterRadius);
        this.events.push({
          kind: 'crater',
          x: center.x,
          y: this.terrain.heightAt(center.x, center.z),
          z: center.z,
          color: options.color ?? 0xd8bd8a,
          dustColor: 0xb39570,
          scale: (craterRadius) * 0.52,
          shake: THREE.MathUtils.clamp((options.craterDepth ?? 0.45) * 0.42, 0.08, 0.36),
          shakeDuration: 0.34,
          kick: 1.5,
          big: (options.craterDepth ?? 0.45) > 0.65,
          material: 'earth',
        });
      }
    }
    return hits;
  }

  /** A beam or mythic line clips props along its path. */
  damageLine(
    from: THREE.Vector3,
    to: THREE.Vector3,
    width: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    if (options.slice) this.slicePath([from, to], options.slice.width ?? 0.3, options.slice.from, null, options.slice.blade ?? null);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const lengthSq = dx * dx + dz * dz;
    let hits = 0;
    const len = Math.sqrt(lengthSq) || 1;
    for (let i = 1; i <= 3; i++) {
      const t = i / 3;
      const x = from.x + dx * t;
      const z = from.z + dz * t;
      this.debris.blast(x, this.terrain.heightAt(x, z) + 0.2, z, width + 1.5, 4, (dx / len) * 5, (dz / len) * 5);
      if (i === 2) gust(x, z, len * 0.6 + 5, 0.5);
    }
    for (const prop of this.props) {
      if (!prop.alive && !prop.structural) continue;
      let t = lengthSq > 0.0001 ? ((prop.x - from.x) * dx + (prop.z - from.z) * dz) / lengthSq : 0;
      t = THREE.MathUtils.clamp(t, 0, 1);
      const px = from.x + dx * t;
      const pz = from.z + dz * t;
      if (Math.hypot(prop.x - px, prop.z - pz) > width + prop.radius) continue;
      _at.x = px;
      _at.y = from.y + (to.y - from.y) * t;
      _at.z = pz;
      this.applyDamage(prop, amount * (1 - 0.16 * t), Boolean(options.heavy), options.color ?? prop.accent, width);
      hits++;
    }
    if (this.scatter) hits += this.scatter.damageSegment(from.x, from.z, to.x, to.z, width, amount, Boolean(options.heavy));
    const craterRadius = spareCraterRadius(options.spare, to.x, to.z, options.craterRadius ?? 0);
    if (craterRadius > 0.01) {
      const carved = this.terrain.carveCrater(
        to.x,
        to.z,
        craterRadius,
        options.craterDepth ?? 0.45,
      );
      if (carved) {
        this.flora.scorchGround(to.x, to.z, (craterRadius) * 1.05);
        this.craterDebris(to.x, to.z, craterRadius);
        this.events.push({
          kind: 'crater',
          x: to.x,
          y: this.terrain.heightAt(to.x, to.z),
          z: to.z,
          color: options.color ?? 0xd8bd8a,
          dustColor: 0xb39570,
          scale: (craterRadius) * 0.52,
          shake: 0.22,
          shakeDuration: 0.3,
          kick: 1.2,
          big: false,
          material: 'earth',
        });
      }
    }
    return hits;
  }

  /**
   * #100: an erasure that travels. `flight` is the way it goes; `step(from, to)`
   * destroys everything between two distances along it: standing things, loose
   * rubble, formations and, on the stretch given as `ground` (metres of the
   * flight), the earth under it. Each thing is struck once.
   */
  openErasure(flight: ReadonlyArray<{ x: number; y: number; z: number }>, ground: { from: number; to: number } | null, radius: number, amount: number, options: { width: number; depth: number; bore: number; color: number; spare?: Footing }): Erasure {
    const at = (d: number): { x: number; y: number; z: number } => {
      let left = Math.max(0, d);
      for (let i = 1; i < flight.length; i++) {
        const a = flight[i - 1];
        const b = flight[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        if (left <= len || i === flight.length - 1) {
          const t = len > 1e-6 ? Math.min(1, left / len) : 0;
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        }
        left -= len;
      }
      return flight[flight.length - 1];
    };
    let cut: OpenCut | null = null;
    /** Metres of trench per metre of flight (a steep flight covers less ground). */
    let scale = 1;
    if (ground && ground.to - ground.from > 0.5) {
      const line: Array<{ x: number; z: number }> = [];
      const n = Math.max(2, Math.ceil((ground.to - ground.from) / 2.5));
      for (let i = 0; i <= n; i++) line.push(at(ground.from + ((ground.to - ground.from) * i) / n));
      cut = this.terrain.openCut(line, options.width, options.depth, options.spare);
      if (cut) scale = cut.length / (ground.to - ground.from);
    }
    const struck = new Set<Prop>();
    return {
      step: (from, to) => {
        const a = at(from);
        const b = at(to);
        for (const prop of this.props) {
          if ((!prop.alive && !prop.structural) || struck.has(prop)) continue;
          const d = distToSegment(prop.x, prop.z, a.x, a.z, b.x, b.z, _pathT);
          if (d > radius + prop.radius) continue;
          // A flight over the roof leaves the house alone.
          const base = this.terrain.heightAt(prop.x, prop.z);
          if (Math.min(a.y, b.y) - radius > base + Math.max(2.4, prop.radius * 1.6)) continue;
          struck.add(prop);
          _at.x = prop.x;
          _at.y = base + 1.1;
          _at.z = prop.z;
          // What it goes through is torn apart, trees too: nothing just falls over.
          this.tearing = true;
          this.applyDamage(prop, amount, true, options.color, radius);
          this.tearing = false;
        }
        const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const low = Math.min(a.y, b.y) - this.terrain.heightAt(mid.x, mid.z) < radius + 1;
        if (low) this.scatter?.damageSegment(a.x, a.z, b.x, b.z, radius, amount, true);
        this.boreFlight([a, b], options.bore, options.spare);
        if (!cut || !ground || to <= ground.from || from >= ground.to) return false;
        const dug = cut.carve((Math.min(to, ground.to) - ground.from) * scale + (to >= ground.to - 1e-3 ? 1 : 0));
        if (dug) {
          this.debris.blast(b.x, this.terrain.heightAt(b.x, b.z) + 0.2, b.z, radius + 1, 7);
          gust(b.x, b.z, radius * 3 + 6, 0.9);
          const line = [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
          if (this.flora.scorchPath) this.flora.scorchPath(line, options.width * 1.2);
          else if (this.terrain.waterMask(b.x, b.z, 0.2) < 0.35) this.flora.scorchGround(b.x, b.z, options.width * 1.2);
          this.craterDebris(mid.x, mid.z, 1.6, 9);
        }
        return dug;
      },
    };
  }

  /** Hollow out formations along a flight; its floor stays at the feet near the caster. */
  boreFlight(flight: ReadonlyArray<{ x: number; y: number; z: number }>, radius: number, spare?: Footing): void {
    if (!this.voxels) return;
    const clear = (spare?.inner ?? FOOTING_INNER) + radius;
    const lift = (v: { x: number; y: number; z: number }): number =>
      spare && Math.hypot(v.x - spare.x, v.z - spare.z) < clear ? Math.max(v.y, spare.y + radius + 0.05) : v.y;
    for (let i = 0; i + 1 < flight.length; i++) {
      const p = flight[i];
      const q = flight[i + 1];
      this.voxels.carveCapsule(p.x, lift(p), p.z, q.x, lift(q), q.z, radius);
    }
  }

  /** Clip props and carve a continuous trench along a drawn path (cleave-style slashes). */
  damagePath(
    points: Array<{ x: number; z: number }>,
    width: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    const path = cleanPath(points);
    if (options.slice && path.length >= 2) this.slicePath(path, options.slice.width ?? 0.3, options.slice.from, null, options.slice.blade ?? null);
    if (options.tunnel && this.voxels && path.length >= 2) {
      const a = path[0];
      const b = path[path.length - 1];
      const { y, radius } = options.tunnel;
      const spare = options.spare;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const flight = options.tunnel.path;
      if (flight) {
        // #96: a shot aimed up or down bores along its own heights.
        this.boreFlight(flight, radius, spare);
      } else {
        // Near the hero the bore rises so its floor stays at the feet: the
        // erasure takes everything in front of the hero but not what it stands on.
        const near = spare ? Math.min(len, (spare.inner ?? FOOTING_INNER) + radius) : 0;
        if (spare && near > 0.01 && len > 0.01) {
          const t = near / len;
          const mx = a.x + (b.x - a.x) * t;
          const mz = a.z + (b.z - a.z) * t;
          const raised = Math.max(y, spare.y + radius + 0.05);
          this.voxels.carveCapsule(mx, raised, mz, mx, raised, mz, radius);
          // A raised bore from the hero's front to the full-depth start.
          const fx = a.x + ((b.x - a.x) / len) * ((spare.inner ?? FOOTING_INNER) + 0.1);
          const fz = a.z + ((b.z - a.z) / len) * ((spare.inner ?? FOOTING_INNER) + 0.1);
          this.voxels.carveCapsule(fx, raised, fz, mx, raised, mz, radius);
          if (near < len) this.voxels.carveCapsule(mx, y, mz, b.x, y, b.z, radius);
        } else {
          this.voxels.carveCapsule(a.x, y, a.z, b.x, y, b.z, radius);
        }
      }
    }
    const reach = Number.isFinite(width) && width > 0 ? width : 0;
    let hits = 0;
    // A slash throws rubble out along its normal (both sides of the cut).
    // (A radial blast centred on the cut line pushes along its normal.)
    for (let i = 0; i < path.length; i += Math.max(1, Math.floor(path.length / 6))) {
      const a = path[i];
      this.debris.blast(a.x, this.terrain.heightAt(a.x, a.z) + 0.15, a.z, reach + 1.4, 5.5);
      gust(a.x, a.z, reach * 2 + 5, 0.55);
    }
    if (path.length > 0) {
      for (const prop of this.props) {
        if (!prop.alive && !prop.structural) continue;
        let distance = Infinity;
        if (path.length === 1) {
          distance = Math.hypot(prop.x - path[0].x, prop.z - path[0].z);
        } else {
          for (let i = 0; i < path.length - 1; i++) {
            const d = distToSegment(
              prop.x,
              prop.z,
              path[i].x,
              path[i].z,
              path[i + 1].x,
              path[i + 1].z,
              _pathT,
            );
            if (d < distance) distance = d;
          }
        }
        const radius = reach + prop.radius;
        if (distance > radius) continue;
        const falloff = 1 - 0.3 * THREE.MathUtils.clamp(distance / (radius + 0.001), 0, 1);
        _at.x = prop.x;
        _at.y = this.terrain.heightAt(prop.x, prop.z) + 1.1;
        _at.z = prop.z;
        this.applyDamage(prop, amount * falloff, Boolean(options.heavy), options.color ?? prop.accent, Math.max(1.2, reach));
        hits++;
      }
      if (this.scatter) {
        if (path.length === 1) hits += this.scatter.damageCircle(path[0].x, path[0].z, reach, amount, Boolean(options.heavy), NaN);
        for (let i = 0; i < path.length - 1; i++) {
          hits += this.scatter.damageSegment(path[i].x, path[i].z, path[i + 1].x, path[i + 1].z, reach, amount, Boolean(options.heavy));
        }
      }
    }

    if (width > 0 && points.length >= 2) {
      const rawCutDepth = options.cutDepth ?? options.craterDepth ?? 0.55;
      const cutDepth = Number.isFinite(rawCutDepth) ? rawCutDepth : 0.55;
      // 0: the blow strikes what stands there and leaves the ground whole (Faultline).
      if (cutDepth > 0 && this.terrain.carveCut(points, width, cutDepth, options.spare)) {
        const length = path.length >= 2 ? pathLength(path) : 0;
        // Clear grass along the whole trench (#22: it used to sample ≤ 6 points,
        // leaving tufts floating over long cuts), debris every few metres.
        const clear = Math.max(0.9, width * 1.2);
        if (this.flora.scorchPath) this.flora.scorchPath(path, clear);
        const samples = Math.max(2, Math.min(6, Math.ceil(length / 3) + 1));
        for (let i = 0; i < samples; i++) {
          const p = pointAlongPath(path, i / (samples - 1));
          if (!this.flora.scorchPath && this.terrain.waterMask(p.x, p.z, 0.2) < 0.35) {
            this.flora.scorchGround(p.x, p.z, clear);
          }
          if (i % 2 === 0 || i === samples - 1) {
            this.craterDebris(p.x, p.z, Math.max(1.1, width * 1.1));
          }
        }
        const mid = pointAlongPath(path, 0.5);
        this.events.push({
          kind: 'crater',
          x: mid.x,
          y: this.terrain.heightAt(mid.x, mid.z),
          z: mid.z,
          color: options.color ?? 0xd8bd8a,
          dustColor: 0xb39570,
          scale: Math.max(1.1, width * 0.8),
          shake: THREE.MathUtils.clamp(cutDepth * 0.34, 0.1, 0.38),
          shakeDuration: 0.38,
          kick: 1.7,
          big: length >= 6 || width >= 1.5,
          material: 'earth',
          slash: true,
        });
      }
    }
    return hits;
  }

  /** A wide frontal wave clips every prop inside a soft cone. */
  damageCone(
    origin: THREE.Vector3,
    facing: number,
    radius: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    let hits = 0;
    {
      const x = origin.x + fx * radius * 0.5;
      const z = origin.z + fz * radius * 0.5;
      this.debris.blast(x, this.terrain.heightAt(x, z) + 0.2, z, radius * 0.75 + 1, 5, fx * 6, fz * 6);
      gust(origin.x, origin.z, radius * 1.8 + 3, 0.5);
    }
    for (const prop of this.props) {
      if (!prop.alive && !prop.structural) continue;
      const dx = prop.x - origin.x;
      const dz = prop.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius + prop.radius) continue;
      if (dist > 0.001) {
        const dot = (dx * fx + dz * fz) / dist;
        if (dot < 0.22) continue;
      }
      const falloff = 1 - 0.3 * THREE.MathUtils.clamp(dist / (radius + 0.001), 0, 1);
      const near = dist > 0.001 ? (dist - prop.radius * 0.8) / dist : 0;
      _at.x = origin.x + dx * near;
      _at.y = this.terrain.heightAt(prop.x, prop.z) + 1;
      _at.z = origin.z + dz * near;
      this.applyDamage(prop, amount * falloff, true, options.color ?? prop.accent, 2.5);
      hits++;
    }
    if (this.scatter) hits += this.scatter.damageCone(origin.x, origin.z, fx, fz, radius, amount);
    return hits;
  }

  private craterDebris(x: number, z: number, radius: number, count = Math.min(70, 18 + radius * 3)): void {
    const gy = this.terrain.heightAt(x, z);
    // The Hollow Court's floor breaks into its own dark slabs (#152).
    const slabs = this.healing && courtDistance(x, z) < COURT.floor;
    this.debris.spawn({
      x,
      y: gy + 0.12,
      z,
      count: Math.round(count * this.quality),
      colors: slabs ? COURT_CHIPS : [PAL.soil, PAL.stone, PAL.stoneWarm, PAL.barkDeep, PAL.moss],
      speed: 4.4,
      up: 5.6,
      size: 0.2,
      spread: radius * 0.7,
      height: 0.3,
      life: 7.5,
      splinter: slabs ? 0 : 0.25,
      material: slabs ? 'stone' : 'earth',
    });
    // Big craters break the bedrock: chunky ejecta rocks from the rim (#18).
    if (radius > 3.5) {
      this.debris.spawn({
        x,
        y: gy + 0.4,
        z,
        count: Math.round(Math.min(36, radius * 2.6) * this.quality),
        colors: slabs ? COURT_CHIPS : [PAL.stone, PAL.stoneWarm, PAL.cliff, PAL.soil],
        speed: 3 + radius * 0.45,
        up: 5 + radius * 0.5,
        size: 0.3 + Math.min(0.5, radius * 0.04),
        spread: radius * 0.8,
        height: 0.5,
        life: 10,
        splinter: 0.1,
        material: 'stone',
      });
    }
  }

  /** `_at` holds where the blow lands; `reach` its falloff radius (#22). */
  private applyDamage(prop: Prop, amount: number, heavy: boolean, color: number, reach: number): void {
    // A prop with a cut on its way is sliced, not shattered (#21).
    if (amount <= 0 || prop.reserved) return;
    if (this.stands(prop)) {
      this.ring(prop, amount, color);
      return;
    }
    const force = (heavy ? 8 : 4.5) + Math.min(5, amount / 20);
    if (prop.building && !this.healing && prop.sliceIndex >= 0 && this.structures.has(prop.sliceIndex)) {
      // Buildings come apart member by member (#22).
      if (prop.alive) {
        prop.hitTime = 0.32;
        prop.hitTilt = (Math.random() - 0.5) * 0.08;
        prop.hitWobble = Math.min(1.4, amount / 18);
      }
      // The blow lands inside the slice budget (promotion and shatters cost a few ms).
      const at = { x: _at.x, y: _at.y, z: _at.z };
      const index = prop.sliceIndex;
      this.slices.defer(() => {
        const broke = this.structures.damage(index, at, reach, amount, force);
        this.events.push({
          kind: broke > 0 ? 'propBreak' : 'propHit',
          x: at.x,
          y: at.y,
          z: at.z,
          color,
          dustColor: prop.dustColor,
          scale: broke > 0 ? Math.min(2.4, 1 + broke * 0.25) : 1.2,
          shake: broke > 0 ? Math.min(0.46, 0.14 + broke * 0.05) : 0,
          shakeDuration: broke > 0 ? 0.45 : 0,
          kick: broke > 0 ? Math.min(5.2, 1.5 + broke * 0.6) : 0,
          big: broke >= 4,
          material: prop.sound,
        });
      });
      return;
    }
    if (!prop.alive) return;
    prop.hp -= amount;
    prop.hitTime = 0.32;
    prop.hitTilt = (Math.random() - 0.5) * 0.08;
    prop.hitWobble = Math.min(1.4, amount / 18);
    if (prop.hp <= 0) {
      this.breakProp(prop, heavy, force);
      return;
    }
    this.events.push({
      kind: 'propHit',
      x: prop.x,
      y: this.terrain.heightAt(prop.x, prop.z) + prop.height * (0.35 + Math.random() * 0.3),
      z: prop.z,
      color,
      dustColor: prop.dustColor,
      scale: prop.style === 'hut' ? 1.2 : prop.style === 'tree' ? 0.8 : 0.65,
      shake: 0,
      shakeDuration: 0,
      kick: 0,
      big: false,
      material: prop.sound,
    });
  }

  /** A blow on something that stands: dust, chips and leaves off it, a shiver, a sound. */
  private ring(prop: Prop, amount: number, color: number): void {
    const now = performance.now();
    if (now - (this.rang.get(prop) ?? -1e9) < 160) return;
    this.rang.set(prop, now);
    const base = this.terrain.heightAt(prop.x, prop.z);
    // On the wall that was struck, not in the middle of the house.
    let dx = _at.x - prop.x;
    let dz = _at.z - prop.z;
    const l = Math.hypot(dx, dz);
    const out = Math.min(l, prop.radius * 0.85);
    dx = l > 0.01 ? (dx / l) * out : 0;
    dz = l > 0.01 ? (dz / l) * out : 0;
    const y = THREE.MathUtils.clamp(_at.y, base + 0.4, base + prop.height * 0.8);
    const wood = prop.sound !== 'stone';
    // The mark goes on the wall itself: a ray from outside finds it.
    const r = l > 0.01 ? prop.radius * 1.5 : 0;
    if (r > 0) {
      _from.set(prop.x + ((_at.x - prop.x) / l) * r, y, prop.z + ((_at.z - prop.z) / l) * r);
      _dir.set(prop.x - _from.x, 0, prop.z - _from.z).normalize();
      if (this.physics.raycast(_from, _dir, r, LAYER.PROP, _met)) {
        _c.set(color);
        // Warm colours burn, cold ones only bruise the plaster.
        mark(_met.x, _met.y, _met.z, Math.min(1.7, 0.55 + amount * 0.012), _c.r > _c.b * 1.35 ? 1 : 0.3);
      }
    }
    if (!prop.building) {
      prop.hitTime = 0.24;
      prop.hitTilt = 0;
      prop.hitWobble = Math.min(0.25, amount / 160);
    }
    this.debris.spawn({ x: prop.x + dx, y, z: prop.z + dz, count: Math.round(Math.min(14, 4 + amount * 0.12) * this.quality), colors: prop.debrisColors, speed: 3, up: 3.2, size: 0.13, spread: 0.6, height: 0.6, life: 4, splinter: wood ? 0.6 : 0.15, material: wood ? 'wood' : 'stone' });
    // What lies on the roof slides off it.
    if (prop.building && amount > 12) this.debris.spawn({ x: prop.x + dx * 0.8, y: base + prop.height * 0.75, z: prop.z + dz * 0.8, count: Math.round(8 * this.quality), colors: [0xdb4a2a, 0xee8a2a, 0xffc04a], speed: 1.6, up: 1.4, size: 0.16, spread: prop.radius * 0.6, height: 0.6, life: 6, material: 'leaf' });
    this.events.push({ kind: 'propHit', x: prop.x + dx, y, z: prop.z + dz, color, dustColor: prop.dustColor, scale: Math.min(1.5, 0.7 + amount * 0.01), shake: 0, shakeDuration: 0, kick: 0, big: false, material: prop.sound });
  }

  /** The healing world: a prop is whole again, up from the ground. */
  private standBack(prop: Prop): void {
    prop.alive = true;
    prop.reserved = false;
    prop.structural = false;
    prop.hp = prop.maxHp;
    prop.hitTime = 0;
    prop.mesh.visible = true;
    prop.mesh.rotation.set(0, prop.yaw, 0);
    prop.rubble.visible = false;
    if (prop.rotor) prop.rotor.visible = true;
    this.addColliders(prop);
    this.rising.push({ prop, t: 0 });
    prop.mesh.scale.setScalar(0.04);
  }

  private readonly rising: Array<{ prop: Prop; t: number }> = [];
  /** Props laid down as plain rubble (no slice source), waiting to come back. */
  private readonly laid: Array<{ prop: Prop; at: number }> = [];
  private clock = 0;

  private heal(dt: number): void {
    this.clock += dt;
    for (let i = this.laid.length - 1; i >= 0; i--) {
      const { prop, at } = this.laid[i];
      if (at > this.clock) continue;
      if (!prop.alive && this.occupied(prop.x, prop.z, prop.radius + 0.8)) {
        this.laid[i].at = this.clock + 4;
        continue;
      }
      this.laid.splice(i, 1);
      if (!prop.alive) this.standBack(prop);
    }
    for (let i = this.rising.length - 1; i >= 0; i--) {
      const g = this.rising[i];
      g.t += dt / (g.prop.style === 'tree' ? 2.4 : 0.6);
      const u = Math.min(1, g.t) - 1;
      g.prop.mesh.scale.setScalar(g.t >= 1 ? 1 : Math.max(0.04, 1 + 2.2 * u * u * u + 1.2 * u * u));
      if (g.t >= 1) this.rising.splice(i, 1);
    }
  }

  /** #100: the blow being dealt tears things to pieces. */
  private tearing = false;

  private breakProp(prop: Prop, heavy: boolean, force: number): void {
    const gy = this.terrain.heightAt(prop.x, prop.z);
    // #22: trees fell away from the blow; stone shatters into Voronoi chunks.
    // Both run inside the slice budget (a Cleave can break a dozen props in
    // one frame); the prop stands, reserved, until its turn. The old rubble
    // swap stays as the fallback.
    const real = prop.sliceIndex >= 0 && (!prop.building || this.healing);
    if (real) {
      prop.reserved = true;
      const index = prop.sliceIndex;
      const torn = this.tearing;
      const at = { x: _at.x, y: THREE.MathUtils.clamp(_at.y, gy + 0.2, gy + prop.height * 0.8), z: _at.z };
      this.slices.defer(() => {
        prop.reserved = false;
        if (!prop.alive) return;
        let done = false;
        if (prop.style === 'tree' && !torn) {
          let dx = prop.x - at.x;
          let dz = prop.z - at.z;
          if (Math.hypot(dx, dz) < 0.05) {
            dx = Math.sin(prop.yaw + 1);
            dz = Math.cos(prop.yaw + 1);
          }
          done = this.slices.fell(index, dx, dz);
        } else done = this.slices.shatterSource(index, at, force) > 0;
        if (!done) this.layRubble(prop);
      });
    } else this.layRubble(prop);
    this.flora.scorchGround(prop.x, prop.z, prop.radius * 1.15);

    const q = this.quality * (real ? 0.45 : 1);
    if (prop.style === 'tree') {
      this.debris.spawn({
        x: prop.x,
        y: gy + 0.4,
        z: prop.z,
        count: Math.round(26 * q),
        colors: prop.debrisColors,
        speed: 4.2,
        up: 5.2,
        size: 0.27,
        spread: 0.8,
        height: prop.height * 0.75,
        life: 10,
        splinter: 0.42,
        material: 'wood',
      });
      this.debris.spawn({
        x: prop.x,
        y: gy + prop.height * 0.55,
        z: prop.z,
        count: Math.round(24 * q),
        colors: prop.debrisColors.slice(3),
        speed: 2.8,
        up: 3.4,
        size: 0.19,
        spread: 1.2,
        height: prop.height * 0.5,
        life: 8.5,
        splinter: 0.55,
        material: 'leaf',
      });
    } else if (prop.style === 'hut') {
      this.debris.spawn({
        x: prop.x,
        y: gy + 0.7,
        z: prop.z,
        count: Math.round(56 * q),
        colors: prop.debrisColors,
        speed: 5.8,
        up: 7.4,
        size: 0.3,
        spread: 2.0,
        height: prop.height * 0.7,
        life: 11.5,
        splinter: 0.35,
        material: 'stone',
      });
      this.debris.spawn({
        x: prop.x,
        y: gy + prop.height * 0.55,
        z: prop.z,
        count: Math.round(42 * q),
        colors: [PAL.bark, PAL.barkDeep, PAL.barkLight, PAL.leafAmber, 0x7c6240],
        speed: 4.4,
        up: 5.8,
        size: 0.24,
        spread: 2.5,
        height: prop.height * 0.4,
        life: 10,
        splinter: 0.62,
        material: 'wood',
      });
      // Roof tiles slide off the collapsing hut.
      this.debris.spawn({
        x: prop.x,
        y: gy + prop.height * 0.8,
        z: prop.z,
        count: Math.round(16 * q),
        colors: [0x9a6a3a, 0x7c5a3c, PAL.leafAmber, 0xa8784a],
        speed: 3.6,
        up: 4.2,
        size: 0.3,
        spread: 1.8,
        height: 0.4,
        material: 'tile',
      });
    } else {
      const count = Math.round(prop.debrisCount * q);
      this.debris.spawn({
        x: prop.x,
        y: gy + 0.35,
        z: prop.z,
        count,
        colors: prop.debrisColors,
        speed: prop.style === 'boulder' ? 5.2 : 4.6,
        up: prop.style === 'boulder' ? 6.4 : 5.4,
        size: prop.style === 'boulder' ? 0.32 : 0.28,
        spread: prop.style === 'boulder' ? 1.25 : 0.85,
        height: prop.height * 0.65,
        life: 10,
        splinter: prop.sound === 'wood' ? 0.6 : 0.18,
        material: prop.sound === 'wood' ? 'wood' : 'stone',
      });
    }

    if (prop.kind === 'lantern') {
      this.events.push({ kind: 'propHit', x: prop.x, y: gy, z: prop.z, color: 0xffb060, dustColor: prop.dustColor, scale: 0.5, shake: 0, shakeDuration: 0, kick: 0, big: false, material: 'wood', quiet: true, fire: true });
    }
    const shake = prop.style === 'hut' ? 0.46 : prop.style === 'tree' ? 0.25 : prop.style === 'boulder' ? 0.3 : 0.28;
    this.events.push({
      kind: 'propBreak',
      x: prop.x,
      y: gy + prop.height * 0.45,
      z: prop.z,
      color: prop.accent,
      dustColor: prop.dustColor,
      scale: prop.style === 'hut' ? 2.4 : prop.style === 'tree' ? 1.35 : 1.2,
      shake,
      shakeDuration: prop.style === 'hut' ? 0.55 : 0.38,
      kick: prop.style === 'hut' ? 5.2 : prop.style === 'tree' ? 2.6 : 3.0,
      big: prop.style === 'hut',
      material: prop.sound,
    });
    void heavy;
  }

  /** The pre-#22 break: hide the prop, show its static rubble mesh. */
  private layRubble(prop: Prop): void {
    if (this.healing) this.laid.push({ prop, at: this.clock + REGROW });
    prop.alive = false;
    prop.mesh.visible = false;
    this.removeColliders(prop);
    prop.rubble.position.y = this.terrain.heightAt(prop.x, prop.z) + 0.01;
    prop.rubble.visible = true;
  }

  /**
   * Props no longer whole (#22 save): broken, shattered, felled, sliced or
   * a building that lost members. They reload as settled rubble.
   */
  ruinIds(): string[] {
    const out: string[] = [];
    for (const prop of this.props) if (!prop.alive || prop.structural) out.push(prop.mesh.name);
    return out;
  }

  /** Lay saved ruins down as settled rubble (after a reset). Returns the count. */
  restoreRuins(ids: readonly string[]): number {
    const wanted = new Set(ids);
    let n = 0;
    for (const prop of this.props) {
      if (!wanted.has(prop.mesh.name) || !prop.alive) continue;
      prop.alive = false;
      prop.hp = 0;
      prop.mesh.visible = false;
      this.removeColliders(prop);
      prop.rubble.position.y = this.terrain.heightAt(prop.x, prop.z) + 0.01;
      prop.rubble.visible = true;
      this.flora.scorchGround(prop.x, prop.z, prop.radius * 1.15);
      n++;
    }
    return n;
  }

  /** Debug/test (#24): every prop within `radius` of a point. */
  propsNear(x: number, z: number, radius: number): Array<{ name: string; kind: string; x: number; z: number; yaw: number; radius: number; height: number; alive: boolean; structural: boolean; building: boolean; source: number; triangles: number }> {
    const out = [];
    for (const p of this.props) {
      if (Math.hypot(p.x - x, p.z - z) > radius) continue;
      out.push({ name: p.mesh.name, kind: p.kind, x: p.x, z: p.z, yaw: p.yaw, radius: p.radius, height: p.height, alive: p.alive, structural: p.structural, building: p.building, source: p.sliceIndex, triangles: p.mesh.geometry.getAttribute('position').count / 3 });
    }
    return out;
  }

  /** Is this prop standing (or, for a building, any of it)? */
  isStanding(index: number): boolean {
    const prop = this.props[index];
    return Boolean(prop && (prop.alive || prop.structural));
  }

  update(dt: number, elapsed: number): void {
    if (this.healing) this.heal(Math.min(dt, 0.05));
    this.voxels?.update(dt);
    this.debris.update(dt);
    this.slices.update(dt);
    this.structures.update(Math.min(dt, 0.05));
    const step = Math.min(dt, 0.05);
    for (const prop of this.props) {
      if (prop.alive) {
        const gy = this.terrain.heightAt(prop.x, prop.z);
        prop.mesh.position.y = THREE.MathUtils.damp(prop.mesh.position.y, gy - 0.04, 10, step);
        if (prop.hitTime > 0) {
          prop.hitTime = Math.max(0, prop.hitTime - step);
          const t = prop.hitTime;
          const wobble = Math.sin(t * 52) * t * prop.hitWobble * 0.35;
          prop.mesh.rotation.set(prop.hitTilt * t * 2 + wobble * 0.3, prop.yaw, wobble);
        } else if (prop.mesh.rotation.x !== 0 || prop.mesh.rotation.z !== 0) {
          prop.mesh.rotation.x = THREE.MathUtils.damp(prop.mesh.rotation.x, 0, 12, step);
          prop.mesh.rotation.z = THREE.MathUtils.damp(prop.mesh.rotation.z, 0, 12, step);
        }
        if (prop.rotor?.visible) prop.rotor.rotation.z -= step * 0.7;
      } else {
        prop.rubble.position.y = this.terrain.heightAt(prop.x, prop.z) + 0.01;
      }
    }
    void elapsed;
  }

  reset(): void {
    this.rising.length = this.laid.length = 0;
    this.voxels?.reset();
    this.structures.reset();
    this.slices.reset();
    this.debris.clear();
    this.terrain.resetCraters();
    this.flora.restoreGround();
    this.events = [];
    for (const prop of this.props) {
      prop.alive = true;
      prop.reserved = false;
      prop.structural = false;
      prop.hp = prop.maxHp;
      prop.stage = 0;
      prop.hitTime = 0;
      prop.hitWobble = 0;
      prop.hitTilt = 0;
      prop.mesh.visible = true;
      prop.mesh.scale.set(1, 1, 1);
      prop.mesh.rotation.set(0, prop.yaw, 0);
      prop.mesh.position.y = this.terrain.heightAt(prop.x, prop.z) - 0.04;
      prop.rubble.visible = false;
      if (prop.rotor) prop.rotor.visible = true;
      prop.tolled = false;
      this.addColliders(prop);
    }
  }

  /**
   * Stand every prop inside a disc back up (#24 "Village Restoration"):
   * pieces and rubble there go, buildings forget their members. Craters
   * and the rest of the world stay as they are. Returns the props restored.
   */
  restoreWithin(x: number, z: number, radius: number): number {
    const sources = new Set(this.slices.resetWithin(x, z, radius));
    let n = 0;
    for (const prop of this.props) {
      if (Math.hypot(prop.x - x, prop.z - z) > radius) continue;
      if (prop.sliceIndex >= 0) this.structures.resetOne(prop.sliceIndex);
      const whole = prop.alive && !prop.structural && !sources.has(prop.sliceIndex);
      prop.reserved = false;
      prop.structural = false;
      prop.hp = prop.maxHp;
      prop.stage = 0;
      prop.hitTime = 0;
      prop.mesh.visible = true;
      prop.mesh.rotation.set(0, prop.yaw, 0);
      prop.rubble.visible = false;
      if (prop.rotor) prop.rotor.visible = true;
      prop.tolled = false;
      if (!prop.alive || !whole) {
        prop.alive = true;
        this.removeColliders(prop);
        this.addColliders(prop);
        n++;
      }
    }
    this.debris.clear();
    return n;
  }

  dispose(): void {
    this.voxels?.dispose();
    this.slices.dispose();
    for (const prop of this.props) this.removeColliders(prop);
    this.debris.dispose();
  }
}
