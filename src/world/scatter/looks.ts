import * as THREE from 'three';
import type { RegionId } from '../regions';
import type { ScatterKind } from './rules';

/**
 * What the scattered plants and stones wear (#128): one row of colours per
 * look, read by the scatter material. Mirrors `LOOKS` in
 * assets-src/blender/world/plants.py and the palettes of its scenes.
 */
export interface Look {
  /** Leaf spray: 0 broad leaves, 1 blossom, 2 maple, 3 pine, 4 willow, 7 a leafy twig (#240). */
  spray: number;
  /** Shade or underside, body, lit top. */
  lo: number;
  mid: number;
  hi: number;
  /** What lies on top of it (moss, snow) and how much (0–1). */
  top?: [number, number];
  bark?: [number, number];
  glow?: number;
}

const BARK: [number, number] = [0x8a5f4c, 0x4a3038];
const BARK_CHERRY: [number, number] = [0x75505a, 0x3b2532];
const BARK_NIGHT: [number, number] = [0x3c6e8a, 0x16304e];
const STEM: [number, number] = [0xbfe0f6, 0x5a86c8];

export const LOOKS = {
  green: { spray: 7, lo: 0x174a2e, mid: 0x3f7a30, hi: 0xa6c848, bark: BARK },
  deep: { spray: 7, lo: 0x113b31, mid: 0x2a6336, hi: 0x74a245, bark: BARK },
  lime: { spray: 7, lo: 0x23562f, mid: 0x5b8f33, hi: 0xbdd454, bark: BARK },
  cherry: { spray: 1, lo: 0xf08db4, mid: 0xffbdd3, hi: 0xffeaf1, bark: BARK_CHERRY },
  'cherry-pale': { spray: 1, lo: 0xf5a6c6, mid: 0xffd6e3, hi: 0xfff8f9, bark: BARK_CHERRY },
  'cherry-deep': { spray: 1, lo: 0xe06a9c, mid: 0xfb9abf, hi: 0xffd3e2, bark: BARK_CHERRY },
  maple: { spray: 2, lo: 0x8e2032, mid: 0xdb4a2a, hi: 0xffa23e, bark: BARK },
  amber: { spray: 2, lo: 0xa8461e, mid: 0xee8a2a, hi: 0xffd05a, bark: BARK },
  palm: { spray: 7, lo: 0x1f7a4a, mid: 0x4fb84a, hi: 0xc4e65a, bark: [0xc9a67c, 0x7a5a48] },
  gold: { spray: 7, lo: 0xa85a1e, mid: 0xeda62e, hi: 0xffe07a, bark: BARK },
  elder: { spray: 7, lo: 0xb8641c, mid: 0xf4b636, hi: 0xffe98e, bark: [0xb08a68, 0x5a3f42], top: [0x86b84a, 0.7] },
  mystic: { spray: 7, lo: 0x0e3e60, mid: 0x1c7a86, hi: 0x55d6b8, bark: BARK_NIGHT },
  'mystic-blue': { spray: 7, lo: 0x123a6e, mid: 0x1f6aa0, hi: 0x4fc3d6, bark: BARK_NIGHT },
  umbrella: { spray: 7, lo: 0x113c33, mid: 0x2a623b, hi: 0x74a048, bark: [0x96705e, 0x4c3438] },
  parasol: { spray: 7, lo: 0x304c2c, mid: 0x557b3a, hi: 0xa9c05a, bark: [0x9a8878, 0x5c4e48] },
  // #239: the same greens seen through sea air: no shade goes black.
  'coast-green': { spray: 7, lo: 0x304a28, mid: 0x567a38, hi: 0xabc05a, bark: [0xb29c84, 0x6c5c53] },
  'coast-deep': { spray: 7, lo: 0x273e28, mid: 0x426338, hi: 0x8aa550, bark: [0xab967f, 0x68594f] },
  birch: { spray: 7, lo: 0x2a5a30, mid: 0x629036, hi: 0xbccc56, bark: [0xe9e4da, 0x8c8a94] },
  pine: { spray: 3, lo: 0x12323f, mid: 0x1f5a5c, hi: 0x4f9c86, bark: BARK },
  'pine-green': { spray: 3, lo: 0x0f3532, mid: 0x25593f, hi: 0x6a944e, bark: BARK },
  'pine-snow': { spray: 3, lo: 0x123064, mid: 0x3a6fa4, hi: 0xeaf4ff, top: [0xffffff, 0.75], bark: [0x5a5f7c, 0x2a2f4e] },
  'bush-snow': { spray: 7, lo: 0x2c4f86, mid: 0x86b0da, hi: 0xf4f9ff, top: [0xffffff, 0.6], bark: BARK },
  // Stone: creases, body, worn edges, and what grows on top.
  granite: { spray: 0, lo: 0x6d7088, mid: 0xa6a4ae, hi: 0xe6dfd6, top: [0x74b83c, 0.95] },
  sandstone: { spray: 0, lo: 0x7a6470, mid: 0xb89c88, hi: 0xf1ddbe, top: [0x86b545, 0.9] },
  'stone-autumn': { spray: 0, lo: 0x6a5a72, mid: 0xa08c90, hi: 0xe8cfb4, top: [0xb8963a, 0.8] },
  'stone-night': { spray: 0, lo: 0x2a4a72, mid: 0x5784a0, hi: 0xa6d6da, top: [0x35b08e, 0.95] },
  'stone-snow': { spray: 0, lo: 0x2f3f7e, mid: 0x5f78b4, hi: 0xb4cbee, top: [0xf6faff, 1] },
  // Glowcaps: cap from crown to rim, gills and spots.
  'cap-blue': { spray: 0, lo: 0x1740c8, mid: 0x2a68e6, hi: 0x4fb2ff, bark: STEM, glow: 0x5ff0ff },
  'cap-violet': { spray: 0, lo: 0x5a22b8, mid: 0x7f42da, hi: 0xbf7dff, bark: [0xd8c8fa, 0x7a68c8], glow: 0xe08cff },
  'cap-teal': { spray: 0, lo: 0x067c78, mid: 0x14aa92, hi: 0x3cecba, bark: STEM, glow: 0x86ffd8 },
  'cap-red': { spray: 0, lo: 0xb02a2a, mid: 0xd8573f, hi: 0xf08a5a, bark: [0xf1e2c4, 0xb89a7a], glow: 0x3a2a20 },
} satisfies Record<string, Look>;

export type LookId = keyof typeof LOOKS;

/** Which looks grow where; repeats make one commoner. */
export const REGION_LOOKS: Record<RegionId, Record<ScatterKind, LookId[]>> = {
  amberfall: { tree: ['deep'], bush: ['deep'], rock: ['granite'], mushroom: ['cap-red'] },
  'halo-fields': { tree: ['green', 'lime', 'deep'], bush: ['green', 'lime', 'cherry-pale', 'deep'], rock: ['granite', 'sandstone'], mushroom: ['cap-red'] },
  'long-green': { tree: ['green', 'lime', 'green', 'deep'], bush: ['green', 'lime', 'deep'], rock: ['granite', 'sandstone'], mushroom: ['cap-red'] },
  'sundered-spires': { tree: ['green', 'amber', 'deep'], bush: ['lime', 'green'], rock: ['sandstone', 'granite'], mushroom: ['cap-red'] },
  whisperwood: { tree: ['mystic', 'mystic', 'mystic-blue'], bush: ['mystic-blue', 'mystic'], rock: ['stone-night'], mushroom: ['cap-blue', 'cap-teal', 'cap-violet', 'cap-teal'] },
  glasswater: { tree: ['cherry', 'cherry-pale', 'cherry', 'cherry-deep', 'cherry-pale', 'green'], bush: ['cherry', 'green', 'cherry-pale', 'lime'], rock: ['granite'], mushroom: ['cap-red'] },
  'pale-steppe': { tree: ['pine-snow'], bush: ['bush-snow'], rock: ['stone-snow'], mushroom: ['cap-blue'] },
  emberwick: { tree: ['maple', 'amber', 'gold', 'maple', 'amber'], bush: ['maple', 'amber', 'gold', 'deep'], rock: ['stone-autumn'], mushroom: ['cap-red'] },
  beach: { tree: ['palm'], bush: ['lime', 'green'], rock: ['sandstone'], mushroom: ['cap-red'] },
  'flower-hills': { tree: ['coast-green', 'coast-deep'], bush: ['coast-deep', 'coast-green', 'coast-deep'], rock: ['granite'], mushroom: ['cap-red'] },
  'hot-springs': { tree: ['green', 'cherry-pale', 'lime'], bush: ['green', 'cherry-pale'], rock: ['granite'], mushroom: ['cap-red'] },
  'cloudsea-peaks': { tree: ['amber', 'maple', 'gold'], bush: ['amber', 'gold', 'lime'], rock: ['sandstone'], mushroom: ['cap-red'] },
  mountains: { tree: ['pine-green', 'pine', 'pine-green'], bush: ['deep'], rock: ['granite'], mushroom: ['cap-red'] },
};

const IDS = Object.keys(LOOKS) as LookId[];
export const lookRow = (id: LookId): number => IDS.indexOf(id);
export const LOOK_COLUMNS = 8;

/** Columns: lo + spray, mid, hi, top + amount, bark light, bark deep, glow. */
export function looksTexture(): THREE.DataTexture {
  const data = new Float32Array(LOOK_COLUMNS * IDS.length * 4);
  const c = new THREE.Color();
  IDS.forEach((id, row) => {
    const look: Look = LOOKS[id];
    const put = (col: number, hex: number, a = 1): void => {
      c.set(hex);
      data.set([c.r, c.g, c.b, a], (row * LOOK_COLUMNS + col) * 4);
    };
    put(0, look.lo, look.spray);
    put(1, look.mid);
    put(2, look.hi);
    put(3, look.top?.[0] ?? 0, look.top?.[1] ?? 0);
    put(4, (look.bark ?? BARK)[0]);
    put(5, (look.bark ?? BARK)[1]);
    put(6, look.glow ?? 0);
  });
  const t = new THREE.DataTexture(data, LOOK_COLUMNS, IDS.length, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
