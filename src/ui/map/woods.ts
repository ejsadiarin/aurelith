/**
 * The map's trees (#137), pure: the trees the world really holds (the scatter's
 * placements), thinned to what a chart can show. One real tree stands for each
 * small patch of ground, so woods, groves and clearings are where they are.
 */
export type TreeKind = 'leaf' | 'deep' | 'blossom' | 'autumn' | 'maple' | 'gold' | 'pine' | 'snowpine' | 'mystic' | 'glow' | 'palm' | 'elder';

/** A tree as the world holds it: where, and the look it wears (`scatter/looks.ts`). */
export interface WorldTree {
  x: number;
  z: number;
  look: string;
  scale: number;
}

/** One drawn crown: a real tree's place, sized by how crowded its patch is. */
export interface Crown {
  x: number;
  z: number;
  kind: TreeKind;
  /** Crown radius, m. */
  r: number;
  /** 0–1, which of its two greens. */
  shade: number;
}

/** The whole chart, near in, nearest: patch size (m), crown radius (share of it), fewest trees shown. */
export const LEVELS_OF_WOOD = [
  { cell: 46, crown: 0.23, least: 2 },
  { cell: 18, crown: 0.27, least: 1 },
  { cell: 8, crown: 0.4, least: 1 },
] as const;

const KINDS: Readonly<Record<string, TreeKind>> = {
  green: 'leaf',
  lime: 'leaf',
  deep: 'deep',
  cherry: 'blossom',
  'cherry-pale': 'blossom',
  'cherry-deep': 'blossom',
  maple: 'maple',
  amber: 'autumn',
  gold: 'gold',
  palm: 'palm',
  elder: 'elder',
  mystic: 'mystic',
  'mystic-blue': 'mystic',
  'cap-blue': 'glow',
  'cap-teal': 'glow',
  'cap-violet': 'glow',
  pine: 'pine',
  'pine-green': 'pine',
  'pine-snow': 'snowpine',
};

export const kindOf = (look: string): TreeKind => KINDS[look] ?? 'leaf';

/**
 * Thin to one crown a patch of `cell` metres; a patch with fewer than `least`
 * trees shows none. North first, so each crown laps the one behind.
 */
export function thin(trees: readonly WorldTree[], cell: number, least = 1, crown = 0.25): Crown[] {
  const patches = new Map<number, WorldTree[]>();
  const out: Crown[] = [];
  for (const tree of trees) {
    // The great tree is a landmark: always drawn, at its own size.
    if (tree.look === 'elder') {
      out.push({ x: tree.x, z: tree.z, kind: 'elder', r: Math.max(13, cell * 0.4), shade: 0 });
      continue;
    }
    // Every other row is set over by half, so no grid shows.
    const j = Math.floor(tree.z / cell);
    const i = Math.floor(tree.x / cell + (j & 1) * 0.5);
    const key = i * 8192 + j;
    const patch = patches.get(key);
    if (patch) patch.push(tree);
    else patches.set(key, [tree]);
  }
  for (const patch of patches.values()) {
    if (patch.length < least) continue;
    let cx = 0;
    let cz = 0;
    let scale = 0;
    for (const t of patch) {
      cx += t.x / patch.length;
      cz += t.z / patch.length;
      scale += t.scale / patch.length;
    }
    let best = patch[0];
    for (const t of patch) if ((t.x - cx) ** 2 + (t.z - cz) ** 2 < (best.x - cx) ** 2 + (best.z - cz) ** 2) best = t;
    const crowd = Math.min(1, (patch.length - 1) / 3);
    const size = Math.min(1.2, Math.max(0.8, scale));
    const shade = (((Math.sin(best.x * 12.9898 + best.z * 78.233) * 43758.5453) % 1) + 1) % 1;
    out.push({ x: best.x, z: best.z, kind: kindOf(best.look), r: cell * (crown + 0.09 * crowd) * size, shade });
  }
  return out.sort((a, b) => a.z - b.z);
}

/** The first crown at or south of `z` (crowns are sorted north first). */
export function firstAt(crowns: readonly Crown[], z: number): number {
  let lo = 0;
  let hi = crowns.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (crowns[mid].z < z) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
