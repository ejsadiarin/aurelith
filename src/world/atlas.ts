/**
 * The map of the world as numbers (#136): lands, coast, roads and rivers from
 * plan.json, the file the painted plan is drawn from. Pure. Everything that
 * asks "where am I" or "how far is the sea" asks here.
 */
import { inletAt } from './highbell';
import { valleyAt } from './kingdom/plan';
import { clamp, fbm2, noise2, smoothstep } from './noise';
import plan from './plan.json';

export type LandId = 'halo' | 'green' | 'glasswater' | 'peaks' | 'steppe' | 'whisper' | 'ember' | 'coast' | 'springs' | 'flowers';

interface Land {
  id: LandId;
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export type Point = [number, number];

/** Half extent of the walkable world. */
export const WORLD_HALF = plan.half;

/** The beach is laid out along the coast, not round a point. */
const LANDS = (plan.lands as unknown as Land[]).filter((l) => l.id !== 'coast');
const BY_ID = new Map(LANDS.map((l) => [l.id, l]));

/** Where each finished place stood in the small world, and how far it moved. */
export const MOVED = {
  glasswater: { x: -30, z: -404 },
  steppe: { x: 544, z: -674 },
  ember: { x: 538, z: 29 },
  whisper: { x: -618, z: -2 },
} as const;

/** Catmull-Rom through the points, `n` samples a span. */
export function smoothLine(pts: readonly Point[], n = 24): Point[] {
  const p = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]]];
  const out: Point[] = [];
  for (let i = 1; i < p.length - 2; i++) {
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const at = (c: 0 | 1): number => {
        const [a, b, d, e] = [p[i - 1][c], p[i][c], p[i + 1][c], p[i + 2][c]];
        return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3);
      };
      out.push([at(0), at(1)]);
    }
  }
  out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}

/** The same line with a point about every `step` metres. */
export function resample(line: readonly Point[], step: number): Point[] {
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const n = Math.max(1, Math.round(run[run.length - 1] / step));
  const out: Point[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const d = (run[run.length - 1] * i) / n;
    while (k < line.length - 2 && run[k + 1] < d) k++;
    const t = clamp((d - run[k]) / Math.max(1e-6, run[k + 1] - run[k]), 0, 1);
    out.push([line[k][0] + (line[k + 1][0] - line[k][0]) * t, line[k][1] + (line[k + 1][1] - line[k][1]) * t]);
  }
  return out;
}

/* Coast ------------------------------------------------------------------ */

const COAST_STEP = 8;
const COAST_FROM = -3100;
const COAST = ((): Float32Array => {
  const line = smoothLine(plan.coast as Point[]);
  const out = new Float32Array((-COAST_FROM * 2) / COAST_STEP + 1);
  let k = 0;
  for (let i = 0; i < out.length; i++) {
    const x = COAST_FROM + i * COAST_STEP;
    while (k < line.length - 2 && line[k + 1][0] < x) k++;
    const t = clamp((x - line[k][0]) / Math.max(1e-6, line[k + 1][0] - line[k][0]), 0, 1);
    out[i] = line[k][1] + (line[k + 1][1] - line[k][1]) * t;
  }
  return out;
})();

/** z of the mainland's waterline at x (before its small bays). */
export function coastZ(x: number): number {
  const g = clamp((x - COAST_FROM) / COAST_STEP, 0, COAST.length - 1.001);
  const i = Math.floor(g);
  return COAST[i] + (COAST[i + 1] - COAST[i]) * (g - i);
}

export const ISLANDS = plan.islands;
/** Nothing of the sea lies north of this. */
const SEA_NORTH = Math.min(...COAST) - 60;

/** Metres inland of the waterline; negative out at sea. Islands count as land (`isles`: which of them). */
export function inland(x: number, z: number, isles: typeof ISLANDS = ISLANDS): number {
  const far = coastZ(x) - z;
  if (z < SEA_NORTH - 300 || far > 300) return Math.min(far, inletAt(x, z));
  let d = far + (fbm2(x * 0.009 + 4.7, z * 0.009 - 2.1, 3) - 0.5) * 44;
  if (far < 0) {
    for (const i of isles) {
      const r = Math.hypot(x - i.x, z - i.z);
      if (r < i.r * 1.9 + 200) d = Math.max(d, i.r - r + (noise2(x * 0.03 + 7, z * 0.03) - 0.5) * i.r * 0.5);
    }
  }
  return Math.min(d, inletAt(x, z));
}

/** How deep the strip of sand is (m inland). */
export const SAND = 62;
/** How wide the sand is at x: along the Bell Coast's bay green hills come down close to the water (#240). */
export function sandAt(x: number): number {
  const t = clamp01((x + 590) / 70) * clamp01((-215 - x) / 50);
  // Where the path comes down to the long causeway the turf runs out to the water's edge.
  const spit = clamp01(2.1 - Math.abs(x + 518) / 30);
  return SAND - 32 * t * t * (3 - 2 * t) - 34 * spit * spit * (3 - 2 * spit);
}
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The mountain rim north, east and west (0 on the land, 1 at the edge). */
export function rimAt(x: number, z: number): number {
  if (z > -790 && x < 840 && x > -890) return 0;
  // Behind Whisperwood's range lies the kingdom, with mountains of its own.
  if (x < -1590 && z > -30 && x > -2550) return 0;
  const wx = x + (noise2(x * 0.0045 + 3.3, z * 0.0045 + 0.6) - 0.5) * 250 + (noise2(x * 0.017, z * 0.017 + 4) - 0.5) * 70;
  const wz = z + (noise2(x * 0.0045, z * 0.0045 + 8.4) - 0.5) * 250 + (noise2(x * 0.017 + 9, z * 0.017) - 0.5) * 70;
  return Math.max(smoothstep(-960, -1290, wz), smoothstep(1010, 1290, wx) * smoothstep(640, 250, z), smoothstep(-1060, -1290, wx) * smoothstep(400, 0, z) * (1 - valleyAt(wx, wz)), smoothstep(-2740, -2980, wx));
}

/* Lands ------------------------------------------------------------------ */

/** Distance from a land's heart in its own radii (1 = its edge). */
export function landDistance(id: LandId, x: number, z: number): number {
  const l = BY_ID.get(id)!;
  return Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz);
}

/** A box no part of the land lies outside of: x from, to, z from, to. */
export function landBox(id: LandId): [number, number, number, number] {
  const l = BY_ID.get(id)!;
  return [l.x - l.rx * 1.22 - 50, l.x + l.rx * 1.22 + 50, l.z - l.rz * 1.22 - 50, l.z + l.rz * 1.22 + 50];
}

/** Whose land it is: the nearest one, along borders that wander. */
export function nearestLand(x: number, z: number): LandId {
  const wx = x + (noise2(x * 0.011 + 5, z * 0.011) - 0.5) * 90;
  const wz = z + (noise2(x * 0.011, z * 0.011 + 9) - 0.5) * 90;
  let best: LandId = 'halo';
  let d = 1.22;
  for (const l of LANDS) {
    const q = Math.hypot((wx - l.x) / l.rx, (wz - l.z) / l.rz);
    if (q < d) {
      d = q;
      best = l.id;
    }
  }
  return best;
}

/* Lines ------------------------------------------------------------------ */

export interface Road {
  name: string;
  minor: boolean;
  /** Half its width, m. */
  wide?: number;
  points: Point[];
}

/** The roads between the lands; those of the valley from their `gate` on. */
export const ROADS: Road[] = plan.roads.map((r) => ({
  name: `${r.a} to ${r.b}`,
  minor: 'minor' in r && Boolean(r.minor),
  wide: 'wide' in r ? r.wide : undefined,
  points: resample(smoothLine(('gate' in r && r.gate ? r.pts.slice(r.gate) : r.pts) as Point[]), 11),
}));

export interface RiverNode {
  x: number;
  z: number;
  level: number;
}

/** The rivers, a node every 10 m, with the water's level. */
export const RIVERS: Array<{ name: string; half: number; nodes: RiverNode[] }> = plan.rivers.map((r) => {
  const pts = resample(smoothLine(r.pts as Point[]), 10);
  return {
    name: r.name,
    half: r.half,
    nodes: pts.map(([x, z], i) => {
      const t = i / (pts.length - 1);
      let k = 0;
      while (k < r.levels.length - 2 && r.levels[k + 1][0] < t) k++;
      const [a, b] = [r.levels[k], r.levels[k + 1]];
      return { x, z, level: a[1] + (b[1] - a[1]) * clamp((t - a[0]) / (b[0] - a[0]), 0, 1) };
    }),
  };
});
