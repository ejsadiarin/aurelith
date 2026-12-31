/**
 * The pages of the map (#137, #265): which piece of the world each shows, and how finely it is painted. Pure.
 * The Halo Fields and the lands round them are the first page; the kingdom of knights in the west has one of its own.
 */
import { ISLANDS, WORLD_HALF } from '../../world/atlas';
import { KINGDOM, VILLAGES } from '../../world/kingdom/plan';
import { fbm2, noise2, smoothstep } from '../../world/noise';

export type SheetId = 'world' | 'kingdom';

export interface Sheet {
  id: SheetId;
  /** The painted ground, metres. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Pixels a metre of the whole painting. */
  ppm: number;
  /** What the washes past the edge cover (metres), and their picture's size. */
  margin: { x0: number; z0: number; x1: number; z1: number; w: number; h: number };
  /** Fewest trees for which a patch of the whole chart shows one, if not `LEVELS_OF_WOOD`'s: open country keeps its groves. */
  lone?: number;
  /** The islands it shows, if not all: one that its edge would cut through is left to the other page. */
  isles?: typeof ISLANDS;
  /** A second colour of its own over the ground's. */
  wash?: (out: number[], x: number, z: number) => void;
  /** 1 where the ground is a garden: neither contour lines nor bare rock. */
  smooth?: (x: number, z: number) => number;
}

const E = WORLD_HALF;
const WORLD: Sheet = { id: 'world', x0: -E, z0: -E, x1: E, z1: E, ppm: 1536 / (E * 2), margin: { x0: -E * 4, z0: -E * 1.6, x1: E * 4, z1: E * 1.6, w: 640, h: 256 } };

const { capital: CAP } = KINGDOM;
const mix = (out: number[], c: readonly number[], t: number): void => {
  for (let k = 0; k < 3; k++) out[k] += (c[k] - out[k]) * t;
};
const rgb = (n: number): readonly number[] => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const MEADOW = rgb(0xabcd76);
const MEADOW_WARM = rgb(0xd3d583);
const GARDEN = rgb(0xb9d384);
/** What each village lives by colours the land round it. */
const TRADE: Partial<Record<(typeof VILLAGES)[number]['id'], { c: readonly number[]; near: number; far: number; most: number }>> = {
  mill: { c: rgb(0xe6d387), near: 60, far: 175, most: 0.6 },
  horses: { c: rgb(0xc4dc7c), near: 60, far: 170, most: 0.7 },
  vines: { c: rgb(0xc3bf8a), near: 70, far: 190, most: 0.65 },
  smiths: { c: rgb(0xc4b08c), near: 60, far: 135, most: 0.7 },
  quarry: { c: rgb(0xd3c8b4), near: 75, far: 150, most: 0.85 },
  front: { c: rgb(0xcfb988), near: 80, far: 165, most: 0.7 },
};

function kingdomWash(out: number[], x: number, z: number): void {
  const own = smoothstep(-930, -1130, x + (noise2(x * 0.01, z * 0.01) - 0.5) * 120);
  if (own > 0) {
    const warm = smoothstep(0.36, 0.68, fbm2(x * 0.0052 + 2.3, z * 0.0052 - 6.1, 3));
    const c = [0, 1, 2].map((k) => MEADOW[k] + (MEADOW_WARM[k] - MEADOW[k]) * warm);
    mix(out, c, own);
  }
  const wander = (fbm2(x * 0.016 + 9, z * 0.016 - 3, 3) - 0.5) * 90;
  for (const v of VILLAGES) {
    const trade = TRADE[v.id];
    const d = Math.hypot(x - v.x, z - v.z);
    if (trade && d < trade.far + 50) mix(out, trade.c, trade.most * (1 - smoothstep(trade.near, trade.far, d + wander)));
  }
  mix(out, GARDEN, 1 - smoothstep(CAP.r - 4, CAP.r + 10, Math.hypot(x - CAP.x, z - CAP.z)));
}

const inCity = (x: number, z: number): number => 1 - smoothstep(CAP.r, CAP.r + 24, Math.hypot(x - CAP.x, z - CAP.z));

const KINGDOM_SHEET: Sheet = {
  id: 'kingdom',
  x0: -3000,
  z0: -520,
  x1: -600,
  z1: 1230,
  ppm: 0.68,
  lone: 1,
  isles: ISLANDS.filter((i) => i.x + i.r * 1.6 < -600 - 150),
  margin: { x0: -5800, z0: -1510, x1: 2200, z1: 2290, w: 492, h: 234 },
  wash: kingdomWash,
  smooth: inCity,
};

export const SHEETS: Readonly<Record<SheetId, Sheet>> = { world: WORLD, kingdom: KINGDOM_SHEET };

/** The whole painting's size, px. */
export const sizeOf = (s: Sheet): [number, number] => [Math.round((s.x1 - s.x0) * s.ppm), Math.round((s.z1 - s.z0) * s.ppm)];

/** Metres past the painted ground's edge; negative inside. */
export const past = (s: Sheet, x: number, z: number): number => Math.max(s.x0 - x, x - s.x1, s.z0 - z, z - s.z1);

/** On whose page the land is. Between the two lie Highbell's rock, the brook and the mountains behind Whisperwood. */
export function pageAt(x: number, z: number): SheetId {
  if (x < -1290) return 'kingdom';
  return x < KINGDOM.hall.from - 52 && z > 420 + (x - KINGDOM.hall.from + 52) * 0.574 ? 'kingdom' : 'world';
}

/** Near enough to the kingdom that its page will be wanted (on Highbell's bridge). */
export const nearKingdom = (x: number, z: number): boolean => pageAt(x, z) === 'kingdom' || (x < KINGDOM.hall.from + 260 && Math.abs(z - KINGDOM.hall.z) < 260);
