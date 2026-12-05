/**
 * Rule-based scatter (#20): pure and deterministic, so every device grows the
 * same world from the same seed (tests/scatter.test.ts checks a checksum).
 *
 * Each region has layers (giant trees, trees, bushes, rocks, …). A layer is a
 * jittered grid at its spacing (a cheap Poisson-disk: one candidate per cell,
 * then a minimum distance against every earlier blocking layer); a candidate
 * survives the layer's density noise, slope, height and water limits, path
 * and landmark exclusion. Families name kit models without their letter
 * (`tree-3`, `rock-1`); the kit picks a member per placement.
 */
import { mulberry32, fbm2, noise2 } from '../noise';
import { outerness, type RegionId } from '../regions';

export interface ScatterSampler {
  /** Ground height. */
  height(x: number, z: number): number;
  /** 1 in water, 0 on dry land (`margin` grows the shore). */
  water(x: number, z: number, margin: number): number;
  /** Signed distance to the nearest path edge (m). */
  path(x: number, z: number): number;
  /** Landmarks, shrines, flats, voxel spires, valley flora: nothing grows here. */
  blocked(x: number, z: number, radius: number): boolean;
  /** Region id at a point. */
  region(x: number, z: number): RegionId;
  /** 1 on a lake island's dry crown (optional: no islands). */
  island?(x: number, z: number): number;
}

export type ScatterKind = 'tree' | 'bush' | 'rock' | 'mushroom';

export interface Placement {
  /** Stable id: layer and grid cell (saved for felled trees). */
  id: number;
  family: string;
  kind: ScatterKind;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** Index into the region's tint list (foliage for plants, stone for rocks). */
  tint: number;
  region: RegionId;
  /** Breakable by arts (#21/#22). */
  destructible: boolean;
}

interface Layer {
  name: string;
  kind: ScatterKind;
  families: string[];
  spacing: number;
  /** Fraction of candidates kept where the density noise is 1. */
  density: number;
  /** Density noise frequency and threshold (0 = everywhere). */
  clump?: { freq: number; min: number };
  scale: [number, number];
  /** Keep this far from every placement of earlier layers (× their radius). */
  clearance: number;
  /** Footprint radius for spacing and landmark checks (m, before scale). */
  radius: number;
  maxSlope?: number;
  /** Only where the lake shore band is (pondNorm 1.0–1.9). */
  shore?: boolean;
  /** Only on a lake island's crown. */
  island?: boolean;
  /** Leave the path corridor this wide (m beyond the edge). */
  pathGap?: number;
  destructible?: boolean;
}

export interface Biome {
  region: RegionId;
  layers: Layer[];
}

const TREES = ['tree-1', 'tree-2', 'tree-3'];

/** Every region's layers, outer lands first. */
export const BIOMES: Biome[] = [
  {
    region: 'whisperwood',
    layers: [
      { name: 'giants', kind: 'tree', families: ['tree-3'], spacing: 22, density: 0.55, clump: { freq: 0.02, min: 0.42 }, scale: [2.4, 3.3], clearance: 1, radius: 3.5, maxSlope: 22, pathGap: 6, destructible: true },
      { name: 'trees', kind: 'tree', families: TREES, spacing: 4.4, density: 0.9, clump: { freq: 0.035, min: 0.2 }, scale: [1.35, 2.1], clearance: 0.9, radius: 1.5, maxSlope: 30, pathGap: 2.5, destructible: true },
      { name: 'snags', kind: 'tree', families: ['tree-bare-1', 'tree-bare-2'], spacing: 26, density: 0.6, scale: [1.2, 1.7], clearance: 1, radius: 1.2, pathGap: 2, destructible: true },
      { name: 'mushrooms', kind: 'mushroom', families: ['mushroom'], spacing: 2.2, density: 0.5, clump: { freq: 0.06, min: 0.62 }, scale: [0.7, 1.6], clearance: 0.6, radius: 0.4, pathGap: 0.6 },
      { name: 'bushes', kind: 'bush', families: ['bush-1', 'bush-2', 'bush-3'], spacing: 3.4, density: 0.55, clump: { freq: 0.05, min: 0.3 }, scale: [1.3, 2.4], clearance: 0.7, radius: 0.8, pathGap: 1 },
      { name: 'rocks', kind: 'rock', families: ['rock-1', 'rock-3'], spacing: 13, density: 0.5, scale: [0.9, 2.2], clearance: 0.8, radius: 1.2, pathGap: 1.5, destructible: true },
    ],
  },
  {
    region: 'glasswater',
    layers: [
      { name: 'willows', kind: 'tree', families: ['tree-2', 'tree-1'], spacing: 8, density: 0.7, scale: [1.1, 1.6], clearance: 1, radius: 1.6, shore: true, pathGap: 3, destructible: true },
      { name: 'trees', kind: 'tree', families: TREES, spacing: 14, density: 0.45, clump: { freq: 0.03, min: 0.45 }, scale: [1, 1.5], clearance: 1, radius: 1.6, maxSlope: 26, pathGap: 3, destructible: true },
      { name: 'isle-trees', kind: 'tree', families: ['tree-2', 'tree-1'], spacing: 3.6, density: 0.8, scale: [1.05, 1.6], clearance: 0.9, radius: 1.2, island: true, pathGap: 1.5, destructible: true },
      { name: 'shore-rocks', kind: 'rock', families: ['rock-2', 'rock-3'], spacing: 5, density: 0.45, scale: [0.6, 1.6], clearance: 0.8, radius: 0.9, shore: true, pathGap: 1, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush-2', 'bush-4'], spacing: 5, density: 0.5, scale: [1.2, 2], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    region: 'pale-steppe',
    layers: [
      { name: 'lone-trees', kind: 'tree', families: ['tree-4'], spacing: 34, density: 0.45, clump: { freq: 0.015, min: 0.4 }, scale: [1.2, 1.9], clearance: 1, radius: 2, pathGap: 4, destructible: true },
      { name: 'boulders', kind: 'rock', families: ['rock-3', 'rock-1'], spacing: 24, density: 0.45, scale: [1, 2.6], clearance: 1, radius: 1.8, pathGap: 2, destructible: true },
      { name: 'scrub', kind: 'bush', families: ['bush-2', 'bush-4'], spacing: 9, density: 0.4, clump: { freq: 0.04, min: 0.45 }, scale: [1, 1.8], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    region: 'emberwick',
    layers: [
      { name: 'orchard', kind: 'tree', families: ['tree-3', 'tree-1'], spacing: 9, density: 0.6, clump: { freq: 0.025, min: 0.4 }, scale: [0.9, 1.35], clearance: 1, radius: 1.6, maxSlope: 24, pathGap: 3, destructible: true },
      { name: 'hedges', kind: 'bush', families: ['bush-1', 'bush-3'], spacing: 4, density: 0.45, clump: { freq: 0.05, min: 0.5 }, scale: [1.3, 2.2], clearance: 0.7, radius: 0.8, pathGap: 0.8 },
      { name: 'rocks', kind: 'rock', families: ['rock-3'], spacing: 22, density: 0.4, scale: [0.8, 1.6], clearance: 0.8, radius: 1, pathGap: 1.5, destructible: true },
    ],
  },
  {
    region: 'sundered-spires',
    layers: [
      { name: 'snags', kind: 'tree', families: ['tree-bare-2', 'tree-4'], spacing: 26, density: 0.4, scale: [1, 1.5], clearance: 1, radius: 1.5, maxSlope: 30, pathGap: 3, destructible: true },
      { name: 'rocks', kind: 'rock', families: ['rock-1', 'rock-3'], spacing: 12, density: 0.45, scale: [0.8, 2.4], clearance: 0.8, radius: 1.2, pathGap: 1.5, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush-2', 'bush-4'], spacing: 7, density: 0.35, scale: [1, 1.8], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    region: 'halo-fields',
    layers: [
      { name: 'bushes', kind: 'bush', families: ['bush-1', 'bush-3', 'bush-4'], spacing: 9, density: 0.28, clump: { freq: 0.045, min: 0.52 }, scale: [1.2, 2], clearance: 0.7, radius: 0.9, pathGap: 1.5 },
      { name: 'stones', kind: 'rock', families: ['rock-3', 'rock-2'], spacing: 17, density: 0.3, scale: [0.6, 1.3], clearance: 0.8, radius: 0.9, pathGap: 1.5 },
    ],
  },
  {
    region: 'mountains',
    layers: [
      { name: 'pines', kind: 'tree', families: ['tree-1'], spacing: 11, density: 0.45, clump: { freq: 0.03, min: 0.4 }, scale: [1, 1.5], clearance: 1, radius: 1.4, maxSlope: 30, destructible: true },
      { name: 'boulders', kind: 'rock', families: ['rock-1', 'rock-2', 'rock-3'], spacing: 15, density: 0.55, scale: [1.2, 3], clearance: 1, radius: 2, maxSlope: 40, destructible: true },
    ],
  },
];

/** Scatter limits: the walk bounds plus a margin of mountain foothills. */
export const SCATTER_HALF = 278;

/** A layer index (0–63) and a grid cell (≤ 2^16 per axis) make a stable id. */
function placementId(layerIndex: number, gx: number, gz: number): number {
  return layerIndex * 0x40000000 + (gx & 0x7fff) * 0x8000 + (gz & 0x7fff);
}

interface Spatial {
  cell: number;
  map: Map<number, number[]>;
  items: Array<{ x: number; z: number; r: number }>;
}

function spatialAdd(s: Spatial, x: number, z: number, r: number): void {
  const key = Math.floor(x / s.cell) * 4096 + Math.floor(z / s.cell);
  let list = s.map.get(key);
  if (!list) s.map.set(key, (list = []));
  list.push(s.items.length);
  s.items.push({ x, z, r });
}

function spatialClear(s: Spatial, x: number, z: number, r: number, clearance: number): boolean {
  const cx = Math.floor(x / s.cell);
  const cz = Math.floor(z / s.cell);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = s.map.get((cx + i) * 4096 + (cz + j));
      if (!list) continue;
      for (const k of list) {
        const o = s.items[k];
        const min = (o.r + r) * clearance;
        const dx = o.x - x;
        const dz = o.z - z;
        if (dx * dx + dz * dz < min * min) return false;
      }
    }
  }
  return true;
}

function slopeDeg(sampler: ScatterSampler, x: number, z: number): number {
  const e = 1.2;
  const gx = (sampler.height(x + e, z) - sampler.height(x - e, z)) / (2 * e);
  const gz = (sampler.height(x, z + e) - sampler.height(x, z - e)) / (2 * e);
  return (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
}

/**
 * Grow every biome. `regions` limits the work (tests, partial rebuilds);
 * `extent` limits the square (half-size, m).
 */
export function scatter(seed: number, sampler: ScatterSampler, regions?: readonly RegionId[], extent = SCATTER_HALF): Placement[] {
  const out: Placement[] = [];
  const spatial: Spatial = { cell: 12, map: new Map(), items: [] };
  let layerIndex = 0;
  for (const biome of BIOMES) {
    for (const layer of biome.layers) {
      const index = layerIndex++;
      if (regions && !regions.includes(biome.region)) continue;
      const rnd = mulberry32((seed * 0x9e3779b1 + index * 0x85ebca6b) >>> 0);
      const n = Math.ceil((extent * 2) / layer.spacing);
      const ox = (index * 13.37) % 97;
      for (let gx = 0; gx < n; gx++) {
        for (let gz = 0; gz < n; gz++) {
          // Draw every random number up front so a rejection never shifts later cells.
          const jx = rnd();
          const jz = rnd();
          const keep = rnd();
          const yawR = rnd();
          const scaleR = rnd();
          const tintR = rnd();
          const famR = rnd();
          const x = -extent + (gx + 0.15 + jx * 0.7) * layer.spacing;
          const z = -extent + (gz + 0.15 + jz * 0.7) * layer.spacing;
          if (Math.abs(x) > extent || Math.abs(z) > extent) continue;
          if (sampler.region(x, z) !== biome.region) continue;
          let density = layer.density;
          if (layer.clump) {
            const v = fbm2(x * layer.clump.freq + ox, z * layer.clump.freq - ox, 3);
            if (v < layer.clump.min) continue;
            density *= Math.min(1, (v - layer.clump.min) / 0.18);
          }
          // The valley's own flora reads as the near meadow; fewer extras near the ring.
          if (biome.region === 'halo-fields') density *= 0.4 + 0.6 * noise2(x * 0.07, z * 0.07);
          else if (biome.region !== 'sundered-spires' && biome.region !== 'mountains') density *= 0.35 + 0.65 * outerness(x, z);
          if (keep > density) continue;
          const scale = layer.scale[0] + (layer.scale[1] - layer.scale[0]) * scaleR;
          const r = layer.radius * scale;
          if (layer.island && (sampler.island?.(x, z) ?? 0) < 0.6) continue;
          const water = sampler.water(x, z, layer.shore || layer.island ? 0.1 : 0.25);
          if (water > 0.01) continue;
          if (layer.shore && sampler.water(x, z, 0.9) <= 0.01) continue;
          if (sampler.path(x, z) < (layer.pathGap ?? 0.5) + r * 0.5) continue;
          if (layer.maxSlope !== undefined && slopeDeg(sampler, x, z) > layer.maxSlope) continue;
          if (sampler.blocked(x, z, r)) continue;
          if (!spatialClear(spatial, x, z, r, layer.clearance)) continue;
          spatialAdd(spatial, x, z, r);
          out.push({
            id: placementId(index, gx, gz),
            family: layer.families[Math.floor(famR * layer.families.length) % layer.families.length],
            kind: layer.kind,
            x,
            z,
            yaw: yawR * Math.PI * 2,
            scale,
            tint: Math.floor(tintR * 1024),
            region: biome.region,
            destructible: Boolean(layer.destructible),
          });
        }
      }
    }
  }
  return out;
}

/** Order-sensitive FNV-1a checksum of placements (unit test, debug API). */
export function scatterChecksum(list: readonly Placement[]): string {
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h ^= v & 0xffffffff;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  for (const p of list) {
    mix(p.id);
    mix(Math.round(p.x * 100));
    mix(Math.round(p.z * 100));
    mix(Math.round(p.scale * 1000));
    mix(p.tint);
    for (let i = 0; i < p.family.length; i++) mix(p.family.charCodeAt(i));
  }
  return h.toString(16).padStart(8, '0');
}
