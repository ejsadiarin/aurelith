import { clamp, lerp, mulberry32, smoothstep } from '../noise';

/**
 * The kingdom of knights as a plan in grey blocks (#264, #265): the way through Highbell's rock, the terrace where the
 * capital is first seen, streets, squares, lots, and the royal castle on its crag. Pure numbers; `KingdomBlocks` stands
 * them up. x east, z south, metres.
 */
export const KINGDOM = {
  /** The hall through the rock, from the gate's back to the terrace: a cutting with a roof. */
  hall: { from: -768, to: -866, z: 560, half: 8, low: 7, high: 17, roof: 35 },
  /** The terrace behind the castle: the first view. */
  view: { x: -880, z: 560, r: 21, level: 17 },
  city: { x: -1050, z: 505, rx: 205, rz: 190, level: 5.5 },
  crag: { x: -1212, z: 362, r: 46, level: 44 },
  /** The ramp up to the royal castle, foot and head. */
  ramp: { ax: -1134, az: 448, bx: -1184, bz: 393, half: 7.5, low: 15.5 },
  /** The King's Way: wide enough for a march. */
  way: { half: 8, pts: [[-898, 560], [-930, 556], [-972, 550], [-1030, 535], [-1108, 480], [-1134, 448]] as Array<[number, number]> },
} as const;

export const SQUARES = [
  { id: 'market', x: -1030, z: 535, r: 27 },
  { id: 'ranks', x: -1108, z: 480, r: 22 },
  { id: 'lists', x: -1010, z: 412, r: 32 },
  { id: 'nobles', x: -1152, z: 575, r: 24 },
  { id: 'harbour', x: -1010, z: 668, r: 16 },
] as const;

/** Side streets, 7 m wide. */
export const STREETS: Array<Array<[number, number]>> = [
  [[-1030, 535], [-1014, 470], [-1010, 412]],
  [[-1010, 412], [-1070, 425], [-1108, 480]],
  [[-1030, 535], [-1085, 575], [-1152, 575]],
  [[-1152, 575], [-1158, 520], [-1108, 480]],
  [[-1030, 535], [-1020, 600], [-1010, 668]],
  [[-1085, 575], [-1090, 636], [-1010, 668]],
  [[-985, 372], [-978, 470], [-978, 550], [-978, 640], [-1010, 668]],
  [[-908, 470], [-918, 556], [-912, 640]],
  [[-1010, 412], [-1062, 368], [-1118, 372]],
  [[-1152, 575], [-1205, 540], [-1212, 480]],
  [[-1158, 520], [-1212, 480]],
];
const STREET_HALF = 3.5;

function lineDistance(pts: ReadonlyArray<readonly [number, number]>, x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, Math.hypot(...offset(pts[i - 1], pts[i], x, z)));
  return d;
}
function offset(a: readonly [number, number], b: readonly [number, number], x: number, z: number): [number, number] {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
  return [x - a[0] - dx * t, z - a[1] - dz * t];
}

/** 0 at the city's heart, 1 at its wall. */
export function cityAt(x: number, z: number): number {
  const { city } = KINGDOM;
  return Math.hypot((x - city.x) / city.rx, (z - city.z) / city.rz);
}

/** The streets' level: flat round the market, rising toward the crag. */
function cityLevel(x: number, z: number): number {
  const u = (x + 1030) * -0.73 + (z - 535) * -0.68;
  return KINGDOM.city.level + 10 * smoothstep(15, 135, u);
}

/** The land as the kingdom wants it. `brook`: metres from the brook, which stays as the city's canal. */
export function kingdomGround(x: number, z: number, h: number, brook: number): number {
  if (x > -760 || x < -1290 || z < 280 || z > 740) return h;
  const { hall, view, crag, ramp, way } = KINGDOM;
  const q = cityAt(x, z);
  if (q < 1.14 && x < -858) {
    let g = cityLevel(x, z);
    const c = Math.hypot(x - crag.x, z - crag.z);
    if (c < crag.r + 16) g = lerp(crag.level, g, smoothstep(crag.r, crag.r + 15, c));
    const v = Math.hypot(x - view.x, z - view.z);
    if (v < view.r + 8) g = lerp(view.level, g, smoothstep(view.r, view.r + 7, v));
    // Down from the terrace, and up to the castle.
    const down = Math.abs(z - 558);
    if (x < -896 && x > -932 && down < way.half + 4) g = lerp(lerp(view.level, KINGDOM.city.level, clamp((-900 - x) / 28, 0, 1)), g, smoothstep(way.half, way.half + 4, down));
    const [ox, oz] = offset([ramp.ax, ramp.az], [ramp.bx, ramp.bz], x, z);
    const od = Math.hypot(ox, oz);
    if (od < ramp.half + 4) {
      const len = Math.hypot(ramp.bx - ramp.ax, ramp.bz - ramp.az);
      const t = clamp(((x - ramp.ax) * (ramp.bx - ramp.ax) + (z - ramp.az) * (ramp.bz - ramp.az)) / (len * len), 0, 1);
      if (c > crag.r - 6) g = lerp(lerp(ramp.low, crag.level, t), g, smoothstep(ramp.half, ramp.half + 4, od));
    }
    h = lerp(h, g, (1 - smoothstep(1.0, 1.14, q)) * smoothstep(5, 8, brook) * (1 - smoothstep(-866, -858, x)));
  }
  // The crag stands partly outside the wall.
  const c = Math.hypot(x - crag.x, z - crag.z);
  if (q >= 1 && c < crag.r + 30) h = lerp(Math.max(h, crag.level), h, smoothstep(crag.r, crag.r + 30, c));
  const side = Math.abs(z - hall.z);
  if (x > hall.to - 6 && x < hall.from && side < hall.half + 3) {
    const floor = lerp(hall.low, hall.high, smoothstep(hall.from - 14, hall.to + 6, x)) - 0.12;
    h = lerp(floor, h, smoothstep(hall.half, hall.half + 3, side));
  }
  return h;
}

/** Built over: no plant, no grass. */
export function kingdomPaved(x: number, z: number, spare = 0): boolean {
  if (x > -760 || x < -1290 || z < 280 || z > 740) return false;
  const { hall, crag } = KINGDOM;
  if (x > hall.to - 6 && Math.abs(z - hall.z) < hall.half + 4 + spare) return true;
  return (x < -858 && cityAt(x, z) < 1.03) || Math.hypot(x - crag.x, z - crag.z) < crag.r + 4 + spare;
}

/* Blocks ----------------------------------------------------------------- */

export type Shape = 'box' | 'roof' | 'round' | 'cone';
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

export const TONE = { stone: 0xb9b6ae, roof: 0x7d8796, wall: 0xa7a49c, royal: 0xe4dccb, royalRoof: 0xc9a14a, noble: 0xb4bccb, nobleRoof: 0x5a6c9c, knights: 0xb9a79a, knightsRoof: 0x96584e, dark: 0x3b3f4a, cloth: 0xd98b35, folk: 0xf0ece2 };
export type Royal = 'ribs' | 'crown' | 'perch';

/** Everything that stands, on the ground `g`. */
export function kingdomBlocks(g: (x: number, z: number) => number, brook: (x: number, z: number) => number, royal: Royal): Block[] {
  const out: Block[] = [];
  const add = (shape: Shape, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, tone = TONE.stone): void => void out.push({ shape, x, y, z, w, h, d, yaw, tone });
  const figure = (x: number, z: number, tone = TONE.folk, y = g(x, z)): void => {
    add('round', x, y, z, 0.55, 1.45, 0.55, 0, tone);
    add('round', x, y + 1.45, z, 0.32, 0.32, 0.32, 0, tone);
  };
  const tower = (x: number, y: number, z: number, r: number, h: number, tone = TONE.wall, cap = TONE.roof): void => {
    add('round', x, y - 6, z, r * 2, h + 6, r * 2, 0, tone);
    add('cone', x, y + h, z, r * 2.5, r * 2.2, r * 2.5, 0, cap);
  };
  const rnd = mulberry32(264);

  bridge(add, tower, figure);

  // The hall through the rock.
  const { hall, view, way, crag, city } = KINGDOM;
  const long = hall.from - hall.to;
  const mid = (hall.from + hall.to) / 2;
  for (const s of [-1, 1]) {
    add('box', mid, 2, hall.z + s * (hall.half + 1.6), long, hall.roof - 2, 3.2, 0, TONE.stone);
    for (let i = 0; i < 9; i++) {
      const x = hall.from - 9 - i * 10;
      add('box', x, 2, hall.z + s * (hall.half - 0.7), 1.8, hall.roof - 2, 1.6, 0, TONE.royal);
      if (i % 2) add('box', x + 5, hall.roof - 12, hall.z + s * (hall.half - 0.5), 2.6, 10, 0.2, 0, TONE.cloth);
    }
    // Guards at the inner gate.
    for (const dx of [-2, 4]) figure(hall.to + dx, hall.z + s * 5.4, TONE.knightsRoof);
    figure(hall.from + 10, hall.z + s * 6, TONE.knightsRoof, hall.low);
  }
  add('box', mid, hall.roof, hall.z, long, 2.5, hall.half * 2 + 6.4, 0, TONE.stone);
  add('box', hall.to, 29, hall.z, 4, 14, 34, 0, TONE.wall);
  for (const s of [-1, 1]) tower(hall.to, 14, hall.z + s * 14, 5, 34);

  // The terrace's rail, open toward the street.
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const [x, z] = [view.x + Math.cos(a) * (view.r - 0.6), view.z + Math.sin(a) * (view.r - 0.6)];
    if (x > hall.to - 2 || (x < view.x && Math.abs(z - 558) < way.half + 1)) continue;
    add('box', x, view.level - 2, z, 0.6, 3.1, 3.4, -a);
  }

  // The street's bridge over the canal.
  add('box', -950, city.level - 1.2, 553, 26, 1.2, way.half * 2 + 3, 0.12, TONE.royal);
  for (const s of [-1, 1]) add('box', -950 + s * 1.1, city.level, 553 + s * (way.half + 1), 26, 1.1, 0.7, 0.12, TONE.royal);

  // The wall round the city.
  const n = 44;
  for (let i = 0; i < n; i++) {
    const at = (k: number): [number, number] => {
      const a = (k / n) * Math.PI * 2;
      return [city.x + Math.cos(a) * city.rx * 1.02, city.z + Math.sin(a) * city.rz * 1.02];
    };
    const [[ax, az], [bx, bz]] = [at(i), at(i + 1)];
    const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
    if (x > -866 || brook(x, z) < 16 || Math.hypot(x - crag.x, z - crag.z) < crag.r + 8) continue;
    const y = Math.min(g(ax, az), g(bx, bz), g(x, z));
    add('box', x, y - 5, z, Math.hypot(bx - ax, bz - az) + 1, 17, 4, -Math.atan2(bz - az, bx - ax), TONE.wall);
    if (i % 2 === 0) tower(ax, y, az, 4, 18);
  }

  squares(add, tower, figure, g);

  // Lots along the streets, two rows deep.
  const lines = [{ pts: way.pts as ReadonlyArray<readonly [number, number]>, half: way.half }, ...STREETS.map((pts) => ({ pts, half: STREET_HALF }))];
  const lots: Array<[number, number, number]> = [];
  for (const { pts, half } of lines) {
    for (const row of [0, 1]) {
      for (let k = 1; k < pts.length; k++) {
        const [[ax, az], [bx, bz]] = [pts[k - 1], pts[k]];
        const len = Math.hypot(bx - ax, bz - az);
        const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
        for (const s of [-1, 1]) {
          for (let run = 5; run < len - 2; run += 1.5) {
            const w = 8 + rnd() * 5;
            const d = 8 + rnd() * 3.5;
            const off = half + 1.2 + d / 2 + row * 14;
            const x = ax + tx * run - tz * s * off;
            const z = az + tz * run + tx * s * off;
            const r = Math.max(w, d) / 2;
            if (cityAt(x, z) > 0.95 || x > -874 || brook(x, z) < r + 8) continue;
            if (Math.hypot(x - crag.x, z - crag.z) < crag.r + 24 || Math.hypot(x - view.x, z - view.z) < view.r + 13) continue;
            if (SQUARES.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + d / 2 + 0.8)) continue;
            if (lines.some((l) => lineDistance(l.pts, x, z) < l.half + d / 2 + 0.6)) continue;
            if (lineDistance([[KINGDOM.ramp.ax, KINGDOM.ramp.az], [KINGDOM.ramp.bx, KINGDOM.ramp.bz]], x, z) < 20) continue;
            if (lots.some(([lx, lz, lr]) => Math.hypot(lx - x, lz - z) < lr + r - 0.6)) continue;
            lots.push([x, z, r]);
            const noble = Math.hypot(x + 1165, z - 555) < 78;
            const knights = !noble && Math.hypot(x + 1030, z - 400) < 78;
            const h = (noble ? 10 : 7) + rnd() * 5.5 + (half > 5 ? 2.5 : 0);
            const yaw = -Math.atan2(tz, tx);
            const y = g(x, z);
            add('box', x, y - 4, z, w, h + 4, d, yaw, noble ? TONE.noble : knights ? TONE.knights : TONE.stone);
            add('roof', x, y + h, z, w + 1, 3.4 + rnd() * 2, d + 1, yaw, noble ? TONE.nobleRoof : knights ? TONE.knightsRoof : TONE.roof);
          }
        }
      }
    }
    // Folk in the street, for the scale.
    for (let k = 1; k < pts.length; k++) {
      const [a, b] = [pts[k - 1], pts[k]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let run = 3; run < len; run += half > 5 ? 3.5 : 11) {
        const s = (rnd() - 0.5) * half * 1.6;
        const [x, z] = [a[0] + ((b[0] - a[0]) * run - (b[1] - a[1]) * s) / len, a[1] + ((b[1] - a[1]) * run + (b[0] - a[0]) * s) / len];
        if (brook(x, z) > 14) figure(x, z);
      }
    }
  }

  ROYAL[royal](add, tower);
  return out;
}

type Add = (shape: Shape, x: number, y: number, z: number, w: number, h: number, d: number, yaw?: number, tone?: number) => void;
type Tower = (x: number, y: number, z: number, r: number, h: number, tone?: number, cap?: number) => void;
type Figure = (x: number, z: number, tone?: number, y?: number) => void;

/** The larger bridge: 160 m, 22 m wide, a gatehouse at its near end and a pair of towers in the middle. */
function bridge(add: Add, tower: Tower, figure: Figure): void {
  const [from, to, z, y] = [-660, -500, 560, 7];
  add('box', (from + to) / 2, y - 1.6, z, to - from, 1.6, 22);
  for (const s of [-1, 1]) {
    add('box', (from + to) / 2, y, z + s * 10.6, to - from, 1.2, 0.8);
    for (const x of [-508, -580]) {
      tower(x, y - 4, z + s * 13.5, 4.2, x === -508 ? 22 : 30, TONE.wall, TONE.nobleRoof);
      figure(x + 6, z + s * 8, TONE.knightsRoof, y);
    }
    for (let i = 0; i < 12; i++) add('box', from + 10 + i * 13, y, z + s * 9.6, 0.5, 7, 0.5, 0, TONE.dark);
  }
  add('box', -508, y + 13, z, 5, 4, 24, 0, TONE.wall);
  for (let i = 1; i < 8; i++) add('box', from + i * 20, -14, z, 5, 19.4, 20);
}

function squares(add: Add, tower: Tower, figure: Figure, g: (x: number, z: number) => number): void {
  for (const q of SQUARES) add('round', q.x, g(q.x, q.z) - 1, q.z, 5, 1.8, 5, 0, TONE.royal);
  const [market, ranks, lists, nobles, harbour] = SQUARES;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    // Stalls, but not where the march goes.
    if (Math.abs(Math.sin(a - 0.45)) < 0.42) continue;
    const [x, z] = [market.x + Math.cos(a) * 19, market.z + Math.sin(a) * 19];
    add('box', x, g(x, z), z, 3.4, 1, 2.2, -a, TONE.knights);
    add('roof', x, g(x, z) + 2.5, z, 4, 1, 3, -a, TONE.cloth);
    figure(x + Math.cos(a) * -3, z + Math.sin(a) * -3);
  }
  // Five pillars, one for each rank, each taller than the last.
  [0xb8b8b8, 0x3d62b8, 0x76489c, 0xa93434, 0x24242a].forEach((tone, i) => {
    const a = Math.PI * (0.62 + i * 0.19);
    const [x, z] = [ranks.x + Math.cos(a) * 16, ranks.z + Math.sin(a) * 16];
    add('box', x, g(x, z) - 1, z, 2.6, 7 + i * 3, 2.6, -a, tone);
  });
  // The lists: a ring to fight and to march in, with seats.
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    if (Math.abs(Math.cos(a)) < 0.2) continue;
    for (const k of [0, 1, 2]) {
      const [x, z] = [lists.x + Math.cos(a) * (24 + k * 2.4), lists.z + Math.sin(a) * (24 + k * 2.4)];
      add('box', x, g(lists.x, lists.z) - 1, z, 2.4, 2 + k * 1.2, 6.4, -a, TONE.knights);
    }
  }
  for (let i = 0; i < 12; i++) figure(lists.x - 9 + (i % 4) * 6, lists.z - 6 + Math.floor(i / 4) * 6, TONE.knightsRoof);
  // Four noble houses, each with a tower of its own.
  for (let i = 0; i < 4; i++) {
    const a = 0.5 + i * 1.45;
    const [x, z] = [nobles.x + Math.cos(a) * 19, nobles.z + Math.sin(a) * 19];
    tower(x, g(x, z), z, 3, 19 + i * 3, TONE.noble, TONE.nobleRoof);
  }
  tower(harbour.x + 11, g(harbour.x, harbour.z), harbour.z + 8, 3.4, 24);
}

/** Three ways the royal castle could look like a dragon's home. Local frame: +f toward the city. */
const F = { x: 0.674, z: 0.739 };
const at = (f: number, s: number): [number, number] => [KINGDOM.crag.x + F.x * f + F.z * s, KINGDOM.crag.z + F.z * f - F.x * s];
const YAW = Math.atan2(F.x, F.z);

const ROYAL: Record<Royal, (add: Add, tower: Tower) => void> = {
  /** It lies curled on the rock: a long hall, ribs over it like a back, two sweeping wings, a neck. */
  ribs(add, tower) {
    const y = KINGDOM.crag.level;
    const [cx, cz] = at(-6, 0);
    add('box', cx, y - 8, cz, 26, 46, 62, YAW, TONE.royal);
    add('roof', cx, y + 38, cz, 64, 18, 28, YAW + Math.PI / 2, TONE.royalRoof);
    for (let i = 0; i < 9; i++) {
      const f = 22 - i * 7;
      const h = 44 + Math.sin((i / 8) * Math.PI) * 26;
      for (const s of [-1, 1]) {
        const [x, z] = at(f, s * 17);
        add('box', x, y - 8, z, 9, h, 2.4, YAW, TONE.royal);
        const [px, pz] = at(f, s * 15);
        add('cone', px, y + h - 8, pz, 5, 16, 3, YAW, TONE.royalRoof);
      }
    }
    // The door a dragon could walk through.
    const [dx, dz] = at(25.4, 0);
    add('box', dx, y, dz, 15, 27, 1, YAW, TONE.dark);
    const [nx, nz] = at(-32, 0);
    tower(nx, y, nz, 8, 104, TONE.royal, TONE.royalRoof);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const [x, z] = at(-4 + i * i * 0.9, s * (22 + i * 4.6));
        tower(x, y - i * 3.5, z, 3.6 - i * 0.2, 66 - i * 7, TONE.royal, TONE.royalRoof);
      }
    }
  },
  /** A crown: one vast round keep, open to the sky, in a ring of spires. */
  crown(add, tower) {
    const y = KINGDOM.crag.level;
    const [cx, cz] = at(0, 0);
    add('round', cx, y - 8, cz, 62, 40, 62, 0, TONE.royal);
    add('round', cx, y + 32, cz, 50, 26, 50, 0, TONE.royal);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const [x, z] = at(Math.cos(a) * 26, Math.sin(a) * 26);
      tower(x, y, z, 4.2, 74 + (i % 3) * 12, TONE.royal, TONE.royalRoof);
    }
    const [dx, dz] = at(30.6, 0);
    add('box', dx, y, dz, 16, 27, 2.5, YAW, TONE.dark);
  },
  /** A perch: one tower over everything, an open hall at its top and a ledge to land on. */
  perch(add, tower) {
    const y = KINGDOM.crag.level;
    const [cx, cz] = at(-8, 0);
    add('box', cx, y - 8, cz, 50, 34, 50, YAW, TONE.royal);
    add('round', cx, y, cz, 26, 104, 26, 0, TONE.royal);
    add('round', cx, y + 104, cz, 40, 3, 40, 0, TONE.royal);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      add('round', cx + Math.cos(a) * 15, y + 107, cz + Math.sin(a) * 15, 2.6, 19, 2.6, 0, TONE.royal);
    }
    add('cone', cx, y + 126, cz, 42, 40, 42, 0, TONE.royalRoof);
    const [lx, lz] = at(22, 0);
    add('box', lx, y + 102, lz, 13, 3, 26, YAW, TONE.royal);
    for (const f of [-32, 16]) for (const s of [-24, 24]) {
      const [x, z] = at(f, s);
      tower(x, y, z, 5, 58, TONE.royal, TONE.royalRoof);
    }
    const [dx, dz] = at(17.4, 0);
    add('box', dx, y, dz, 13, 22, 1, YAW, TONE.dark);
  },
};
