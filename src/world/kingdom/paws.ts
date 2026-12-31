import { AXIS, KINGDOM, LAID, SQUARES, type Stand } from './plan';

/**
 * Where Caldrath's animals may go (#274): the open floor of its squares and of the great street before the market,
 * clear of whatever stands there. Pure; the plan's own list of things is asked, so a new shop keeps them out by itself.
 */
export interface Paws {
  /** Within the city's paved open places? Null: not in the capital at all. */
  open(x: number, z: number, bulk: number): boolean | null;
  /** How far the floor lies over the land there. */
  floor(x: number, z: number): number;
}

/** The floor lies this much over the land. */
const PAVED = LAID;

/** How much room things take, metres from their middle; whatever is not named is a house. */
const ROOM: ReadonlyArray<readonly [RegExp, number]> = [
  [/^cd-(tree|cypress|lamp|bush)/, 0.7], [/^cd-stall/, 2.4], [/^cd-fountain-great/, 8.4], [/^cd-fountain/, 6.6], [/^cd-(knight|column|standard)/, 2.4], [/^cd-(wall|citygate|ringgate|bridge)/, 11],
];
const HOUSE = 7.5;
const CELL = 12;

export function paws(city: readonly Stand[]): Paws {
  const { capital } = KINGDOM;
  const cells = new Map<string, Array<{ x: number; z: number; r: number }>>();
  for (const { name, x, z, size } of city) {
    const r = (ROOM.find(([is]) => is.test(name))?.[1] ?? HOUSE) * (/tree|lamp|bush/.test(name) ? 1 : size);
    for (let i = Math.floor((x - r - 1) / CELL); i <= Math.floor((x + r + 1) / CELL); i++) {
      for (let j = Math.floor((z - r - 1) / CELL); j <= Math.floor((z + r + 1) / CELL); j++) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push({ x, z, r });
        else cells.set(key, [{ x, z, r }]);
      }
    }
  }
  /** On the paving, `bulk` from its edge: the academy and the stadium keep theirs to themselves. */
  const paved = (x: number, z: number, bulk: number): boolean => {
    const [dx, dz] = [x - capital.x, z - capital.z];
    const along = dx * AXIS.x + dz * AXIS.z;
    if (along > 290 && along < 420 && Math.abs(-dx * AXIS.z + dz * AXIS.x) < 6 - bulk) return true;
    return SQUARES.some((s) => s.id !== 'school' && s.id !== 'lists' && Math.hypot(x - s.at[0], z - s.at[1]) < s.r - bulk);
  };
  return {
    open(x, z, bulk) {
      if (Math.hypot(x - capital.x, z - capital.z) > capital.r) return null;
      return paved(x, z, bulk + 1) && !cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + Math.min(1, bulk));
    },
    floor: (x, z) => (Math.abs(x - capital.x) < capital.r && paved(x, z, 0) ? PAVED : 0),
  };
}
