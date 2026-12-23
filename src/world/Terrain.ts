import { YARD_PATHS } from './village/yards';
import * as THREE from 'three';
import { rand } from '../core/rng';
import { clamp, distToSegment, fbm2, hash3, lerp, noise2, ridged2, smoothstep } from './noise';
import { Scars, shownDepth, type ScarBrush } from './terrain/Scars';
import { FINE, HeightStore, TILE, TILE_METERS } from './terrain/HeightStore';
import { TerrainChunks, type ChunkStats } from './terrain/TerrainChunks';
import { TerrainMaterial } from './terrain/TerrainMaterial';
import { WorldField, emptyField } from './terrain/TerrainTextures';
import { loadTerrainLayers } from './terrain/TerrainLayers';

/** Terrain v2 (#18): the whole map is 768 m; the old 220 m valley is its heart. */
export const TERRAIN_SIZE = 768;
export const TERRAIN_HALF = TERRAIN_SIZE / 2;
/** Half extent of the valley's rampart ring (the original 220 m map). */
export const RING_HALF = 110;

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
  /** Bed depth below the level at the centre (default ~1.35 m: a pond). */
  depth?: number;
  /** Dry islands inside the body: centre, radius and crown height. */
  islands?: Array<{ x: number; z: number; r: number; top: number }>;
  /** A wading causeway (just under the surface) from the shore to an island. */
  causeway?: { ax: number; az: number; bx: number; bz: number; width: number };
}

/** Glasswater Lake (#20), beyond the north-west pass. */
export const LAKE: WaterBody = {
  x: -30,
  z: -186,
  radius: 50,
  level: 1.3,
  phase: 3.7,
  squash: 1.22,
  kind: 'pond',
  depth: 3.6,
  islands: [
    { x: -46, z: -193, r: 11, top: 3.9 },
    { x: -6, z: -176, r: 6.5, top: 2.9 },
    { x: -70, z: -170, r: 5, top: 2.6 },
  ],
  causeway: { ax: -38, az: -146, bx: -44, bz: -184, width: 1.7 },
};

/** The Frost Mere on the Pale Steppe (#128): still black water between ice pans, the Hollow Ring on its far shore. */
export const MERE: WaterBody = { x: 216, z: -66, radius: 21, level: 0.5, phase: 1.9, squash: 1.12, kind: 'pond', depth: 2.2 };

export const WATER_BODIES: WaterBody[] = [
  { x: 49, z: -13, radius: 9.8, level: 0.72, phase: 0.8, squash: 0.86, kind: 'pond' },
  { x: 12.4, z: 57, radius: 5.2, level: 0.18, phase: 2.6, squash: 0.74, kind: 'marsh' },
  { x: 58.5, z: -12, radius: 3.1, level: 0.72, phase: 1.4, squash: 1, kind: 'splash' },
  LAKE,
  MERE,
];

const LAKES = [LAKE, MERE];

/** 1 on an island's dry crown or the causeway, 0 in open water (#20). */
export function islandness(x: number, z: number, body: WaterBody): number {
  let best = 0;
  if (body.islands) {
    for (const island of body.islands) {
      const d = Math.hypot(x - island.x, z - island.z) / island.r;
      if (d < 1.2) best = Math.max(best, 1 - smoothstep(0.75, 1.15, d));
    }
  }
  return best;
}

/** Distance (m) from the body's causeway centre line, or Infinity. */
export function causewayDistance(x: number, z: number, body: WaterBody): number {
  const c = body.causeway;
  return c ? distToSegment(x, z, c.ax, c.az, c.bx, c.bz) : Infinity;
}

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

/** Emberwick's village shelf (#24): flat to `inner`, blended out by `outer`. */
export const EMBER_SHELF = { x: 132, z: 166, level: 9.6, inner: 46, outer: 66 };

/** The brook under Emberwick's bridge (#24): north to south across the west of the shelf. */
export const EMBER_BROOK: StreamNode[] = [
  { x: 101, z: 126, level: 8.2 },
  { x: 97, z: 142, level: 8.1 },
  { x: 95, z: 156, level: 8.05 },
  { x: 95, z: 166, level: 8.0 },
  { x: 94, z: 176, level: 7.95 },
  { x: 91, z: 190, level: 7.9 },
  { x: 87, z: 206, level: 7.8 },
];

/** The Glowbrook (#128): clear water winding through the glowcaps of Whisperwood. */
export const GLOW_BROOK: StreamNode[] = [
  { x: -149, z: 122, level: 0.8 },
  { x: -151, z: 108, level: 0.45 },
  { x: -153, z: 96, level: 0.2 },
  { x: -160, z: 86, level: 0.12 },
  { x: -170, z: 80, level: 0.05 },
  { x: -180, z: 76, level: -0.05 },
  { x: -190, z: 70, level: -0.2 },
  { x: -199, z: 64, level: -0.45 },
  { x: -210, z: 58, level: -0.75 },
  { x: -223, z: 52, level: -0.95 },
  { x: -238, z: 46, level: -1.05 },
];

/** Brooks of the outer lands: half width of the water, and how far the banks run out. */
export const BROOKS: Array<{ nodes: StreamNode[]; half: number; bank: number }> = [
  { nodes: EMBER_BROOK, half: 1.3, bank: 7 },
  { nodes: GLOW_BROOK, half: 1.9, bank: 8 },
];

/** Distance to a brook's centre line, and the water level there. */
export function brookAt(nodes: readonly StreamNode[], x: number, z: number, out: number[]): number {
  let best = Infinity;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const d = distToSegment(x, z, a.x, a.z, b.x, b.z, _along);
    if (d < best) {
      best = d;
      out[0] = a.level + (b.level - a.level) * _along[0];
    }
  }
  return best;
}
const _along = [0];
const _brook = [0];

/** Bounds of each brook with its banks, for a cheap early-out. */
const BROOK_BOUNDS = BROOKS.map(({ nodes, bank }) => ({
  minX: Math.min(...nodes.map((n) => n.x)) - bank,
  maxX: Math.max(...nodes.map((n) => n.x)) + bank,
  minZ: Math.min(...nodes.map((n) => n.z)) - bank,
  maxZ: Math.max(...nodes.map((n) => n.z)) + bank,
}));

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


/** #100: a trench opening along its line. `carve` opens it up to so many metres; true when ground moved. */
export interface OpenCut {
  readonly length: number;
  carve(to: number): boolean;
}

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

const MAX_CUT_POINTS = 160;
const MAX_CUT_LENGTH = 120;
const MIN_CUT_SPACING = 0.25;
const _cutT = [0];
const _scarT: [number] = [0];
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

/** The edge wobble's phase, from where the cut lies. */
function cutSeed(path: Array<{ x: number; z: number }>, width: number): number {
  const end = path[path.length - 1];
  return hash3(path[0].x, path[0].z, end.x * 0.73 + end.z + width, 911) * Math.PI * 2;
}

/** Deterministic edge wobble shared by the heightfield and the scorch pass. */
function cutWobble(along: number, seed: number): number {
  return 1 + 0.11 * Math.sin(along * 2.45 + seed) + 0.05 * Math.sin(along * 6.3 - seed * 1.7);
}

let _cutMask = new Uint8Array(0);

/**
 * #27: mark the cells of a box grid (`cols` × `rows`, cell (0, 0) at
 * (x0, z0), `step` apart) that lie within `reach` of some segment's bounds:
 * the only cells a cut can touch. A long diagonal Cleave used to test every
 * cell of the whole path's bounding box against every segment (~10 ms).
 */
function markCutCells(
  points: ReadonlyArray<{ x: number; z: number }>,
  reach: number,
  x0: number,
  z0: number,
  step: number,
  cols: number,
  rows: number,
): Uint8Array {
  const size = cols * rows;
  if (_cutMask.length < size) _cutMask = new Uint8Array(size);
  const mask = _cutMask;
  mask.fill(0, 0, size);
  for (let s = 0; s < Math.max(1, points.length - 1); s++) {
    const a = points[s];
    const b = points[Math.min(s + 1, points.length - 1)];
    const ia = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach - x0) / step));
    const ib = Math.min(cols - 1, Math.ceil((Math.max(a.x, b.x) + reach - x0) / step));
    const ja = Math.max(0, Math.floor((Math.min(a.z, b.z) - reach - z0) / step));
    const jb = Math.min(rows - 1, Math.ceil((Math.max(a.z, b.z) + reach - z0) / step));
    for (let j = ja; j <= jb; j++) mask.fill(1, j * cols + ia, j * cols + ib + 1);
  }
  return mask;
}

/** The part of a cut's line from `from` to `to` metres (Infinity: its end). */
function cutStretch(points: Array<{ x: number; z: number }>, lengths: number[], from: number, to: number): Array<{ x: number; z: number }> {
  const at = (d: number): { x: number; z: number } => {
    let i = 0;
    while (i < points.length - 2 && lengths[i + 1] < d) i++;
    const len = lengths[i + 1] - lengths[i];
    const t = len > 1e-6 ? clamp((d - lengths[i]) / len, 0, 1) : 0;
    return { x: points[i].x + (points[i + 1].x - points[i].x) * t, z: points[i].z + (points[i + 1].z - points[i].z) * t };
  };
  const out = [at(from)];
  for (let i = 0; i < points.length; i++) if (lengths[i] > from && lengths[i] < to) out.push(points[i]);
  out.push(at(Math.min(to, lengths[lengths.length - 1])));
  return out;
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
  /**
   * Point index spans whose heights ramp linearly (by distance) between the
   * sampled heights at their ends, so a road can climb a cliff (#20).
   */
  ramps?: Array<[number, number]>;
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
  // Roads to the outer regions (#20), each through a pass in the ring.
  {
    name: 'Ember Lane',
    width: 1.4,
    points: [
      [0, 14], [2, 26], [3.5, 38], [5, 50], [6.5, 62], [7.5, 74], [8.5, 85], [9, 94], [11, 106], [15, 118],
      [24, 129], [38, 138], [55, 146], [72, 153], [84, 162], [95, 166],
      // #24: over the brook bridge and on through Emberwick's square.
      [110, 166], [124, 166], [140, 166], [156, 166], [172, 167],
    ],
    ramps: [[7, 13]],
  },
  {
    name: 'Wood Path',
    width: 1.2,
    points: [
      [-52, 28], [-62, 24], [-72, 20], [-82, 16], [-92, 13], [-100.5, 11], [-110, 12], [-121, 15], [-134, 21],
      [-147, 30], [-159, 41], [-170, 52], [-178, 60],
    ],
  },
  {
    name: 'Lakeward Road',
    width: 1.3,
    points: [
      [-36, -9], [-43, -22], [-50, -35], [-57, -48], [-63, -60], [-68, -72], [-71, -81], [-74, -92], [-75, -104],
      [-71, -116], [-63, -126], [-52, -134], [-42, -141],
    ],
    ramps: [[8, 12]],
  },
  {
    name: 'Steppe Road',
    width: 1.4,
    points: [
      [31, 30], [42, 33], [52, 36], [58, 38], [62, 39.5], [66, 41], [72, 42], [80, 43], [89.5, 43], [100, 41],
      [113, 36], [127, 28], [141, 18], [155, 7], [167, -5], [178, -16],
    ],
    // Climbs the escarpment on a long diagonal.
    ramps: [[0, 8]],
  },
];

/* ------------------------------------------------------------------ */

interface PathSegment {
  /** Bounds of the segment's influence corridor, for a cheap early-out. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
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
  /** The same by path, with the bounds of each: most points lie near none. */
  private readonly lines: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; segments: PathSegment[] }> = [];

  constructor(specs: PathSpec[], sample: (x: number, z: number) => number) {
    for (const spec of specs) {
      const pts = spec.points;
      const heights = pts.map(([x, z]) => sample(x, z));
      for (const [i0, i1] of spec.ramps ?? []) {
        let total = 0;
        for (let i = i0; i < i1; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        let run = 0;
        for (let i = i0 + 1; i < i1; i++) {
          run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          heights[i] = lerp(heights[i0], heights[i1], run / total);
        }
      }
      const first = this.segments.length;
      for (let i = 0; i < pts.length - 1; i++) {
        const reach = spec.width + 2.4;
        this.segments.push({
          minX: Math.min(pts[i][0], pts[i + 1][0]) - reach,
          maxX: Math.max(pts[i][0], pts[i + 1][0]) + reach,
          minZ: Math.min(pts[i][1], pts[i + 1][1]) - reach,
          maxZ: Math.max(pts[i][1], pts[i + 1][1]) + reach,
          ax: pts[i][0],
          az: pts[i][1],
          bx: pts[i + 1][0],
          bz: pts[i + 1][1],
          ha: heights[i],
          hb: heights[i + 1],
          width: spec.width,
        });
      }
      const own = this.segments.slice(first);
      this.lines.push({ minX: Math.min(...own.map((q) => q.minX)), maxX: Math.max(...own.map((q) => q.maxX)), minZ: Math.min(...own.map((q) => q.minZ)), maxZ: Math.max(...own.map((q) => q.maxZ)), segments: own });
    }
  }

  /** Blend the terrain toward a smooth path surface within the trail corridor. */
  flatten(x: number, z: number, h: number): number {
    let bestEdge = Infinity;
    let targetSum = 0;
    let weightSum = 0;
    for (const line of this.lines) {
      if (x < line.minX || x > line.maxX || z < line.minZ || z > line.maxZ) continue;
      for (const s of line.segments) {
        if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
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
  // The plateau steps back down to the outer lands well beyond the ring.
  const far = 1 - smoothstep(150, 205, x);
  return Math.pow(t, 0.82) * (9.4 + ridge * 4.4) * fallFocus * far;
}

/**
 * Passes through the rampart ring (#18): each sits in a gap between the crag
 * spires so the outer lands are reachable on foot. Angles are atan2(z, x).
 */
const PASS_ANGLES = [
  Math.atan2(93, 9), // south, between the meadow spires
  Math.atan2(11, -100.5), // west, under the great tree's knoll
  Math.atan2(43, 89.5), // east-south-east, off the escarpment plateau
  Math.atan2(-81, -71), // north-west
];
const PASS_WIDTH = 0.12;

function passAt(angle: number): number {
  let best = 0;
  for (const a of PASS_ANGLES) {
    let d = Math.abs(angle - a);
    if (d > Math.PI) d = Math.PI * 2 - d;
    const p = Math.exp(-Math.pow(d / PASS_WIDTH, 2));
    if (p > best) best = p;
  }
  return best;
}

function boundaryLift(x: number, z: number, out: number[]): number {
  const e = Math.max(Math.abs(x), Math.abs(z)) / RING_HALF;
  out[0] = e;
  // The ramparts begin late and climb gently, leaving an airy band of sky,
  // then fall away again to the outer lands beyond the ring.
  const t = Math.pow(smoothstep(0.80, 1.0, e), 1.5) * (1 - smoothstep(1.12, 1.5, e));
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
  // Walkable passes through the ring.
  h *= 1 - passAt(angle) * 0.9;
  return Math.max(0, Math.min(h * 0.68, 19));
}

/**
 * Beyond the ring (#18): broad rolling lowlands for #20's biomes, then a
 * mountain wall that frames the edge of the world (#23 replaces its look).
 */
function outerLands(x: number, z: number, e: number): number {
  const w = smoothstep(1.02, 1.45, e);
  let h = 0;
  if (w > 0) {
    const roll = (fbm2(x * 0.0065 + 3.3, z * 0.0065 - 1.7, 3) - 0.5) * 15;
    const swell = (fbm2(x * 0.021 - 6.1, z * 0.021 + 2.8, 2) - 0.5) * 3.5;
    h += w * (roll + swell + 1.2);
  }
  const r = Math.max(Math.abs(x), Math.abs(z)) + (fbm2(x * 0.012 + 9.2, z * 0.012 - 4.1, 2) - 0.5) * 36;
  const wall = smoothstep(262, 320, r);
  if (wall > 0) h += wall * (16 + ridged2(x * 0.017 + 2.2, z * 0.017 - 8.3, 3) * 34 + fbm2(x * 0.05, z * 0.05, 2) * 6);
  return h;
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
  h += outerLands(x, z, _edgeOut[0]);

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
  return regionShape(x, z, h);
}

/** Weight (0–1) of a point toward a bearing (degrees, atan2(z, x)) within ±half. */
function bearingWeight(x: number, z: number, centre: number, half: number): number {
  let d = Math.abs((Math.atan2(z, x) * 180) / Math.PI - centre);
  if (d > 180) d = 360 - d;
  return 1 - smoothstep(half * 0.55, half, d);
}

/**
 * The outer regions' landforms (#20), only beyond the rampart ring:
 * a raised rim round Glasswater Lake, the Pale Steppe's long low swells,
 * Whisperwood's rolling hills and glades, and the Emberwick shelf for #24.
 */
function regionShape(x: number, z: number, h: number): number {
  const e = Math.max(Math.abs(x), Math.abs(z)) / RING_HALF;
  const outer = smoothstep(1.06, 1.4, e);
  if (outer <= 0) return h;
  // Pale Steppe (east): flatten the roll into broad swells.
  const steppe = bearingWeight(x, z, -3, 40) * outer;
  if (steppe > 0) {
    const swell = 3.2 + Math.sin(x * 0.021 + z * 0.008) * 1.6 + (fbm2(x * 0.009 + 1.1, z * 0.009 - 3.3, 2) - 0.5) * 3;
    h = lerp(h, swell + (h - swell) * 0.25, steppe);
  }
  // Whisperwood (west / south-west): rolling hills.
  const wood = bearingWeight(x, z, 162, 66) * outer;
  if (wood > 0) h += wood * (fbm2(x * 0.024 - 5.5, z * 0.024 + 8.1, 3) - 0.42) * 6.5;
  // Emberwick shelf (south-east), flat for the village of #24.
  const ember = Math.hypot(x - EMBER_SHELF.x, z - EMBER_SHELF.z);
  if (ember < EMBER_SHELF.outer) {
    h = lerp(h, EMBER_SHELF.level + (noise2(x * 0.05, z * 0.05) - 0.5) * 0.4, 1 - smoothstep(EMBER_SHELF.inner, EMBER_SHELF.outer, ember));
  }
  // The brooks' beds and banks (#24, #128).
  for (let i = 0; i < BROOKS.length; i++) {
    const b = BROOK_BOUNDS[i];
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    const { nodes, half, bank } = BROOKS[i];
    const d = brookAt(nodes, x, z, _brook);
    if (d >= bank) continue;
    const bed = _brook[0] - 0.78 * (1 - 0.5 * smoothstep(half * 0.3, half, d));
    // Banks stand above the water, however low the land around lies.
    h = lerp(bed, Math.max(h, _brook[0] + 0.28 * (1 - smoothstep(bank * 0.6, bank, d))), smoothstep(half * 0.92, half * 1.55, d) * 0.75 + smoothstep(half, bank * 0.93, d) * 0.25);
  }
  // Lakes: the land around them stands above their level.
  for (const lake of LAKES) {
    const reach = lake.radius * 2.8;
    if (Math.abs(x - lake.x) > reach || Math.abs(z - lake.z) > reach) continue;
    const d = pondNorm(x, z, lake);
    if (d >= 2.2) continue;
    const rim = lake.level + 0.55 + Math.max(0, d - 0.95) * 2.4;
    h = lerp(h, Math.max(h, rim), 1 - smoothstep(1.5, 2.2, d));
    h = lerp(h, Math.min(h, lake.level + 0.7 + Math.max(0, d - 0.95) * 4), 1 - smoothstep(1.0, 1.25, d));
  }
  return h;
}

/**
 * Everything that makes one heightfield a particular place. The Halo Fields
 * valley is the default; the Training Grounds (#7) supply their own arena.
 */
export interface TerrainLayout {
  id: string;
  /** World size in metres (a multiple of 256: four 64-cell LOD levels). */
  size: number;
  /** Half extent of the rock ring shading (0 = none). */
  ringHalf: number;
  /** Half extent of the baked path/water mask (0 = none). */
  maskHalf?: number;
  /** Half extent of the baked `paint` field. */
  paintHalf?: number;
  /** Analytic surface before trails and water are baked in. */
  rawHeight: (x: number, z: number) => number;
  paths: PathSpec[];
  stream: StreamNode[];
  water: WaterBody[];
  /** `[x, z, inner, outer]` discs of authored stone where craters are damped. */
  pads: ReadonlyArray<readonly [number, number, number, number]>;
  /**
   * Authored floor colour (baked at 1 m): writes `out` and returns its weight
   * over the meadow (0 = untouched).
   */
  paint?: (x: number, z: number, y: number, normalY: number, out: THREE.Color) => number;
  /** Square ground grid drawn by the terrain shader (1 m / 5 m markings). */
  grid?: { x: number; z: number; half: number; y: number };
}

export const VALLEY_LAYOUT: TerrainLayout = {
  id: 'valley',
  size: TERRAIN_SIZE,
  ringHalf: RING_HALF,
  maskHalf: 276,
  rawHeight,
  paths: [...PATH_SPECS, ...YARD_PATHS.map((line, i): PathSpec => ({ name: `Emberwick yard ${i}`, width: 0.45, points: line.map(([x, z]): [number, number] => [EMBER_SHELF.x + x, EMBER_SHELF.z + z]) }))],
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

/* ------------------------------------------------------------------ */
/* Terrain v2 (#18)                                                   */
/* ------------------------------------------------------------------ */

/** A replayable ground edit: what the save keeps (`SaveData.world.edits`). */
export type TerrainEdit =
  | {
      kind: 'crater';
      x: number;
      z: number;
      radius: number;
      depth: number;
      seed: number;
      /** #66: a blast centred on the hero digs a ring around this footing [x, z, inner, outer] (older saves: none). */
      spare?: [number, number, number, number];
    }
  | {
      kind: 'cut';
      points: Array<{ x: number; z: number }>;
      width: number;
      depth: number;
      seed: number;
      /** The caster's footing [x, z, inner, outer]: the trench fades out around it (older saves: none). */
      spare?: [number, number, number, number];
      /** #100: how far along it the trench has opened, m (absent: all of it). */
      upTo?: number;
    };
type CutEdit = Extract<TerrainEdit, { kind: 'cut' }>;

export type ReshapeListener = (minX: number, minZ: number, maxX: number, maxZ: number) => void;

/** Crater limits: cataclysm arts reach 14 m wide and 6 m deep. */
export const CRATER_MAX_RADIUS = 18;
export const CRATER_MAX_DEPTH = 7.5;
export const CUT_MAX_DEPTH = 4;
export const CUT_MAX_WIDTH = 7;

const _paintC = new THREE.Color();

export interface TerrainStats {
  edits: number;
  craters: number;
  cuts: number;
  tilesGenerated: number;
  tilesEdited: number;
  chunks: ChunkStats | null;
  damageUploadBytes: number;
  lastCarveMs: number;
  layers: 'procedural' | 'loaded' | 'none';
}

export class Terrain {
  readonly layout: TerrainLayout;
  readonly store: HeightStore;
  readonly paths: PathNetwork;
  readonly stream: StreamNetwork;
  readonly water: WaterBody[];
  /** World size and half extent (m). */
  readonly size: number;
  readonly half: number;
  /** Physics tiling (#5): square tiles of `tileCells` cells, `tileMeters` wide. */
  readonly tileCells = TILE;
  readonly tileMeters = TILE_METERS;
  readonly tilesPerSide: number;
  private readonly craters: TerrainCrater[] = [];
  private readonly cuts: TerrainCut[] = [];
  private readonly editLog: TerrainEdit[] = [];
  /** Protected discs bucketed by 16 m cell (static scenery can be hundreds). */
  private readonly protectedCells = new Map<number, Array<[number, number, number, number]>>();
  private readonly reshapeListeners: ReshapeListener[] = [];
  private readonly damage: WorldField;
  private render: { material: TerrainMaterial; chunks: TerrainChunks; mask: WorldField; paint: WorldField } | null = null;
  private readonly root = new THREE.Group();
  private lastCarveMs = 0;
  /** The healing world: skills open the ground for the eye only (Scars.ts). Null: edits are real and last. */
  scars: Scars | null = null;

  constructor(layout: TerrainLayout = VALLEY_LAYOUT) {
    this.layout = layout;
    this.size = layout.size;
    this.half = layout.size / 2;
    this.paths = new PathNetwork(layout.paths, layout.rawHeight);
    this.stream = new StreamNetwork(layout.stream);
    this.water = layout.water;
    this.store = new HeightStore(layout.size, (x, z) => this.computeHeight(x, z));
    this.tilesPerSide = Math.round(layout.size / TILE_METERS);
    this.damage = new WorldField(-this.half, -this.half, this.half, this.half, 1);
    this.root.name = `terrain-${layout.id}`;
  }

  /* Rendering -------------------------------------------------------- */

  /** The chunk meshes' parent (built on first use; tests never pay for it). */
  get group(): THREE.Group {
    this.ensureRender();
    return this.root;
  }

  /** Chunk meshes drawn this frame. */
  get meshes(): readonly THREE.Mesh[] {
    return this.render ? this.render.chunks.drawnMeshes : [];
  }

  /** 0 = smooth, 1 = fully faceted (Settings → Faceted terrain). */
  get facets(): number {
    return this.facetAmount;
  }

  set facets(value: number) {
    this.facetAmount = value;
    if (this.render) this.render.material.facets = value;
  }

  private facetAmount = 0;

  get material(): TerrainMaterial {
    return this.ensureRender().material;
  }

  private ensureRender(): NonNullable<Terrain['render']> {
    if (this.render) return this.render;
    const mask = this.buildMask();
    const paint = this.buildPaint();
    const material = new TerrainMaterial(
      { mask, damage: this.damage, paint },
      { ringHalf: this.layout.ringHalf, rockHeight: 5, grid: this.layout.grid },
    );
    material.facets = this.facetAmount;
    const chunks = new TerrainChunks(this.store, material.material);
    this.root.add(chunks.group);
    this.render = { material, chunks, mask, paint };
    // CC0 photo layers replace the procedural ones when they arrive.
    void loadTerrainLayers().then((layers) => {
      if (layers && this.render?.material === material) material.setLayers(layers.albedo, layers.normal, layers.means);
    });
    return this.render;
  }

  /** Static path / lake bed / shore mask over the authored middle of the map. */
  private buildMask(): WorldField {
    const half = this.layout.maskHalf ?? 0;
    if (half <= 0) return emptyField();
    const field = new WorldField(-half, -half, half, half, half > 200 ? 0.75 : 0.5);
    const data = field.data;
    const valley = this.layout.id === 'valley';
    for (let j = 0; j < field.depth; j++) {
      const z = field.z(j);
      for (let i = 0; i < field.width; i++) {
        const x = field.x(i);
        const o = (j * field.width + i) * 4;
        const edge = this.paths.edgeDistance(x, z);
        if (edge < 0.65) {
          let pm = 1 - smoothstep(-0.1, 0.65, edge);
          // The spawn clearing is deliberately allowed to grow green again.
          if (valley) pm *= 1 - (1 - smoothstep(6, 13, Math.hypot(x, z - 10))) * 0.9;
          data[o] = Math.round(pm * 255);
        }
        let waterLevel = -Infinity;
        let near = false;
        // Sand lies in a strip along the water, not up the meadow.
        let strip = 1;
        for (const body of this.water) {
          const norm = pondNorm(x, z, body);
          if (norm < 1.14) {
            near = true;
            strip = 1 - smoothstep(0.8, 2.6, (norm - 1) * body.radius);
            if (body.level > waterLevel) waterLevel = body.level;
          }
        }
        this.stream.sample(x, z, _streamSample);
        if (_streamSample[0] < STREAM_WIDTH + 2.2) {
          near = true;
          if (_streamSample[1] > waterLevel) waterLevel = _streamSample[1];
        }
        let brook = 0;
        if (valley) {
          for (let k = 0; k < BROOKS.length; k++) {
            const b = BROOK_BOUNDS[k];
            if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
            const d = brookAt(BROOKS[k].nodes, x, z, _brook);
            if (d > BROOKS[k].half + 2) continue;
            near = true;
            waterLevel = Math.max(waterLevel, _brook[0]);
            brook = Math.max(brook, 1 - smoothstep(BROOKS[k].half * 0.8, BROOKS[k].half * 1.25, d));
          }
        }
        if (!near) continue;
        const y = this.computeHeight(x, z);
        let wet = brook;
        for (const body of this.water) {
          const d = pondNorm(x, z, body);
          if (d < 1.02 && y < body.level + 0.35) wet = Math.max(wet, 1 - smoothstep(0.85, 1.1, d));
        }
        if (_streamSample[0] < STREAM_WIDTH * 0.8 && y < _streamSample[1] + 0.3) {
          wet = Math.max(wet, 1 - smoothstep(STREAM_WIDTH * 0.45, STREAM_WIDTH * 0.95, _streamSample[0]));
        }
        data[o + 1] = Math.round(wet * 255);
        if (wet <= 0 && Number.isFinite(waterLevel) && y < waterLevel + 0.32) {
          data[o + 2] = Math.round(smoothstep(waterLevel + 0.32, waterLevel + 0.08, y) * strip * 255);
        }
      }
    }
    field.texture.needsUpdate = true;
    return field;
  }

  /** Authored floor colours (layout.paint) baked at 1 m. */
  private buildPaint(): WorldField {
    const paint = this.layout.paint;
    const half = this.layout.paintHalf ?? 0;
    if (!paint || half <= 0) return emptyField();
    const field = new WorldField(-half, -half, half, half, 1);
    const data = field.data;
    for (let j = 0; j < field.depth; j++) {
      const z = field.z(j);
      for (let i = 0; i < field.width; i++) {
        const x = field.x(i);
        const y = this.computeHeight(x, z);
        const hx = this.computeHeight(x + 0.5, z) - this.computeHeight(x - 0.5, z);
        const hz = this.computeHeight(x, z + 0.5) - this.computeHeight(x, z - 0.5);
        const normalY = 1 / Math.sqrt(hx * hx + 1 + hz * hz);
        const weight = paint(x, z, y, normalY, _paintC);
        if (weight <= 0) continue;
        const o = (j * field.width + i) * 4;
        data[o] = Math.round(clamp(_paintC.r, 0, 1) * 255);
        data[o + 1] = Math.round(clamp(_paintC.g, 0, 1) * 255);
        data[o + 2] = Math.round(clamp(_paintC.b, 0, 1) * 255);
        data[o + 3] = Math.round(clamp(weight, 0, 1) * 255);
      }
    }
    field.texture.needsUpdate = true;
    return field;
  }

  /**
   * Pick LOD chunks for this camera. `force` builds every missing chunk now
   * (boot, zone swaps, teleports, screenshots) instead of within the budget.
   */
  prepareView(camera: THREE.Vector3, force = false, budgetMs = 4, frustum?: THREE.Frustum): void {
    const render = this.ensureRender();
    // A teleport or zone swap: show full detail at once rather than pop in.
    const jump = Math.hypot(camera.x - this.lastView.x, camera.z - this.lastView.z) > 40;
    this.lastView.copy(camera);
    render.chunks.select(camera, this.heightAt(camera.x, camera.z), budgetMs, force || jump, frustum);
  }

  private readonly lastView = new THREE.Vector3(Infinity, 0, Infinity);

  update(elapsed: number, camera?: THREE.Camera): void {
    const render = this.ensureRender();
    render.material.update(elapsed);
    if (camera) this.prepareView(camera.position, false, 4, frustumOf(camera));
  }

  /* Height ------------------------------------------------------------- */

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
        if (body.depth !== undefined) {
          // A lake (#20): a wading shelf, then the deep bowl; islands and a
          // causeway rise out of it.
          const carve = 1 - smoothstep(0.92, 1.14, d);
          let bed = body.level - 0.45 - (body.depth - 0.45) * (1 - smoothstep(0.42, 0.93, d));
          const cd = causewayDistance(x, z, body);
          if (body.causeway && cd < body.causeway.width + 1.6) bed = lerp(bed, body.level - 0.24, 1 - smoothstep(body.causeway.width, body.causeway.width + 1.6, cd));
          h = lerp(h, bed, carve);
          if (body.islands) {
            for (const island of body.islands) {
              const id = Math.hypot(x - island.x, z - island.z) / island.r;
              if (id < 1.5) {
                const crown = island.top - id * id * 0.9 + (noise2(x * 0.3, z * 0.3) - 0.5) * 0.5;
                h = Math.max(h, lerp(h, crown, 1 - smoothstep(0.7, 1.45, id)));
              }
            }
          }
          continue;
        }
        const carve = 1 - smoothstep(0.58, 1.12, d);
        const bed = body.level - (body.kind === 'splash' ? 0.7 : 1.35) + d * d * 0.32;
        h = lerp(h, bed, carve);
      }
    }
    return h;
  }

  /** Exact height of the rendered (LOD 0) triangle surface. */
  heightAt(x: number, z: number): number {
    return this.store.heightAt(x, z);
  }

  /** The rendered surface without generating height tiles (#20 scatter seating). */
  surfaceAt(x: number, z: number): number {
    return this.store.peekHeightAt(x, z);
  }

  /** Untouched surface height (ignores craters and cuts). */
  baseHeightAt(x: number, z: number): number {
    return this.computeHeight(x, z);
  }

  /**
   * Ray against the heightfield (pointer picking): coarse march then
   * bisection. Returns the distance along `dir` (unit) or -1.
   */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDistance = 900): number {
    let t = 0;
    let prevT = 0;
    let above = origin.y - this.heightAt(origin.x, origin.z);
    if (above < 0) return 0;
    while (t < maxDistance) {
      const step = clamp(above * 0.6, 0.3, 6);
      prevT = t;
      t += step;
      const x = origin.x + dir.x * t;
      const z = origin.z + dir.z * t;
      if (Math.abs(x) > this.half + 20 || Math.abs(z) > this.half + 20) return -1;
      above = origin.y + dir.y * t - this.heightAt(x, z);
      if (above <= 0) {
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 18; k++) {
          const mid = (lo + hi) * 0.5;
          const mx = origin.x + dir.x * mid;
          const mz = origin.z + dir.z * mid;
          if (origin.y + dir.y * mid - this.heightAt(mx, mz) > 0) lo = mid;
          else hi = mid;
        }
        return (lo + hi) * 0.5;
      }
    }
    return -1;
  }

  /** Physics tile (TILE + 1)² heights, row-major by z (#5). */
  physicsTile(ti: number, tj: number, out: Float32Array): void {
    this.store.physicsTile(ti, tj, out);
  }

  /* Destructible ground ------------------------------------------------ */

  /**
   * Discs where the ground is held (shrine pads, authored stone, big tree
   * roots, static scenery): craters there are damped so nothing floats.
   */
  protect(x: number, z: number, inner: number, outer: number): void {
    const disc: [number, number, number, number] = [x, z, inner, outer];
    const c0 = Math.floor((x - outer) / PROTECT_CELL);
    const c1 = Math.floor((x + outer) / PROTECT_CELL);
    const r0 = Math.floor((z - outer) / PROTECT_CELL);
    const r1 = Math.floor((z + outer) / PROTECT_CELL);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = protectKey(c, r);
        let list = this.protectedCells.get(key);
        if (!list) {
          list = [];
          this.protectedCells.set(key, list);
        }
        list.push(disc);
      }
    }
  }

  /**
   * Inside a held disc (pads, authored stone, ruins, big roots) grown by
   * `radius` (#20: the scatter keeps clear of them).
   */
  isProtected(x: number, z: number, radius = 0): boolean {
    for (const pad of this.layout.pads) if (Math.hypot(x - pad[0], z - pad[1]) < pad[2] + radius) return true;
    const cell = this.protectedCells.get(protectKey(Math.floor(x / PROTECT_CELL), Math.floor(z / PROTECT_CELL)));
    if (!cell) return false;
    for (const [px, pz, inner] of cell) if (Math.hypot(x - px, z - pz) < inner + radius) return true;
    return false;
  }

  private craterDepthScale(x: number, z: number): number {
    let scale = discScale(this.layout.pads, x, z, 1);
    const cell = this.protectedCells.get(protectKey(Math.floor(x / PROTECT_CELL), Math.floor(z / PROTECT_CELL)));
    if (cell) scale = discScale(cell, x, z, scale);
    // Lake and stream beds deepen, but gently: the water must stay in them.
    if (this.waterMask(x, z, 0.5) > 0.25) scale = Math.min(scale, 0.45);
    return scale;
  }

  /**
   * Deform the heightfield into an impact bowl with an ejecta lip. Every
   * crater succeeds (no cap); depth up to 6 m and radius up to 14 m.
   */
  carveCrater(
    x: number,
    z: number,
    radius: number,
    depth: number,
    footing?: { x: number; z: number; inner?: number; outer?: number },
  ): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const limit = this.half - 2;
    if (x < -limit || x > limit || z < -limit || z > limit) return false;
    const r = clamp(Number.isFinite(radius) ? radius : 2, 1.2, CRATER_MAX_RADIUS);
    const d = clamp(Number.isFinite(depth) ? depth : 0.45, 0.06, CRATER_MAX_DEPTH) * this.craterDepthScale(x, z);
    if (d < 0.055) return false;
    const seed = rand() * Math.PI * 2;
    const spare = footing ? validSpare([footing.x, footing.z, footing.inner ?? 1.6, footing.outer ?? 4]) : undefined;
    if (this.scars) return this.scarCrater(this.scars, x, z, r, d, seed, spare);
    return this.applyCrater(spare ? { kind: 'crater', x, z, radius: r, depth: d, seed, spare } : { kind: 'crater', x, z, radius: r, depth: d, seed });
  }

  /** A crater that is only seen: the bowl of `applyCrater`, shallower, stamped into the scar window. */
  private scarCrater(scars: Scars, x: number, z: number, r: number, d: number, seed: number, spare: [number, number, number, number] | undefined): boolean {
    const deep = shownDepth(d);
    const lipWidth = 0.15 + Math.min(0.1, r * 0.006);
    const extent = r * 1.75;
    const brush: ScarBrush = (px, pz, out) => {
      const dx = px - x;
      const dz = pz - z;
      const angle = Math.atan2(dz, dx);
      const wobble = 1 + 0.13 * Math.sin(angle * 3 + seed) + 0.06 * Math.sin(angle * 7 - seed * 1.7);
      const dist = spare && r > spare[3] + 0.5
        ? Math.max(0, Math.hypot(dx, dz) - spare[3]) / Math.max(0.3, r * wobble - spare[3])
        : Math.hypot(dx, dz) / (r * wobble);
      if (dist > 1.7) return false;
      const keep = spare ? smoothstep(spare[2], spare[3], Math.hypot(px - spare[0], pz - spare[1])) : 1;
      const bowl = Math.pow(1 - smoothstep(0.42, 0.96, dist), 0.86);
      const lip = Math.exp(-Math.pow((dist - 1.0) / lipWidth, 2)) * 0.2;
      out[0] = (bowl - lip) * deep * keep;
      out[1] = (1 - smoothstep(0.82, 1.3, dist)) * clamp(d / 0.35, 0.35, 1) * keep;
      out[2] = (1 - smoothstep(0.16, 1.1, dist)) * 0.75 * keep;
      return true;
    };
    return scars.stamp(x - extent, z - extent, x + extent, z + extent, brush);
  }

  /** A trench that is only seen, over [`from`, `to`) metres of its line. */
  private scarCut(scars: Scars, path: Array<{ x: number; z: number }>, w: number, d: number, seed: number, spare: [number, number, number, number] | undefined, from = 0, to = Infinity): boolean {
    const lengths = cutLengths(path);
    const deep = shownDepth(d);
    const reach = w * 1.8 + 0.4;
    const stretch = from <= 0 && to === Infinity ? path : cutStretch(path, lengths, from, to);
    let opened = false;
    // In short runs: a long slanting slash has a wide box with little in it.
    for (let k = 0; k + 1 < stretch.length; k++) {
      const a = stretch[k];
      const b = stretch[k + 1];
      const parts = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6));
      for (let q = 0; q < parts; q++) {
        const ax = lerp(a.x, b.x, q / parts);
        const az = lerp(a.z, b.z, q / parts);
        const bx = lerp(a.x, b.x, (q + 1) / parts);
        const bz = lerp(a.z, b.z, (q + 1) / parts);
        const brush: ScarBrush = (px, pz, out) => {
          if (distToSegment(px, pz, ax, az, bx, bz, _scarT) > reach) return false;
          nearestOnCut(path, lengths, px, pz, _cutSample);
          if (_cutSample[1] < from || _cutSample[1] >= to) return false;
          const dist = _cutSample[0] / (w * cutWobble(_cutSample[1], seed));
          let keep = this.craterDepthScale(px, pz);
          if (keep < 0.22) return false;
          if (spare) keep *= smoothstep(spare[2], spare[3], Math.hypot(px - spare[0], pz - spare[1]));
          const core = 1 - smoothstep(0.1, 0.58, dist);
          const shoulder = 1 - smoothstep(0.46, 1.04, dist);
          const lip = Math.exp(-Math.pow((dist - 1.0) / 0.18, 2)) * 0.22;
          out[0] = (core * 0.68 + shoulder * 0.32 - lip) * deep * keep;
          out[1] = (1 - smoothstep(0.86, 1.4, dist)) * Math.min(1, keep * 2);
          out[2] = (1 - smoothstep(0.12, 1.1, dist)) * 0.7 * keep;
          return true;
        };
        if (scars.stamp(Math.min(ax, bx) - reach, Math.min(az, bz) - reach, Math.max(ax, bx) + reach, Math.max(az, bz) + reach, brush)) opened = true;
      }
    }
    return opened;
  }

  private applyCrater(edit: Extract<TerrainEdit, { kind: 'crater' }>): boolean {
    const t0 = performance.now();
    const { x, z, radius: r, depth: d, seed, spare } = edit;
    const store = this.store;
    const extent = r * 1.6;
    const i0 = Math.max(0, Math.floor((x - extent + this.half) / FINE));
    const i1 = Math.min(store.cells, Math.ceil((x + extent + this.half) / FINE));
    const j0 = Math.max(0, Math.floor((z - extent + this.half) / FINE));
    const j1 = Math.min(store.cells, Math.ceil((z + extent + this.half) / FINE));
    // Wider craters get a broader, gentler lip; deep ones a steeper bowl.
    const lipWidth = 0.15 + Math.min(0.1, r * 0.006);
    for (let j = j0; j <= j1; j++) {
      const vz = store.xOf(j);
      for (let i = i0; i <= i1; i++) {
        const vx = store.xOf(i);
        const dx = vx - x;
        const dz = vz - z;
        const angle = Math.atan2(dz, dx);
        const wobble = 1 + 0.13 * Math.sin(angle * 3 + seed) + 0.06 * Math.sin(angle * 7 - seed * 1.7);
        // #66: a ring around a kept footing measures its bowl from the footing's
        // edge outward, so the trough runs round the hero's feet like a moat.
        const dist = spare && r > spare[3] + 0.5
          ? Math.max(0, Math.hypot(dx, dz) - spare[3]) / Math.max(0.3, r * wobble - spare[3])
          : Math.hypot(dx, dz) / (r * wobble);
        if (dist > 1.34) continue;
        const bowl = Math.pow(1 - smoothstep(0.42, 0.96, dist), 0.86);
        const lip = Math.exp(-Math.pow((dist - 1.0) / lipWidth, 2)) * 0.2;
        // #66: the hero's footing stays; the blast digs a ring around it.
        const keep = spare ? smoothstep(spare[2], spare[3], Math.hypot(vx - spare[0], vz - spare[1])) : 1;
        if (keep < 1e-4) continue;
        store.add(i, j, (-d * bowl + d * lip) * keep);
      }
    }
    this.craters.push(edit);
    this.editLog.push(edit);
    this.stampCraterDamage(edit);
    this.reshaped(x - extent, z - extent, x + extent, z + extent);
    this.lastCarveMs = performance.now() - t0;
    return true;
  }

  /**
   * Carve a continuous blade trench along a drawn polyline: a sharp central
   * groove with a raised lip, up to 4 m deep and 120 m long.
   */
  carveCut(
    points: Array<{ x: number; z: number }>,
    width: number,
    depth: number,
    footing?: { x: number; z: number; inner?: number; outer?: number },
  ): boolean {
    const path = prepareCutPath(points, this.half);
    if (!path) return false;
    const w = clamp(Number.isFinite(width) ? width : 1, 0.5, CUT_MAX_WIDTH);
    const d = clamp(Number.isFinite(depth) ? depth : 0.55, 0.18, CUT_MAX_DEPTH);
    const seed = cutSeed(path, w);
    const spare = footing ? validSpare([footing.x, footing.z, footing.inner ?? 1.6, footing.outer ?? 4]) : undefined;
    if (this.scars) return this.scarCut(this.scars, path, w, d, seed, spare);
    return this.applyCut(spare ? { kind: 'cut', points: path, width: w, depth: d, seed, spare } : { kind: 'cut', points: path, width: w, depth: d, seed });
  }

  /**
   * #100: a cut that opens as something travels along it. `carve(metres)` opens
   * the ground up to there; however many steps it takes, the trench is the one
   * `carveCut` would have made, and one edit in the save (`upTo`: how far it got).
   */
  openCut(points: Array<{ x: number; z: number }>, width: number, depth: number, footing?: { x: number; z: number; inner?: number; outer?: number }): OpenCut | null {
    const path = prepareCutPath(points, this.half);
    if (!path) return null;
    const w = clamp(width, 0.5, CUT_MAX_WIDTH);
    const d = clamp(depth, 0.18, CUT_MAX_DEPTH);
    const edit: CutEdit = { kind: 'cut', points: path, width: w, depth: d, seed: cutSeed(path, w), upTo: 0 };
    const spare = footing ? validSpare([footing.x, footing.z, footing.inner ?? 1.6, footing.outer ?? 4]) : undefined;
    if (spare) edit.spare = spare;
    const lengths = cutLengths(path);
    const length = lengths[lengths.length - 1];
    let from = 0;
    let logged = false;
    return {
      length,
      carve: (to) => {
        const next = Math.min(length, to);
        if (next <= from && from > 0) return false;
        // Cells beyond the end round it off: they belong to the last step.
        const last = next >= length;
        if (this.scars) {
          const opened = this.scarCut(this.scars, path, w, d, edit.seed, spare, from, last ? Infinity : next);
          from = next;
          return opened;
        }
        if (!this.applyCut(edit, from, last ? Infinity : next, logged)) {
          // Nothing to carve there (kept ground, water): the next step still goes on.
          from = next;
          if (logged) this.setReach(edit, next, last);
          return false;
        }
        logged = true;
        from = next;
        this.setReach(edit, next, last);
        return true;
      },
    };
  }

  private setReach(edit: CutEdit, to: number, whole: boolean): void {
    if (whole) delete edit.upTo;
    else edit.upTo = to;
  }

  /** Cells whose nearest point on the cut lies in [`from`, `to`) metres; `more`: a further part of a cut already logged. */
  private applyCut(edit: CutEdit, from = 0, to = edit.upTo ?? Infinity, more = false): boolean {
    const t0 = performance.now();
    const { points: path, width: w, depth: d, seed, spare } = edit;
    const lengths = cutLengths(path);
    // Only the stretch being opened is searched.
    const stretch = from <= 0 && to === Infinity ? path : cutStretch(path, lengths, from, to);
    const reach = w * 1.8 + 0.25;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of stretch) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    minX -= reach;
    maxX += reach;
    minZ -= reach;
    maxZ += reach;

    const store = this.store;
    const i0 = Math.max(0, Math.floor((minX + this.half) / FINE));
    const i1 = Math.min(store.cells, Math.ceil((maxX + this.half) / FINE));
    const j0 = Math.max(0, Math.floor((minZ + this.half) / FINE));
    const j1 = Math.min(store.cells, Math.ceil((maxZ + this.half) / FINE));
    let touched = 0;
    const cols = i1 - i0 + 1;
    const step = store.xOf(i0 + 1) - store.xOf(i0);
    const mask = markCutCells(stretch, reach, store.xOf(i0), store.xOf(j0), step, cols, j1 - j0 + 1);
    for (let j = j0; j <= j1; j++) {
      const vz = store.xOf(j);
      const row = (j - j0) * cols - i0;
      for (let i = i0; i <= i1; i++) {
        if (mask[row + i] === 0) continue;
        const vx = store.xOf(i);
        nearestOnCut(path, lengths, vx, vz, _cutSample);
        if (_cutSample[0] > reach || _cutSample[1] < from || _cutSample[1] >= to) continue;
        const wobble = cutWobble(_cutSample[1], seed);
        const dist = _cutSample[0] / (w * wobble);
        if (dist > 1.36) continue;
        let scale = this.craterDepthScale(vx, vz);
        if (scale < 0.22) continue;
        // The caster's footing: no trench under the hero, full depth past `outer`.
        if (spare) {
          scale *= smoothstep(spare[2], spare[3], Math.hypot(vx - spare[0], vz - spare[1]));
          if (scale < 1e-4) continue;
        }
        const core = 1 - smoothstep(0.1, 0.58, dist);
        const shoulder = 1 - smoothstep(0.46, 1.04, dist);
        const bowl = core * 0.68 + shoulder * 0.32;
        const lip = Math.exp(-Math.pow((dist - 1.0) / 0.18, 2)) * 0.22;
        const delta = (-d * bowl + d * lip) * scale;
        if (Math.abs(delta) < 1e-5) continue;
        store.add(i, j, delta);
        touched++;
      }
    }
    if (touched === 0) return false;
    const cut: TerrainCut = { points: path, lengths, width: w, depth: d, seed, minX, maxX, minZ, maxZ };
    if (!more) {
      this.cuts.push(cut);
      this.editLog.push(edit);
    }
    this.stampCutDamage(cut, stretch, from, to);
    this.reshaped(minX, minZ, maxX, maxZ);
    this.lastCarveMs = performance.now() - t0;
    return true;
  }

  /** Exposed earth, ash and an ember rim, accumulated into the damage field. */
  private stampCraterDamage(c: Extract<TerrainEdit, { kind: 'crater' }>): void {
    const field = this.damage;
    const extent = c.radius * 1.75;
    const range = field.range(c.x - extent, c.z - extent, c.x + extent, c.z + extent);
    if (!range) return;
    const [i0, j0, i1, j1] = range;
    const data = field.data;
    const soilAmt = clamp(c.depth / 0.35, 0.35, 1);
    for (let j = j0; j <= j1; j++) {
      const z = field.z(j);
      for (let i = i0; i <= i1; i++) {
        const x = field.x(i);
        const dx = x - c.x;
        const dz = z - c.z;
        const angle = Math.atan2(dz, dx);
        const wobble = 1 + 0.13 * Math.sin(angle * 3 + c.seed) + 0.06 * Math.sin(angle * 7 - c.seed * 1.7);
        const dist = Math.hypot(dx, dz) / (c.radius * wobble);
        if (dist > 1.55) continue;
        const center = 1 - smoothstep(0.16, 1.22, dist);
        const soil = (1 - smoothstep(0.85, 1.4, dist)) * soilAmt;
        const ember = Math.exp(-Math.pow((dist - 0.96) / 0.26, 2)) * (0.45 + center * 0.4);
        writeMax(data, (j * field.width + i) * 4, center * 0.75, soil, ember);
      }
    }
    field.commitRows(j0, j1);
  }

  private stampCutDamage(cut: TerrainCut, stretch: ReadonlyArray<{ x: number; z: number }>, from: number, to: number): void {
    const field = this.damage;
    const range = field.range(cut.minX, cut.minZ, cut.maxX, cut.maxZ);
    if (!range) return;
    const [i0, j0, i1, j1] = range;
    const data = field.data;
    const cols = i1 - i0 + 1;
    // dist ≤ 1.5 with a wobble ≤ 1.16: within 1.74 widths of the line.
    const mask = markCutCells(stretch, cut.width * 1.8 + 0.25, field.x(i0), field.z(j0), field.x(i0 + 1) - field.x(i0), cols, j1 - j0 + 1);
    for (let j = j0; j <= j1; j++) {
      const z = field.z(j);
      const row = (j - j0) * cols - i0;
      for (let i = i0; i <= i1; i++) {
        if (mask[row + i] === 0) continue;
        const x = field.x(i);
        nearestOnCut(cut.points, cut.lengths, x, z, _cutSample);
        if (_cutSample[1] < from || _cutSample[1] >= to) continue;
        const wobble = cutWobble(_cutSample[1], cut.seed);
        const dist = _cutSample[0] / (cut.width * wobble);
        if (dist > 1.5) continue;
        if (this.craterDepthScale(x, z) <= 0.25) continue;
        const center = 1 - smoothstep(0.12, 1.18, dist);
        const soil = 1 - smoothstep(0.9, 1.45, dist);
        const ember = Math.exp(-Math.pow((dist - 1.02) / 0.22, 2)) * (0.52 + center * 0.3);
        writeMax(data, (j * field.width + i) * 4, center * 0.75, soil, ember);
      }
    }
    field.commitRows(j0, j1);
  }

  private reshaped(minX: number, minZ: number, maxX: number, maxZ: number): void {
    this.render?.chunks.invalidate(minX, minZ, maxX, maxZ);
    for (const listener of this.reshapeListeners) listener(minX, minZ, maxX, maxZ);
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

  /** Every edit since the last reset, in order (for the save). */
  get edits(): readonly TerrainEdit[] {
    return this.editLog;
  }

  /** Replay saved edits (after a reset, on load). Invalid entries are skipped. */
  applyEdits(edits: readonly TerrainEdit[]): number {
    let applied = 0;
    for (const edit of edits) {
      if (edit.kind === 'crater') {
        if (![edit.x, edit.z, edit.radius, edit.depth, edit.seed].every(Number.isFinite)) continue;
        const r = clamp(edit.radius, 1.2, CRATER_MAX_RADIUS);
        const d = clamp(edit.depth, 0.01, CRATER_MAX_DEPTH);
        if (Math.abs(edit.x) > this.half - 2 || Math.abs(edit.z) > this.half - 2) continue;
        const crater: Extract<TerrainEdit, { kind: 'crater' }> = { kind: 'crater', x: edit.x, z: edit.z, radius: r, depth: d, seed: edit.seed };
        const spare = validSpare(edit.spare);
        if (spare) crater.spare = spare;
        if (this.applyCrater(crater)) applied++;
      } else if (edit.kind === 'cut' && Array.isArray(edit.points)) {
        const path = prepareCutPath(edit.points, this.half);
        if (!path || ![edit.width, edit.depth, edit.seed].every(Number.isFinite)) continue;
        const w = clamp(edit.width, 0.5, CUT_MAX_WIDTH);
        const d = clamp(edit.depth, 0.18, CUT_MAX_DEPTH);
        const spare = validSpare(edit.spare);
        const cut: Extract<TerrainEdit, { kind: 'cut' }> = { kind: 'cut', points: path, width: w, depth: d, seed: edit.seed };
        if (spare) cut.spare = spare;
        if (typeof edit.upTo === 'number' && edit.upTo > 0) cut.upTo = edit.upTo;
        if (this.applyCut(cut)) applied++;
      }
    }
    return applied;
  }

  resetCraters(): void {
    this.scars?.clear();
    const rect = this.store.reset();
    const hadEdits = this.editLog.length > 0;
    this.craters.length = 0;
    this.cuts.length = 0;
    this.editLog.length = 0;
    if (hadEdits) this.damage.clear();
    if (!rect) return;
    this.render?.chunks.invalidate(rect[0], rect[1], rect[2], rect[3]);
    for (const listener of this.reshapeListeners) listener(rect[0], rect[1], rect[2], rect[3]);
  }

  /** Heights changed inside a rectangle (craters, cuts, resets). */
  /** The damage field (#18) for other shaders: G = exposed soil (blade grass, #20). */
  get damageMap(): { texture: THREE.Texture; transform: THREE.Vector4 } {
    return this.damage;
  }

  onReshape(listener: ReshapeListener): void {
    this.reshapeListeners.push(listener);
  }

  /** Debug counters for the harness (#18). */
  stats(): TerrainStats {
    return {
      edits: this.editLog.length,
      craters: this.craters.length,
      cuts: this.cuts.length,
      tilesGenerated: this.store.generated,
      tilesEdited: this.store.editedTiles,
      chunks: this.render ? { ...this.render.chunks.stats, drawnPerLevel: this.render.chunks.stats.drawnPerLevel.slice() } : null,
      damageUploadBytes: this.damage.uploadBytes,
      lastCarveMs: this.lastCarveMs,
      layers: this.render ? this.render.material.layersSource : 'none',
    };
  }

  /** Reset the per-edit upload counters (the harness reads them per carve). */
  resetUploadCounters(): void {
    this.damage.uploadBytes = 0;
    if (this.render) this.render.chunks.stats.lastEditBytes = 0;
  }

  /* Masks ---------------------------------------------------------------- */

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
      if (d < 1 + margin) mask = Math.max(mask, (1 - smoothstep(0.9, 1.0 + margin, d)) * (1 - islandness(x, z, body)));
    }
    this.stream.sample(x, z, _streamSample);
    if (_streamSample[0] < STREAM_WIDTH + margin) {
      mask = Math.max(mask, 1 - smoothstep(STREAM_WIDTH * 0.55, STREAM_WIDTH + margin, _streamSample[0]));
    }
    if (this.layout.id !== 'valley') return mask;
    for (let i = 0; i < BROOKS.length; i++) {
      const b = BROOK_BOUNDS[i];
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      const d = brookAt(BROOKS[i].nodes, x, z, _brook);
      // Things that ask for a margin (trees, rocks) keep off the banks too.
      const reach = margin > 0.1 ? margin + 1.4 : margin;
      if (d < BROOKS[i].half + reach) mask = Math.max(mask, 1 - smoothstep(BROOKS[i].half * 0.7, BROOKS[i].half + reach, d));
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

  dispose(): void {
    if (this.render) {
      this.render.chunks.dispose();
      this.render.material.dispose();
      this.render.mask.dispose();
      this.render.paint.dispose();
      this.root.remove(this.render.chunks.group);
      this.render = null;
    }
    this.damage.dispose();
  }
}

const _frustum = new THREE.Frustum();
const _viewProj = new THREE.Matrix4();

function frustumOf(camera: THREE.Camera): THREE.Frustum {
  _viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return _frustum.setFromProjectionMatrix(_viewProj);
}

const PROTECT_CELL = 16;

function protectKey(c: number, r: number): number {
  return (r + 1024) * 2048 + (c + 1024);
}

/** A saved footing disc, or undefined when absent or malformed. */
function validSpare(s: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(s) || s.length !== 4 || !s.every((v) => typeof v === 'number' && Number.isFinite(v))) return undefined;
  const [x, z, inner, outer] = s as number[];
  if (inner < 0 || outer <= inner) return undefined;
  return [x, z, inner, outer];
}

function discScale(
  discs: ReadonlyArray<readonly [number, number, number, number]>,
  x: number,
  z: number,
  scale: number,
): number {
  for (const [px, pz, inner, outer] of discs) {
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > outer * outer) continue;
    const d = Math.sqrt(d2);
    if (d < inner) scale = Math.min(scale, 0.18);
    else scale = Math.min(scale, 1 - (1 - smoothstep(inner, outer, d)) * 0.72);
  }
  return scale;
}

function writeMax(data: Uint8Array, o: number, r: number, g: number, b: number): void {
  const R = Math.round(clamp(r, 0, 1) * 255);
  const G = Math.round(clamp(g, 0, 1) * 255);
  const B = Math.round(clamp(b, 0, 1) * 255);
  if (R > data[o]) data[o] = R;
  if (G > data[o + 1]) data[o + 1] = G;
  if (B > data[o + 2]) data[o + 2] = B;
  data[o + 3] = 255;
}
