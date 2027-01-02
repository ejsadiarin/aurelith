import { clamp, lerp, mulberry32, noise2, smoothstep } from '../noise';
import { HARBOUR, HARBOUR_LOT, LAID, harbourDeck, harbourGround, harbourPaved, harbourTown } from './harbour';
import { knighted, townsfolk, type Person, type Who } from './people';
import { relieve } from './relief';

/**
 * The kingdom of knights as a walkable plan (#264, #265): Highbell is the gateway, behind it lies a valley with
 * villages, and in its middle the capital, ring on ring round the royal castle. Pure numbers; `KingdomBlocks` stands
 * them up. x east, z south, metres.
 */
export const KINGDOM = {
  /** The hall through the rock, from the gate's back to the terrace: a cutting with a roof. */
  hall: { from: -768, to: -866, z: 560, half: 8, low: 7, high: 17, roof: 35 },
  /** The terrace behind the castle: the first view. */
  view: { x: -880, z: 560, r: 21, level: 17 },
  capital: { x: -1900, z: 470, r: 430, level: 16, inner: 212, innerLevel: 24, hill: 62, hillLevel: 58, moat: { from: 219, to: 238, bed: 18.4, water: 19.4 } },
  /** The kingdom's land. */
  land: { x0: -2820, x1: -860, z0: -300, z1: 1120 },
  roadHalf: 8,
  /** A round place on the King's Road, `at` metres from the castle: from here to the gate the road is level, behind it it falls evenly to the river (#280). */
  lookout: { at: 660, r: 19 },
  /** Between the promenade by the moat and the lower city the ground falls in two green steps, metres from the castle; streets take them on stairs. */
  terrace: { from: 259, rest: [266, 268], to: 275, mid: 20 },
} as const;

export { LAID };

type P2 = readonly [number, number];
const { capital: CAP, view: VIEW } = KINGDOM;
/** The King's Road leaves the terrace and runs straight at the castle. */
const LEN = Math.hypot(VIEW.x - CAP.x, VIEW.z - CAP.z);
export const AXIS = { x: (VIEW.x - CAP.x) / LEN, z: (VIEW.z - CAP.z) / LEN };
/** A point `f` metres from the castle toward the gate, `s` to the side. */
export const onAxis = (f: number, s = 0): [number, number] => [CAP.x + AXIS.x * f - AXIS.z * s, CAP.z + AXIS.z * f + AXIS.x * s];

/**
 * May the kingdom be seen from here? It lies behind its mountains: nobody at the coast sees it, but from high up one looks over
 * them. `reach`: metres from the castle.
 */
export function kingdomSeen(x: number, y: number, z: number, reach = 1250): boolean {
  return Math.hypot(x - CAP.x, z - CAP.z) < (y > 75 ? 3000 : reach);
}

/** Working names of what each lives by; their real names are the owner's. */
export const VILLAGES = [
  { id: 'mill', name: 'Mill village', x: -1190, z: 392, r: 78, level: 11 },
  { id: 'horses', name: 'Horse village', x: -1260, z: 745, r: 74, level: 9 },
  { id: 'harbour', name: 'Harbour town', x: HARBOUR.x, z: HARBOUR.z, r: 92, level: 4 },
  { id: 'smiths', name: "Smiths' village", x: -1560, z: -10, r: 78, level: 20 },
  { id: 'quarry', name: 'Quarry town', x: -2190, z: -120, r: 86, level: 38 },
  { id: 'vines', name: 'Vineyard village', x: -2380, z: 850, r: 76, level: 16 },
  { id: 'front', name: 'The front: camps', x: -2640, z: 380, r: 88, level: 22 },
] as const;

/** Roads between them, drawn on the land. */
export const ROADS_K: P2[][] = [
  [onAxis(LEN - 150), [-1110, 440], [-1190, 392]],
  [onAxis(LEN - 150), [-1160, 660], [-1260, 745]],
  [[-1190, 392], [-1300, 200], [-1440, 70], [-1560, -10]],
  [[-1900, 40], [-1740, 10], [-1560, -10]],
  [[-1900, 40], [-2030, -30], [-2190, -120]],
  [[-1862, 898], [-1790, 930], [-1690, 968]],
  [[-1260, 745], [-1450, 880], [-1690, 968]],
  [[-1862, 898], [-2100, 880], [-2380, 850]],
  [[-2328, 432], [-2480, 410], [-2640, 380]],
];

export function lineDistance(pts: ReadonlyArray<P2>, x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [[ax, az], [bx, bz]] = [pts[i - 1], pts[i]];
    const [dx, dz] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return d;
}

/** Where the castle hill meets the nobles' ring, metres from the castle. */
export const HILL_FOOT = 104;

/** The people's stair beside the great way, foot and top (caldrath_stair.py: its x is minus `s`). */
export const STAIR: readonly P2[] = [onAxis(100, -12), onAxis(96, -14), onAxis(58.5, -26)];

/** The first finished stretch of the King's Way (#265), metres from the castle: between the two outermost ring streets. It has a floor of its own. */
export const FINISHED = { from: 367, to: 421, half: 11.2 } as const;

/**
 * The great stair from the square of the five ranks up to the dragon's landing (#274, `LINE` in caldrath_way.py): metres from
 * the castle and the height there, flights and rests by turns. The land under it is one ramp and stays. `half`: what one walks on, `side`: its gardens' edge.
 */
export const ASCENT = {
  line: [[154, 24.12], [140.1, 31.35], [135.1, 31.35], [121.2, 38.35], [116.2, 38.35], [102.3, 45.35], [97.3, 45.35], [84.7, 51.9], [79.7, 51.9], [67.1, 58.17], [62, 58.17]],
  half: 6.3,
  side: 16.4,
  /** Its gardens: side, from, to, height; two trees each, in the short ones by the street and the top one. */
  gardens: [[1, 149.4, 140.1, 27.6], [-1, 149.4, 140.1, 27.6], [1, 140.1, 121.2, 31.35], [-1, 140.1, 121.2, 31.35], [1, 121.2, 102.3, 38.35], [-1, 121.2, 102.35, 38.35], [1, 102.3, 84.7, 45.35], [1, 84.7, 72, 51.9]],
} as const;

/** Where people stand: on the great stair its own height, on the harbour's quay and piers theirs, on the city's stairs half a step over the land, else the land's. */
export function kingdomFloor(x: number, z: number, h: number): number {
  const deck = harbourDeck(x, z);
  if (deck !== null) return deck;
  const [f, s] = [(x - CAP.x) * AXIS.x + (z - CAP.z) * AXIS.z, -(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x];
  const { line, half } = ASCENT;
  if (Math.abs(s) > half || f > line[0][0] || f < 62) return onSteps(x, z) ? h + RISER / 2 : h;
  let i = 1;
  while (i < line.length - 1 && f < line[i][0]) i++;
  const [[fa, ya], [fb, yb]] = [line[i - 1], line[i]];
  return lerp(ya, yb, clamp((fa - f) / (fa - fb), 0, 1));
}

/** On the ground the great stair and its gardens cover, `spare` metres round them. */
export function onAscent(x: number, z: number, spare = 0): boolean {
  const [f, s] = [(x - CAP.x) * AXIS.x + (z - CAP.z) * AXIS.z, -(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x];
  return f > 60 - spare && f < 156 + spare && Math.abs(s) < ASCENT.side + spare;
}

/** The Knights' Court beside the stair's foot (#274): the middle of its house, metres from the castle and to the side; it looks to the gate. */
export const COURT = { f: 150, s: 33, deck: 1.52 } as const;

/** The hill's slopes, its carriage road and its long ramp left out: grass grows there though the capital is paved. */
export function hillGreen(x: number, z: number): boolean {
  const r = Math.hypot(x - CAP.x, z - CAP.z);
  if (r < CAP.hill + 1.5 || r > HILL_FOOT + 3) return false;
  const [along, beside, front] = crossAt(x, z);
  return !(front && along > 0 && beside < KINGDOM.roadHalf + 1) && lineDistance(CARRIAGE.map((c) => c.at), x, z) > 5.2 && lineDistance(STAIR, x, z) > 4;
}

/** Level of the capital `r` metres from its castle. */
function ringLevel(r: number): number {
  const { hill, hillLevel, inner, innerLevel, level } = CAP;
  // The castle hill falls evenly, so that it can wear grass: about 40 degrees.
  const down = clamp((r - hill) / (HILL_FOOT - hill), 0, 1);
  if (r < inner) return lerp(hillLevel, innerLevel, down * 0.6 + smoothstep(0, 1, down) * 0.4);
  // The moat, a promenade at the bridges' height beyond it, then the lower city.
  const { from, to, bed } = CAP.moat;
  if (r < (from + to) / 2) return lerp(innerLevel, bed, smoothstep(from, from + 1.5, r));
  const { from: top, rest, to: foot, mid } = KINGDOM.terrace;
  if (r < top) return lerp(bed, innerLevel, smoothstep(to - 1.5, to, r));
  return r < rest[0] ? lerp(innerLevel, mid, (r - top) / (rest[0] - top)) : lerp(mid, level, clamp((r - rest[1]) / (foot - rest[1]), 0, 1));
}

/** The four gates' streets lie on two lines through the castle: how far along one, how far beside it. */
function crossAt(x: number, z: number): [number, number, boolean] {
  const [dx, dz] = [x - CAP.x, z - CAP.z];
  const f = dx * AXIS.x + dz * AXIS.z;
  const s = -dx * AXIS.z + dz * AXIS.x;
  return Math.abs(f) > Math.abs(s) ? [Math.abs(f), Math.abs(s), f > 0] : [Math.abs(s), Math.abs(f), false];
}

/** The carriage road: from behind the castle hill once round its side and up to the front, about 1 in 7. */
export const CARRIAGE = Array.from({ length: 33 }, (_, i): { at: [number, number]; y: number } => {
  const t = i / 32;
  const a = lerp(Math.PI * 0.97, 0.42, t);
  const r = lerp(98, 67, t);
  return { at: onAxis(Math.cos(a) * r, Math.sin(a) * r), y: lerp(CAP.innerLevel, CAP.hillLevel, t) };
});
function onCarriage(x: number, z: number, g: number): number {
  let best = Infinity;
  let y = g;
  for (let i = 1; i < CARRIAGE.length; i++) {
    const [a, b] = [CARRIAGE[i - 1], CARRIAGE[i]];
    const [dx, dz] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
    const t = clamp(((x - a.at[0]) * dx + (z - a.at[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(x - a.at[0] - dx * t, z - a.at[1] - dz * t);
    if (d < best) [best, y] = [d, lerp(a.y, b.y, t)];
  }
  return lerp(y, g, smoothstep(4.2, 7.5, best));
}

/** The King's Road, metres from the castle: level with the city from the gate to the round place, then one even fall to the river. */
function roadLevel(f: number): number {
  const { at, r } = KINGDOM.lookout;
  const t = clamp((f - at - r) / (LEN - 92 - at - r), 0, 1);
  // Only its two ends are eased.
  return lerp(CAP.level, 6, t + (smoothstep(0, 1, t) - t) * 0.25);
}

/** The land as the kingdom wants it. `brook`: metres from the brook, which stays as the first bridge's river. */
export function kingdomGround(x: number, z: number, h: number, brook: number): number {
  const { hall, view, land, roadHalf } = KINGDOM;
  // The harbour's basin reaches out past the kingdom's land.
  if (z > land.z1) return harbourGround(x, z, h);
  if (x > -760 || x < land.x0 || z < land.z0) return h;
  const wild = h;
  if (x < -858) {
    const r = Math.hypot(x - CAP.x, z - CAP.z);
    const f = (x - CAP.x) * AXIS.x + (z - CAP.z) * AXIS.z;
    const s = Math.abs(-(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x);
    for (const v of VILLAGES) {
      const d = Math.hypot(x - v.x, z - v.z);
      if (d < v.r + 70) h = lerp(v.level, h, smoothstep(v.r, v.r + 70, d));
    }
    // The King's Road, level across, from the river's plain up to the gate; the valley opens on both sides of it.
    if (f > CAP.r - 20 && f < LEN + 30 && s < 150) {
      const level = roadLevel(f);
      // Level to both sides as far as its statues stand, wider round the round place.
      const wide = Math.max(18, Math.sqrt(Math.max(0, 27 ** 2 - (f - KINGDOM.lookout.at) ** 2)));
      h = lerp(lerp(level, Math.min(h, level + 3), smoothstep(wide, wide + 30, s)), h, smoothstep(wide + 24, 150, s));
    }
    h = harbourGround(x, z, h);
    if (r < CAP.r + 130) {
      let g = ringLevel(r);
      if (r > CAP.hill && r < 112) g = onCarriage(x, z, g);
      const [along, beside, front] = crossAt(x, z);
      const edge = smoothstep(roadHalf, roadHalf + 2.5, beside);
      // One long ramp up to the castle.
      if (front && along > CAP.hill - 2 && along < 158) g = lerp(lerp(CAP.hillLevel, CAP.innerLevel, clamp((along - CAP.hill) / 92, 0, 1)), g, edge);
      h = lerp(g, h, smoothstep(CAP.r + 14, CAP.r + 130, r));
    }
    const v = Math.hypot(x - view.x, z - view.z);
    if (v < view.r + 60) h = lerp(lerp(view.level, 6, smoothstep(view.r, view.r + 7, v)), h, smoothstep(view.r + 20, view.r + 60, v));
    if (f < LEN - 14 && f > LEN - 54 && s < roadHalf + 4) h = lerp(lerp(view.level, 6, clamp((LEN - 18 - f) / 30, 0, 1)), h, smoothstep(roadHalf, roadHalf + 4, s));
    // The river keeps the bed and shore it came with, and the land climbs gently from them.
    // Not so the castle's hill: held down by this it once ended 4 m under its castle.
    // The King's Road keeps its level where the river only runs beside it.
    const kept = f > CAP.r - 20 && f < LEN - 100 ? 40 * (1 - smoothstep(20, 44, s)) : 0;
    if (r > 130) h = lerp(wild, Math.min(h, 1.3 + kept + Math.max(0, brook - 3.6) * 0.55), smoothstep(3.6, 6, brook));
  }
  const side = Math.abs(z - hall.z);
  if (x > hall.to - 6 && x < hall.from && side < hall.half + 3) {
    const floor = lerp(hall.low, hall.high, smoothstep(hall.from - 14, hall.to + 6, x)) - 0.12;
    h = lerp(floor, h, smoothstep(hall.half, hall.half + 3, side));
  }
  return h;
}

/** Built over: no plant, no grass. */
export function kingdomPaved(x: number, z: number, spare = 0): boolean {
  const { hall, land, roadHalf } = KINGDOM;
  if (harbourPaved(x, z, spare)) return true;
  if (x > -760 || x < land.x0 || z < land.z0 || z > land.z1) return false;
  if (x > hall.to - 6 && Math.abs(z - hall.z) < hall.half + 4 + spare) return true;
  if (x > -858) return false;
  if (Math.hypot(x - CAP.x, z - CAP.z) < CAP.r + 6 + spare) return true;
  if (Math.hypot(x - VIEW.x, z - VIEW.z) < VIEW.r + spare) return true;
  const [lx, lz] = onAxis(KINGDOM.lookout.at);
  if (Math.hypot(x - lx, z - lz) < KINGDOM.lookout.r + spare) return true;
  const s = Math.abs(-(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x);
  return (s < roadHalf + 1 + spare && x > CAP.x) || ROADS_K.some((r) => lineDistance(r, x, z) < 3.5 + spare);
}

/** How far the kingdom's valley pushes the west mountains back (0 none, 1 all). */
export function valleyAt(x: number, z: number): number {
  return smoothstep(-1290, -1420, x) * smoothstep(-2900, -2720, x) * smoothstep(-420, -200, z);
}

/** 1 in the kingdom's own air: clear to the castle, and no sea of clouds over a capital that climbs to 58 m. */
export function kingdomAir(x: number, z: number): number {
  return smoothstep(-780, -860, x) * smoothstep(-430, -300, z);
}

/** The first view stays open: no tall tree between the terrace and the capital, wider the further one looks. */
export function kingdomView(x: number, z: number): boolean {
  if (x > -858 || x < CAP.x) return false;
  const f = (x - CAP.x) * AXIS.x + (z - CAP.z) * AXIS.z;
  const s = Math.abs(-(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x);
  return f > CAP.r - 10 && s < 34 + Math.max(0, LEN - f) * 0.55;
}

/* What stands ------------------------------------------------------------- */

export type Shape = 'box' | 'roof' | 'round' | 'cone';
/** What a face is made of (the vertex alpha of `masonry`). */
export const FACE = { stone: 1, slabs: 0.75, tiles: 0.25, plain: 0 } as const;
/** A block stands on (x, y, z); w across, d deep, h tall. */
export interface Block {
  shape: Shape;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  tone: number;
}
/** A street or square of slabs laid on the land. */
export type Paving = { pts: P2[]; half: number; /** People walk up and down here, one or two for so many metres. */ stroll?: number } | { x: number; z: number; r: number; /** Left open in its middle. */ hole?: number };
/** Still water: a disc, or a ring from `inner` to r. */
export interface Pool {
  x: number;
  y: number;
  z: number;
  r: number;
  inner: number;
}

export const TONE = { stone: 0xcfcabd, stone2: 0xc2b9a6, stone3: 0xb4b5b8, roof: 0x5f6f8c, roof2: 0x77584c, wall: 0xbdb8ab, royal: 0xe9e2d2, royalRoof: 0xc9a14a, noble: 0xd6d8dc, nobleRoof: 0x3f5596, knightsRoof: 0x8e4238, dark: 0x343843, cloth: 0xd98b35, folk: 0xf6efe0, leaf: 0x6fa04a, leaf2: 0x4f8a4a, field: 0xd9bf5c, trunk: 0x6b4d38, pupil: 0x2f5a43, blossom: 0xf0b7c6 };
const ROOFS = new Set<number>([TONE.roof, TONE.roof2, TONE.royalRoof, TONE.nobleRoof, TONE.knightsRoof]);
const PLAIN = new Set<number>([TONE.dark, TONE.cloth, TONE.folk, TONE.leaf, TONE.leaf2, TONE.field, TONE.trunk, TONE.pupil, TONE.blossom]);
export const RANKS = [0xb8b8b8, 0x3d62b8, 0x76489c, 0xa93434, 0x24242a];
export const faceOf = (tone: number): number => (PLAIN.has(tone) || RANKS.includes(tone) ? FACE.plain : ROOFS.has(tone) ? FACE.tiles : FACE.stone);
/** `built`: the real castle stands (CapitalScene); the others are the block sketches it was chosen from. */
export type Royal = 'built' | 'ribs' | 'crown' | 'perch';

type Add = (shape: Shape, x: number, y: number, z: number, w: number, h: number, d: number, yaw?: number, tone?: number) => void;
type Tower = (x: number, y: number, z: number, r: number, h: number, tone?: number, cap?: number) => void;
type Ground = (x: number, z: number) => number;

/** Squares of the capital, by (toward the gate, to the side). */
export const SQUARES = [
  { id: 'market', name: 'Great market', at: onAxis(330), r: 44 },
  { id: 'ranks', name: 'Five ranks', at: onAxis(172), r: 26 },
  { id: 'lists', name: 'Stadium', at: onAxis(228, -270), r: 62 },
  { id: 'school', name: "Knights' academy", at: onAxis(-172, -286), r: 60 },
  { id: 'nobles', name: 'Noble houses', at: onAxis(-60, 150), r: 26 },
  { id: 'crafts', name: "Guilds' square", at: onAxis(40, 325), r: 30 },
  { id: 'fair', name: 'Festival square', at: onAxis(-310, 60), r: 40 },
] as const;

/** The academy's walks, metres toward the castle (f) and beside that line (q); what lies between them is lawn. */
const SCHOOL_PATHS: ReadonlyArray<{ f: P2; q: P2; half: number }> = [
  { f: [62, 15], q: [0, 0], half: 5 },
  { f: [-18, -44], q: [0, 0], half: 5 },
  { f: [32.5, 32.5], q: [46, -46], half: 2.8 },
  { f: [-39.3, -39.3], q: [46, -46], half: 4.2 },
  { f: [33, -42], q: [45.5, 45.5], half: 2.9 },
  { f: [33, -42], q: [-45.5, -45.5], half: 2.9 },
  { f: [-3.5, -3.5], q: [74, 16], half: 2.8 },
  { f: [-3.5, -3.5], q: [-16, -74], half: 2.8 },
  { f: [-9, -14], q: [-12, -19], half: 3 },
  { f: [-22, -21], q: [-4, -16], half: 2.4 },
  { f: [-22, -18], q: [4, 20], half: 2 },
  { f: [43, -79], q: [70, 70], half: 3 },
  { f: [43, -79], q: [-70, -70], half: 3 },
  { f: [-6, -6], q: [113, 70], half: 3.6 },
  { f: [7, 7], q: [-70, -113], half: 2.6 },
  { f: [43, 7], q: [-97, -97], half: 3 },
  { f: [-38.5, -38.5], q: [-70, -113], half: 2.4 },
  { f: [-38.5, -73], q: [-103.8, -103.8], half: 2.1 },
];
/** Round places in its grounds: the walk round the pond, the library's, the terrace of the Oath Wall. */
const SCHOOL_ROUNDS: ReadonlyArray<{ f: number; q: number; r: number; hole?: number }> = [{ f: -1.5, q: 0, r: 17.6, hole: 12.3 }, { f: -17, q: -95, r: 20 }, { f: -20.5, q: -29, r: 14.2 }];

/** Its trees and where people stand (f, q), as the model leaves room for them (caldrath_campus.py). */
const SCHOOL_TREES: ReadonlyArray<readonly [number, number, 'a' | 'b' | 'c']> = [
  [24, 13, 'a'], [25, 27, 'b'], [20, 38, 'a'], [11, 25, 'a'], [5, 37, 'b'], [-48.5, 14, 'c'], [-47.5, 24, 'c'], [-47.5, 37, 'c'], [20, 75, 'a'], [-24, 74, 'a'], [-62, 73.8, 'b'], [24, -13, 'a'], [25, -27, 'b'], [20, -38, 'a'], [11, -25, 'a'], [5, -37, 'b'], [-48.5, -14, 'c'], [-47.5, -24, 'c'], [-47.5, -37, 'c'], [20, -75, 'a'], [-32, -74, 'a'], [-62, -73.8, 'b'], [-31, 11, 'b'], [-9.5, 41, 'b'], [-32, 41, 'a'], [-32, -10, 'b'], [-3.2, 6.2, 'c'],
];
const SCHOOL_FOLK: readonly P2[] = [[20, -1.5], [24, 3], [-16.2, 28.2], [-25, 32], [-26, 28], [-24, 25], [-16, -25], [-18, -21], [-40, -6], [-39, 9], [9, -45], [-14, 46], [3, -95], [22, -97]];

/**
 * Where its lamps and fires light the ground by night (caldrath_lodge.py): f, q, height over the floor, reach, power. Small and
 * low indoors: a wide one fills a room with mist.
 */
const SCHOOL_LAMPS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  // The riding hall's door, its ring under the two wheels of candles.
  [-42.6, -85.4, 1.6, 6.2, 1.8], [-42.6, -92.6, 1.6, 6.2, 1.8], [-52.5, -89, 0.2, 9, 1.9], [-63.5, -89, 0.2, 9, 1.9],
  // Along the stables.
  [-48, -107.6, 0.2, 5, 1.5], [-55, -107.6, 0.2, 5, 1.5], [-62, -107.6, 0.2, 5, 1.5],
  // The dormitory's arcade; its common room: the wheel of candles, the hearth.
  [14, -103, 0.7, 5, 1.7], [22, -103, 0.7, 5, 1.7], [30, -103, 0.7, 5, 1.7], [38, -103, 0.7, 5, 1.7], [27, -108.6, 0.4, 7, 1.7], [24.5, -111.4, 0.5, 4.6, 2.6],
];

/** Metres from the middle of the academy's park: toward the castle, and to the side. */
function atSchool(x: number, z: number): [number, number] {
  const [cx, cz] = SQUARES[3].at;
  const long = Math.hypot(CAP.x - cx, CAP.z - cz);
  const [c, s] = [(CAP.x - cx) / long, (CAP.z - cz) / long];
  return [(x - cx) * c + (z - cz) * s, -(x - cx) * s + (z - cz) * c];
}

/** Within the academy's wall (m to spare)? */
export function inSchool(x: number, z: number, spare = 0): boolean {
  const [f, q] = atSchool(x, z);
  // Behind it the city's wall runs in a curve.
  return Math.abs(q) < 118 + spare && f < 50 + spare && f > 333 - Math.sqrt(421 ** 2 - Math.min(400, Math.abs(q)) ** 2) - spare;
}

/** On the lawns of the academy's park. */
export function schoolGreen(x: number, z: number): boolean {
  const [f, q] = atSchool(x, z);
  if (f > 29 || f < -35 || Math.abs(q) > 42) return false;
  if (SCHOOL_ROUNDS.some((c) => Math.hypot(f - c.f, q - c.q) < c.r + 0.5)) return false;
  return SCHOOL_PATHS.every((p) => lineDistance([[p.f[0], p.q[0]], [p.f[1], p.q[1]]], f, q) > p.half + 0.5);
}

/** Half the stadium's length and depth, metres, its outer wall (caldrath_stadium.py): its long side looks to the castle. */
const STADIUM = { long: 82, deep: 62 } as const;
/** How far out from the stadium's middle: 1 on the line `spare` metres outside its wall. */
export function stadiumAt(x: number, z: number, spare = 0): number {
  const [cx, cz] = SQUARES[2].at;
  const far = Math.hypot(CAP.x - cx, CAP.z - cz);
  const [c, s] = [(CAP.x - cx) / far, (CAP.z - cz) / far];
  return Math.hypot(((x - cx) * c + (z - cz) * s) / (STADIUM.deep + spare), (-(x - cx) * s + (z - cz) * c) / (STADIUM.long + spare));
}

/** A street in pieces, without what would cross the academy's grounds or the stadium. */
function aroundPlaces(pts: readonly P2[]): P2[][] {
  const out: P2[][] = [[]];
  for (let k = 1; k < pts.length; k++) {
    const [[ax, az], [bx, bz]] = [pts[k - 1], pts[k]];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
    for (let i = k === 1 ? 0 : 1; i <= n; i++) {
      const [x, z] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
      if (inSchool(x, z, 3) || stadiumAt(x, z, 4) < 1 || onAscent(x, z, 0.4)) {
        if (out[out.length - 1].length) out.push([]);
      } else out[out.length - 1].push([x, z]);
    }
  }
  return out.filter((run) => run.length > 1);
}

/** Lanes and great streets, all round the castle; every sixth is a great street. */
const LANES = 24;
const TERRACE = KINGDOM.terrace;
/** Height of a step on the city's stairs, metres. */
const RISER = 1 / 6;
/** Half as wide as one walks: on a great street's stair (beside it runs a ramp for hooves and wheels), on a lane's. */
const STAIR_HALF = { great: 5.2, lane: 2.6 } as const;

/** One flight of steps between two heights. (x, z): the middle of its upper edge; it falls along `yaw` (0 = +z). */
export interface Flight {
  x: number;
  z: number;
  y: number;
  yaw: number;
  half: number;
  long: number;
  steps: number;
}

/** On one of the stairs between the promenade and the lower city, `spare` metres round it. */
export function onSteps(x: number, z: number, spare = 0): boolean {
  const [dx, dz] = [x - CAP.x, z - CAP.z];
  const r = Math.hypot(dx, dz);
  if (r < TERRACE.from - spare || r > TERRACE.to + spare) return false;
  const lane = ((Math.atan2(dz, dx) - Math.atan2(AXIS.z, AXIS.x)) / (Math.PI * 2)) * LANES;
  const i = Math.round(lane);
  return Math.abs(lane - i) * ((Math.PI * 2) / LANES) * r < (i % 6 === 0 ? KINGDOM.roadHalf : STAIR_HALF.lane) + spare;
}

/** The stairs between the promenade by the moat and the lower city: two flights and a rest in every lane and great street. */
function cityStairs(): Flight[] {
  const out: Flight[] = [];
  for (let i = 0; i < LANES; i++) {
    const a = Math.atan2(AXIS.z, AXIS.x) + (i / LANES) * Math.PI * 2;
    const at = (r: number): P2 => [CAP.x + Math.cos(a) * r, CAP.z + Math.sin(a) * r];
    const [ex, ez] = at(TERRACE.to + 6);
    if (inSchool(ex, ez, 3) || stadiumAt(ex, ez, 4) < 1) continue;
    for (const [from, to, y, low] of [[TERRACE.from, TERRACE.rest[0], CAP.innerLevel, TERRACE.mid], [TERRACE.rest[1], TERRACE.to, TERRACE.mid, CAP.level]] as const) {
      const [x, z] = at(from);
      out.push({ x, z, y, yaw: Math.atan2(Math.cos(a), Math.sin(a)), half: i % 6 ? STAIR_HALF.lane : STAIR_HALF.great, long: to - from, steps: Math.round((y - low) / RISER) });
    }
  }
  return out;
}

const RINGS = [128, 168, 246, 285, 325, 365, 403];

/** A real thing on its place (`CityField`): a piece of caldrath.glb, turned so that its front looks along `yaw`. */
export interface Stand {
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  /** Of a `cd-light` only: no model, just light on the ground by night, `size` its reach. */
  power?: number;
}

export interface KingdomPlan {
  /** The capital's houses, trees, stalls and lamps. */
  city: Stand[];
  blocks: Block[];
  paving: Paving[];
  /** Steps between the city's terraces. */
  stairs: Flight[];
  pools: Pool[];
  /** Everybody who lives and serves there (#266). */
  people: Person[];
  /** Houses in the capital and in the villages. */
  houses: [number, number];
}

/** Everything that stands, on the ground `g`. */
export function kingdomPlan(g: Ground, royal: Royal): KingdomPlan {
  const blocks: Block[] = [];
  const paving: Paving[] = [];
  const pools: Pool[] = [];
  const city: Stand[] = [];
  const add: Add = (shape, x, y, z, w, h, d, yaw = 0, tone = TONE.stone) => void blocks.push({ shape, x, y, z, w, h, d, yaw, tone });
  const tower: Tower = (x, y, z, r, h, tone = TONE.wall, cap = TONE.roof) => {
    add('round', x, y - 6, z, r * 2, h + 6, r * 2, 0, tone);
    add('round', x, y + h - 1.6, z, r * 2.35, 1.6, r * 2.35, 0, tone);
    add('cone', x, y + h, z, r * 2.5, r * 2.6, r * 2.5, 0, cap);
  };
  const rnd = mulberry32(264);
  const people: Person[] = [];
  const figure: Figure = (x, z, who = (['man', 'woman', 'man2', 'woman2'] as const)[people.length % 4], y, yaw = people.length * 2.4, drills) => {
    const guard = who === 'guard' || who === 'knight';
    people.push({ who, x, z, y, yaw, hours: drills ? [7, 18.5] : guard ? undefined : [6.5, 21], drills, seed: 900 + people.length });
  };
  // Stone knights look along `yaw`; ten units tall in the model.
  const statue = (x: number, z: number, tall: number, yaw: number, name = 'cd-knight-3'): void => void city.push({ name, x, y: g(x, z), z, yaw, size: tall / 10 });
  const house = (x: number, z: number, w: number, d: number, h: number, yaw: number, wall: number, cap: number): void => {
    const y = g(x, z);
    add('box', x, y - 4, z, w, h + 4, d, yaw, wall);
    add('roof', x, y + h, z, w + 1, d * (0.45 + rnd() * 0.2), d + 1, yaw, cap);
    if (rnd() > 0.55) add('box', x + Math.cos(yaw) * w * 0.3, y + h, z - Math.sin(yaw) * w * 0.3, 1, d * 0.6, 1, yaw, TONE.stone3);
  };

  gateway(city, figure, paving);

  // The King's Road: statues in pairs, the first the least rank, the last the highest.
  const road: P2[] = [onAxis(LEN - 18), onAxis(LEN - 50), onAxis(CAP.r + 60), onAxis(CAP.r - 4)];
  paving.push({ pts: road, half: KINGDOM.roadHalf });
  // The lookout's terrace, a low wall round it, open where the road comes and goes.
  const { at: la, r: lr } = KINGDOM.lookout;
  const [ox, oz] = onAxis(la);
  paving.push({ x: ox, z: oz, r: lr - 0.4 });
  for (let i = 0; i < 36; i++) {
    const a = ((i + 0.5) / 36) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) * lr < KINGDOM.roadHalf + 1.5) continue;
    const [x, z] = onAxis(la + Math.cos(a) * (lr - 0.6), Math.sin(a) * (lr - 0.6));
    const [dx, dz] = [x - ox, z - oz];
    city.push({ name: 'cd-parapet', x, y: g(x, z), z, yaw: Math.atan2(dx, dz), size: 1.04 });
  }
  const [bx, bz] = onAxis(LEN - 70);
  // The river's bridge is the moat's, a quarter larger.
  city.push({ name: 'cd-bridge', x: bx, y: 5.86, z: bz, yaw: Math.atan2(AXIS.x, AXIS.z), size: 1.25 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      // Two pairs for each rank, close together; a long break where the villages' road crosses.
      const f = [915, 894, 852, 831, 790, 769, 728, 707, 548, 527][i];
      const [sx, sz] = onAxis(f, s * 15);
      const [tx, tz] = [AXIS.z * s, -AXIS.x * s];
      const rank = Math.floor(i / 2) + 1;
      statue(sx, sz, 11, Math.atan2(tx, tz), `cd-knight-${rank}`);
      const [cx, cz] = onAxis(f - 3.6, s * 15);
      // Its colours look at whoever comes up the road.
      city.push({ name: `cd-standard-${rank}`, x: cx, y: g(cx, cz), z: cz, yaw: Math.atan2(AXIS.x, AXIS.z), size: 1 });
    }
    // Two stone knights as tall as towers keep the capital's gate.
    const [kx, kz] = onAxis(CAP.r + 26, s * 42);
    // Turned a little to whoever comes up the road.
    statue(kx, kz, 46, Math.atan2(AXIS.x, AXIS.z) + s * 0.32, s < 0 ? 'cd-giant-l' : 'cd-giant-r');
  }

  // The first view is framed like a picture: blossom to both sides, the crown's colours, and people who have stopped to look.
  const toCity = Math.atan2(-AXIS.x, -AXIS.z);
  const rim = (name: string, f: number, q: number, size: number, turn = 0, sink = 0): void => {
    const [x, z] = onAxis(la + f, q);
    city.push({ name, x, y: g(x, z) + LAID - sink, z, yaw: toCity + turn, size });
  };
  for (const q of [-1, 1]) {
    rim('cd-tree-c', -7.5, q * 14.2, q < 0 ? 1.15 : 1, q, 0.1);
    rim('cd-tree-c', 6, q * 16.2, 0.85, q * 2, 0.1);
    rim('cd-standard-4', -11.5, q * 10.6, 0.85, Math.PI);
    rim('cd-lamp', 1.5, q * 14.6, 1);
    rim('cd-bush-a', -9.4, q * 13, 0.8, q);
    rim('cd-bush-b', -5.4, q * 16.2, 0.9, q);
    rim('cd-bush-b', 8, q * 14.6, 0.75, q * 3);
  }
  const gazers = [[-13, -7.4, 'woman', 0.1], [-13.1, -6.3, 'man', -0.15], [-10.5, 8.2, 'noblef', 0], [-10.2, 9.2, 'noble', 0.3], [-4, 11.4, 'pupil', 1.9], [-4.4, 12.6, 'pupilf', -1.3], [12, -10.6, 'guard', Math.PI], [12, 10.6, 'guard', Math.PI]] as const;
  for (const [f, q, who, turn] of gazers) figure(...onAxis(la + f, q), who, undefined, toCity + turn);

  capital(g, add, tower, figure, statue, city, paving, pools, rnd, royal);
  const inCity = city.filter((s) => s.name in LOT).length;
  for (const v of VILLAGES) {
    if (v.id === 'harbour') {
      harbourTown(g, (name) => LOT[name], city, paving, people);
      // It has numbers of its own now; as many as its sketch drew are passed over, so that every place after it stays where it was.
      for (let i = 0; i < 486; i++) rnd();
    } else village(v, g, add, tower, figure, house, paving, rnd);
  }
  const houses = inCity + blocks.filter((b) => b.shape === 'roof' && b.w > 6).length;
  for (const pts of ROADS_K) paving.push({ pts, half: 2.8 });
  countryside(g, add, city, rnd);
  const GROUPS: Partial<Record<(typeof SQUARES)[number]['id'], number>> = { market: 30, ranks: 5, nobles: 7, crafts: 9, fair: 9 };
  const squares = SQUARES.map(({ id, at, r }) => ({ x: at[0], z: at[1], r, groups: GROUPS[id] ?? 0 }));
  // The four great streets are paved in one piece; people keep to both sides of their middle.
  const great = [0, 1, 2, 3].flatMap((k) => {
    const on = (r: number): P2 => (k === 0 ? onAxis(r) : k === 1 ? onAxis(0, r) : k === 2 ? onAxis(-r) : onAxis(0, -r));
    return ([[k ? 106 : 63, k ? 204 : 140], [246, k ? 402 : 284], [378, 412]] as const).filter(([from]) => k === 0 || from !== 378).map(([from, to]): Paving => ({ pts: [on(from), on(to)], half: 9, stroll: 9 }));
  });
  people.push(...townsfolk(city, [...paving, ...great], squares, { x: CAP.x, z: CAP.z, inner: CAP.inner, moat: CAP.moat }));
  return { blocks, city, paving, stairs: cityStairs(), pools, people: relieve(knighted(people), onAxis, CAP.innerLevel + LAID), houses: [inCity, houses - inCity] };
}

/** Who keeps the gateway, and the first view's paving, knights in the hall's niches. The bridge, the hall and their walls stand in `HighbellScene`. */
function gateway(city: Stand[], figure: Figure, paving: Paving[]): void {
  const [z, y] = [560, 7];
  const { hall, view } = KINGDOM;
  paving.push({ x: view.x, z: view.z, r: view.r - 0.4 });
  for (const s of [-1, 1]) {
    for (const x of [-508, -580]) figure(x + 6, z + s * 8, 'guard', y, Math.PI / 2);
    for (const dx of [-2, 4]) figure(hall.to + dx, hall.z + s * 5.4, 'guard', hall.high + 0.07, Math.PI / 2);
    figure(hall.from + 10, hall.z + s * 6, 'guard', hall.low, Math.PI / 2);
    // One knight of each rank on the way in, the highest under the open sky (niches: highbell_gateway.py).
    for (let i = 0; i < 4; i++) {
      const x = hall.from + 1 - (i * 2 + 1.5) * 9.9;
      const t = clamp((hall.from - 14 - x) / 78, 0, 1);
      city.push({ name: `cd-knight-${i + 1}`, x, y: lerp(hall.low, hall.high, t * t * (3 - 2 * t)) + 0.95, z: hall.z + s * 7.35, yaw: s > 0 ? Math.PI : 0, size: 0.44 });
    }
    city.push({ name: 'cd-knight-5', x: view.x + 4.6, y: view.level, z: view.z + s * 13.4, yaw: -Math.PI / 2, size: 0.62 });
  }
}

/** Each house's lot: how wide, and how far its front and its back lie from its middle. */
export const LOT: Readonly<Record<string, { w: number; front: number; back: number }>> = {
  'cd-common-a': { w: 7.9, front: 3.9, back: 3.9 },
  'cd-common-b': { w: 9.9, front: 4.1, back: 4.1 },
  'cd-common-c': { w: 8.9, front: 4.3, back: 4.3 },
  'cd-common-d': { w: 11.3, front: 4.2, back: 4.2 },
  'cd-common-e': { w: 7.9, front: 3.9, back: 3.9 },
  'cd-common-f': { w: 8.9, front: 4.3, back: 4.3 },
  'cd-common-g': { w: 11.3, front: 4.2, back: 4.2 },
  'cd-common-h': { w: 9.9, front: 4.1, back: 4.1 },
  'cd-craft': { w: 10.2, front: 4.4, back: 4.4 },
  'cd-tavern': { w: 16.6, front: 4.6, back: 4.6 },
  'cd-court': { w: 23, front: 9.3, back: 7 },
  'cd-noble': { w: 17, front: 10.7, back: 5.1 },
  'cd-shop-smith': { w: 15, front: 2.3, back: 8.2 },
  'cd-shop-cafe': { w: 15, front: 2.3, back: 8.2 },
  'cd-shop-baker': { w: 11.6, front: 2.3, back: 8.2 },
  'cd-shop-tailor': { w: 11.6, front: 2.3, back: 8.2 },
  'cd-shop-flowers': { w: 11.6, front: 2.3, back: 8.2 },
  'cd-shop-jeweller': { w: 11.6, front: 2.3, back: 8.2 },
  ...HARBOUR_LOT,
};
/** The shops round the great market (#274, caldrath_shops.py): to which side, and how many degrees toward the gate from there. Between them the ring streets run in. */
export const SHOPS = [
  { trade: 'smith', side: -1, turn: -37 },
  { trade: 'cafe', side: 1, turn: -37 },
  { trade: 'baker', side: 1, turn: 2.5 },
  { trade: 'flowers', side: 1, turn: 18.5 },
  { trade: 'tailor', side: -1, turn: 2.5 },
  { trade: 'jeweller', side: -1, turn: 18.5 },
] as const;
/** Their fronts, metres from the market's middle; kerb and wares reach 2.3 m farther in. */
const SHOP_LINE = 47;

const COMMON = ['cd-common-a', 'cd-common-b', 'cd-common-c', 'cd-common-d'] as const;

type House = (x: number, z: number, w: number, d: number, h: number, yaw: number, wall: number, cap: number) => void;
/** Somebody who stands: who, how high (without: on the ground), where they look (0 = +z). */
type Figure = (x: number, z: number, who?: Who, y?: number, yaw?: number, drills?: true) => void;
type Statue = (x: number, z: number, tall: number, yaw: number, name?: string) => void;

function capital(g: Ground, add: Add, tower: Tower, figure: Figure, statue: Statue, city: Stand[], paving: Paving[], pools: Pool[], rnd: () => number, royal: Royal): void {
  const base = Math.atan2(AXIS.z, AXIS.x);
  const polar = (r: number, a: number): [number, number] => [CAP.x + Math.cos(a) * r, CAP.z + Math.sin(a) * r];
  /** Ring streets are not drawn with a compass: they wander by a few metres. */
  const wander = (r: number, a: number): number => r + (r > CAP.inner ? (noise2(Math.cos(a) * 2.2 + r, Math.sin(a) * 2.2) - 0.5) * 12 : 0);
  // Round the stadium lies a walk of its own (`stadium`): slabs under the sand would show through from afar.
  for (const s of SQUARES) if (s.id !== 'school' && s.id !== 'lists') paving.push({ x: s.at[0], z: s.at[1], r: s.r, hole: 0 });
  // Four great streets.
  for (let k = 0; k < 4; k++) {
    const a = base + (k * Math.PI) / 2;
    paving.push({ pts: [polar(k ? HILL_FOOT + 1 : CAP.hill - 6, a), polar(CAP.moat.from, a)], half: KINGDOM.roadHalf }, { pts: [polar(CAP.moat.to, a), polar(TERRACE.from, a)], half: KINGDOM.roadHalf }, { pts: [polar(TERRACE.to, a), polar(CAP.r + 2, a)], half: KINGDOM.roadHalf });
    // Beside its stair a ramp to each side, for hooves and wheels; the rest between the flights.
    for (const s of [-1, 1]) {
      const beside = (r: number): [number, number] => polar(Math.hypot(r, 6.75), a + Math.atan2(s * 6.75, r));
      paving.push({ pts: [beside(TERRACE.from), beside(TERRACE.rest[0]), beside(TERRACE.rest[1]), beside(TERRACE.to)], half: 1.25 });
    }
    paving.push({ pts: [polar(TERRACE.rest[0], a), polar(TERRACE.rest[1], a)], half: STAIR_HALF.great });
    // The moat's bridge.
    const { from, to } = CAP.moat;
    const [mx, mz] = polar((from + to) / 2, a);
    city.push({ name: 'cd-bridge', x: mx, y: CAP.innerLevel, z: mz, yaw: Math.atan2(Math.cos(a), Math.sin(a)), size: 1 });
    for (const s of [-1, 1]) {
      for (const r of [from + 1, to - 1]) statue(...polar(r + (r < 228 ? -6 : 6), a + (s * 12.5) / r), 8, -a + Math.PI / 2);
    }
  }
  pools.push({ x: CAP.x, y: CAP.moat.water, z: CAP.z, r: CAP.moat.to - 0.4, inner: CAP.moat.from + 0.4 });
  // Its quay walls.
  for (const [r, out] of [[CAP.moat.from + 0.6, 0], [CAP.moat.to - 0.6, 1]] as const) {
    const n = Math.round(r / 1.6);
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const bridge = Math.abs(Math.sin((a - base) * 2)) * r * 0.5 < 11;
      add('box', ...raised(polar(r, a), CAP.moat.bed - 1), 1.2, CAP.innerLevel - CAP.moat.bed + (out && !bridge ? 1.9 : 1), ((Math.PI * 2) / n) * r + 0.3, -a, TONE.wall);
    }
  }
  // A sill of pale stone where the finished stretch meets the square, and where it ends before the gate.
  for (const f of [FINISHED.from, FINISHED.to]) {
    const [x, z] = onAxis(f);
    add('box', x, g(x, z) - 0.8, z, 0.7, 1.0, FINISHED.half * 2, -Math.atan2(AXIS.z, AXIS.x), TONE.royal);
  }
  const fountain = (x: number, z: number, r: number): void => {
    const y = g(x, z);
    const k = r / 6;
    city.push({ name: 'cd-fountain', x, y, z, yaw: 0, size: k });
    pools.push({ x, y: y + 0.82 * k, z, r: 5.58 * k, inner: 0 }, { x, y: y + 3.72 * k, z, r: 2.5 * k, inner: 0 });
  };
  paving.push({ x: CAP.x, z: CAP.z, r: CAP.hill - 1 });
  paving.push({ pts: CARRIAGE.map((c) => c.at), half: 3.8 });
  // Lanes from ring to ring, between them.
  for (let i = 0; i < LANES; i++) {
    if (i % 6 === 0) continue;
    paving.push({ pts: [polar(TERRACE.rest[0], base + (i / LANES) * Math.PI * 2), polar(TERRACE.rest[1], base + (i / LANES) * Math.PI * 2)], half: STAIR_HALF.lane });
    const a = base + (i / LANES) * Math.PI * 2;
    for (const pts of [[polar(CAP.moat.to + 1, a), polar(TERRACE.from, a)], ...aroundPlaces([polar(TERRACE.to, a), polar(330, a), polar(412, a)])]) paving.push({ pts, half: 2.6, stroll: 60 });
    if (i % 3 === 0) paving.push({ pts: [polar(HILL_FOOT + 1, a), polar(203, a)], half: 2.8, stroll: 70 });
  }
  for (const r of RINGS) {
    const n = Math.round(r / 5);
    for (const pts of aroundPlaces(Array.from({ length: n + 1 }, (_, i): P2 => polar(wander(r, (i / n) * Math.PI * 2), (i / n) * Math.PI * 2)))) paving.push({ pts, half: r < CAP.inner ? 3.8 : 5.4, stroll: r < CAP.inner ? 46 : 26 });
    // Houses on both sides, their fronts on the pavement.
    const noble = r < CAP.inner;
    for (const s of [-1, 1]) {
      const rowR = r + s * (noble ? 14.6 : 9.4);
      if (rowR > CAP.r - 12 || (rowR > CAP.inner - 9 && rowR < CAP.moat.to + 9) || rowR < CAP.hill + 32) continue;
      for (let a = 0; a < Math.PI * 2; ) {
        const [sx, sz] = SQUARES[5].at;
        const [px, pz] = polar(rowR, a);
        const pick = rnd();
        const crafts = Math.hypot(px - sx, pz - sz) < 95;
        const name = noble ? 'cd-noble' : pick < (crafts ? 0.45 : 0.06) ? 'cd-craft' : pick > 0.965 ? 'cd-tavern' : COMMON[Math.floor(rnd() * COMMON.length)];
        const { w } = LOT[name];
        const step = (w + (noble ? 0.8 + rnd() * 3 : rnd() * 0.5)) / rowR;
        const at = a + step / 2;
        a += step;
        if (a > Math.PI * 2 + 0.2 / rowR) break;
        const [x, z] = polar(wander(r, at) + s * (noble ? 14.6 : 9.4), at);
        const [dx, dz] = [x - CAP.x, z - CAP.z];
        const [f, side] = [dx * AXIS.x + dz * AXIS.z, -dx * AXIS.z + dz * AXIS.x];
        const wide = w / 2 + (noble ? 0.6 : 0);
        if (Math.min(Math.abs(f), Math.abs(side)) < KINGDOM.roadHalf + 3.2 + wide) continue;
        const lane = ((at - base) / (Math.PI * 2)) * LANES;
        const near = Math.abs(lane - Math.round(lane)) * ((Math.PI * 2) / LANES) * rowR;
        if ((!noble || Math.round(lane) % 3 === 0) && near < 2.9 + wide) continue;
        if (inSchool(x, z, 7 + wide * 0.4) || stadiumAt(x, z, 20 + wide * 0.4) < 1 || SQUARES.some((q) => Math.hypot(x - q.at[0], z - q.at[1]) < q.r + (noble ? 9 : 6.5))) continue;
        // Beside the great stair lie its gardens, and at its foot the Knights' Court.
        if (noble && Math.hypot(f - COURT.f, side - COURT.s) < 14.5 + wide) continue;
        if (noble && f > 92 && f < 170 && Math.abs(side) < ASCENT.side + 0.6 + wide) continue;
        // The finished stretch of the King's Way has its houses set by hand (`CapitalScene`).
        if (f > 355 && Math.abs(side) < 25) continue;
        const [ox, oz] = [Math.cos(at) * -s, Math.sin(at) * -s];
        const { front } = LOT[name];
        // The doorstep lies level with the street; behind, the house stands in the slope.
        const y = Math.max(g(x + ox * front, z + oz * front), g(x, z) - 0.8) + LAID;
        city.push({ name, x, y, z, yaw: Math.atan2(ox, oz), size: 1 });
      }
    }
  }
  // The Knights' Court, its forecourt on the ring street, a tree to each side, two guards before the door.
  {
    const toGate = Math.atan2(AXIS.x, AXIS.z);
    const put = (name: string, f: number, s: number, size: number, turn = 0): void => {
      const [x, z] = onAxis(COURT.f + f, COURT.s + s);
      city.push({ name, x, y: g(x, z) + LAID, z, yaw: toGate + turn, size });
    };
    put('cd-court', 0, 0, 1);
    put('cd-tree-c', 7, -13.4, 1.05, 1);
    put('cd-tree-a', 6, 13.9, 1.1, 2);
    paving.push({ pts: [onAxis(COURT.f + 4, COURT.s), onAxis(COURT.f + 13.5, COURT.s)], half: 15 });
    for (const s of [-2.5, 2.5]) {
      const [x, z] = onAxis(COURT.f + 4.4, COURT.s + s);
      figure(x, z, 'guard', g(...onAxis(COURT.f, COURT.s)) + LAID + COURT.deck, toGate);
    }
  }
  // Two walls, a gatehouse wherever a great street goes through.
  for (const [r, tall, y, every] of [[CAP.r, 20, CAP.level, 4], [CAP.inner + 2, 15, CAP.innerLevel - 5, 3]] as const) {
    const n = Math.round((r * Math.PI * 2) / (15.2 * (tall / 20)));
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const quarter = Math.abs(Math.sin((a - base) * 2)) * r * 0.5;
      if (quarter < 15) continue;
      const [x, z] = polar(r, a);
      const yaw = Math.atan2(Math.cos(a), Math.sin(a));
      city.push({ name: 'cd-wall', x, y, z, yaw, size: tall / 20 });
      if (i % every === 0) city.push({ name: 'cd-walltower', x, y, z, yaw, size: tall / 20 });
    }
    for (let k = 0; k < 4; k++) {
      const a = base + (k * Math.PI) / 2;
      const [gx, gz] = polar(r, a);
      const floor = r === CAP.r ? CAP.level : CAP.innerLevel;
      city.push({ name: r === CAP.r ? 'cd-citygate' : 'cd-ringgate', x: gx, y: floor, z: gz, yaw: Math.atan2(Math.cos(a), Math.sin(a)), size: 1 });
      for (const s of [-1, 1]) {
        figure(...polar(r + 9, a + (s * 6) / r), 'guard', r === CAP.r ? undefined : CAP.innerLevel + LAID, Math.atan2(Math.cos(a), Math.sin(a)));
      }
    }
  }
  // Squares.
  const [market, ranks, lists, school, nobles, crafts, fair] = SQUARES.map((s) => ({ x: s.at[0], z: s.at[1], r: s.r }));
  for (const [ring, many] of [[22, 22], [33, 34]]) {
    for (let i = 0; i < many; i++) {
      const a = (i / many) * Math.PI * 2;
      const [x, z] = [market.x + Math.cos(a) * ring, market.z + Math.sin(a) * ring];
      if (Math.abs(-(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x) < 11) continue;
      // The outer ring sells inward, the inner one outward: one walks between them.
      const look = ring === 22 ? 1 : -1;
      if (rnd() > 0.14) city.push({ name: `cd-stall-${'abc'[Math.floor(rnd() * 3)]}`, x, y: g(x, z) + LAID, z, yaw: Math.atan2(Math.cos(a) * look, Math.sin(a) * look), size: 1 });
    }
  }
  RANKS.forEach((_, i) => {
    for (const s of [-1, 1]) {
      const [x, z] = onAxis(196 - i * 11, s * (12 + Math.sin((i / 4) * Math.PI) * 7));
      const yaw = Math.atan2(AXIS.x, AXIS.z);
      city.push({ name: `cd-column-${i + 1}`, x, y: g(x, z), z, yaw, size: 1 }, { name: `cd-knight-${i + 1}`, x, y: g(x, z) + 7 + i * 3, z, yaw, size: 0.42 });
    }
  });
  stadium(lists.x, lists.z, g, city, paving, figure, statue);
  // The market's two are tall, in tiers, with water of their own (caldrath_way.py).
  for (const s of [-1, 1]) {
    const [x, z] = onAxis(330, s * 14);
    city.push({ name: 'cd-fountain-great', x, y: g(x, z) + LAID, z, yaw: Math.atan2(AXIS.x, AXIS.z), size: 1 });
    // Benches round it that look at the water; open toward the middle of the square, where the great way runs.
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * Math.PI * 2;
      const [f, q] = [Math.cos(a) * 11.4, Math.sin(a) * 11.4];
      if (Math.abs(s * 14 + q) < 9.4 || Math.hypot(f, s * 14 + q) > 20.2) continue;
      const [bx, bz] = onAxis(330 + f, s * 14 + q);
      city.push({ name: 'cd-yard-seat', x: bx, y: g(bx, bz) + LAID, z: bz, yaw: Math.atan2(x - bx, z - bz), size: 1 });
    }
  }
  fountain(nobles.x, nobles.z, 9);
  fountain(crafts.x, crafts.z, 8);
  // Beside the castle's front, clear of the people's door and the carriages' turning place.
  for (const s of [-1, 1]) fountain(...onAxis(35, s * 44), 5);
  academy(school.x, school.z, g, city, paving, pools, figure, statue);
  statue(fair.x, fair.z, 24, base, 'cd-knight-5');
  // Trees: an avenue along each great street, a ring by the moat, gardens among the nobles, one here and there in the lanes.
  const tree = ([x, z]: [number, number], k: number, tone: number): void => {
    city.push({ name: tone === TONE.blossom ? 'cd-tree-c' : tone === TONE.leaf ? 'cd-tree-a' : 'cd-tree-b', x, y: g(x, z), z, yaw: rnd() * 6, size: k * 0.95 });
  };
  const clear = ([x, z]: [number, number], gap: number): boolean => !inSchool(x, z, gap) && stadiumAt(x, z, 17 + gap) > 1 && SQUARES.every((q) => Math.hypot(x - q.at[0], z - q.at[1]) > q.r + gap);
  const leaf = (): number => (rnd() > 0.5 ? TONE.leaf : TONE.leaf2);
  for (let k = 0; k < 4; k++) {
    const a = base + (k * Math.PI) / 2;
    for (let r = 100; r < CAP.r - 16; r += 11) {
      if ((r > CAP.inner - 8 && r < CAP.moat.to + 8) || (r > TERRACE.from - 3 && r < TERRACE.to + 3) || (k === 0 && r < 164)) continue;
      for (const s of [-1, 1]) {
        const p = polar(r, a + (s * (KINGDOM.roadHalf - 1.6)) / r);
        const [f, side] = [(p[0] - CAP.x) * AXIS.x + (p[1] - CAP.z) * AXIS.z, k % 2];
        if (clear(p, 1) && !(side === 0 && f > 355)) tree(p, 0.8, leaf());
      }
    }
  }
  for (let i = 0; i < 150; i++) {
    const a = ((i + 0.5) / 150) * Math.PI * 2;
    if (Math.abs(Math.sin((a - base) * 2)) * 120 > 16) tree(polar(CAP.moat.to + 3.2, a), 0.85, i % 3 ? TONE.blossom : TONE.leaf);
  }
  for (const s of SQUARES) {
    if (s.id === 'ranks' || s.id === 'lists' || s.id === 'school') continue;
    for (let i = 0; i < 14; i++) {
      const p: [number, number] = [s.at[0] + Math.cos(i * 0.449) * (s.r - 3), s.at[1] + Math.sin(i * 0.449) * (s.r - 3)];
      if (Math.abs(-(p[0] - CAP.x) * AXIS.z + (p[1] - CAP.z) * AXIS.x) > KINGDOM.roadHalf + 2) tree(p, 1, leaf());
    }
  }
  const built = city.filter((s) => s.name in LOT);
  let planted = 0;
  for (let i = 0; i < 6000 && planted < 420; i++) {
    const p = polar(CAP.hill + 34 + rnd() * (CAP.r - CAP.hill - 50), rnd() * Math.PI * 2);
    const r = Math.hypot(p[0] - CAP.x, p[1] - CAP.z);
    const [along, beside] = crossAt(...p);
    if ((r > CAP.inner - 6 && r < CAP.moat.to + 6) || beside < KINGDOM.roadHalf + 3 || along < 1 || onAscent(...p, 2) || onSteps(...p, 1.6) || !clear(p, 3)) continue;
    if (built.some((b) => Math.hypot(b.x - p[0], b.z - p[1]) < LOT[b.name].w / 2 + 2.6)) continue;
    if (paving.some((q) => 'pts' in q && lineDistance(q.pts, ...p) < q.half + 0.6)) continue;
    tree(p, 0.7 + rnd() * 0.5, r < CAP.inner && rnd() > 0.6 ? TONE.blossom : leaf());
    planted++;
  }
  // The great stair's gardens have two trees each in their beds; guards keep its foot, its middle and its top.
  ASCENT.gardens.forEach(([side, from, to, y], i) => {
    for (const [k, f] of (from - to > 15 ? [from - 5, from - 12.6] : [from - 5.4]).entries()) {
      const [x, z] = onAxis(f, side * 13.5);
      city.push({ name: (i + k) % 3 === 0 ? 'cd-tree-c' : (i + k) % 3 === 1 ? 'cd-tree-a' : 'cd-tree-b', x, y: y + 0.3, z, yaw: i * 1.9 + k, size: 1.02 + ((i * 5 + k * 3) % 4) * 0.06 });
    }
  });
  // Behind the gardens stand old trees, dark and tall as houses: they frame the stair and hide where hill and terraces meet.
  for (const [f, s, k] of [[150, -21, 1.75], [137, -23.5, 2.05], [122, -20.5, 1.8], [107, -23, 2], [91, -21, 1.7], [124, 21.5, 1.9], [108, 23, 2.05], [92, 21, 1.75], [77, 23, 1.6]]) {
    const [x, z] = onAxis(f, s);
    city.push({ name: 'cd-tree-b', x, y: g(x, z) - 0.2, z, yaw: f * 1.3, size: k });
  }
  for (const [f, s] of [[157.8, 5.2], [118.7, 4.9], [64.6, 4.9]]) {
    for (const side of [-1, 1]) {
      const [x, z] = onAxis(f, side * s);
      figure(x, z, 'guard', kingdomFloor(x, z, g(x, z)) + 0.02, Math.atan2(AXIS.x, AXIS.z));
    }
  }
  // Lamps along the ring streets.
  for (const r of RINGS) {
    const n = Math.round((r * Math.PI * 2) / 26);
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const p = polar(wander(r, a) + (i % 2 ? 3.7 : -3.7), a);
      const [f, side] = [(p[0] - CAP.x) * AXIS.x + (p[1] - CAP.z) * AXIS.z, -(p[0] - CAP.x) * AXIS.z + (p[1] - CAP.z) * AXIS.x];
      const lane = ((a - base) / (Math.PI * 2)) * LANES;
      if (Math.min(Math.abs(f), Math.abs(side)) < 13 || Math.abs(lane - Math.round(lane)) * ((Math.PI * 2) / LANES) * r < 4 || onAscent(...p, 1) || !clear(p, 2)) continue;
      city.push({ name: 'cd-lamp', x: p[0], y: g(...p) + LAID, z: p[1], yaw: -a, size: 0.9 });
    }
  }
  shops(city, g, paving);
  variety(city);
  if (royal !== 'built') ROYAL[royal](add, tower);
}

/** One chance for a spot, the same for ever, without touching the row `rnd` deals. */
const chance = (x: number, z: number, k = 0): number => {
  const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

/** Houses that share a lot's size: which of them stands there is a matter of the spot. */
const TWINS: Readonly<Record<string, string>> = { 'cd-common-a': 'cd-common-e', 'cd-common-b': 'cd-common-h', 'cd-common-c': 'cd-common-f', 'cd-common-d': 'cd-common-g' };

/**
 * No two alike beside each other (#274): after everything has its place, houses of one lot take turns, stalls sell six kinds
 * of things, and every tree has a habit that fits its spot: tall ones in the lanes, arching ones along the great streets,
 * an old oak where nothing is near. Nothing moves.
 */
function variety(city: Stand[]): void {
  let last = '';
  const lots = city.filter((s) => s.name in LOT);
  for (const s of city) {
    const pick = chance(s.x, s.z);
    if (TWINS[s.name]) {
      const twin = TWINS[s.name];
      if (pick < 0.5 || last === s.name) s.name = twin;
      last = s.name;
    } else if (s.name.startsWith('cd-stall')) {
      if (pick < 0.5) s.name = { a: 'cd-stall-d', b: 'cd-stall-e', c: 'cd-stall-f' }[s.name.at(-1) as 'a' | 'b' | 'c'];
    } else if (s.name === 'cd-tree-c') {
      if (pick < 0.36) s.name = 'cd-tree-h';
    } else if (s.name.startsWith('cd-tree') && s.size < 1.4) {
      const [along, beside] = crossAt(s.x, s.z);
      const room = Math.min(...lots.map((l) => Math.hypot(l.x - s.x, l.z - s.z) - LOT[l.name].w / 2));
      if (along > 0 && Math.abs(beside - KINGDOM.roadHalf + 1.6) < 1.2 && pick < 0.6) {
        // It leans over the street: its -y is the model's front, +z in the game.
        const [f, side] = [(s.x - CAP.x) * AXIS.x + (s.z - CAP.z) * AXIS.z, -(s.x - CAP.x) * AXIS.z + (s.z - CAP.z) * AXIS.x];
        const [tx, tz] = Math.abs(f) > Math.abs(side) ? [AXIS.z * Math.sign(side), -AXIS.x * Math.sign(side)] : [-AXIS.x * Math.sign(f), -AXIS.z * Math.sign(f)];
        s.name = 'cd-tree-e';
        s.yaw = Math.atan2(tx, tz);
        s.size = 0.9 + pick * 0.35;
      } else if (room > 5.6 && pick > 0.5) {
        s.name = 'cd-tree-f';
        s.size = 0.72 + (pick - 0.5) * 0.7;
      } else if (pick < 0.3) {
        s.name = 'cd-tree-d';
        s.size = 0.72 + pick * 1.3;
      } else if (pick < 0.4) s.name = 'cd-tree-g';
      else s.size *= 0.8 + chance(s.x, s.z, 1) * 0.55;
    }
  }
}

/** Sets the market's shops last, so that nothing else in the capital moves: whatever they would touch is taken out, and what would hide a front. */
function shops(city: Stand[], g: Ground, paving: Paving[]): void {
  const [mx, mz] = onAxis(330);
  // The square's stones run on round every shop to the ring streets behind: no lawn in between.
  paving.push({ x: mx, z: mz, r: 330 - TERRACE.to, hole: 43.5 });
  for (const { trade, side, turn } of SHOPS) {
    const name = `cd-shop-${trade}`;
    const { w, front, back } = LOT[name];
    const a = (turn * Math.PI) / 180;
    const [x, z] = onAxis(330 + Math.sin(a) * SHOP_LINE, side * Math.cos(a) * SHOP_LINE);
    const [nx, nz] = [(mx - x) / SHOP_LINE, (mz - z) / SHOP_LINE];
    /** Beside the shop's middle, and before its front. */
    const local = (px: number, pz: number): [number, number] => [(px - x) * nz - (pz - z) * nx, (px - x) * nx + (pz - z) * nz];
    const touches = (s: Stand): boolean => {
      const [u, v] = local(s.x, s.z);
      if (Math.hypot(u, v) > 40) return false;
      const lot = LOT[s.name];
      // One looks in from the square: no tree and no stall's back before the middle of a front.
      if (!lot) return /tree/.test(s.name) ? Math.abs(u) < w / 2 + 1.6 && v > -back - 2 && v < 9 : /stall/.test(s.name) ? Math.abs(u) < 3.4 && v < 16 : /lamp/.test(s.name) && Math.abs(u) < w / 2 + 0.6 && v > -back - 0.5 && v < front + 0.6;
      for (let i = 0; i <= 4; i++) {
        for (let k = 0; k <= 4; k++) {
          const [e, d] = [(i / 4 - 0.5) * lot.w, lerp(-lot.back, lot.front, k / 4)];
          const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
          const [pu, pv] = local(s.x + c * e + q * d, s.z - q * e + c * d);
          if (Math.abs(pu) < w / 2 + 0.4 && pv > -back - 0.5 && pv < front + 1) return true;
        }
      }
      return false;
    };
    for (let i = city.length - 1; i >= 0; i--) if (!city[i].name.startsWith('cd-shop') && touches(city[i])) city.splice(i, 1);
    city.push({ name, x, y: g(x, z) + LAID, z, yaw: Math.atan2(nx, nz), size: 1 });
    /** Something small beside the shop, looking the way its front does. */
    const yard = (what: string, u: number, v: number, turned = 0): void => {
      const [px, pz] = [x + nz * u + nx * v, z - nx * u + nz * v];
      city.push({ name: `cd-yard-${what}`, x: px, y: g(px, pz) + LAID, z: pz, yaw: Math.atan2(nx, nz) + turned, size: 1 });
    };
    // The square's stones run on to its kerb and round its sides.
    const beside = (u: number): P2 => [x + nz * u - nx * 2, z - nx * u - nz * 2];
    paving.push({ pts: [beside(-w / 2 - 1.8), beside(w / 2 + 1.8)], half: 7.4 });
    // A blossom tree where the row ends at a street, on the side toward the gate.
    if (trade === 'baker' || trade === 'tailor') {
      yard('wares', side * (w / 2 + 1.9), -1.2);
      continue;
    }
    const u = -side * (w / 2 + 1.7);
    // It stands and is turned so that neither kind of it (`variety`) grows through a shop's wall into the room (#291).
    const [tx, tz] = [x + nz * u + nx * 0.2, z - nx * u + nz * 0.2];
    city.push({ name: 'cd-tree-c', x: tx, y: g(tx, tz), z: tz, yaw: Math.atan2(nx, nz) + (u > 0 ? 1.75 : 0), size: 0.95 });
    yard('bed', u, 0.2);
    yard('bench', u - side * 4.2, -1.6);
    if (trade === 'smith' || trade === 'cafe') yard('wares', side * (w / 2 + 2), -2.6);
  }
}
const raised = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z];

/**
 * The knights' academy (#272): a great hall with a clock tower, wings and a gatehouse round a park, yards and halls on
 * both sides of it. `to` counts from the park's middle.
 */
function academy(cx: number, cz: number, g: Ground, city: Stand[], paving: Paving[], pools: Pool[], figure: Figure, statue: Statue): void {
  const y = g(cx, cz);
  const a = Math.atan2(CAP.z - cz, CAP.x - cx);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  /** f toward the castle, q to the side. */
  const to = (f: number, q: number): [number, number] => [cx + c * f - s * q, cz + s * f + c * q];
  // The quadrangle, and round it training hall, drill ground, library, dormitory and stables (caldrath_academy.py, caldrath_campus.py). Its gate looks to the castle.
  const yaw = Math.atan2(c, s);
  for (const name of ['cd-academy', 'cd-campus']) city.push({ name, x: cx, y: y + LAID, z: cz, yaw, size: 1 });
  const put = (name: string, f: number, q: number, turn = 0, size = 1): void => {
    const [x, z] = to(f, q);
    city.push({ name, x, y: g(x, z) + LAID, z, yaw: yaw + turn, size });
  };
  // The Oath Wall on its terrace beside the park: seen at once from the gatehouse, clear of the great hall's door.
  const [ox, oz] = to(-24.05, -31.77);
  city.push({ name: 'cd-oath', x: ox, y: y + 0.5 + LAID, z: oz, yaw: yaw - (38 * Math.PI) / 180, size: 1 });
  for (const { f, q, half } of SCHOOL_PATHS) paving.push({ pts: [to(f[0], q[0]), to(f[1], q[1])], half });
  for (const { f, q, r, hole } of SCHOOL_ROUNDS) paving.push({ x: to(f, q)[0], z: to(f, q)[1], r, hole });
  const [px, pz] = to(-1.5, 0);
  pools.push({ x: px, y: y + 0.34, z: pz, r: 12, inner: 0 });
  for (const side of [-1, 1]) {
    for (const f of [22, -28]) statue(...to(f, side * 7.5), 5, yaw - (side * Math.PI) / 2, 'cd-knight-1');
    for (const [f, q] of [[28, 6.4], [15, 7.4], [-26, 6.2], [-37, 6.2]]) put('cd-lamp', f, side * q, 0, 0.9);
  }
  for (const [f, q, h, reach, power] of SCHOOL_LAMPS) {
    const [x, z] = to(f, q);
    city.push({ name: 'cd-light', x, y: y + h, z, yaw: 0, size: reach, power });
  }
  SCHOOL_TREES.forEach(([f, q, kind], i) => put(`cd-tree-${kind}`, f, q, i * 1.7, kind === 'c' ? 1 : 1.1 + ((i * 7) % 4) * 0.12));
  // Pupils: at drill on the sand, and here and there in the park, in the ivory and pine green of their uniform.
  for (let i = 0; i < 3; i++) for (let k = 0; k < 7; k++) figure(...to(6 + i * 4, 81 + k * 4.4), (i + k) % 2 ? 'pupil' : 'pupilf', undefined, yaw, true);
  // Who teaches them stands before them.
  figure(...to(19.5, 94), 'knight', undefined, yaw + Math.PI);
  SCHOOL_FOLK.forEach(([f, q], i) => {
    // Each looks at whoever stands nearest.
    const [nf, nq] = SCHOOL_FOLK.filter((o) => o[0] !== f || o[1] !== q).reduce((a, b) => (Math.hypot(a[0] - f, a[1] - q) < Math.hypot(b[0] - f, b[1] - q) ? a : b));
    figure(...to(f, q), i % 5 === 4 ? 'knight' : i % 2 ? 'pupil' : 'pupilf', undefined, yaw + Math.atan2(-(nq - q), nf - f));
  });
}

/** The stadium (#275): the year's tournaments and the Knights' Festival. Shops only this country has stand round it. */
function stadium(cx: number, cz: number, g: Ground, city: Stand[], paving: Paving[], figure: Figure, statue: Statue): void {
  const a = Math.atan2(CAP.z - cz, CAP.x - cx);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  /** f toward the castle, q to the side. */
  const to = (f: number, q: number): [number, number] => [cx + c * f - s * q, cz + s * f + c * q];
  const yaw = Math.atan2(c, s);
  city.push({ name: 'cd-stadium', x: cx, y: g(cx, cz) + LAID, z: cz, yaw, size: 1 });
  const round = (spare: number, t: number): [number, number] => to(Math.sin(t) * (STADIUM.deep + spare), Math.cos(t) * (STADIUM.long + spare));
  paving.push({ pts: Array.from({ length: 73 }, (_, i) => round(6, (i / 72) * Math.PI * 2)), half: 8 });
  // Weapons, food and keepsakes by turns, their fronts to the walk; the gates stay free. Behind (f < 0) runs the city's wall.
  const shops = ['cd-armoury', 'cd-feast', 'cd-regalia'];
  let k = 0;
  for (const side of [-1, 1]) {
    for (const t of [0.27, 0.45, 0.63, 0.95, 1.2]) {
      const at = side < 0 ? Math.PI - t : t;
      const [x, z] = round(14.5, at);
      const [ix, iz] = round(0, at);
      city.push({ name: shops[k++ % 3], x, y: g(x, z) + LAID, z, yaw: Math.atan2(ix - x, iz - z), size: 1 });
    }
    // Two at each gate, on the side away from the castle.
    for (const t of [-0.27, -0.42]) {
      const at = side < 0 ? Math.PI - t : t;
      const [x, z] = round(14.5, at);
      const [ix, iz] = round(0, at);
      city.push({ name: shops[k++ % 3], x, y: g(x, z) + LAID, z, yaw: Math.atan2(ix - x, iz - z), size: 1 });
    }
  }
  for (const q of [-1, 1]) for (const f of [-1, 1]) statue(...to(f * 10, q * 94), 10, yaw - (q * Math.PI) / 2 + Math.PI, 'cd-knight-5');
  for (let i = 0; i < 24; i++) figure(...to(-16 + (i % 4) * 3.2, -26 + Math.floor(i / 4) * 9), 'guard', undefined, yaw, true);
}
const tuple = ([x, z]: [number, number], g: Ground): [number, number, number] => [x, g(x, z), z];

/** Each place by its trade: streets (dx, dz) and on which sides of them houses stand. Sketches; the capital comes first. */
const arc = (r: number, a0: number, a1: number, oz: number): P2[] => Array.from({ length: 13 }, (_, i): P2 => [Math.cos(a0 + ((a1 - a0) * i) / 12) * r, oz + Math.sin(a0 + ((a1 - a0) * i) / 12) * r]);
const SHAPES: Record<Exclude<(typeof VILLAGES)[number]['id'], 'harbour'>, Array<{ pts: P2[]; sides: number[] }>> = {
  // Two banks of houses that reach toward the brook.
  mill: [{ pts: [[-82, -30], [0, -10], [92, 4]], sides: [-1, 1] }, { pts: [[-58, 26], [20, 40], [84, 46]], sides: [-1, 1] }, { pts: [[0, -10], [20, 40]], sides: [] }],
  // Long stables round an open green.
  horses: [{ pts: [[-80, -28], [80, -28]], sides: [-1] }, { pts: [[80, -28], [80, 28]], sides: [-1] }, { pts: [[80, 28], [-80, 28]], sides: [-1] }, { pts: [[-80, 28], [-80, -28]], sides: [] }],
  // A road that forks round two fire courts.
  smiths: [{ pts: [[84, 34], [22, 6]], sides: [-1, 1] }, { pts: [[22, 6], [-80, -44]], sides: [-1, 1] }, { pts: [[22, 6], [-84, 44]], sides: [-1, 1] }],
  // Steps up the cut rock.
  quarry: [{ pts: [[-76, 48], [62, 48]], sides: [-1, 1] }, { pts: [[62, 48], [84, 16], [56, 0]], sides: [] }, { pts: [[56, 0], [-60, 0]], sides: [-1, 1] }, { pts: [[-60, 0], [-84, -30], [-52, -48]], sides: [] }, { pts: [[-52, -48], [72, -48]], sides: [-1, 1] }],
  // Terraces that fan along the slope.
  vines: [{ pts: arc(40, -2.8, -0.35, 44), sides: [-1] }, { pts: arc(72, -2.8, -0.35, 44), sides: [-1] }, { pts: arc(104, -2.7, -0.45, 44), sides: [-1] }, { pts: [[0, 44], [0, -62]], sides: [] }],
  // A wedge that faces west, open to the supplies.
  front: [{ pts: [[88, 0], [-76, 0]], sides: [] }],
};

function village(v: Exclude<(typeof VILLAGES)[number], { id: 'harbour' }>, g: Ground, add: Add, tower: Tower, figure: Figure, house: House, paving: Paving[], rnd: () => number): void {
  const streets = SHAPES[v.id].map(({ pts, sides }) => ({ pts: pts.map(([x, z]): P2 => [v.x + x, v.z + z]), sides }));
  for (const { pts } of streets) paving.push({ pts, half: 2.8 });
  if (v.id === 'front') {
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 11; i++) {
        const [x, z] = [v.x - 84 + i * 15, v.z + s * i * 6.4];
        add('box', x + 7, g(x, z) - 1, z + s * 3.2, 17, 5, 0.8, -s * 0.4, TONE.trunk);
        if (i % 4 === 0) tower(x, g(x, z), z, 2.4, 13, TONE.stone2, TONE.roof2);
        for (let q = 12; q < i * 6.4 - 6; q += 14) {
          const k = 7 + rnd() * 4;
          const tz = v.z + s * q;
          add('cone', x, g(x, tz), tz, k, k * 0.8, k, 0, rnd() > 0.3 ? TONE.folk : TONE.cloth);
          figure(x + 6, tz + 3, 'guard', undefined, -Math.PI / 2);
          if (rnd() > 0.6) {
            add('box', x, g(x, tz), tz, 0.3, k * 1.5, 0.3, 0, TONE.dark);
            add('box', x + 1.2, g(x, tz) + k * 1.15, tz, 2.4, 1.5, 0.12, 0, RANKS[Math.floor(rnd() * 5)]);
          }
        }
      }
    }
    return;
  }
  const lots: Array<[number, number, number]> = [];
  for (const { pts, sides } of streets) {
    for (let k = 1; k < pts.length; k++) {
      const [[ax, az], [bx, bz]] = [pts[k - 1], pts[k]];
      const len = Math.hypot(bx - ax, bz - az);
      const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
      for (const s of sides) {
        for (let run = 5; run < len - 3; ) {
          const w = (v.id === 'horses' ? 15 : 7.5) + rnd() * 4.5;
          const [x, z] = [ax + tx * (run + w / 2) - tz * s * 8.4, az + tz * (run + w / 2) + tx * s * 8.4];
          run += w + 1 + rnd() * 3;
          if (g(x, z) < 1.6 || streets.some((q) => lineDistance(q.pts, x, z) < 7.4) || lots.some(([lx, lz, r]) => Math.hypot(lx - x, lz - z) < r + w / 2 - 0.4)) continue;
          lots.push([x, z, w / 2]);
          house(x, z, w, 8 + rnd() * 1.5, 5 + rnd() * 3, -Math.atan2(tz, tx), rnd() > 0.5 ? TONE.stone : TONE.stone2, v.id === 'horses' ? TONE.roof2 : TONE.roof);
        }
      }
      for (let run = 4; run < len; run += 14) figure(ax + tx * run + rnd() * 2, az + tz * run + rnd() * 2);
    }
  }
  if (v.id === 'smiths') for (const [dx, dz] of [[-30, -4], [-46, 2], [-40, -12]]) add('round', v.x + dx, g(v.x + dx, v.z + dz), v.z + dz, 2.6, 19, 2.6, 0, TONE.stone3);
  if (v.id === 'mill') add('round', v.x + 88, g(v.x + 88, v.z + 20) - 1, v.z + 20, 8, 16, 8, 0, TONE.stone);
}

/** Fields round the villages, woods, watchtowers along the roads. */
function countryside(g: Ground, add: Add, city: Stand[], rnd: () => number): void {
  const free = (x: number, z: number, r: number): boolean =>
    x < -930 && g(x, z) > 2.6 && Math.hypot(x - CAP.x, z - CAP.z) > CAP.r + 24 + r && VILLAGES.every((v) => Math.hypot(x - v.x, z - v.z) > v.r + 6 + r) &&
    ROADS_K.every((p) => lineDistance(p, x, z) > 6 + r) && Math.abs(-(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x) > 24 + r;
  for (const v of VILLAGES) {
    if (v.id === 'front' || v.id === 'quarry' || v.id === 'smiths') continue;
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const d = v.r + 22 + rnd() * 95;
      const [x, z] = [v.x + Math.cos(a) * d, v.z + Math.sin(a) * d];
      if (!free(x, z, 12)) continue;
      const y = g(x, z);
      if (Math.abs(g(x + 10, z) - y) + Math.abs(g(x, z + 10) - y) > 2.2) continue;
      for (let row = -3; row <= 3; row++) add('box', x, y - 1.5, z + row * 2.6, 20, 2.3, 1.5, 0, i % 3 ? TONE.field : TONE.leaf);
    }
  }
  const woods = new Map<string, true>();
  for (let i = 0; i < 9000; i++) {
    const x = -930 - rnd() * 1850;
    const z = -330 + rnd() * 1380;
    const thick = noise2(x * 0.008 + 3, z * 0.008);
    // The meadow before the city's wall: groves well beside the road give the view its depth.
    const [f, s] = [(x - CAP.x) * AXIS.x + (z - CAP.z) * AXIS.z, Math.abs(-(x - CAP.x) * AXIS.z + (z - CAP.z) * AXIS.x)];
    const meadow = f < 590 && s > 130;
    if (thick < (meadow && kingdomView(x, z) ? 0.52 : 0.58) || !free(x, z, 3) || (kingdomView(x, z) && !meadow)) continue;
    const [y, k] = [g(x, z), 1.15 + rnd() * 0.85];
    if (y > 75 || Math.abs(g(x + 2, z) - g(x - 2, z)) + Math.abs(g(x, z + 2) - g(x, z - 2)) > 3.4) continue;
    // Dark cypresses in the heart of a wood and on the heights, broad crowns at its edge.
    const heart = thick > 0.7 || y > 42;
    const pick = rnd();
    const near = woods.get(`${Math.floor(x / 6)},${Math.floor(z / 6)}`);
    if (near) continue;
    woods.set(`${Math.floor(x / 6)},${Math.floor(z / 6)}`, true);
    const name = pick < (heart ? 0.6 : 0.12) ? (pick * 100) % 2 < 1 ? 'cd-cypress-a' : 'cd-cypress-b' : pick < 0.72 ? 'cd-tree-a' : pick < 0.97 || heart ? 'cd-tree-b' : 'cd-tree-c';
    city.push({ name, x, y: y - 0.2, z, yaw: rnd() * 6, size: name.includes('cypress') ? k * 1.35 : k });
    if (!heart && rnd() < 0.3) city.push({ name: rnd() < 0.5 ? 'cd-bush-a' : 'cd-bush-b', x: x + 3 * rnd() - 1.5, y: g(x + 1, z) - 0.2, z: z + 2.6, yaw: rnd() * 6, size: 1 + rnd() });
  }
}

/** Three ways the royal castle could look like a dragon's home. Local frame: +f toward the gate; everything 1.35 times the first sketch. */
const K = 1.35;
const Y0 = CAP.hillLevel;
const at = (f: number, s: number): [number, number] => onAxis(f * K, s * K);
const YAW = Math.atan2(AXIS.x, AXIS.z);
const local = (f: number, s: number): [number, number, number] => {
  const [x, z] = at(f, s);
  return [x, 0, z];
};

const ROYAL: Record<Exclude<Royal, 'built'>, (add: Add, tower: Tower) => void> = {
  /** It lies curled on the rock: three great arches over a long hall, a neck, two wings, and an open gable a dragon walks through. */
  ribs(add0, tower0) {
    const [add, tower] = grown(add0, tower0);
    const [cx, cz] = at(-12, 0);
    add('box', cx, -8, cz, 26, 44, 50, YAW, TONE.royal);
    add('roof', cx, 36, cz, 52, 20, 29, YAW + Math.PI / 2, TONE.royalRoof);
    // The front: two jambs and a gable round a deep opening, 21 m wide and 38 m high in the game.
    for (const s of [-1, 1]) {
      const [x, z] = at(19, s * 11.5);
      add('box', x, -8, z, 7, 44, 13, YAW, TONE.royal);
      tower(...local(24, s * 15), 3.4, 46, TONE.royal, TONE.royalRoof);
    }
    const [gx, gz] = at(19, 0);
    add('box', gx, 28, gz, 17, 8, 13, YAW, TONE.royal);
    add('roof', gx, 36, gz, 15, 17, 32, YAW + Math.PI / 2, TONE.royalRoof);
    const [ix, iz] = at(13.2, 0);
    add('box', ix, 0, iz, 16, 28, 1, YAW, TONE.dark);
    // The landing before it, and beside it a door and a stair for people.
    const [lx, lz] = at(33, 0);
    add('box', lx, -1, lz, 24, 2.2, 13, YAW, TONE.royal);
    const [px, pz] = at(25.8, 11.5);
    add('box', px, 0, pz, 1.4, 2.3, 0.4, YAW, TONE.dark);
    // Three arches, each its own height, like a back.
    for (const [f, h] of [[6, 58], [-11, 74], [-27, 62]] as const) {
      for (const s of [-1, 1]) {
        const [x, z] = at(f, s * 18.5);
        add('box', x, -8, z, 9, h, 7, YAW, TONE.royal);
        const [qx, qz] = at(f, s * 13);
        add('cone', qx, h - 9, qz, 9, 20, 7, YAW, TONE.royalRoof);
      }
      const [x, z] = at(f, 0);
      add('box', x, h - 14, z, 30, 6, 6, YAW, TONE.royal);
    }
    tower(...local(-38, 0), 7.5, 106, TONE.royal, TONE.royalRoof);
    // Wings: a bone at each joint, a high wall stretched between them.
    for (const s of [-1, 1]) {
      const joints = [[-16, 23, 60], [-20, 33, 46], [-10, 41, 30], [6, 44, 17]] as const;
      joints.forEach(([f, q, h], i) => {
        tower(...local(f, s * q), 2.8, h, TONE.royal, TONE.royalRoof);
        if (!i) return;
        const [pf, pq, ph] = joints[i - 1];
        const [x, z] = at((f + pf) / 2, (s * (q + pq)) / 2);
        const [[ax, az], [bx, bz]] = [at(f, s * q), at(pf, s * pq)];
        add('box', x, -8, z, Math.hypot(bx - ax, bz - az) / K, (h + ph) / 2 + 4, 1.8, -Math.atan2(bz - az, bx - ax), TONE.royal);
      });
    }
  },
  /** A crown: one vast round keep, open to the sky, in a ring of spires. */
  crown(add0, tower0) {
    const [add, tower] = grown(add0, tower0);
    const [cx, cz] = at(0, 0);
    add('round', cx, -8, cz, 62, 40, 62, 0, TONE.royal);
    add('round', cx, 32, cz, 50, 26, 50, 0, TONE.royal);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const [x, z] = at(Math.cos(a) * 26, Math.sin(a) * 26);
      tower(x, 0, z, 4.2, 74 + (i % 3) * 12, TONE.royal, TONE.royalRoof);
    }
    const [dx, dz] = at(30.6, 0);
    add('box', dx, 0, dz, 16, 27, 2.5, YAW, TONE.dark);
  },
  /** A perch: one tower over everything, an open hall at its top and a ledge to land on. */
  perch(add0, tower0) {
    const [add, tower] = grown(add0, tower0);
    const [cx, cz] = at(-8, 0);
    add('box', cx, -8, cz, 50, 34, 50, YAW, TONE.royal);
    add('round', cx, 0, cz, 26, 104, 26, 0, TONE.royal);
    add('round', cx, 104, cz, 40, 3, 40, 0, TONE.royal);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      add('round', cx + Math.cos(a) * 15 * K, 107, cz + Math.sin(a) * 15 * K, 2.6, 19, 2.6, 0, TONE.royal);
    }
    add('cone', cx, 126, cz, 42, 40, 42, 0, TONE.royalRoof);
    const [lx, lz] = at(22, 0);
    add('box', lx, 102, lz, 13, 3, 26, YAW, TONE.royal);
    for (const f of [-32, 16]) for (const s of [-24, 24]) {
      const [x, z] = at(f, s);
      tower(x, 0, z, 5, 58, TONE.royal, TONE.royalRoof);
    }
    const [dx, dz] = at(17.4, 0);
    add('box', dx, 0, dz, 13, 22, 1, YAW, TONE.dark);
  },
};

/** Sizes and heights over the hill, enlarged. */
function grown(add: Add, tower: Tower): [Add, Tower] {
  return [
    (shape, x, y, z, w, h, d, yaw, tone) => add(shape, x, Y0 + y * K, z, w * K, h * K, d * K, yaw, tone),
    (x, y, z, r, h, tone, cap) => tower(x, Y0 + y * K, z, r * K, h * K, tone, cap),
  ];
}
