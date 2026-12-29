import type { Placement } from '../Destruction';
import { TOWN } from '../town';
import type { Site } from './Emberwick';
import type { VillageKind } from './prefabs';

/**
 * Lastlight's houses (#233): an inner ring of big ones looking onto the stone
 * circle, an outer ring of cottages and yards along Circle Lane, four ways
 * out. The north way is the widest: the Sunbearer stands in it.
 */
type Spot = [kind: VillageKind, variant: number, bearing: number, out: number, scale: number, turn?: number];

/** Bearing (0 = north, clockwise) and metres from the middle; doors look inward unless turned. */
const RINGS: Spot[] = [
  // Between the inn and the east way stands the house one can walk into (#236, `home.ts`).
  ['inn', 0, 42, 30, 1.25],
  ['cottage', 0, 114, 28.5, 1.45], ['cottage', 2, 138, 30, 1.4], ['cottage', 1, 160, 29, 1.36],
  ['cottage', 2, 202, 29, 1.42], ['cottage', 0, 226, 30, 1.45], ['cottage', 1, 249, 28.5, 1.4],
  ['cottage', 2, 294, 28.5, 1.45], ['chapel', 0, 319, 31, 1.22],
  ['cottage', 0, 24, 52, 1.2], ['cottage', 2, 41, 53, 1.25], ['cottage', 1, 58, 52, 1.15], ['cottage', 0, 74, 53, 1.2],
  ['cottage', 2, 106, 53, 1.2], ['cottage', 1, 124, 52, 1.25], ['cottage', 0, 143, 53, 1.15], ['cottage', 2, 161, 53, 1.2],
  ['cottage', 1, 199, 53, 1.2], ['cottage', 0, 217, 52, 1.2], ['cottage', 2, 235, 53, 1.25], ['cottage', 1, 253, 52, 1.15],
  ['cottage', 0, 288, 53, 1.2], ['cottage', 2, 306, 52, 1.2], ['cottage', 1, 336, 53, 1.2],
  ['windmill', 0, 84, 74, 1.25, 0.6], ['tower', 0, 270, 73, 1.1],
  // The market, along the southern half of the circle.
  ['stall', 0, 128, 19.6, 1.08], ['stall', 1, 150, 19.8, 1.08], ['stall', 2, 210, 19.8, 1.08], ['stall', 1, 232, 19.6, 1.08],
  ['cart', 0, 96, 20.5, 1, 1.2], ['cart', 0, 262, 20.8, 1, -0.8],
  ['barrel', 0, 134, 21.4, 1], ['barrel', 0, 136, 22, 1], ['crate', 0, 145, 21.6, 1, 0.4], ['crate', 0, 216, 21.6, 1, 0.9], ['barrel', 0, 226, 21.5, 1], ['crate', 0, 52, 22.4, 1, 0.3], ['barrel', 0, 306, 22.6, 1],
  ['well', 0, 300, 41, 1],
  ['fence', 0, 80, 64, 1, 0.3], ['fence', 0, 92, 66, 1, 1.4], ['fence', 0, 31, 62, 1], ['fence', 0, 115, 62, 1], ['fence', 0, 152, 62, 1], ['fence', 0, 208, 62, 1], ['fence', 0, 244, 62, 1], ['fence', 0, 297, 62, 1],
];

const rad = Math.PI / 180;

/** Every prop of the town as a valley placement (seeds 5200+). */
export function lastlightPlacements(): Placement[] {
  return RINGS.map(([kind, variant, bearing, out, scale, turn = 0], i) => {
    const [dx, dz] = [Math.sin(bearing * rad) * out, -Math.cos(bearing * rad) * out];
    return { kind, variant, x: TOWN.x + dx, z: TOWN.z + dz, scale, yaw: Math.atan2(-dx, -dz) + turn, seed: 5200 + (i > 0 ? i + 1 : i) * 7 };
  });
}

/** Where the market of Lastlight stands (#235: the same food for animals as in Emberwick). */
export const townStalls = (): Array<{ x: number; z: number }> => lastlightPlacements().filter((p) => p.kind === 'stall').map(({ x, z }) => ({ x, z }));

const circle = (r: number, n: number, from = 0): Array<[number, number]> => Array.from({ length: n }, (_, i): [number, number] => [Math.sin(((i / n) * 360 + from) * rad) * r, -Math.cos(((i / n) * 360 + from) * rad) * r]);

/** Where its folk walk, and where they run to. */
export const LASTLIGHT: Site = {
  name: 'LastlightFolk',
  x: TOWN.x,
  z: TOWN.z,
  radius: TOWN.radius,
  street: [...circle(12, 9, 10), ...circle(17.5, 8, 30), [0, -34], [0, 34], [-34, 0.5], [34, -0.5]],
  refuges: [[0, -70], [0, 70]],
  hub: 5,
  seed: 5900,
};

/** Lamp posts on the circle's rim and along the ways out: x, z (from the middle), yaw. */
export const TOWN_LAMPS: ReadonlyArray<readonly [number, number, number]> = [
  ...circle(18.6, 12, 15).map(([x, z]): [number, number, number] => [x, z, Math.atan2(z, -x)]),
  [-3.6, -32, 0], [3.6, -46, Math.PI], [-3.6, -60, 0], [3.6, 34, Math.PI], [-3.6, 50, 0], [-34, 3.2, 1.6], [34, -3.4, -1.6], [-52, -6.4, -1.6], [55, 7.6, 1.6],
];
