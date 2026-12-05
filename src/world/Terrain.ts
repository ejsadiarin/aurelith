import * as THREE from 'three';
import { rand } from '../core/rng';
import { clamp, distToSegment, fbm2, hash3, lerp, noise2, ridged2, smoothstep } from './noise';
import { PAL, SUN_DIR } from './palette';

export const TERRAIN_SIZE = 220;
export const TERRAIN_HALF = TERRAIN_SIZE / 2;
export const TERRAIN_SEG = 180;
export const TERRAIN_STEP = TERRAIN_SIZE / TERRAIN_SEG;

export const SHRINE_POS = {
  verdant: { x: -26, z: 12 },
  tide: { x: 34, z: -6 },
  sun: { x: -16, z: -42 },
} as const;

export const CROWN_POS = { x: 1, z: -67 };
export const TREE_POS = { x: -52, z: 28 };
export const WATERFALL_POS = { x: 57, z: -12 };
export const START_POS = { x: 0, z: 12 };

export interface WaterBody {
  x: number;
  z: number;
  radius: number;
  level: number;
  phase: number;
  squash: number;
  kind: 'pond' | 'marsh' | 'splash';
}

export const WATER_BODIES: WaterBody[] = [
  { x: 49, z: -13, radius: 9.8, level: 0.72, phase: 0.8, squash: 0.86, kind: 'pond' },
  { x: 12.4, z: 57, radius: 5.2, level: 0.18, phase: 2.6, squash: 0.74, kind: 'marsh' },
  { x: 58.5, z: -12, radius: 3.1, level: 0.72, phase: 1.4, squash: 1, kind: 'splash' },
];

export interface StreamNode {
  x: number;
  z: number;
  level: number;
}

/** The brook falls from the east pool toward a quiet southern marsh. */
export const STREAM_NODES: StreamNode[] = [
  { x: 44.5, z: -7.4, level: 0.7 },
  { x: 42.5, z: -4.3, level: 0.67 },
  { x: 39.0, z: -1.2, level: 0.63 },
  { x: 36.0, z: 2.0, level: 0.59 },
  { x: 33.0, z: 5.8, level: 0.55 },
  { x: 30.8, z: 9.4, level: 0.51 },
  { x: 29.0, z: 12.6, level: 0.47 },
  { x: 26.2, z: 15.4, level: 0.44 },
  { x: 23.5, z: 17.4, level: 0.41 },
  { x: 21.5, z: 20.0, level: 0.38 },
  { x: 20.3, z: 23.4, level: 0.35 },
  { x: 18.2, z: 27.0, level: 0.32 },
  { x: 16.0, z: 30.0, level: 0.29 },
  { x: 15.4, z: 34.2, level: 0.26 },
  { x: 15.0, z: 38.5, level: 0.235 },
  { x: 13.4, z: 42.0, level: 0.21 },
  { x: 13.8, z: 46.0, level: 0.19 },
  { x: 12.0, z: 50.5, level: 0.18 },
  { x: 12.4, z: 57.0, level: 0.18 },
];

export const STREAM_WIDTH = 2.1;

interface FlattenZone {
  x: number;
  z: number;
  inner: number;
  outer: number;
  target: number;
}

interface TerrainCrater {
  x: number;
  z: number;
  radius: number;
  depth: number;
  seed: number;
}

export const MAX_CRATERS = 64;

export interface TerrainCut {
  points: Array<{ x: number; z: number }>;
  lengths: number[];
  width: number;
  depth: number;
  seed: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const MAX_CUTS = 16;

const MAX_CUT_POINTS = 48;
const MAX_CUT_LENGTH = 38;
const MIN_CUT_SPACING = 0.25;
const _cutT = [0];
const _cutSample = [0, 0];

/**
 * Clamp, deduplicate and bound a drawn slash. Dense input is resampled rather
 * than truncated so a long gesture still reaches its endpoint.
 */
function prepareCutPath(
  points: Array<{ x: number; z: number }>,
  half: number,
): Array<{ x: number; z: number }> | null {
  const limit = half - 0.75;
  const cleaned: Array<{ x: number; z: number }> = [];
  let inspected = 0;
  for (const p of points) {
    if (inspected++ >= 512) break;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const x = clamp(p.x, -limit, limit);
    const z = clamp(p.z, -limit, limit);
    const last = cleaned[cleaned.length - 1];
    if (last && Math.hypot(x - last.x, z - last.z) < MIN_CUT_SPACING) continue;
    cleaned.push({ x, z });
  }
  if (cleaned.length < 2) return null;

  const trimmed: Array<{ x: number; z: number }> = [cleaned[0]];
  let total = 0;
  for (let i = 1; i < cleaned.length; i++) {
    const a = trimmed[trimmed.length - 1];
    const b = cleaned[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) continue;
    if (total + len >= MAX_CUT_LENGTH) {
      const t = (MAX_CUT_LENGTH - total) / len;
      if (t > 0.001) trimmed.push({ x: a.x + dx * t, z: a.z + dz * t });
      break;
    }
    trimmed.push({ x: b.x, z: b.z });
    total += len;
  }
  if (trimmed.length < 2) return null;

  if (trimmed.length <= MAX_CUT_POINTS) return trimmed;

  const lengths = cutLengths(trimmed);
  const full = lengths[lengths.length - 1];
  if (full < 1e-4) return null;
  const out: Array<{ x: number; z: number }> = [];
  let seg = 0;
  for (let k = 0; k < MAX_CUT_POINTS; k++) {
    const target = (full * k) / (MAX_CUT_POINTS - 1);
    while (seg < trimmed.length - 2 && lengths[seg + 1] < target) seg++;
    const segLen = lengths[seg + 1] - lengths[seg];
    const t = segLen > 1e-6 ? (target - lengths[seg]) / segLen : 0;
    out.push({
      x: trimmed[seg].x + (trimmed[seg + 1].x - trimmed[seg].x) * t,
      z: trimmed[seg].z + (trimmed[seg + 1].z - trimmed[seg].z) * t,
    });
  }
  return out;
}

function cutLengths(points: Array<{ x: number; z: number }>): number[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(
      lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z),
    );
  }
  return lengths;
}

/** Deterministic edge wobble shared by the heightfield and the scorch pass. */
function cutWobble(along: number, seed: number): number {
  return 1 + 0.11 * Math.sin(along * 2.45 + seed) + 0.05 * Math.sin(along * 6.3 - seed * 1.7);
}

/** out[0] = nearest distance, out[1] = distance along the polyline. */
function nearestOnCut(
  points: Array<{ x: number; z: number }>,
  lengths: number[],
  x: number,
  z: number,
  out: number[],
): void {
  let best = Infinity;
  let along = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = distToSegment(x, z, points[i].x, points[i].z, points[i + 1].x, points[i + 1].z, _cutT);
    if (d < best) {
      best = d;
      along = lengths[i] + (lengths[i + 1] - lengths[i]) * _cutT[0];
    }
  }
  out[0] = best;
  out[1] = along;
}

const FLATS: FlattenZone[] = [
  { x: 0, z: 9, inner: 8, outer: 22, target: 0.95 },
  { x: 1, z: -67, inner: 13, outer: 26, target: 0.95 },
  { x: -26, z: 12, inner: 3, outer: 8.5, target: 1.7 },
  { x: 34, z: -6, inner: 3, outer: 9, target: 1.2 },
  { x: -16, z: -42, inner: 3.5, outer: 9.5, target: 3.55 },
  { x: -52, z: 28, inner: 4.5, outer: 13, target: 4.4 },
  { x: 49, z: -13, inner: 7, outer: 18, target: 1.35 },
  { x: 31, z: 30, inner: 3, outer: 9.5, target: 1.55 },
  { x: -36, z: -9, inner: 2.5, outer: 8.5, target: 1.9 },
  { x: 12.4, z: 57, inner: 3, outer: 9, target: 1.2 },
];

export interface PathSpec {
  name: string;
  width: number;
  points: Array<[number, number]>;
}

export const PATH_SPECS: PathSpec[] = [
  {
    name: 'Pilgrim Road',
    width: 1.5,
    points: [
      [0, 14],
      [1, 5],
      [2, -4],
      [0.5, -14],
      [-1.5, -25],
      [-2, -34],
      [-1, -43],
      [0.5, -54],
      [1, -63],
    ],
  },
  {
    name: 'Verdant Walk',
    width: 1.2,
    points: [
      [0, 12],
      [-7, 12.8],
      [-14, 13.4],
      [-20, 12.6],
      [-26, 12],
    ],
  },
  {
    name: 'Tide Walk',
    width: 1.3,
    points: [
      [0, 12],
      [9, 9.5],
      [18, 5.4],
      [26, 0.4],
      [34, -6],
    ],
  },
  {
    name: 'Pool Lookout',
    width: 0.9,
    points: [
      [34, -6],
      [36.2, -8],
      [37.8, -9.6],
    ],
  },
  {
    name: 'Golden Way',
    width: 1.1,
    points: [
      [-26, 12],
      [-32, 16.5],
      [-39, 21],
      [-46, 25.2],
      [-52, 28],
    ],
  },
  {
    name: 'Chapel Path',
    width: 1.0,
    points: [
      [5.5, 15.5],
      [12, 18],
      [17, 21],
      [22, 24],
      [27, 27],
      [31, 30],
    ],
  },
  {
    name: 'Sun Steps',
    width: 1.3,
    points: [
      [-1.5, -25],
      [-6, -30],
      [-11, -35],
      [-16, -39.5],
      [-16, -42],
    ],
  },
  {
    name: 'Ridge of Columns',
    width: 1.3,
    points: [
      [-16, -42],
      [-11, -49],
      [-6, -56],
      [-3, -62],
      [1, -67],
    ],
  },
  {
    name: 'Stargazer Path',
    width: 0.9,
    points: [
      [-26, 12],
      [-30, 4],
      [-33, -3],
      [-36, -9],
    ],
  },
];

/* ------------------------------------------------------------------ */

interface PathSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ha: number;
  hb: number;
  width: number;
}

class PathNetwork {
  private segments: PathSegment[] = [];

  constructor(specs: PathSpec[], sample: (x: number, z: number) => number) {
    for (const spec of specs) {
      const pts = spec.points;
      const heights = pts.map(([x, z]) => sample(x, z));
      for (let i = 0; i < pts.length - 1; i++) {
        this.segments.push({
          ax: pts[i][0],
          az: pts[i][1],
          bx: pts[i + 1][0],
          bz: pts[i + 1][1],
          ha: heights[i],
          hb: heights[i + 1],
          width: spec.width,
        });
      }
    }
  }

  /** Blend the terrain toward a smooth path surface within the trail corridor. */
  flatten(x: number, z: number, h: number): number {
    let bestEdge = Infinity;
    let targetSum = 0;
    let weightSum = 0;
    for (const s of this.segments) {
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      const denom = abx * abx + abz * abz;
      let t = denom > 1e-9 ? ((x - s.ax) * abx + (z - s.az) * abz) / denom : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (s.ax + abx * t);
      const dz = z - (s.az + abz * t);
      const d = Math.sqrt(dx * dx + dz * dz);
      const edge = d - s.width;
      if (edge < bestEdge) bestEdge = edge;
      const target = s.ha + (s.hb - s.ha) * t;
      const w = 1 - smoothstep(s.width * 0.55, s.width + 2.4, d);
      if (w > 0) {
        targetSum += target * w;
        weightSum += w;
      }
    }
    if (weightSum > 1e-5) {
      const target = targetSum / weightSum;
      h = lerp(h, target, Math.min(1, weightSum * 0.88));
    }
    return h;
  }

  /** Signed distance to the nearest path edge (negative = on the trail). */
  edgeDistance(x: number, z: number): number {
    let best = Infinity;
    for (const s of this.segments) {
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      const denom = abx * abx + abz * abz;
      let t = denom > 1e-9 ? ((x - s.ax) * abx + (z - s.az) * abz) / denom : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (s.ax + abx * t);
      const dz = z - (s.az + abz * t);
      const edge = Math.sqrt(dx * dx + dz * dz) - s.width;
      if (edge < best) best = edge;
    }
    return best;
  }
}

/* ------------------------------------------------------------------ */

function eastEscarpment(x: number, z: number): number {
  const t = smoothstep(59.4, 65.2, x);
  const ridge = fbm2(x * 0.09 + 4.2, z * 0.09 - 7.3, 3);
  const fallFocus = 0.62 + 0.38 * Math.exp(-Math.pow((z + 12) / 30, 2));
  return Math.pow(t, 0.82) * (9.4 + ridge * 4.4) * fallFocus;
}

function boundaryLift(x: number, z: number, out: number[]): number {
  const e = Math.max(Math.abs(x), Math.abs(z)) / TERRAIN_HALF;
  out[0] = e;
  // The ramparts begin late and climb gently, leaving an airy band of sky.
  const t = Math.pow(smoothstep(0.80, 1.0, e), 1.5);
  if (t <= 0.0001) return 0;
  const angle = Math.atan2(z, x);
  const ridge = ridged2(x * 0.028 + 7.1, z * 0.028 - 2.6, 3);
  const broad = fbm2(x * 0.011 - 2.2, z * 0.011 + 9.5, 3);
  const ribs = Math.pow(ridged2(x * 0.085 + 1.3, z * 0.085 + 4.4, 2), 2);
  const chips = (noise2(x * 0.19 + 6.2, z * 0.19 - 3.7) - 0.5) * 4.5;
  // Long saddles and broken teeth, never a uniform wall.
  const gate =
    0.36 +
    0.64 *
      smoothstep(
        0.24,
        0.72,
        noise2(Math.cos(angle) * 2.3 + 4.4, Math.sin(angle) * 2.3 - 6.2),
      );
  const tooth =
    Math.pow(
      smoothstep(0.42, 0.88, noise2(Math.cos(angle) * 4.4 - 9, Math.sin(angle) * 4.4 + 2.3)),
      2,
    ) * 10;
  let h = t * (7 + ridge * 10 + broad * 5 + ribs * 3.2 + tooth + chips) * gate;
  // A deliberate low saddle north of the valley so the Crownless Arch owns
  // the skyline instead of the wall behind it.
  const saddle = smoothstep(14, 82, -z) * (1 - smoothstep(24, 62, Math.abs(x)));
  h *= 1 - saddle * 0.64;
  return Math.max(0, Math.min(h * 0.68, 19));
}


const _edgeOut = [0];

/** Analytic surface before trails and water. */
function rawHeight(x: number, z: number): number {
  const macro = fbm2(x * 0.017 + 31.7, z * 0.017 - 12.1, 4);
  const meso = fbm2(x * 0.052 - 7.2, z * 0.052 + 3.8, 3);
  const micro = fbm2(x * 0.17 + 1.3, z * 0.17 - 4.6, 2);
  let h = 0.9 + (macro - 0.5) * 5.2 + (meso - 0.5) * 1.2 + (micro - 0.5) * 0.2;
  h -= 0.5 * smoothstep(0.55, 0.78, fbm2(x * 0.034 + 11.4, z * 0.034 + 5.2, 2));

  // Great tree knoll and the long sun ridge.
  h += 2.9 * Math.exp(-(Math.pow((x + 52) / 25, 2) + Math.pow((z - 28) / 29, 2)));
  h += 2.15 * Math.exp(-(Math.pow((x + 18) / 32, 2) + Math.pow((z + 42) / 14, 2)));
  h += 1.1 * smoothstep(25, 78, -z);
  h -= 0.45 * smoothstep(26, 68, z);

  h += boundaryLift(x, z, _edgeOut);

  // Flatten authored playable pockets.
  for (const zone of FLATS) {
    const dx = x - zone.x;
    const dz = z - zone.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < zone.outer) {
      const w = 1 - smoothstep(zone.inner, zone.outer, d);
      h = lerp(h, zone.target, w * 0.93);
    }
  }

  // The eastern escarpment is applied after flats so its face stays dramatic.
  h += eastEscarpment(x, z);
  return h;
}

/**
 * Everything that makes one heightfield a particular place. The Halo Fields
 * valley is the default; the Training Grounds (#7) supply their own arena.
 */
export interface TerrainLayout {
  id: string;
  /** Analytic surface before trails and water are baked in. */
  rawHeight: (x: number, z: number) => number;
  paths: PathSpec[];
  stream: StreamNode[];
  water: WaterBody[];
  /** `[x, z, inner, outer]` discs of authored stone where craters are damped. */
  pads: ReadonlyArray<readonly [number, number, number, number]>;
  /** Optional per-face colour pass applied after the default meadow paint. */
  paint?: (x: number, z: number, y: number, normalY: number, sunDot: number, out: THREE.Color) => void;
  /** Square ground grid drawn by the terrain shader (1 m / 5 m markings). */
  grid?: { x: number; z: number; half: number; y: number };
}

export const VALLEY_LAYOUT: TerrainLayout = {
  id: 'valley',
  rawHeight,
  paths: PATH_SPECS,
  stream: STREAM_NODES,
  water: WATER_BODIES,
  pads: [
    [SHRINE_POS.verdant.x, SHRINE_POS.verdant.z, 3.2, 8.5],
    [SHRINE_POS.tide.x, SHRINE_POS.tide.z, 3.2, 9],
    [SHRINE_POS.sun.x, SHRINE_POS.sun.z, 3.5, 9.5],
    [CROWN_POS.x, CROWN_POS.z, 13, 24],
    [TREE_POS.x, TREE_POS.z, 3.5, 10],
    [-36, -9, 6.5, 11],
    [31, 30, 6, 12],
    [20.3, 23.4, 4, 8],
  ],
};

/* ------------------------------------------------------------------ */

interface StreamSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  la: number;
  lb: number;
}

class StreamNetwork {
  private segments: StreamSegment[] = [];
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;

  constructor(nodes: StreamNode[]) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < nodes.length - 1; i++) {
      this.segments.push({
        ax: nodes[i].x,
        az: nodes[i].z,
        bx: nodes[i + 1].x,
        bz: nodes[i + 1].z,
        la: nodes[i].level,
        lb: nodes[i + 1].level,
      });
      minX = Math.min(minX, nodes[i].x);
      maxX = Math.max(maxX, nodes[i].x);
      minZ = Math.min(minZ, nodes[i].z);
      maxZ = Math.max(maxZ, nodes[i].z);
    }
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
  }

  /** out[0] = distance, out[1] = interpolated water level. */
  sample(x: number, z: number, out: number[]): void {
    let best = Infinity;
    let streamLevel = 0.4;
    for (const s of this.segments) {
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      const denom = abx * abx + abz * abz;
      let t = denom > 1e-9 ? ((x - s.ax) * abx + (z - s.az) * abz) / denom : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (s.ax + abx * t);
      const dz = z - (s.az + abz * t);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) {
        best = d;
        streamLevel = s.la + (s.lb - s.la) * t;
      }
    }
    out[0] = best;
    out[1] = streamLevel;
  }
}

export function pondRadiusAt(angle: number, body: WaterBody): number {
  const wobble =
    1 +
    0.085 * Math.sin(angle * 3 + body.phase) +
    0.052 * Math.sin(angle * 5 - body.phase * 1.7) +
    0.028 * Math.sin(angle * 9 + 1.3);
  return body.radius * wobble;
}

export function pondNorm(x: number, z: number, body: WaterBody): number {
  const dx = (x - body.x) / body.squash;
  const dz = (z - body.z) * body.squash;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 1e-5) return 0;
  const angle = Math.atan2(dz, dx);
  return d / pondRadiusAt(angle, body);
}

const _streamSample = [0, 0];

/* Colors cached in linear space. */
const C_GRASS_LIGHT = new THREE.Color(PAL.grassLight);
const C_GRASS_GOLD = new THREE.Color(PAL.grassGold);
const C_GRASS_MID = new THREE.Color(PAL.grassMid);
const C_GRASS_DEEP = new THREE.Color(PAL.grassDeep);
const C_GRASS_TEAL = new THREE.Color(PAL.grassTeal);
const C_SAND = new THREE.Color(PAL.sand);
const C_SAND_PALE = new THREE.Color(PAL.sandPale);
const C_PATH_EDGE = new THREE.Color(PAL.pathEdge);
const C_BED = new THREE.Color(PAL.pondBed);
const C_BED_SAND = new THREE.Color(PAL.pondSand);
const C_CLIFF = new THREE.Color(PAL.cliff);
const C_CLIFF_LIGHT = new THREE.Color(PAL.cliffLight);
const C_CLIFF_WARM = new THREE.Color(0xb7a28b);
const C_STONE_SHADOW = new THREE.Color(PAL.stoneShadow);
const C_MOSS = new THREE.Color(PAL.moss);
const C_MOSS_DEEP = new THREE.Color(PAL.mossDeep);
const C_SOIL = new THREE.Color(PAL.soil);
const C_MOUNTAIN_HAZE = new THREE.Color(PAL.mountainHaze);
const C_PATH_GOLD = new THREE.Color(0xc89f5f);
const C_PATH_LIGHT = new THREE.Color(0xe3c080);
const C_ASH = new THREE.Color(0x332c25);
const C_BURNT_SOIL = new THREE.Color(0x5b442e);
const C_SCORCH_EMBER = new THREE.Color(0xa86b36);
const _tmpC = new THREE.Color();
const _rockC = new THREE.Color();
const _scorchOut = new Float32Array(2);

export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly heights: Float32Array;
  readonly paths: PathNetwork;
  readonly stream: StreamNetwork;
  readonly water: WaterBody[];
  private readonly seg: number;
  private readonly step: number;
  private readonly half: number;
  private readonly cloudUniforms = { uTime: { value: 0 } };
  private readonly gridUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly baseHeights: Float32Array;
  private readonly baseColors: Float32Array;
  private readonly craters: TerrainCrater[] = [];
  private readonly cuts: TerrainCut[] = [];
  private readonly geometry: THREE.BufferGeometry;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly normalAttr: THREE.BufferAttribute;
  private readonly reshapeListeners: Array<() => void> = [];

  readonly layout: TerrainLayout;
  /** Grid cells per side and world size, for the physics heightfield (#5). */
  readonly segments = TERRAIN_SEG;
  readonly size = TERRAIN_SIZE;

  constructor(layout: TerrainLayout = VALLEY_LAYOUT) {
    this.layout = layout;
    this.seg = TERRAIN_SEG;
    this.step = TERRAIN_STEP;
    this.half = TERRAIN_HALF;
    this.paths = new PathNetwork(layout.paths, layout.rawHeight);
    this.stream = new StreamNetwork(layout.stream);
    this.water = layout.water;

    const dim = this.seg + 1;
    this.heights = new Float32Array(dim * dim);
    for (let j = 0; j < dim; j++) {
      const z = -this.half + j * this.step;
      for (let i = 0; i < dim; i++) {
        const x = -this.half + i * this.step;
        this.heights[j * dim + i] = this.computeHeight(x, z);
      }
    }

    const faces = this.seg * this.seg * 2;
    const positions = new Float32Array(faces * 9);
    const colors = new Float32Array(faces * 9);
    let p = 0;
    let c = 0;
    for (let j = 0; j < this.seg; j++) {
      const z0 = -this.half + j * this.step;
      const z1 = z0 + this.step;
      for (let i = 0; i < this.seg; i++) {
        const x0 = -this.half + i * this.step;
        const x1 = x0 + this.step;
        const h00 = this.heights[j * dim + i];
        const h10 = this.heights[j * dim + i + 1];
        const h01 = this.heights[(j + 1) * dim + i];
        const h11 = this.heights[(j + 1) * dim + i + 1];
        // triangle A: v00, v01, v10
        p = this.pushTriangle(
          positions,
          p,
          x0,
          h00,
          z0,
          x0,
          h01,
          z1,
          x1,
          h10,
          z0,
        );
        c = this.paintTriangle(colors, c, x0, z0, x0, z1, x1, z0, h00, h01, h10);
        // triangle B: v10, v01, v11
        p = this.pushTriangle(
          positions,
          p,
          x1,
          h10,
          z0,
          x0,
          h01,
          z1,
          x1,
          h11,
          z1,
        );
        c = this.paintTriangle(colors, c, x1, z0, x0, z1, x1, z1, h10, h01, h11);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    this.geometry = geo;
    this.positionAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    this.colorAttr = geo.getAttribute('color') as THREE.BufferAttribute;
    this.normalAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
    this.baseHeights = this.heights.slice();
    this.baseColors = colors.slice();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.96,
      metalness: 0,
      dithering: true,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCloudTime = this.cloudUniforms.uTime;
      shader.uniforms.uGrid = this.gridUniform;
      shader.vertexShader = `varying vec3 vCloudWorld;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n  vCloudWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
      shader.fragmentShader = `uniform float uCloudTime;\nuniform vec4 uGrid;\nvarying vec3 vCloudWorld;\n${shader.fragmentShader}`;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float cloudBig = sin(vCloudWorld.x * 0.045 + uCloudTime * 0.055)
                         * cos(vCloudWorld.z * 0.039 - uCloudTime * 0.043);
          float cloudFine = sin((vCloudWorld.x + vCloudWorld.z) * 0.087 + uCloudTime * 0.072);
          float cloudField = smoothstep(0.2, 0.82, 0.5 + cloudBig * 0.28 + cloudFine * 0.16);
          diffuseColor.rgb *= 1.0 - cloudField * 0.14;
        }
        if (uGrid.z > 0.0) {
          // Training Grounds floor: faint 1 m lines and bold 5 m lines so
          // AoE radii and cut lengths can be read straight off the ground.
          vec2 rel = vCloudWorld.xz - uGrid.xy;
          float inside = 1.0 - smoothstep(uGrid.z - 0.6, uGrid.z, max(abs(rel.x), abs(rel.y)));
          inside *= 1.0 - smoothstep(uGrid.w + 0.9, uGrid.w + 2.2, vCloudWorld.y);
          vec2 w1 = max(fwidth(rel), vec2(1e-4));
          vec2 g1 = abs(fract(rel + 0.5) - 0.5) / w1;
          float line1 = 1.0 - min(min(g1.x, g1.y), 1.0);
          vec2 r5 = rel * 0.2;
          vec2 w5 = max(fwidth(r5), vec2(1e-4)) * 1.8;
          vec2 g5 = abs(fract(r5 + 0.5) - 0.5) / w5;
          float line5 = 1.0 - min(min(g5.x, g5.y), 1.0);
          float fade = 1.0 - smoothstep(30.0, 70.0, length(cameraPosition - vCloudWorld));
          float grid = max(line1 * 0.14 * fade, line5 * 0.38) * inside;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.92, 0.74), grid);
        }`,
      );
    };
    material.customProgramCacheKey = () => 'aurelith-terrain-clouds-grid';
    if (layout.grid) {
      this.gridUniform.value.set(layout.grid.x, layout.grid.z, layout.grid.half, layout.grid.y);
    }
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'halo-fields-terrain';
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.updateMatrix();
  }

  private pushTriangle(
    out: Float32Array,
    o: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ): number {
    out[o++] = ax;
    out[o++] = ay;
    out[o++] = az;
    out[o++] = bx;
    out[o++] = by;
    out[o++] = bz;
    out[o++] = cx;
    out[o++] = cy;
    out[o++] = cz;
    return o;
  }

  private paintTriangle(
    out: Float32Array,
    o: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
    ha: number,
    hb: number,
    hc: number,
  ): number {
    const mx = (ax + bx + cx) / 3;
    const mz = (az + bz + cz) / 3;
    const my = (ha + hb + hc) / 3;
    // face normal's Y component (winding is upward)
    const ux = bx - ax;
    const uz = bz - az;
    const vx = cx - ax;
    const vz = cz - az;
    const nx = (hb - ha) * vz - uz * (hc - ha);
    const ny = uz * vx - ux * vz;
    const nz = ux * (hc - ha) - (hb - ha) * vx;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    const normalY = ny / nl;
    const sunDot = (nx * SUN_DIR.x + ny * SUN_DIR.y + nz * SUN_DIR.z) / nl;
    this.faceColor(mx, mz, my, normalY, sunDot, _tmpC);
    const rand = hash3(mx, my, mz, 881);
    const v = 0.945 + rand * 0.11;
    const r = _tmpC.r * v;
    const g = _tmpC.g * v;
    const b = _tmpC.b * v;
    for (let k = 0; k < 3; k++) {
      out[o++] = r;
      out[o++] = g;
      out[o++] = b;
    }
    return o;
  }

  private faceColor(x: number, z: number, y: number, normalY: number, sunDot: number, out: THREE.Color): void {
    const patch = fbm2(x * 0.033 + 2.1, z * 0.033 - 8.4, 3);
    const hollow = fbm2(x * 0.047 - 5.4, z * 0.047 + 3.2, 3);
    const fine = fbm2(x * 0.15 + 1.7, z * 0.15 - 4.6, 2);
    const grain = noise2(x * 0.47, z * 0.47);
    const clover = fbm2(x * 0.086 - 3.1, z * 0.086 + 6.2, 3);

    out.copy(C_GRASS_MID);
    out.lerp(C_GRASS_DEEP, smoothstep(0.42, 0.7, hollow) * 0.78);
    out.lerp(C_GRASS_TEAL, smoothstep(0.55, 0.82, clover) * 0.36);
    out.lerp(C_GRASS_LIGHT, smoothstep(0.37, 0.69, patch + normalY * 0.1) * 0.92);
    out.lerp(C_GRASS_GOLD, smoothstep(0.62, 0.88, fine * 0.55 + patch * 0.55) * 0.58);
    out.lerp(C_GRASS_GOLD, clamp(sunDot, 0, 1) * smoothstep(0.35, 0.95, normalY) * 0.12);
    out.lerp(C_SOIL, smoothstep(0.83, 0.95, fine * 0.7 + grain * 0.3) * 0.07);

    // A narrow, warm ribbon of trodden gold — never a beige pavement. The
    // spawn clearing is deliberately allowed to grow green again.
    const pathEdge = this.paths.edgeDistance(x, z);
    if (pathEdge < 0.65) {
      const pm = 1 - smoothstep(-0.1, 0.65, pathEdge);
      const broken = 0.64 + 0.36 * smoothstep(0.34, 0.78, noise2(x * 0.72 + 2.4, z * 0.72 - 1.1));
      const clearing = 1 - smoothstep(6, 13, Math.hypot(x, z - 10));
      _rockC.copy(C_PATH_GOLD);
      _rockC.lerp(C_PATH_LIGHT, smoothstep(0.42, 0.8, fine) * 0.72);
      _rockC.lerp(C_PATH_EDGE, smoothstep(0.58, 0.9, grain) * 0.2);
      out.lerp(_rockC, pm * 0.88 * broken * (1 - clearing * 0.9));
    }

    // Wet ground and lake beds.
    let water = 0;
    let waterLevel = -Infinity;
    for (const body of this.water) {
      const d = pondNorm(x, z, body);
      if (d < 1.14) {
        if (body.level > waterLevel) waterLevel = body.level;
        if (d < 1.02 && y < body.level + 0.35) water = Math.max(water, 1 - smoothstep(0.85, 1.1, d));
      }
    }
    this.stream.sample(x, z, _streamSample);
    if (_streamSample[0] < STREAM_WIDTH + 2.2) {
      if (_streamSample[1] > waterLevel) waterLevel = _streamSample[1];
      if (_streamSample[0] < STREAM_WIDTH * 0.8 && y < _streamSample[1] + 0.3) {
        water = Math.max(water, 1 - smoothstep(STREAM_WIDTH * 0.45, STREAM_WIDTH * 0.95, _streamSample[0]));
      }
    }

    if (water > 0) {
      _rockC.copy(C_BED).lerp(C_BED_SAND, smoothstep(0.1, 0.7, fine) * 0.55);
      _rockC.lerp(C_GRASS_TEAL, smoothstep(0.55, 0.9, grain) * 0.22);
      out.lerp(_rockC, water);
    } else if (Number.isFinite(waterLevel) && y < waterLevel + 0.32) {
      const shore = smoothstep(waterLevel + 0.32, waterLevel + 0.08, y);
      _rockC.copy(C_BED_SAND).lerp(C_PATH_LIGHT, fine * 0.36);
      out.lerp(_rockC, shore * 0.73);
    }

    // Boundary cliffs: high, blue-violet and pre-hazed; lower faces mossy.
    const e = Math.max(Math.abs(x), Math.abs(z)) / TERRAIN_HALF;
    const rockEdge = smoothstep(0.735, 0.88, e);
    const rockHeight = smoothstep(5, 14, y);
    const steep = smoothstep(0.92, 0.69, normalY) * 0.7;
    const rockAmt = clamp(Math.max(rockEdge * 0.96, rockHeight * 0.86, steep), 0, 1);
    if (rockAmt > 0.01) {
      _rockC.copy(C_CLIFF).lerp(C_CLIFF_LIGHT, smoothstep(0.45, 0.9, normalY + sunDot * 0.2) * 0.76);
      _rockC.lerp(C_CLIFF_WARM, clamp(sunDot, 0, 1) * 0.2);
      _rockC.lerp(C_STONE_SHADOW, smoothstep(0.48, 0.82, hollow) * 0.22);
      // Horizontal erosion and moss gather in the recesses of the cliff face.
      const strata = 0.5 + 0.5 * Math.sin(y * 1.15 + fbm2(x * 0.12, z * 0.12, 2) * 5.0);
      _rockC.lerp(C_CLIFF_LIGHT, strata * 0.16);
      if (y < 13) {
        _rockC.lerp(C_MOSS, smoothstep(0.48, 0.78, patch + normalY * 0.2) * 0.46);
        _rockC.lerp(C_MOSS_DEEP, smoothstep(0.58, 0.9, hollow) * 0.2);
      }
      const haze = clamp(smoothstep(6, 20, y) * 0.48 + smoothstep(0.83, 0.99, e) * 0.48, 0, 1);
      _rockC.lerp(C_MOUNTAIN_HAZE, haze * 0.58);
      out.lerp(_rockC, rockAmt);
    }

    // A final painterly facet tint, warmer where the sun lands.
    if (normalY > 0.65) out.multiplyScalar(1 + (normalY - 0.65) * 0.1);
    const crest = smoothstep(0.62, 0.9, patch + grain * 0.2) * smoothstep(0.1, 0.7, normalY);
    out.lerp(C_GRASS_GOLD, crest * 0.09);
    this.layout.paint?.(x, z, y, normalY, sunDot, out);
  }

  /** Exact final surface before water, trails and regions are baked into the grid. */
  private computeHeight(x: number, z: number): number {
    let h = this.layout.rawHeight(x, z);
    h = this.paths.flatten(x, z, h);

    // Stream bed (before ponds, so the pools can win at either end).
    this.stream.sample(x, z, _streamSample);
    const sd = _streamSample[0];
    if (sd < 4.4) {
      const level = _streamSample[1];
      const carve = 1 - smoothstep(1.25, 4.2, sd);
      const bed = level - 0.52 + Math.min(sd, 3) * 0.035;
      h = lerp(h, bed, carve);
    }

    // Pool basins.
    for (const body of this.water) {
      const d = pondNorm(x, z, body);
      if (d < 1.2) {
        const carve = 1 - smoothstep(0.58, 1.12, d);
        const bed = body.level - (body.kind === 'splash' ? 0.7 : 1.35) + d * d * 0.32;
        h = lerp(h, bed, carve);
      }
    }
    return h;
  }

  update(elapsed: number): void {
    this.cloudUniforms.uTime.value = elapsed;
  }

  /* ---------------------------------------------------------------- */
  /* Destructible ground                                              */
  /* ---------------------------------------------------------------- */

  /** Depth damping around shrine pads and the crown dais, where the stone
   *  floor is authored rather than soil. The meadow itself is fair game. */
  private craterDepthScale(x: number, z: number): number {
    let scale = 1;
    const pads = this.layout.pads;
    for (const [px, pz, inner, outer] of pads) {
      const d = Math.hypot(x - px, z - pz);
      if (d < inner) scale = Math.min(scale, 0.18);
      else if (d < outer) {
        const t = 1 - smoothstep(inner, outer, d);
        scale = Math.min(scale, 1 - t * 0.72);
      }
    }
    if (this.waterMask(x, z, 0.5) > 0.25) scale = Math.min(scale, 0.12);
    return scale;
  }

  /**
   * Deform the actual rendered heightfield into a shallow impact bowl with a
   * raised, scorched lip. Heights, positions, normals and vertex colours all
   * update for the affected cells only. The crater count is capped; once the
   * field is full the oldest scars simply remain and new blows only kick dust.
   */
  carveCrater(x: number, z: number, radius: number, depth: number): boolean {
    if (this.craters.length >= MAX_CRATERS) return false;
    if (x < -this.half + 2 || x > this.half - 2 || z < -this.half + 2 || z > this.half - 2) {
      return false;
    }
    const r = Math.max(1.2, Math.min(5.4, radius));
    const d = Math.max(0.06, Math.min(1.15, depth)) * this.craterDepthScale(x, z);
    if (d < 0.055) return false;
    const crater: TerrainCrater = { x, z, radius: r, depth: d, seed: rand() * Math.PI * 2 };
    this.craters.push(crater);

    const extent = r * 1.95;
    const dim = this.seg + 1;
    const cellMinI = Math.max(0, Math.floor((x - extent + this.half) / this.step) - 1);
    const cellMaxI = Math.min(this.seg - 1, Math.ceil((x + extent + this.half) / this.step) + 1);
    const cellMinJ = Math.max(0, Math.floor((z - extent + this.half) / this.step) - 1);
    const cellMaxJ = Math.min(this.seg - 1, Math.ceil((z + extent + this.half) / this.step) + 1);
    const vertMinI = Math.max(0, cellMinI - 1);
    const vertMaxI = Math.min(this.seg, cellMaxI + 1);
    const vertMinJ = Math.max(0, cellMinJ - 1);
    const vertMaxJ = Math.min(this.seg, cellMaxJ + 1);

    for (let j = vertMinJ; j <= vertMaxJ; j++) {
      const vz = -this.half + j * this.step;
      for (let i = vertMinI; i <= vertMaxI; i++) {
        const vx = -this.half + i * this.step;
        const dx = vx - x;
        const dz = vz - z;
        const angle = Math.atan2(dz, dx);
        const wobble =
          1 + 0.13 * Math.sin(angle * 3 + crater.seed) + 0.06 * Math.sin(angle * 7 - crater.seed * 1.7);
        const dist = Math.hypot(dx, dz) / (r * wobble);
        if (dist > 1.34) continue;
        const bowl = Math.pow(1 - smoothstep(0.42, 0.96, dist), 0.86);
        const lip = Math.exp(-Math.pow((dist - 1.0) / 0.15, 2)) * 0.2;
        this.heights[j * dim + i] += -d * bowl + d * lip;
      }
    }

    this.rebuildCells(cellMinI, cellMaxI, cellMinJ, cellMaxJ);
    this.emitReshape();
    this.geometry.computeBoundingSphere();
    return true;
  }

  /**
   * Carve a continuous blade trench along a drawn polyline. Unlike a crater
   * this is a distance-to-path deformation: a sharp central groove with a
   * raised, wobbling lip, protected by the same shrine/water damping as
   * craters. The path is bounded and only its local cell block is rebuilt.
   */
  carveCut(points: Array<{ x: number; z: number }>, width: number, depth: number): boolean {
    if (this.cuts.length >= MAX_CUTS) return false;
    const path = prepareCutPath(points, this.half);
    if (!path) return false;

    const w = clamp(Number.isFinite(width) ? width : 1, 0.5, 3.2);
    const d = clamp(Number.isFinite(depth) ? depth : 0.55, 0.18, 1.1);
    const end = path[path.length - 1];
    const seed = hash3(path[0].x, path[0].z, end.x * 0.73 + end.z + w, 911) * Math.PI * 2;
    const lengths = cutLengths(path);
    const reach = w * 1.8 + 0.25;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of path) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    minX -= reach;
    maxX += reach;
    minZ -= reach;
    maxZ += reach;

    const dim = this.seg + 1;
    const cellMinI = Math.max(0, Math.floor((minX + this.half) / this.step) - 1);
    const cellMaxI = Math.min(this.seg - 1, Math.ceil((maxX + this.half) / this.step) + 1);
    const cellMinJ = Math.max(0, Math.floor((minZ + this.half) / this.step) - 1);
    const cellMaxJ = Math.min(this.seg - 1, Math.ceil((maxZ + this.half) / this.step) + 1);
    const vertMinI = Math.max(0, cellMinI - 1);
    const vertMaxI = Math.min(this.seg, cellMaxI + 1);
    const vertMinJ = Math.max(0, cellMinJ - 1);
    const vertMaxJ = Math.min(this.seg, cellMaxJ + 1);

    let touched = 0;
    for (let j = vertMinJ; j <= vertMaxJ; j++) {
      const vz = -this.half + j * this.step;
      for (let i = vertMinI; i <= vertMaxI; i++) {
        const vx = -this.half + i * this.step;
        nearestOnCut(path, lengths, vx, vz, _cutSample);
        const wobble = cutWobble(_cutSample[1], seed);
        const dist = _cutSample[0] / (w * wobble);
        if (dist > 1.36) continue;

        const scale = this.craterDepthScale(vx, vz);
        if (scale < 0.22) continue;

        const core = 1 - smoothstep(0.1, 0.58, dist);
        const shoulder = 1 - smoothstep(0.46, 1.04, dist);
        const bowl = core * 0.68 + shoulder * 0.32;
        const lip = Math.exp(-Math.pow((dist - 1.0) / 0.18, 2)) * 0.22;
        const delta = (-d * bowl + d * lip) * scale;
        if (Math.abs(delta) < 1e-5) continue;
        this.heights[j * dim + i] += delta;
        touched++;
      }
    }

    if (touched === 0) return false;

    this.cuts.push({
      points: path,
      lengths,
      width: w,
      depth: d,
      seed,
      minX,
      maxX,
      minZ,
      maxZ,
    });
    this.rebuildCells(cellMinI, cellMaxI, cellMinJ, cellMaxJ);
    this.emitReshape();
    this.geometry.computeBoundingSphere();
    return true;
  }

  get craterCount(): number {
    return this.craters.length;
  }

  get cutCount(): number {
    return this.cuts.length;
  }

  /** Craters and cuts together, for UI that wants total ground scarring. */
  get scarCount(): number {
    return this.craters.length + this.cuts.length;
  }

  resetCraters(): void {
    if (
      this.craters.length === 0 &&
      this.cuts.length === 0 &&
      this.heights.every((h, i) => h === this.baseHeights[i])
    ) {
      return;
    }
    this.heights.set(this.baseHeights);
    this.craters.length = 0;
    this.cuts.length = 0;
    this.rebuildCells(0, this.seg - 1, 0, this.seg - 1);
    this.geometry.computeBoundingSphere();
    this.geometry.computeBoundingBox();
    this.emitReshape();
  }

  /** Physics (#5) rebuilds its heightfield collider after every carve or reset. */
  onReshape(listener: () => void): void {
    this.reshapeListeners.push(listener);
  }

  private emitReshape(): void {
    for (const listener of this.reshapeListeners) listener();
  }

  /** out[0] = ash darkening, out[1] = ember rim. */
  private scarAt(x: number, z: number, out: Float32Array): void {
    let scorch = 0;
    let rim = 0;
    for (const c of this.craters) {
      const dx = x - c.x;
      const dz = z - c.z;
      const angle = Math.atan2(dz, dx);
      const wobble =
        1 + 0.13 * Math.sin(angle * 3 + c.seed) + 0.06 * Math.sin(angle * 7 - c.seed * 1.7);
      const dist = Math.hypot(dx, dz) / (c.radius * wobble);
      if (dist > 1.55) continue;
      const center = 1 - smoothstep(0.16, 1.22, dist);
      if (center > scorch) scorch = center;
      const ring = Math.exp(-Math.pow((dist - 0.96) / 0.26, 2)) * (0.45 + center * 0.4);
      if (ring > rim) rim = ring;
    }

    if (this.cuts.length > 0) {
      let protectedHere = -1;
      for (const cut of this.cuts) {
        if (x < cut.minX || x > cut.maxX || z < cut.minZ || z > cut.maxZ) continue;
        if (protectedHere < 0) {
          protectedHere = this.craterDepthScale(x, z) > 0.25 ? 1 : 0;
        }
        if (protectedHere === 0) break;
        nearestOnCut(cut.points, cut.lengths, x, z, _cutSample);
        const wobble = cutWobble(_cutSample[1], cut.seed);
        const dist = _cutSample[0] / (cut.width * wobble);
        if (dist > 1.5) continue;
        const center = 1 - smoothstep(0.12, 1.18, dist);
        if (center > scorch) scorch = center;
        const ring = Math.exp(-Math.pow((dist - 1.02) / 0.22, 2)) * (0.52 + center * 0.3);
        if (ring > rim) rim = ring;
      }
    }

    out[0] = scorch;
    out[1] = rim;
  }

  /**
   * Rewrites the non-indexed triangles for a cell range from the authoritative
   * heightfield and bakes crater and cut scarring over the construction-time
   * colours.
   */
  private rebuildCells(minI: number, maxI: number, minJ: number, maxJ: number): void {
    const px = this.positionAttr.array as Float32Array;
    const nx = this.normalAttr.array as Float32Array;
    const cx = this.colorAttr.array as Float32Array;
    const dim = this.seg + 1;
    const step = this.step;
    const half = this.half;

    for (let j = minJ; j <= maxJ; j++) {
      const z0 = -half + j * step;
      const z1 = z0 + step;
      for (let i = minI; i <= maxI; i++) {
        const x0 = -half + i * step;
        const x1 = x0 + step;
        const h00 = this.heights[j * dim + i];
        const h10 = this.heights[j * dim + i + 1];
        const h01 = this.heights[(j + 1) * dim + i];
        const h11 = this.heights[(j + 1) * dim + i + 1];
        const faceA = (j * this.seg + i) * 2;
        const oA = faceA * 9;
        const oB = oA + 9;

        // Triangle A: v00, v01, v10
        px[oA] = x0;
        px[oA + 1] = h00;
        px[oA + 2] = z0;
        px[oA + 3] = x0;
        px[oA + 4] = h01;
        px[oA + 5] = z1;
        px[oA + 6] = x1;
        px[oA + 7] = h10;
        px[oA + 8] = z0;
        // Triangle B: v10, v01, v11
        px[oB] = x1;
        px[oB + 1] = h10;
        px[oB + 2] = z0;
        px[oB + 3] = x0;
        px[oB + 4] = h01;
        px[oB + 5] = z1;
        px[oB + 6] = x1;
        px[oB + 7] = h11;
        px[oB + 8] = z1;

        // Flat face normals (non-indexed, so one normal per face serves all three vertices).
        let ux = px[oA + 3] - px[oA];
        let uy = px[oA + 4] - px[oA + 1];
        let uz = px[oA + 5] - px[oA + 2];
        let vx = px[oA + 6] - px[oA];
        let vy = px[oA + 7] - px[oA + 1];
        let vz = px[oA + 8] - px[oA + 2];
        let ax = uy * vz - uz * vy;
        let ay = uz * vx - ux * vz;
        let az = ux * vy - uy * vx;
        let len = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
        ax /= len;
        ay /= len;
        az /= len;
        for (let k = 0; k < 9; k += 3) {
          nx[oA + k] = ax;
          nx[oA + k + 1] = ay;
          nx[oA + k + 2] = az;
        }

        ux = px[oB + 3] - px[oB];
        uy = px[oB + 4] - px[oB + 1];
        uz = px[oB + 5] - px[oB + 2];
        vx = px[oB + 6] - px[oB];
        vy = px[oB + 7] - px[oB + 1];
        vz = px[oB + 8] - px[oB + 2];
        ax = uy * vz - uz * vy;
        ay = uz * vx - ux * vz;
        az = ux * vy - uy * vx;
        len = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
        ax /= len;
        ay /= len;
        az /= len;
        for (let k = 0; k < 9; k += 3) {
          nx[oB + k] = ax;
          nx[oB + k + 1] = ay;
          nx[oB + k + 2] = az;
        }

        // Scorched vertex colours. Base colours are deliberately preserved so a
        // journey reset can restore the meadow exactly.
        const mx = (x0 + x0 + x1) / 3;
        const mz = (z0 + z1 + z0) / 3;
        this.scarAt(mx, mz, _scorchOut);
        this.paintScorchedFace(oA, cx, _scorchOut[0], _scorchOut[1]);
        const mxB = (x1 + x0 + x1) / 3;
        const mzB = (z0 + z1 + z1) / 3;
        this.scarAt(mxB, mzB, _scorchOut);
        this.paintScorchedFace(oB, cx, _scorchOut[0], _scorchOut[1]);
      }
    }

    this.positionAttr.needsUpdate = true;
    this.normalAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
  }

  private paintScorchedFace(offset: number, out: Float32Array, scorch: number, rim: number): void {
    if (scorch <= 0.001 && rim <= 0.001) {
      for (let k = 0; k < 9; k++) out[offset + k] = this.baseColors[offset + k];
      return;
    }
    const ash = 0.68 * scorch;
    const soil = 0.32 * scorch;
    for (let k = 0; k < 9; k += 3) {
      const br = this.baseColors[offset + k];
      const bg = this.baseColors[offset + k + 1];
      const bb = this.baseColors[offset + k + 2];
      let r = br + (C_ASH.r - br) * ash + (C_BURNT_SOIL.r - br) * soil;
      let g = bg + (C_ASH.g - bg) * ash + (C_BURNT_SOIL.g - bg) * soil;
      let b = bb + (C_ASH.b - bb) * ash + (C_BURNT_SOIL.b - bb) * soil;
      r += C_SCORCH_EMBER.r * rim * 0.18;
      g += C_SCORCH_EMBER.g * rim * 0.12;
      b += C_SCORCH_EMBER.b * rim * 0.08;
      out[offset + k] = Math.min(1.2, r);
      out[offset + k + 1] = Math.min(1.2, g);
      out[offset + k + 2] = Math.min(1.2, b);
    }
  }

  /** Exact height of the rendered triangle surface. */
  heightAt(x: number, z: number): number {
    const half = this.half;
    let gx = (clamp(x, -half, half - 1e-4) + half) / this.step;
    let gz = (clamp(z, -half, half - 1e-4) + half) / this.step;
    let i = Math.floor(gx);
    let j = Math.floor(gz);
    if (i < 0) i = 0;
    if (j < 0) j = 0;
    if (i > this.seg - 1) i = this.seg - 1;
    if (j > this.seg - 1) j = this.seg - 1;
    gx -= i;
    gz -= j;
    const dim = this.seg + 1;
    const h00 = this.heights[j * dim + i];
    const h10 = this.heights[j * dim + i + 1];
    const h01 = this.heights[(j + 1) * dim + i];
    const h11 = this.heights[(j + 1) * dim + i + 1];
    if (gx + gz <= 1) {
      return h00 + (h10 - h00) * gx + (h01 - h00) * gz;
    }
    return h11 * (gx + gz - 1) + h10 * (1 - gz) + h01 * (1 - gx);
  }

  pathEdge(x: number, z: number): number {
    return this.paths.edgeDistance(x, z);
  }

  isPath(x: number, z: number, extra = 0): boolean {
    return this.paths.edgeDistance(x, z) < extra;
  }

  /** 1 inside water, 0 on dry land. margin > 0 grows the shore. */
  waterMask(x: number, z: number, margin = 0): number {
    let mask = 0;
    for (const body of this.water) {
      const d = pondNorm(x, z, body);
      if (d < 1 + margin) mask = Math.max(mask, 1 - smoothstep(0.9, 1.0 + margin, d));
    }
    this.stream.sample(x, z, _streamSample);
    if (_streamSample[0] < STREAM_WIDTH + margin) {
      mask = Math.max(mask, 1 - smoothstep(STREAM_WIDTH * 0.55, STREAM_WIDTH + margin, _streamSample[0]));
    }
    return mask;
  }

  waterLevelNear(x: number, z: number): number {
    let nearLevel = -Infinity;
    for (const body of this.water) {
      if (pondNorm(x, z, body) < 1.1) nearLevel = Math.max(nearLevel, body.level);
    }
    this.stream.sample(x, z, _streamSample);
    if (_streamSample[0] < STREAM_WIDTH + 1.4) nearLevel = Math.max(nearLevel, _streamSample[1]);
    return nearLevel;
  }

  streamAt(x: number, z: number, out: number[]): void {
    this.stream.sample(x, z, out);
  }
}
