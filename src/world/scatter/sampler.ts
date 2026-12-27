import { onPier } from '../anime/sites';
import { regionAt } from '../regions';
import type { Terrain } from '../Terrain';
import { islandness, LAKE } from '../Terrain';
import type { ScatterSampler } from './rules';


/** What already stands in the valley, as plain numbers: they go to another thread (#217). */
export interface Obstacles {
  /** Set-piece sites left open. */
  sites: ReadonlyArray<{ x: number; z: number; r: number }>;
  solids: ReadonlyArray<{ x: number; z: number; radius: number }>;
  bases: ReadonlyArray<{ x: number; z: number; r: number }>;
  props: ReadonlyArray<{ x: number; z: number; r: number }>;
  /** Discs of ground held for scenery (`Terrain.protect`). */
  held: ReadonlyArray<readonly [number, number, number, number]>;
}

/** What the scatter asks of the valley. */
export function landSampler(t: Terrain, { sites, solids, bases, props }: Obstacles): ScatterSampler {
  return {
    height: (x, z) => t.baseHeightAt(x, z),
    water: (x, z, margin) => t.waterMask(x, z, margin),
    path: (x, z) => t.pathEdge(x, z),
    blocked: (x, z, r) => {
      if (onPier(x, z, r + 3)) return true;
      for (const s of sites) if (Math.hypot(x - s.x, z - s.z) < s.r + r) return true;
      for (const s of solids) if (Math.hypot(x - s.x, z - s.z) < s.radius * 1.15 + r) return true;
      for (const b of bases) if (Math.hypot(x - b.x, z - b.z) < b.r + r + 1.5) return true;
      for (const p of props) if (Math.hypot(x - p.x, z - p.z) < p.r + r + 2.5) return true;
      return t.isProtected(x, z, r);
    },
    region: (x, z) => regionAt(x, z).id,
    island: (x, z) => islandness(x, z, LAKE),
  };
}
