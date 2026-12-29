import { TOWN } from '../town';

/**
 * #236: the house in Lastlight one can walk into. Pure numbers; the model with the same measures is
 * `assets-src/blender/world/home.py` (there y is depth, −y the front): change both.
 *
 * Its own place: x along the front, y up from the ground, z out of the front door; metres.
 */
const BEARING = (66 * Math.PI) / 180;
const OUT = 28.5;

export const HOME = {
  x: TOWN.x + Math.sin(BEARING) * OUT,
  z: TOWN.z - Math.cos(BEARING) * OUT,
  /** The front looks onto the stone circle. */
  yaw: Math.atan2(-Math.sin(BEARING), Math.cos(BEARING)),
  /** Half the footprint, to the outside of the walls; how thick they are. */
  halfX: 3.8,
  halfZ: 3.1,
  wall: 0.24,
  floor: 0.36,
  ceiling: 3.3,
  /** The doorway: its middle, its width, its height over the floor; hinged on the left. */
  door: { x: 0.2, wide: 1.3, high: 2.3, swing: 1.78 },
  /** What the ground is kept clear of. */
  radius: 5.2,
} as const;

const _out = { x: 0, z: 0 };
const cos = Math.cos(HOME.yaw);
const sin = Math.sin(HOME.yaw);

/** From the house's own place into the world. */
export function homeToWorld(x: number, z: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  out.x = HOME.x + x * cos + z * sin;
  out.z = HOME.z - x * sin + z * cos;
  return out;
}

export function worldToHome(x: number, z: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  const dx = x - HOME.x;
  const dz = z - HOME.z;
  out.x = dx * cos - dz * sin;
  out.z = dx * sin + dz * cos;
  return out;
}

/** Between its four walls, on whatever height. */
export function insideHome(x: number, z: number): boolean {
  const at = worldToHome(x, z, _out);
  return Math.abs(at.x) < HOME.halfX - HOME.wall && Math.abs(at.z) < HOME.halfZ - HOME.wall;
}

/** 0 where nothing may grow: in the house, and on the way from the circle to its door. */
export function homeGrass(x: number, z: number): number {
  const at = worldToHome(x, z, _out);
  if (Math.abs(at.x) < HOME.halfX + 0.35 && Math.abs(at.z) < HOME.halfZ + 0.35) return 0;
  return Math.abs(at.x - HOME.door.x) < 1.05 && at.z > 0 && at.z < 13 ? 0 : 1;
}

/** Stones from the circle's rim to the steps. */
export const HOME_WAY: ReadonlyArray<readonly [number, number]> = [[0.2, 4.6], [0.35, 7], [0.1, 9.4], [0, 11.6]];

export interface RestSpot {
  kind: 'sit' | 'lie';
  label: string;
  /** Where the hips come to rest, over the floor. */
  x: number;
  y: number;
  z: number;
  /** Which way they look (lying: which way the feet point), from the front's own way. */
  turn: number;
  /** How near one has to stand to its middle. */
  reach: number;
  /** Where the view goes: round from the way they look, and how steep. */
  view: { round: number; pitch: number };
}

export const REST_SPOTS: readonly RestSpot[] = [
  { kind: 'sit', label: 'Sit down', x: 1.15, y: 0.57, z: -2.17, turn: 0, reach: 1.75, view: { round: 0.5, pitch: 0.16 } },
  { kind: 'lie', label: 'Lie down', x: -2.44, y: 0.73, z: -2.08, turn: Math.PI / 2, reach: 1.7, view: { round: -0.62, pitch: 0.5 } },
];

/** What is solid: [middle x, y, z, size x, y, z], y from the ground. */
export type Solid = readonly [number, number, number, number, number, number];

export function homeSolids(): Solid[] {
  const { halfX, halfZ, wall, floor, ceiling, door } = HOME;
  const top = ceiling + 0.15;
  const left = door.x - door.wide / 2;
  const right = door.x + door.wide / 2;
  const lintel = floor + door.high;
  const front = halfZ - wall / 2;
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid => [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0];
  return [
    box(-halfX, left, -0.4, top, front - wall / 2, halfZ),
    box(right, halfX, -0.4, top, front - wall / 2, halfZ),
    box(left, right, lintel, top, front - wall / 2, halfZ),
    box(-halfX, halfX, -0.4, top, -halfZ, -halfZ + wall),
    box(-halfX, -halfX + wall, -0.4, top, -halfZ, halfZ),
    box(halfX - wall, halfX, -0.4, top, -halfZ, halfZ),
    // Floor and ceiling; the two steps.
    box(-halfX, halfX, -0.4, floor, -halfZ, halfZ),
    box(-halfX, halfX, ceiling, top, -halfZ, halfZ),
    [door.x, 0.05, halfZ + 0.3, 2, 0.4, 0.75],
    [door.x, -0.1, halfZ + 0.62, 2.5, 0.38, 1.1],
    // The chimney outside; the bench and the barrel by the door.
    [halfX + 0.34, 3.4, 0.5, 0.95, 7, 0.95],
    [-2.2, 0.24, halfZ + 0.55, 1.5, 0.5, 0.44],
    [-3.35, 0.45, halfZ + 0.55, 0.7, 0.9, 0.7],
    // Hearth and hood.
    [3.26, floor + 0.65, 0.5, 0.66, 1.3, 1.95],
    [3.32, floor + 2.1, 0.5, 0.5, 1.7, 1.6],
    [3.28, floor + 0.2, 1.75, 0.5, 0.4, 0.5],
    // Bed (and its headboard), stool, couch and its back, plant, table, dresser.
    [-2.32, floor + 0.28, -2.1, 2.4, 0.56, 1.45],
    [-3.46, floor + 0.6, -2.1, 0.14, 1.2, 1.5],
    [-3.22, floor + 0.25, -0.98, 0.42, 0.5, 0.42],
    [1.15, floor + 0.22, -2.36, 2.25, 0.45, 0.8],
    [1.15, floor + 0.5, -2.73, 2.25, 1, 0.14],
    [2.98, floor + 0.4, -2.42, 0.4, 0.8, 0.4],
    [-2.35, floor + 0.39, 1.95, 1.5, 0.78, 0.82],
    [3.32, floor + 1, 2.22, 0.5, 2, 1.1],
  ];
}

const QUADS = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const;

/** All of it as one mesh in the house's own place, the two slopes of the roof with it. */
export function homeMesh(): { v: Float32Array; index: Uint32Array } {
  const v: number[] = [];
  const index: number[] = [];
  const hexa = (corners: ReadonlyArray<readonly [number, number, number]>): void => {
    const n = v.length / 3;
    for (const c of corners) v.push(...c);
    for (const [a, b, c, d] of QUADS) index.push(n + a, n + b, n + c, n + a, n + c, n + d);
  };
  for (const [x, y, z, w, h, d] of homeSolids()) {
    hexa([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [x + ((i & 4 ? 1 : -1) * w) / 2, y + ((i & 2 ? 1 : -1) * h) / 2, z + ((i & 1 ? 1 : -1) * d) / 2] as const));
  }
  const [eave, ridge, reach, half] = [2.95, 6.35, HOME.halfZ + 0.6, HOME.halfX + 0.55];
  for (const s of [-1, 1]) {
    hexa([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 4 ? half : -half, (i & 1 ? eave : ridge) + (i & 2 ? 0.12 : 0), i & 1 ? s * reach : 0] as const));
  }
  return { v: Float32Array.from(v), index: Uint32Array.from(index) };
}

/** What the hand would find from (x, z): the door, or a place to rest. */
export function homeOffer(x: number, z: number): { door: number } | { rest: RestSpot; distance: number } | null {
  const at = worldToHome(x, z, _out);
  const door = Math.hypot(at.x - HOME.door.x, at.z - (HOME.halfZ - HOME.wall / 2));
  if (door < 2.1) return { door };
  if (!insideHome(x, z)) return null;
  let best: RestSpot | null = null;
  let near = Infinity;
  for (const spot of REST_SPOTS) {
    const d = Math.hypot(at.x - spot.x, at.z - spot.z);
    if (d < spot.reach && d < near) [best, near] = [spot, d];
  }
  return best ? { rest: best, distance: near } : null;
}

/** Whether somebody stands where the door would shut on them. */
export function inDoorway(x: number, z: number): boolean {
  const at = worldToHome(x, z, _out);
  return Math.abs(at.x - HOME.door.x) < HOME.door.wide / 2 + 0.3 && Math.abs(at.z - (HOME.halfZ - HOME.wall / 2)) < 0.55;
}
