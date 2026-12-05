/**
 * Voronoi fracture (#22) on top of the plane slicer (#21).
 *
 * A cell is the soup clipped by the bisector planes between its seed and
 * every other seed. Because each `MeshBuilder` part is closed and near-convex,
 * every clip caps cleanly, and neighbouring cells share their cap planes, so
 * the chunks tile the original with no gaps at the moment of the break.
 *
 * Wood splinters: distances are measured in a space squashed along the grain,
 * so cells come out long and thin along it.
 *
 * Pure: no scene objects; runs in tests.
 */
import { sliceSoup, soupBounds, type CapPainter, type Soup } from './Slicer';

export interface FractureOptions {
  /** Grain axis (unit) for splinters; omit for isotropic stone cells. */
  grain?: { x: number; y: number; z: number };
  /** How much shorter distances along the grain count (0–1; 0.25 = splinters 4× long). */
  grainSquash?: number;
  painter?: CapPainter;
}

export interface Chunk {
  soup: Soup;
  /** Seed index it grew from. */
  seed: number;
}

/** Deterministic PRNG (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seeds inside the soup's bounds: half clustered around `impact` (smaller
 * chunks near the blow), half spread through the volume.
 */
export function fractureSeeds(soup: Soup, count: number, impact: { x: number; y: number; z: number } | null, random: () => number): Float32Array {
  const b = soupBounds(soup);
  const out = new Float32Array(count * 3);
  const sx = b[3] - b[0];
  const sy = b[4] - b[1];
  const sz = b[5] - b[2];
  const near = impact ? Math.floor(count * 0.5) : 0;
  const reach = Math.max(sx, sy, sz) * 0.3;
  for (let i = 0; i < count; i++) {
    let x: number;
    let y: number;
    let z: number;
    if (i < near && impact) {
      x = impact.x + (random() - 0.5) * 2 * reach;
      y = impact.y + (random() - 0.5) * 2 * reach;
      z = impact.z + (random() - 0.5) * 2 * reach;
      x = Math.min(b[3], Math.max(b[0], x));
      y = Math.min(b[4], Math.max(b[1], y));
      z = Math.min(b[5], Math.max(b[2], z));
    } else {
      x = b[0] + random() * sx;
      y = b[1] + random() * sy;
      z = b[2] + random() * sz;
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

/** Max of n·p − d over the soup: ≤ 0 means wholly below (the clip is a no-op). */
function maxAbove(soup: Soup, nx: number, ny: number, nz: number, d: number): number {
  const P = soup.positions;
  let m = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    const s = P[i] * nx + P[i + 1] * ny + P[i + 2] * nz - d;
    if (s > m) m = s;
  }
  return m;
}

/** Split soup into Voronoi cells around `seeds` (xyz triples). Empty cells are dropped. */
export function fractureSoup(soup: Soup, seeds: Float32Array, options: FractureOptions = {}): Chunk[] {
  const n = seeds.length / 3;
  // Anisotropic metric M = I − (1 − s²)·g gᵀ: distance along the grain scaled by s.
  const g = options.grain;
  const s = options.grainSquash ?? 1;
  const k = g ? 1 - s * s : 0;
  const metric = (vx: number, vy: number, vz: number, out: number[]): void => {
    if (!g || k === 0) {
      out[0] = vx;
      out[1] = vy;
      out[2] = vz;
      return;
    }
    const dot = vx * g.x + vy * g.y + vz * g.z;
    out[0] = vx - k * dot * g.x;
    out[1] = vy - k * dot * g.y;
    out[2] = vz - k * dot * g.z;
  };
  const mv = [0, 0, 0];
  const ma = [0, 0, 0];
  const mb = [0, 0, 0];
  const chunks: Chunk[] = [];
  const order: number[] = [];
  for (let i = 0; i < n; i++) {
    const ax = seeds[i * 3];
    const ay = seeds[i * 3 + 1];
    const az = seeds[i * 3 + 2];
    // Nearest seeds first: their planes shrink the cell fastest.
    order.length = 0;
    for (let j = 0; j < n; j++) if (j !== i) order.push(j);
    order.sort((p, q) => {
      const dp = (seeds[p * 3] - ax) ** 2 + (seeds[p * 3 + 1] - ay) ** 2 + (seeds[p * 3 + 2] - az) ** 2;
      const dq = (seeds[q * 3] - ax) ** 2 + (seeds[q * 3 + 1] - ay) ** 2 + (seeds[q * 3 + 2] - az) ** 2;
      return dp - dq;
    });
    let cell: Soup | null = soup;
    for (const j of order) {
      if (!cell) break;
      const bx = seeds[j * 3];
      const by = seeds[j * 3 + 1];
      const bz = seeds[j * 3 + 2];
      // Bisector of a and b under the metric: 2 p·M(b − a) = b·Mb − a·Ma.
      metric(bx - ax, by - ay, bz - az, mv);
      metric(ax, ay, az, ma);
      metric(bx, by, bz, mb);
      const len = Math.hypot(mv[0], mv[1], mv[2]);
      if (len < 1e-9) continue; // coincident seeds
      const nx = mv[0] / len;
      const ny = mv[1] / len;
      const nz = mv[2] / len;
      const d = (bx * mb[0] + by * mb[1] + bz * mb[2] - (ax * ma[0] + ay * ma[1] + az * ma[2])) / (2 * len);
      if (maxAbove(cell, nx, ny, nz, d) <= 1e-6) continue;
      cell = sliceSoup(cell, nx, ny, nz, d, options.painter).below;
    }
    if (cell && cell.positions.length >= 9) chunks.push({ soup: cell, seed: i });
  }
  return chunks;
}
