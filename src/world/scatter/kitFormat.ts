/**
 * What a kit model is to the scatter (#20). The file itself is floraFormat.ts.
 * Every vertex carries RGBA8 "paint":
 *
 *   r = shade (0 light … 255 dark)
 *   g = ramp: 0 foliage, 64 glow, 128 bark, 192 mushroom skin, 255 stone
 *   b = sway weight (0 rooted … 255 canopy tip)
 */
export type KitKind = 'tree' | 'bush' | 'rock';

export interface KitLod {
  /** First vertex in the shared arrays. */
  start: number;
  /** Vertex count (a multiple of 3). */
  count: number;
}

export interface KitAsset {
  id: string;
  kind: KitKind;
  /** Height above the pivot (m). */
  height: number;
  /** Largest horizontal reach from the pivot (m). */
  radius: number;
  /** LOD0 full, LOD1 simplified, LOD2 far proxy. */
  lods: KitLod[];
}

export const RAMP_FOLIAGE = 0;
export const RAMP_BARK = 128;
export const RAMP_STONE = 255;
