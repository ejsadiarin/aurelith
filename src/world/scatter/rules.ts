/**
 * Rule-based scatter (#20): pure and deterministic, so every device grows the
 * same world from the same seed (tests/scatter.test.ts checks a checksum).
 *
 * Each region has layers (giant trees, trees, bushes, rocks, …). A layer is a
 * jittered grid at its spacing (a cheap Poisson-disk: one candidate per cell,
 * then a minimum distance against every earlier blocking layer); a candidate
 * survives the layer's density noise, slope, height and water limits, path
 * and landmark exclusion. Families name kit models without their letter
 * (`cloud`, `boulder`); the kit picks a member per placement.
 */
import { fbm2, noise2 } from '../noise';
import { inland, landBox, landDistance, type LandId } from '../atlas';
import { TOWN } from '../town';
import { BELL, bellPaved, bellView } from '../highbell';
import { kingdomPaved, kingdomView } from '../kingdom/plan';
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
  /** A row of looks.ts instead of the region's pick (the valley's authored trees). */
  look?: string;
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
  /** Only this far from the sea (m from, to). */
  inland?: [number, number];
  /** Only in a ring round a point: x, z, from, to (m). */
  ring?: [number, number, number, number];
  /** Only this far from the valley's middle and beyond (m). */
  beyond?: number;
  /** Not grown but set: x, z, scale. */
  fixed?: Array<[number, number, number]>;
  look?: string;
  /** Small things only grow thick in the heart of their land: share kept elsewhere. */
  edge?: number;
}

export interface Biome {
  region: RegionId;
  layers: Layer[];
}

/** Every region's layers, outer lands first. Families: assets-src/blender/world/export_flora.py. */
export const BIOMES: Biome[] = [
  {
    // The glowcap forest: great dark trunks, lit mushrooms between them.
    region: 'whisperwood',
    layers: [
      { name: 'giants', kind: 'tree', families: ['giant'], spacing: 17, density: 0.7, clump: { freq: 0.02, min: 0.34 }, scale: [0.9, 1.25], clearance: 1, radius: 3.4, maxSlope: 22, pathGap: 5, destructible: true },
      { name: 'glowtrees', kind: 'tree', families: ['glowtree'], spacing: 9.5, density: 0.85, clump: { freq: 0.03, min: 0.25 }, scale: [0.55, 1.35], clearance: 0.9, radius: 1.6, maxSlope: 26, pathGap: 1.6, destructible: true },
      { name: 'trees', kind: 'tree', families: ['cloud', 'round'], spacing: 9, density: 0.6, clump: { freq: 0.035, min: 0.42 }, scale: [1, 1.5], clearance: 1, radius: 1.8, maxSlope: 30, pathGap: 3.5, destructible: true },
      { name: 'mushrooms', kind: 'mushroom', families: ['glowcap'], spacing: 1.9, density: 0.72, clump: { freq: 0.07, min: 0.46 }, scale: [0.7, 1.9], clearance: 0.5, radius: 0.35, pathGap: 0.3, edge: 0.3 },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 4.4, density: 0.5, clump: { freq: 0.05, min: 0.36 }, scale: [0.9, 1.6], clearance: 0.7, radius: 0.8, pathGap: 1 },
      { name: 'rocks', kind: 'rock', families: ['boulder'], spacing: 12, density: 0.5, scale: [0.6, 1.7], clearance: 0.8, radius: 1.1, pathGap: 1.2, destructible: true },
    ],
  },
  {
    // Cherry blossoms all round the lake.
    region: 'glasswater',
    layers: [
      { name: 'willows', kind: 'tree', families: ['cloud', 'cloud', 'round'], spacing: 8.5, density: 0.85, scale: [0.8, 1.25], clearance: 1, radius: 2, shore: true, pathGap: 2.5, destructible: true },
      { name: 'trees', kind: 'tree', families: ['cloud', 'round', 'cloud'], spacing: 9.5, density: 0.7, clump: { freq: 0.03, min: 0.36 }, scale: [0.85, 1.4], clearance: 1, radius: 2, maxSlope: 28, pathGap: 2.4, destructible: true },
      { name: 'isle-trees', kind: 'tree', families: ['cloud', 'round'], spacing: 5, density: 0.8, scale: [0.7, 1.1], clearance: 0.9, radius: 1.5, island: true, pathGap: 1.5, destructible: true },
      { name: 'shore-rocks', kind: 'rock', families: ['boulder'], spacing: 5, density: 0.45, scale: [0.5, 1.4], clearance: 0.8, radius: 0.9, shore: true, pathGap: 1, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 5, density: 0.5, scale: [0.9, 1.6], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    // Snow, pines and stones under the northern lights.
    region: 'pale-steppe',
    layers: [
      { name: 'pines', kind: 'tree', families: ['pine'], spacing: 7, density: 0.85, clump: { freq: 0.022, min: 0.46 }, scale: [0.8, 1.35], clearance: 1, radius: 1.5, maxSlope: 30, pathGap: 4, destructible: true },
      { name: 'lone-pines', kind: 'tree', families: ['pine'], spacing: 30, density: 0.5, scale: [1.1, 1.5], clearance: 1, radius: 2, pathGap: 5, destructible: true },
      { name: 'boulders', kind: 'rock', families: ['boulder'], spacing: 17, density: 0.5, scale: [0.8, 2.6], clearance: 1, radius: 1.6, pathGap: 2, destructible: true },
      { name: 'scrub', kind: 'bush', families: ['bush'], spacing: 9, density: 0.35, clump: { freq: 0.04, min: 0.45 }, scale: [0.8, 1.4], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    // Autumn: maples, orchards, hedges.
    region: 'emberwick',
    layers: [
      { name: 'orchard', kind: 'tree', families: ['cloud', 'round', 'layers', 'cloud'], spacing: 8.5, density: 0.78, clump: { freq: 0.025, min: 0.34 }, scale: [0.8, 1.35], clearance: 1, radius: 1.9, maxSlope: 26, pathGap: 2.6, destructible: true },
      { name: 'pines', kind: 'tree', families: ['pine'], spacing: 26, density: 0.4, scale: [0.9, 1.3], clearance: 1, radius: 1.5, pathGap: 4, destructible: true },
      { name: 'hedges', kind: 'bush', families: ['bush'], spacing: 4, density: 0.5, clump: { freq: 0.05, min: 0.46 }, scale: [0.9, 1.6], clearance: 0.7, radius: 0.8, pathGap: 0.8 },
      { name: 'rocks', kind: 'rock', families: ['boulder'], spacing: 22, density: 0.4, scale: [0.6, 1.3], clearance: 0.8, radius: 1, pathGap: 1.5, destructible: true },
    ],
  },
  {
    region: 'sundered-spires',
    layers: [
      { name: 'cliff-trees', kind: 'tree', families: ['layers', 'round'], spacing: 15, density: 0.5, scale: [0.8, 1.3], clearance: 1, radius: 1.6, maxSlope: 32, pathGap: 3, destructible: true },
      { name: 'rocks', kind: 'rock', families: ['boulder'], spacing: 12, density: 0.45, scale: [0.6, 2.2], clearance: 0.8, radius: 1.1, pathGap: 1.5, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 7, density: 0.4, scale: [0.8, 1.5], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    // The bright valley: open meadow, small groves, hedges in flower.
    region: 'halo-fields',
    layers: [
      { name: 'groves', kind: 'tree', families: ['cloud', 'round', 'cloud'], spacing: 10.5, density: 0.8, clump: { freq: 0.03, min: 0.44 }, scale: [0.75, 1.25], clearance: 1, radius: 2, maxSlope: 28, pathGap: 3.5, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 6, density: 0.5, clump: { freq: 0.045, min: 0.42 }, scale: [0.8, 1.6], clearance: 0.7, radius: 0.9, pathGap: 1.5 },
      { name: 'stones', kind: 'rock', families: ['boulder'], spacing: 15, density: 0.35, scale: [0.4, 1.1], clearance: 0.8, radius: 0.9, pathGap: 1.5 },
    ],
  },
  {
    // Behind the sand: round green trees, bushes in the dunes.
    region: 'beach',
    layers: [
      { name: 'palms', kind: 'tree', families: ['palm'], spacing: 7.5, density: 0.62, clump: { freq: 0.021, min: 0.46 }, scale: [0.8, 1.25], clearance: 1, radius: 1.6, pathGap: 3, inland: [17, 62], destructible: true },
      { name: 'dune-bushes', kind: 'bush', families: ['bush'], spacing: 6, density: 0.4, clump: { freq: 0.05, min: 0.42 }, scale: [0.7, 1.3], clearance: 0.7, radius: 0.8, pathGap: 1.4, inland: [40, 62] },
      { name: 'stones', kind: 'rock', families: ['boulder'], spacing: 24, density: 0.3, scale: [0.5, 1.6], clearance: 1, radius: 1.2, pathGap: 3, destructible: true },
    ],
  },
  {
    // Violet hills with a tree here and there.
    region: 'flower-hills',
    layers: [
      { name: 'trees', kind: 'tree', families: ['round', 'cloud'], spacing: 27, density: 0.5, scale: [0.9, 1.4], clearance: 1, radius: 2, maxSlope: 28, pathGap: 4, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 9, density: 0.4, clump: { freq: 0.04, min: 0.44 }, scale: [0.8, 1.5], clearance: 0.7, radius: 0.8, pathGap: 1.2 },
    ],
  },
  {
    region: 'hot-springs',
    layers: [
      { name: 'trees', kind: 'tree', families: ['round', 'layers', 'cloud'], spacing: 9.5, density: 0.75, clump: { freq: 0.03, min: 0.38 }, scale: [0.8, 1.3], clearance: 1, radius: 1.9, maxSlope: 28, pathGap: 3, destructible: true },
      { name: 'rocks', kind: 'rock', families: ['boulder'], spacing: 12, density: 0.45, scale: [0.6, 1.8], clearance: 0.8, radius: 1.1, pathGap: 1.4, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 6, density: 0.5, scale: [0.8, 1.5], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    // Autumn on the heights: layered maples and bare stone.
    region: 'cloudsea-peaks',
    layers: [
      { name: 'maples', kind: 'tree', families: ['layers', 'round', 'layers'], spacing: 10, density: 0.7, clump: { freq: 0.026, min: 0.38 }, scale: [0.8, 1.35], clearance: 1, radius: 1.8, maxSlope: 32, pathGap: 3, destructible: true },
      { name: 'rocks', kind: 'rock', families: ['boulder'], spacing: 15, density: 0.5, scale: [0.7, 2.6], clearance: 0.9, radius: 1.2, pathGap: 1.6, destructible: true },
      { name: 'bushes', kind: 'bush', families: ['bush'], spacing: 8, density: 0.4, clump: { freq: 0.04, min: 0.4 }, scale: [0.8, 1.5], clearance: 0.7, radius: 0.8, pathGap: 1 },
    ],
  },
  {
    region: 'mountains',
    layers: [
      { name: 'pines', kind: 'tree', families: ['pine'], spacing: 9, density: 0.6, clump: { freq: 0.03, min: 0.36 }, scale: [0.9, 1.5], clearance: 1, radius: 1.4, maxSlope: 32, destructible: true },
      { name: 'boulders', kind: 'rock', families: ['boulder'], spacing: 15, density: 0.55, scale: [1.2, 3], clearance: 1, radius: 2, maxSlope: 40, destructible: true },
    ],
  },
  // #232, last so that no earlier layer's index (its seed and its ids) moves: a dark forest wall round the bright
  // meadow, and tall single trees standing in it.
  {
    region: 'sundered-spires',
    layers: [
      { name: 'forest-wall', kind: 'tree', families: ['pine', 'pine', 'pine', 'umbrella'], spacing: 6.2, density: 0.9, clump: { freq: 0.02, min: 0.34 }, scale: [0.85, 1.45], clearance: 0.9, radius: 1.5, maxSlope: 34, pathGap: 5, destructible: true },
    ],
  },
  {
    region: 'halo-fields',
    layers: [
      { name: 'forest-edge', kind: 'tree', families: ['pine', 'pine', 'pine', 'umbrella', 'birch'], spacing: 5.6, density: 1, clump: { freq: 0.022, min: 0.36 }, scale: [0.8, 1.35], clearance: 0.85, radius: 1.5, maxSlope: 34, pathGap: 6, beyond: 66, destructible: true },
      { name: 'tall-trees', kind: 'tree', families: ['umbrella', 'birch', 'birch', 'pine'], spacing: 13, density: 0.62, clump: { freq: 0.026, min: 0.4 }, scale: [0.8, 1.2], clearance: 1, radius: 1.7, maxSlope: 28, pathGap: 4, destructible: true },
    ],
  },
  {
    // #233: giant oaks round the town, then open grass with a copse here and there, dark woods at its edge.
    region: 'long-green',
    layers: [
      { name: 'great-oaks', kind: 'tree', families: ['oak'], spacing: 25, density: 0.85, scale: [0.85, 1.2], clearance: 1, radius: 5.5, maxSlope: 24, pathGap: 5, ring: [TOWN.x, TOWN.z, 74, 118], destructible: true },
      { name: 'lone-oaks', kind: 'tree', families: ['oak'], spacing: 74, density: 0.42, scale: [0.9, 1.3], clearance: 1, radius: 5.5, maxSlope: 24, pathGap: 8, ring: [TOWN.x, TOWN.z, 118, 400], destructible: true },
      { name: 'copses', kind: 'tree', families: ['birch', 'umbrella', 'pine', 'round', 'cloud'], spacing: 8.5, density: 0.9, clump: { freq: 0.011, min: 0.585 }, scale: [0.9, 1.45], clearance: 1, radius: 1.8, maxSlope: 28, pathGap: 9, ring: [TOWN.x, TOWN.z, 96, 400], destructible: true },
      { name: 'green-bushes', kind: 'bush', families: ['bush'], spacing: 11, density: 0.5, clump: { freq: 0.03, min: 0.5 }, scale: [0.9, 1.7], clearance: 0.8, radius: 0.9, pathGap: 2 },
      { name: 'green-stones', kind: 'rock', families: ['boulder'], spacing: 34, density: 0.45, scale: [0.6, 2.1], clearance: 1, radius: 1.3, pathGap: 3, destructible: true },
    ],
  },
  {
    // #239: flat-topped trees by themselves and in rows, dark bushes in drifts, dark woods where the land rises.
    region: 'flower-hills',
    layers: [
      { name: 'bell-great-trees', kind: 'tree', families: ['elder'], spacing: 1, density: 0, scale: [1, 1], clearance: 1, radius: 6, destructible: true, fixed: [[BELL.hill.x, BELL.hill.z, 0.78], [-478, 556, 0.66]], look: 'coast-deep' },
      { name: 'bell-parasols', kind: 'tree', families: ['bent', 'parasol', 'bent'], spacing: 19, density: 0.7, clump: { freq: 0.014, min: 0.42 }, scale: [0.75, 1.25], clearance: 1, radius: 2.4, maxSlope: 28, pathGap: 4, destructible: true },
      { name: 'bell-woods', kind: 'tree', families: ['parasol', 'oak', 'parasol', 'round', 'pine'], spacing: 9, density: 0.85, clump: { freq: 0.012, min: 0.6 }, scale: [0.55, 1.1], clearance: 1, radius: 2.4, maxSlope: 30, pathGap: 14, destructible: true },
      { name: 'bell-thickets', kind: 'bush', families: ['bush'], spacing: 3.4, density: 0.8, clump: { freq: 0.03, min: 0.6 }, scale: [1.1, 2.4], clearance: 0.6, radius: 1, pathGap: 3 },
      { name: 'bell-stones', kind: 'rock', families: ['boulder'], spacing: 26, density: 0.5, clump: { freq: 0.02, min: 0.4 }, scale: [0.6, 2.8], clearance: 1, radius: 1.5, pathGap: 2, destructible: true },
      // #240: set, as in the picture from the hill: wind-laid trees along the dunes, a full green clump before the garden.
      { name: 'bell-bent', kind: 'tree', families: ['bent'], spacing: 1, density: 0, scale: [1, 1], clearance: 1, radius: 2.4, destructible: true, fixed: [[-318, 726, 1.25], [-329, 735, 1.05], [-338, 725, 1.35], [-350, 737, 1.1], [-306, 737, 1.15], [-364, 731, 1.3], [-376, 740, 1], [-296, 728, 1.2], [-284, 741, 1.05], [-392, 736, 1.1], [-268, 731, 1.2], [-331, 684, 1.1], [-318, 672, 1.2]] },
      { name: 'bell-clump', kind: 'tree', families: ['cloud', 'oak', 'round', 'cloud'], spacing: 1, density: 0, scale: [1, 1], clearance: 1, radius: 2.4, destructible: true, fixed: [[-352, 668, 1.15], [-363, 676, 0.5], [-346, 677, 1], [-372, 667, 1.25], [-354, 679, 0.95], [-371, 656, 0.45], [-366, 656, 1.05], [-340, 663, 1]] },
      // The lookout (Astra's review): who stands on the crest over the road stands in the shade of a tree, a dark thicket at their side, and looks out into the sun.
      { name: 'bell-lookout', kind: 'tree', families: ['oak'], spacing: 1, density: 0, scale: [1, 1], clearance: 1, radius: 2.4, destructible: true, fixed: [[-312.4, 631.6, 1.17]] },
      { name: 'bell-lookout-thicket', kind: 'bush', families: ['bush'], spacing: 1, density: 0, scale: [1, 1], clearance: 0.6, radius: 1, fixed: [[-311, 635.5, 2.6], [-313.5, 637, 3], [-316, 634, 2.7], [-309.5, 638.5, 1.8]] },
    ],
  },
];

/** Scatter limits: the walk bounds plus a margin of mountain foothills. */
export const SCATTER_HALF = 1310;

const LAND_OF: Partial<Record<RegionId, LandId>> = { glasswater: 'glasswater', whisperwood: 'whisper', 'pale-steppe': 'steppe', emberwick: 'ember', 'hot-springs': 'springs', 'flower-hills': 'flowers', 'cloudsea-peaks': 'peaks', 'long-green': 'green' };

/** No tree stands higher than this on the mountains (m). */
const TREE_LINE = 118;

/** The box a region can lie in: x from, to, z from, to. */
function boxOf(region: RegionId, extent: number): [number, number, number, number] {
  const land = LAND_OF[region];
  const box = land ? landBox(land) : region === 'sundered-spires' ? [-130, 130, -130, 130] : region === 'beach' ? [-extent, extent, 330, extent] : [-extent, extent, -extent, extent];
  return [Math.max(-extent, box[0]), Math.min(extent, box[1]), Math.max(-extent, box[2]), Math.min(extent, box[3])];
}

let _seed = 0;
/** Each cell draws from its own stream, so nothing outside it can change what grows there. */
function cellStream(seed: number, gx: number, gz: number): void {
  let h = Math.imul(gx + 0x3f1d, 0x9e3779b1) ^ Math.imul(gz + 0x7a55, 0x85ebca6b) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  _seed = h ^ (h >>> 13);
}
function draw(): number {
  _seed = (_seed + 0x6d2b79f5) | 0;
  let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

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
      if (layer.fixed) {
        layer.fixed.forEach(([x, z, scale], i) => {
          if (Math.abs(x) > extent || Math.abs(z) > extent) return;
          spatialAdd(spatial, x, z, layer.radius * scale);
          out.push({ id: placementId(index, i, 0), family: layer.families[i % layer.families.length], kind: layer.kind, x, z, yaw: i * 2.1 + 0.6, scale, tint: i * 137, region: biome.region, destructible: Boolean(layer.destructible), look: layer.look });
        });
        continue;
      }
      const stream = Math.imul(seed, 0x9e3779b1) + Math.imul(index, 0x85ebca6b);
      const ox = (index * 13.37) % 97;
      const [x0, x1, z0, z1] = boxOf(biome.region, extent);
      const land = LAND_OF[biome.region];
      const cell = (v: number): number => Math.floor((v + SCATTER_HALF) / layer.spacing);
      for (let gx = cell(x0); gx <= cell(x1); gx++) {
        for (let gz = cell(z0); gz <= cell(z1); gz++) {
          cellStream(stream, gx, gz);
          const x = -SCATTER_HALF + (gx + 0.15 + draw() * 0.7) * layer.spacing;
          const z = -SCATTER_HALF + (gz + 0.15 + draw() * 0.7) * layer.spacing;
          const keep = draw();
          // Most cells end here, before anything is asked of the land.
          if (keep > layer.density) continue;
          const yawR = draw();
          const scaleR = draw();
          const tintR = draw();
          const famR = draw();
          if (Math.abs(x) > extent || Math.abs(z) > extent) continue;
          if (layer.beyond !== undefined && Math.hypot(x, z) < layer.beyond) continue;
          if (layer.ring) {
            const d = Math.hypot(x - layer.ring[0], z - layer.ring[1]);
            if (d < layer.ring[2] || d > layer.ring[3]) continue;
          }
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
          if (layer.edge !== undefined && land) density *= layer.edge + (1 - layer.edge) * Math.min(1, Math.max(0, (0.42 - landDistance(land, x, z)) / 0.12));
          if (keep > density) continue;
          const scale = layer.scale[0] + (layer.scale[1] - layer.scale[0]) * scaleR;
          const r = layer.radius * scale;
          if (kingdomPaved(x, z, 3)) continue;
          // #239: the Bell Coast has no palms, open views and clean paving.
          if (x < -110 && z > 400 && ((layer.name === 'palms' && x > -760) || (layer.kind === 'tree' && (bellView(x, z) || kingdomView(x, z))) || bellPaved(x, z, 3))) continue;
          if (layer.island && (sampler.island?.(x, z) ?? 0) < 0.6) continue;
          if (layer.inland) {
            const d = inland(x, z);
            if (d < layer.inland[0] || d > layer.inland[1]) continue;
          }
          if (biome.region === 'mountains' && sampler.height(x, z) > TREE_LINE) continue;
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
