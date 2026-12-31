import { clamp, lerp, mulberry32, smoothstep } from '../noise';
import { walkOf, type Person, type Who } from './people';
import type { Paving, Stand } from './plan';

/** The floor lies this much over the land; the land itself is drawn lower under it (`FloorMap`). Whoever stands on the land stands on the stones. */
export const LAID = 0.02;

/**
 * Caldrath's harbour town (#279) as pure numbers: the land under it, what stands there, who works there. The models come
 * from caldrath_{harbour,boats,lighthouse}.py. Places are counted from the town's middle: `dx` east, `dz` toward the sea.
 */
export const HARBOUR = {
  x: -1690,
  z: 968,
  /** What one stands on, metres over the sea. */
  deck: 2.2,
  /** The quay's wall: how far east and west it runs, and where it looks at the sea. */
  half: 66,
  line: 118,
  /** Three piers, each three pieces and a head; between two bollards of the quay. */
  piers: [-42, 6, 54],
  /** The causeway runs on from the quay's east end, `yaw` its way (0 = +z). */
  causeway: { x: 66.5, z: 111.5, yaw: (58 * Math.PI) / 180, pieces: 3 },
} as const;

type P2 = readonly [number, number];
type Ground = (x: number, z: number) => number;
const PIECE = 12;
/** From the lighthouse's middle to its stair's foot. */
const STAIR_FOOT = 13.2;

/** Along the causeway `f` metres, `s` beside it. */
const causeway = (f: number, s = 0): [number, number] => {
  const { x, z, yaw } = HARBOUR.causeway;
  const [c, d] = [Math.cos(yaw), Math.sin(yaw)];
  return [x + d * f + c * s, z + c * f - d * s];
};
const LONG = HARBOUR.causeway.pieces * PIECE;
/** The lighthouse's middle, from the town's. */
export const LIGHT = causeway(LONG + STAIR_FOOT);

/** The streets: down from the square to the quay, and one across behind the first row. */
const LANES: ReadonlyArray<P2[]> = [
  [[-42, 102], [-41, 60], [-33, 30], [-8, 5]],
  [[6, 102], [5, 59], [0, 0]],
  [[48, 102], [46, 62], [35, 30], [8, 5]],
  [[-84, 66], [-41, 60], [5, 59], [46, 62], [82, 62]],
];

const away = (pts: readonly P2[], x: number, z: number): number => {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [[ax, az], [bx, bz]] = [pts[i - 1], pts[i]];
    const [ex, ez] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return d;
};

/** The land: level behind the quay, just under its floor, and deep water before it, where the shore was a shallow beach. */
export function harbourGround(x: number, z: number, h: number): number {
  const [dx, dz] = [x - HARBOUR.x, z - HARBOUR.z];
  if (dz < 66 || dz > 260 || Math.abs(dx) > 150) return h;
  const over = Math.max(0, Math.abs(dx) - HARBOUR.half);
  if (dz < 130) h = lerp(h, lerp(4, HARBOUR.deck - LAID, smoothstep(70, 100, dz)), smoothstep(66, 74, dz) * (1 - smoothstep(0, 15, over)));
  // Under the quay's own floor the bank falls away; beside it the more gently the farther off.
  const deep = smoothstep(115.4, HARBOUR.line + over * 1.3, dz) * (1 - smoothstep(16, 52, over)) * (1 - smoothstep(190, 260, dz));
  return deep > 0 ? Math.min(h, lerp(h, -4.6, deep)) : h;
}

/** Built over: quay and streets. */
export function harbourPaved(x: number, z: number, spare = 0): boolean {
  const [dx, dz] = [x - HARBOUR.x, z - HARBOUR.z];
  if (Math.abs(dx) > 100 + spare || dz < -14 - spare || dz > 124 + spare) return false;
  return (dz > 88 - spare && Math.abs(dx) < HARBOUR.half + 3 + spare) || Math.hypot(dx, dz) < 12 + spare || LANES.some((l) => away(l, dx, dz) < 3.2 + spare);
}

/** Height of the stone one stands on over the water or at its edge: quay, piers, causeway; without any: null. */
export function harbourDeck(x: number, z: number): number | null {
  const [dx, dz] = [x - HARBOUR.x, z - HARBOUR.z];
  if (dz < 100 || dz > 170 || Math.abs(dx) > 125) return null;
  const { deck, half, line, piers, causeway: way } = HARBOUR;
  if (Math.abs(dx) <= half && dz >= 115 && dz <= line + 0.4) return deck;
  if (dz > line && piers.some((p) => Math.abs(dx - p) < (dz > line + 37 && dz < line + 47 ? 4.6 : 3.1)) && dz < line + 48.2) return deck;
  const [s, c] = [Math.sin(way.yaw), Math.cos(way.yaw)];
  const [ex, ez] = [dx - way.x, dz - way.z];
  const f = ex * s + ez * c;
  return f > 0 && f < LONG + 0.4 && Math.abs(ex * c - ez * s) < 3.1 ? deck : null;
}

/** Each house's lot, as `LOT` in plan.ts. */
export const HARBOUR_LOT = {
  'cd-harbour-a': { w: 9, front: 4.6, back: 4.6 },
  'cd-harbour-b': { w: 6.6, front: 5, back: 5 },
  // With the racks of drying fish at its side.
  'cd-harbour-c': { w: 14.8, front: 3.8, back: 3.8 },
} as const;

/** Along the first row, from the west: what looks at the sea. */
const ROW: ReadonlyArray<readonly [from: number, to: number, names: readonly string[]]> = [
  [-72, -46, ['cd-harbour-c', 'cd-harbour-a']],
  [-38.6, 2.6, ['cd-harbour-b', 'cd-harbour-a', 'cd-harbour-b', 'cd-common-h', 'cd-harbour-b']],
  [9.4, 44.6, ['cd-harbour-a', 'cd-harbour-b', 'cd-common-h', 'cd-harbour-b']],
  [51.4, 66, ['cd-harbour-b', 'cd-common-e']],
];
/** Behind it, by turns. */
const BEHIND = ['cd-common-a', 'cd-harbour-c', 'cd-common-h', 'cd-harbour-b', 'cd-common-f', 'cd-common-e', 'cd-harbour-c', 'cd-common-b'] as const;

/** The whole town. `lot`: how large a house's ground is. */
export function harbourTown(g: Ground, lot: (name: string) => { w: number; front: number; back: number }, city: Stand[], paving: Paving[], people: Person[]): void {
  const rnd = mulberry32(279);
  const { deck, half, line, piers } = HARBOUR;
  const at = (dx: number, dz: number): [number, number] => [HARBOUR.x + dx, HARBOUR.z + dz];
  const put = (name: string, dx: number, dz: number, yaw: number, y?: number, size = 1): void => {
    const [x, z] = at(dx, dz);
    city.push({ name, x, y: y ?? g(x, z) + LAID, z, yaw, size });
  };
  paving.push({ x: HARBOUR.x, z: HARBOUR.z, r: 11 });
  for (const pts of LANES) paving.push({ pts: pts.map(([x, z]) => at(x, z)), half: 2.8 });
  // The quay's stones, up to the floor of the wall's own pieces.
  paving.push({ pts: [at(-half, 108), at(half, 108)], half: 7.05 });

  // The waterfront. Two stairs down to the water, for the small boats.
  for (let i = 0; i < 11; i++) put(i === 3 || i === 7 ? 'cd-quay-steps' : 'cd-quay', (i - 5) * PIECE, line, 0, deck);
  for (const p of piers) {
    for (let i = 0; i < 3; i++) put('cd-pier', p, line + 6 + i * PIECE, i % 2 ? Math.PI : 0, deck);
    put('cd-pier-end', p, line + 42, 0, deck);
    for (const [z, s] of [[3, -2.45], [15, 2.45], [27, -2.45]]) put('cd-lamp', p + s, line + z, 0, deck, 0.95);
  }
  const { yaw, pieces } = HARBOUR.causeway;
  for (let i = 0; i < pieces; i++) put('cd-pier', ...causeway(6 + i * PIECE), yaw + (i % 2 ? Math.PI : 0), deck);
  for (const [f, s] of [[3, -2.45], [15, 2.45], [27, -2.45]]) put('cd-lamp', ...causeway(f, s), yaw, deck, 0.95);
  put('cd-lighthouse', ...LIGHT, yaw, deck);

  // Houses.
  const lots: Array<[number, number, number]> = [];
  const house = (name: string, dx: number, dz: number, look: number): void => {
    const { front, back, w } = lot(name);
    const [x, z] = at(dx, dz);
    const y = Math.max(g(x + Math.sin(look) * front, z + Math.cos(look) * front), g(x, z) - 0.8) + LAID;
    city.push({ name, x, y, z, yaw: look, size: 1 });
    lots.push([dx, dz, Math.max(w, front + back) / 2]);
  };
  for (const [from, to, names] of ROW) {
    const gap = (to - from - names.reduce((sum, n) => sum + lot(n).w, 0)) / names.length;
    let x = from + gap / 2;
    for (const name of names) {
      const { w, front } = lot(name);
      // No two fronts on one line.
      house(name, x + w / 2, 100.4 - front - rnd() * 0.7, 0);
      x += w + gap;
    }
  }
  let n = 0;
  for (const pts of [LANES[3], LANES[0], LANES[2], LANES[1]]) {
    for (let i = 1; i < pts.length; i++) {
      const [[ax, az], [bx, bz]] = [pts[i - 1], pts[i]];
      const long = Math.hypot(bx - ax, bz - az);
      const [tx, tz] = [(bx - ax) / long, (bz - az) / long];
      for (const s of [-1, 1]) {
        for (let run = 2; run < long - 4; ) {
          const name = BEHIND[n % BEHIND.length];
          const { w, front } = lot(name);
          const off = front + 3.5 + rnd() * 0.8;
          const [dx, dz] = [ax + tx * (run + w / 2) - tz * s * off, az + tz * (run + w / 2) + tx * s * off];
          const room = Math.max(w / 2, front) + 3;
          if (dz > 84 || Math.hypot(dx, dz) < 18 || LANES.some((l) => away(l, dx, dz) < (l === pts ? front + 3.2 : room)) || lots.some(([x, z, r]) => Math.hypot(x - dx, z - dz) < r + w / 2 + 0.2)) {
            run += 2;
            continue;
          }
          house(name, dx, dz, Math.atan2(tz * s, -tx * s));
          run += w + 0.8 + rnd() * 2.4;
          n++;
        }
      }
    }
  }

  // The fish market: two rows that look at each other.
  const market: Array<[number, number, number]> = [[-34, 104, 0], [-27.4, 104, 0], [-20.8, 104, 0], [-34, 111.7, Math.PI], [-27.4, 111.7, Math.PI], [-20.8, 111.7, Math.PI]];
  for (const [dx, dz, look] of market) put('cd-fishstall', dx, dz, look);
  // The crane, its load over the water; what it has lifted out.
  put('cd-crane', 33, 112.6, 0);
  for (const [dx, dz, look] of [[27.2, 112.6, 0.3], [38.8, 110.6, 2.2], [60.5, 104.5, -1.2], [-10, 103.4, 0.1]] as const) put('cd-cargo', dx, dz, look);
  // Nets hung up to dry, clear of the market.
  for (const [dx, dz, look] of [[-61, 108.6, 1.35], [-54, 110.6, 1.7], [17, 104, 0.1], [57, 111.2, 1.5]] as const) put('cd-nets', dx, dz, look);
  for (const [dx, dz] of [[-4.5, 112.5], [12.4, 113], [45.5, 113]] as const) put('cd-yard-seat', dx, dz, 0);
  put('cd-yard-wares', -13.6, 112.4, 0.4);
  put('cd-yard-wares', 45.4, 103, 0);
  for (const dx of [-64, -49.6, -14.8, 0.4, 20.6, 41.4, 47.6, 64]) put('cd-lamp', dx, 114.4, Math.PI / 2, undefined, 0.95);
  for (const dx of [-45.6, -7, 9.4, 44.6]) put('cd-lamp', dx, 101.8, Math.PI / 2, undefined, 0.95);
  for (const [dx, dz] of [[-37.6, 82], [1.8, 80], [50.4, 82], [-36, 44], [8.4, 38], [35.4, 45], [-60, 66.4], [-20, 64], [24, 64.6], [64, 66], [-9, 8], [9, -8]]) put('cd-lamp', dx, dz, 0, undefined, 0.9);
  put('cd-tree-f', 0, 0, 0.7, undefined, 0.85);
  for (const [dx, dz] of [[4.4, 3.4], [-4.4, 3.4], [0, -5.6]]) put('cd-yard-seat', dx, dz, Math.atan2(dx, dz));
  // Green in the yards between the rows.
  for (let i = 0, set = 0; i < 400 && set < 30; i++) {
    const [dx, dz] = [-80 + rnd() * 160, 14 + rnd() * 76];
    if (LANES.some((l) => away(l, dx, dz) < 4.6) || lots.some(([x, z, r]) => Math.hypot(x - dx, z - dz) < r + 2.4)) continue;
    const kind = rnd();
    put(kind < 0.3 ? 'cd-tree-a' : kind < 0.5 ? 'cd-tree-d' : kind < 0.62 ? 'cd-cypress-a' : kind < 0.72 ? 'cd-tree-c' : 'cd-bush-a', dx, dz, rnd() * 6, undefined, 0.7 + rnd() * 0.4);
    lots.push([dx, dz, 1.4]);
    set++;
  }

  folk(at, people, market);
}

const TOWN: readonly Who[] = ['man', 'woman', 'man2', 'woman2'];
/** Most fish is sold in the evening, when the boats are home. */
const BUSY = [17.5, 21.5] as const;

function folk(at: (dx: number, dz: number) => [number, number], people: Person[], market: ReadonlyArray<readonly [number, number, number]>): void {
  const rnd = mulberry32(2790);
  const pick = (): Who => TOWN[Math.floor(rnd() * TOWN.length)];
  const y = HARBOUR.deck + 0.02;
  let n = 0;
  const add = (dx: number, dz: number, yaw: number, hours: readonly [number, number] | undefined, who: Who = pick(), more: Partial<Person> = {}): void => {
    const [x, z] = at(dx, dz);
    people.push({ who, x, z, y, yaw, hours, seed: 27900 + n++, ...more });
  };
  market.forEach(([dx, dz, look], i) => {
    const f = Math.cos(look);
    add(dx + 0.3, dz - f * 0.75, look, [6, 21.5], undefined, { sells: true });
    if (i % 2 === 0) add(dx - 0.6, dz + f * 2.1, look + Math.PI + 0.2, [7, 20]);
    add(dx + 0.7, dz + f * 2.05, look + Math.PI - 0.2, BUSY);
    if (i % 3 !== 1) add(dx - 1.5, dz + f * 2.3, look + Math.PI + 0.5, BUSY);
  });
  // By the crane and its load; at the nets; watchers at the piers' heads.
  for (const [dx, dz, yaw] of [[35.8, 114.4, -0.6], [29.6, 114.8, 0.8], [28.6, 110.6, 0.5], [37.2, 109.2, 0.8]] as const) add(dx, dz, yaw, [6.5, 18.5]);
  for (const [dx, dz, yaw] of [[-59.6, 107.6, -1.6], [-52.7, 111.4, -1.5], [16.2, 105.7, Math.PI], [55.6, 110.4, 1.5]] as const) add(dx, dz, yaw, [6.5, 19.5]);
  for (const [dx, dz, yaw] of [[-45.6, 160.6, -1.4], [9.6, 161, 1.2], [4, 163.2, 0.1], [57.4, 159.4, 1.5]] as const) add(dx, dz, yaw, [5.5, 20.5]);
  add(-9.2, 112.4, 0.1, [8, 19]);
  add(-8.3, 112.7, -0.6, [8, 19]);
  for (const s of [-2.2, 2.2]) add(...causeway(1, s), HARBOUR.causeway.yaw + Math.PI, undefined, 'guard');
  // Up and down the quay, out on the piers, to the lighthouse and back, down the lanes.
  const walk = (pts: ReadonlyArray<P2>, many: number, crew?: Who): void => {
    for (let i = 0; i < many; i++) {
      const [dx, dz] = pts[0];
      const s = (rnd() - 0.5) * 1.6;
      const way = walkOf(pts.map(([a, b]): P2 => at(a + s, b + s)), 1 + rnd() * 0.4, 4 + rnd() * 12, rnd() * 400);
      add(dx, dz, 0, crew ? undefined : ([[5.5, 19], [7, 21], [9, 23]] as const)[Math.floor(rnd() * 3)], crew, { walk: way, y: undefined });
    }
  };
  walk([[-62, 105.3], [-46, 106], [-38.5, 107.8], [-17, 107.8], [-6, 108.4], [18, 109.6], [25, 107], [44, 106.6], [62, 108]], 6);
  walk([[64, 107], [40, 106], [24, 107.4], [2, 108.4], [-14, 107.7]], 4);
  walk([[62, 107.6], [2, 108.8], [-16, 107.8], [-40, 107.8], [-62, 105]], 1, 'guard');
  for (const p of HARBOUR.piers) walk([[p, 104], [p, 118], [p + 0.6, 140], [p + 0.4, 155]], 2);
  walk([[50, 108], [64, 110], causeway(2), causeway(LONG - 2)], 3);
  walk([[-42, 100], [-41, 60], [-33, 30], [-12, 8]], 2);
  walk([[6, 100], [5, 59], [3, 16]], 3);
  walk([[48, 100], [46, 62], [35, 30], [12, 8]], 2);
  walk([[-76, 64], [-41, 60], [5, 59], [46, 62], [76, 62]], 4);
}
