/**
 * What the kingdom's page draws (#265), pure: the plan of Caldrath (`kingdomPlan`) as plain lists of numbers, so that a
 * worker can make it and hand it over whole. The map has no positions of its own: a moved house moves here as well.
 */
import { kingdomPlan, KINGDOM, LOT, TONE, type KingdomPlan } from '../../world/kingdom/plan';
import { GRID, type Fields } from './paint';

/** Roofs by whom they shelter: people, crafts and taverns, nobles, villagers. */
export const ROOF = { folk: 0, craft: 1, noble: 2, village: 3 } as const;
export const CROWN_KIND = { green: 0, deep: 1, blossom: 2 } as const;
/** What a tree of the open country wears on the chart (`woods.ts`). */
export const WOOD_LOOKS = ['green', 'deep', 'cherry', 'pine-green'] as const;

/** Ways of one width: `half` metres, each line x, z, x, z … */
export interface Ways {
  half: number;
  lines: Float32Array[];
}

export interface KingdomChart {
  /** The capital's streets, and the ways out in the country. */
  streets: Ways[];
  country: Ways[];
  /** The King's Road from the first view to the capital's gate. */
  kingsRoad: Float32Array;
  /** Paved round places: x, z, radius, hole. */
  rounds: Float32Array;
  /** x, z, yaw, width, depth, `ROOF`. */
  houses: Float32Array;
  /** x, z, radius. */
  towers: Float32Array;
  /** x, z, yaw, 1 for the city's wall, 0 for the inner one. */
  gates: Float32Array;
  /** x, z, yaw, size. */
  bridges: Float32Array;
  /** x, z, radius, `CROWN_KIND`. */
  trees: Float32Array;
  /** x, z, yaw. */
  stalls: Float32Array;
  /** x, z of the stone knights along the King's Road. */
  statues: Float32Array;
  /** x, z, 1 for corn, 0 for green. */
  fields: Float32Array;
  /** x, z, radius, inner. */
  pools: Float32Array;
  /** x, z, radius, 1 for coloured cloth. */
  tents: Float32Array;
  /** x, z, yaw, length: the front's palisade, the harbour's causeway. */
  fences: Float32Array;
  /** x, z, width, length: the harbour's piers. */
  piers: Float32Array;
  /** x, z, radius: chimneys, the mill, watchtowers. */
  rounded: Float32Array;
  /** Trees of the open country, for the painting: x, z, scale, `WOOD_LOOKS`. */
  woods: Float32Array;
}

const { capital: CAP } = KINGDOM;
const fromCastle = (x: number, z: number): number => Math.hypot(x - CAP.x, z - CAP.z);

/** Ways gathered by their width, so each width is one stroke. */
function byWidth(ways: ReadonlyArray<{ pts: ReadonlyArray<readonly [number, number]>; half: number }>): Ways[] {
  const out = new Map<number, Float32Array[]>();
  for (const { pts, half } of ways) {
    const line = Float32Array.from(pts.flat());
    const known = out.get(half);
    if (known) known.push(line);
    else out.set(half, [line]);
  }
  return [...out].map(([half, lines]) => ({ half, lines }));
}

export function chartOf(plan: KingdomPlan): KingdomChart {
  const streets: Array<{ pts: Array<[number, number]>; half: number }> = [];
  const country: typeof streets = [];
  const rounds: number[] = [];
  let kingsRoad = new Float32Array();
  for (const p of plan.paving) {
    if ('r' in p) {
      rounds.push(p.x, p.z, p.r, p.hole ?? 0);
      continue;
    }
    const pts = p.pts.map(([x, z]): [number, number] => [x, z]);
    const middle = pts[Math.floor(pts.length / 2)];
    if (p.half === KINGDOM.roadHalf && fromCastle(...pts[0]) > CAP.r + 100) kingsRoad = Float32Array.from(pts.flat());
    else (fromCastle(...middle) < CAP.r + 4 ? streets : country).push({ pts, half: p.half });
  }

  const houses: number[] = [];
  const towers: number[] = [];
  const gates: number[] = [];
  const bridges: number[] = [];
  const trees: number[] = [];
  const stalls: number[] = [];
  const statues: number[] = [];
  const woods: number[] = [];
  const fences: number[] = [];
  const piers: number[] = [];
  const rounded: number[] = [];
  for (const { name, x, z, yaw, size } of plan.city) {
    const lot = LOT[name];
    // A noble's lot has a garden before the house.
    if (lot) houses.push(x, z, yaw, lot.w, Math.min(lot.front, lot.back) * 2, name === 'cd-noble' ? ROOF.noble : name === 'cd-craft' || name === 'cd-tavern' ? ROOF.craft : ROOF.folk);
    else if (name === 'cd-walltower') towers.push(x, z, 5.2 * size);
    else if (name === 'cd-citygate' || name === 'cd-ringgate') gates.push(x, z, yaw, name === 'cd-citygate' ? 1 : 0);
    // The harbour's three piers, each from its head back to the quay; the causeway's pieces, turned; the lighthouse.
    else if (name === 'cd-pier-end') piers.push(x, z - 18, 6, 48);
    else if (name === 'cd-pier' && Math.abs(Math.sin(yaw)) > 0.1) fences.push(x, z, yaw - Math.PI / 2, 12);
    else if (name === 'cd-lighthouse') rounded.push(x, z, 7);
    else if (name === 'cd-bridge') bridges.push(x, z, yaw, size);
    else if (name.startsWith('cd-tree-') || name.startsWith('cd-cypress')) {
      const kind = /tree-[ch]/.test(name) ? CROWN_KIND.blossom : /tree-[aeg]/.test(name) ? CROWN_KIND.green : CROWN_KIND.deep;
      if (fromCastle(x, z) > CAP.r + 14) woods.push(x, z, size * 0.8, name.startsWith('cd-cypress') ? 3 : kind);
      else trees.push(x, z, 2.9 * size, kind);
    }
    else if (/^cd-(stall-|armoury|feast|regalia)/.test(name)) stalls.push(x, z, yaw);
    else if (name.startsWith('cd-knight-') && fromCastle(x, z) > CAP.r && x < KINGDOM.view.x - 25) statues.push(x, z);
  }

  const fields: number[] = [];
  const tents: number[] = [];
  let row = 0;
  for (const b of plan.blocks) {
    if (fromCastle(b.x, b.z) < CAP.r + 14) continue;
    if (b.shape === 'roof') houses.push(b.x, b.z, b.yaw, b.w - 1, b.d - 1, ROOF.village);
    else if (b.shape === 'cone' && (b.tone === TONE.folk || b.tone === TONE.cloth)) tents.push(b.x, b.z, b.w / 2, b.tone === TONE.cloth ? 1 : 0);
    else if (b.shape === 'box' && (b.tone === TONE.field || b.tone === TONE.leaf) && b.w === 20) {
      // A field is seven rows; its fourth lies in the middle.
      if (row++ % 7 === 3) fields.push(b.x, b.z, b.tone === TONE.field ? 1 : 0);
    } else if (b.shape === 'box' && b.tone === TONE.trunk) fences.push(b.x, b.z, b.yaw, b.w);
    // A tower's shaft, not the ring on its top.
    else if (b.shape === 'round' && b.h > 10) rounded.push(b.x, b.z, b.w / 2);
  }
  const f32 = (list: number[]): Float32Array => Float32Array.from(list);
  return {
    streets: byWidth(streets),
    country: byWidth(country),
    kingsRoad,
    rounds: f32(rounds),
    houses: f32(houses),
    towers: f32(towers),
    gates: f32(gates),
    bridges: f32(bridges),
    trees: f32(trees),
    stalls: f32(stalls),
    statues: f32(statues),
    fields: f32(fields),
    pools: f32(plan.pools.flatMap((p) => [p.x, p.z, p.r, p.inner])),
    tents: f32(tents),
    fences: f32(fences),
    piers: f32(piers),
    rounded: f32(rounded),
    woods: f32(woods),
  };
}

/** Heights sampled for the painting: what the plan is laid on. */
export interface HeightGrid {
  height: Float32Array;
  n: number;
  rows: number;
  step: number;
  x0: number;
  z0: number;
}

export const gridOf = ({ height, n, rows, sheet }: Fields): HeightGrid => ({ height, n, rows, step: GRID, x0: sheet.x0, z0: sheet.z0 });

/** The kingdom's page before its painting: heights, coast and colours of its land, and the plan laid on it. */
export interface Survey {
  land: Pick<Fields, 'height' | 'coast' | 'tint'>;
  chart: KingdomChart;
  /** The whole page's ground, painted (RGBA); null where there is no other core for it. */
  ground: Uint8ClampedArray<ArrayBuffer> | null;
}

export function kingdomChart(g: HeightGrid): KingdomChart {
  const ground = (x: number, z: number): number => {
    const gx = Math.min(g.n - 1.001, Math.max(0, (x - g.x0) / g.step));
    const gz = Math.min(g.rows - 1.001, Math.max(0, (z - g.z0) / g.step));
    const [i, j] = [gx | 0, gz | 0];
    const [fx, fz] = [gx - i, gz - j];
    const o = j * g.n + i;
    const a = g.height[o] + (g.height[o + 1] - g.height[o]) * fx;
    const b = g.height[o + g.n] + (g.height[o + g.n + 1] - g.height[o + g.n]) * fx;
    return a + (b - a) * fz;
  };
  return chartOf(kingdomPlan(ground, 'built'));
}
