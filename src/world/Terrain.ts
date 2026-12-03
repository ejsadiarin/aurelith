import * as THREE from 'three';
import { clamp, fbm2, hash3, lerp, noise2, ridged2, smoothstep } from './noise';
import { PAL } from './palette';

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
  { x: 41.2, z: -3.2, level: 0.65 },
  { x: 37.6, z: 2.4, level: 0.59 },
  { x: 33.2, z: 8.2, level: 0.53 },
  { x: 28.0, z: 14.2, level: 0.47 },
  { x: 23.0, z: 20.0, level: 0.41 },
  { x: 19.0, z: 27.2, level: 0.35 },
  { x: 16.0, z: 35.0, level: 0.3 },
  { x: 14.0, z: 43.4, level: 0.25 },
  { x: 12.5, z: 51.5, level: 0.2 },
  { x: 12.4, z: 57.0, level: 0.18 },
];

export const STREAM_WIDTH = 2.35;

interface FlattenZone {
  x: number;
  z: number;
  inner: number;
  outer: number;
  target: number;
}

const FLATS: FlattenZone[] = [
  { x: 0, z: 9, inner: 8, outer: 22, target: 0.95 },
  { x: 1, z: -67, inner: 13, outer: 26, target: 2.35 },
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
    width: 3.2,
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
    width: 2.5,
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
    width: 2.7,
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
    width: 2.0,
    points: [
      [34, -6],
      [36.2, -8],
      [37.8, -9.6],
    ],
  },
  {
    name: 'Golden Way',
    width: 2.2,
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
    width: 2.0,
    points: [
      [0, 12],
      [6, 15],
      [12, 18],
      [17, 21],
      [22, 24],
      [27, 27],
      [31, 30],
    ],
  },
  {
    name: 'Sun Steps',
    width: 2.4,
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
    width: 2.5,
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
    width: 1.7,
    points: [
      [-26, 12],
      [-30, 4],
      [-33, -3],
      [-36, -9],
    ],
  },
  {
    name: 'Meadow Shortcut',
    width: 1.6,
    points: [
      [9, 9.5],
      [14, 2],
      [18, -5],
      [21, -12],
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
  let t = smoothstep(0.755, 1.0, e);
  t = Math.pow(t, 1.35);
  if (t <= 0.0001) {
    out[0] = e;
    return 0;
  }
  const ridge = ridged2(x * 0.033 + 7.1, z * 0.033 - 2.6, 3);
  const broad = fbm2(x * 0.011 - 2.2, z * 0.011 + 9.5, 3);
  const ribs = Math.pow(ridged2(x * 0.08 + 1.3, z * 0.08 + 4.4, 2), 2);
  const h = t * (24 + ridge * 33 + broad * 15 + ribs * 7);
  out[0] = e;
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
    let level = 0.4;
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
        level = s.la + (s.lb - s.la) * t;
      }
    }
    out[0] = best;
    out[1] = level;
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
const C_STONE_SHADOW = new THREE.Color(PAL.stoneShadow);
const C_MOSS = new THREE.Color(PAL.moss);
const C_MOSS_DEEP = new THREE.Color(PAL.mossDeep);
const C_SOIL = new THREE.Color(PAL.soil);
const _tmpC = new THREE.Color();
const _rockC = new THREE.Color();

export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly heights: Float32Array;
  readonly paths: PathNetwork;
  readonly stream: StreamNetwork;
  readonly water: WaterBody[];
  private readonly seg: number;
  private readonly step: number;
  private readonly half: number;

  constructor() {
    this.seg = TERRAIN_SEG;
    this.step = TERRAIN_STEP;
    this.half = TERRAIN_HALF;
    this.paths = new PathNetwork(PATH_SPECS, rawHeight);
    this.stream = new StreamNetwork(STREAM_NODES);
    this.water = WATER_BODIES;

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

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.96,
      metalness: 0,
      dithering: true,
    });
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
    const nx = uz * (hc - ha) - (hb - ha) * vz;
    const ny = this.step * this.step;
    const nz = (hb - ha) * ux - (hc - ha) * uz;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    const normalY = ny / nl;
    this.faceColor(mx, mz, my, normalY, _tmpC);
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

  private faceColor(x: number, z: number, y: number, normalY: number, out: THREE.Color): void {
    const patch = fbm2(x * 0.033 + 2.1, z * 0.033 - 8.4, 3);
    const hollow = fbm2(x * 0.047 - 5.4, z * 0.047 + 3.2, 3);
    const fine = fbm2(x * 0.15 + 1.7, z * 0.15 - 4.6, 2);
    const grain = noise2(x * 0.47, z * 0.47);

    out.copy(C_GRASS_MID);
    out.lerp(C_GRASS_DEEP, smoothstep(0.46, 0.72, hollow) * 0.8);
    out.lerp(C_GRASS_TEAL, smoothstep(0.61, 0.86, hollow) * 0.28);
    out.lerp(C_GRASS_LIGHT, smoothstep(0.42, 0.7, patch + normalY * 0.08) * 0.86);
    out.lerp(C_GRASS_GOLD, smoothstep(0.64, 0.88, fine * 0.6 + patch * 0.55) * 0.45);
    out.lerp(C_SOIL, smoothstep(0.72, 0.88, fine * 0.8 + grain * 0.2) * 0.12);

    // Path corridor painted as warm trodden sand.
    const pathEdge = this.paths.edgeDistance(x, z);
    if (pathEdge < 2.2) {
      const pm = 1 - smoothstep(-0.4, 2.0, pathEdge);
      _rockC.copy(C_SAND);
      _rockC.lerp(C_SAND_PALE, smoothstep(0.5, 0.8, fine) * 0.65);
      _rockC.lerp(C_PATH_EDGE, smoothstep(0.55, 0.9, grain) * 0.24);
      out.lerp(_rockC, pm * 0.95);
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
      _rockC.copy(C_BED).lerp(C_BED_SAND, smoothstep(0.1, 0.7, fine) * 0.65);
      _rockC.lerp(C_GRASS_TEAL, smoothstep(0.55, 0.9, grain) * 0.18);
      out.lerp(_rockC, water);
    } else if (Number.isFinite(waterLevel) && y < waterLevel + 0.32) {
      // Pale, water-worn shore.
      const shore = smoothstep(waterLevel + 0.32, waterLevel + 0.08, y);
      _rockC.copy(C_BED_SAND).lerp(C_SAND_PALE, fine * 0.4);
      out.lerp(_rockC, shore * 0.7);
    }

    // Rock, cliffs and boundary mountains.
    const e = Math.max(Math.abs(x), Math.abs(z)) / TERRAIN_HALF;
    const rockEdge = smoothstep(0.735, 0.86, e);
    const rockHeight = smoothstep(14, 26, y);
    const steep = smoothstep(0.82, 0.57, normalY);
    const rockAmt = clamp(Math.max(rockEdge, rockHeight, steep * 0.78), 0, 1);
    if (rockAmt > 0.01) {
      _rockC.copy(C_CLIFF).lerp(C_CLIFF_LIGHT, smoothstep(0.54, 0.84, normalY) * 0.8);
      _rockC.lerp(C_STONE_SHADOW, smoothstep(0.5, 0.82, hollow) * 0.35);
      if (y < 20) {
        _rockC.lerp(C_MOSS, smoothstep(0.5, 0.78, patch + normalY * 0.2) * 0.5);
        _rockC.lerp(C_MOSS_DEEP, smoothstep(0.6, 0.9, hollow) * 0.22);
      }
      out.lerp(_rockC, rockAmt);
    }

    // A final painterly facet tint, slightly warmer in the light.
    if (normalY > 0.7) out.multiplyScalar(1 + (normalY - 0.7) * 0.08);
    // sun-warmed crests catch a little gold
    const crest = smoothstep(0.66, 0.9, patch + grain * 0.2) * smoothstep(0.1, 0.7, normalY);
    out.lerp(C_GRASS_GOLD, crest * 0.1);
  }

  /** Exact final surface before water, trails and regions are baked into the grid. */
  private computeHeight(x: number, z: number): number {
    let h = rawHeight(x, z);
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
    let level = -Infinity;
    for (const body of this.water) {
      if (pondNorm(x, z, body) < 1.1) level = Math.max(level, body.level);
    }
    this.stream.sample(x, z, _streamSample);
    if (_streamSample[0] < STREAM_WIDTH + 1.4) level = Math.max(level, _streamSample[1]);
    return level;
  }

  streamAt(x: number, z: number, out: number[]): void {
    this.stream.sample(x, z, out);
  }
}
