/**
 * Lastlight (#233), where every journey begins: a town round one great stone
 * circle, alone in the Long Green, with the Sunbearer over its north road.
 * Pure numbers: terrain, plants, houses, folk and the map all read them here.
 */
export const TOWN = {
  x: -20,
  z: 460,
  level: 8.8,
  /** The stone circle; the levelled ground, whole and blended out. */
  plaza: 17,
  inner: 66,
  outer: 118,
  /** Everything the town owns; nothing hostile walks here. */
  radius: 78,
} as const;

/** Where a new arrival stands: a little south of the monument, looking north past it. */
export const TOWN_START = { x: TOWN.x + 1.5, z: TOWN.z + 9.5 } as const;

/** The lanes, relative to the middle: a ring behind the first houses, spokes to the four sides. */
const ring = (r: number, n: number): Array<[number, number]> => Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.sin((i / n) * Math.PI * 2) * r, -Math.cos((i / n) * Math.PI * 2) * r]);
export const TOWN_LANES: ReadonlyArray<{ name: string; width: number; points: Array<[number, number]> }> = [
  { name: 'Circle Lane', width: 1.5, points: ring(41, 28) },
  { name: 'Lakeward Lane', width: 1.3, points: [[-16, 0], [-28, 1], [-41, 0], [-58, -4], [-76, -16], [-92, -40]] },
  { name: 'Mill Lane', width: 1.3, points: [[16, 0], [28, -1], [41, 0], [58, 5], [74, 9]] },
];

/** The still lake north-west of the town: it holds the Sunbearer upside down. */
export const MIRROR = { x: -98, z: 338, radius: 33, level: 3.5 } as const;

/** What a visitor hears for now; the lore comes later (#174). */
export const FOLK: ReadonlyArray<{ name: string; trade: string; lines: readonly string[] }> = [
  { name: 'Maren', trade: 'Baker', lines: ['Fresh off the road? Sit by the circle a while. Nobody hurries here.', 'First loaf of the day goes to whoever sees the sun touch the ring.'] },
  { name: 'Tobin', trade: 'Shepherd', lines: ['The grass goes on till it meets the sky. I have walked four days and never found its end.', 'When the wind lies down you can hear the falls. All the way from the Bearer.'] },
  { name: 'Ysolde', trade: 'Weaver', lines: ['New faces bring new colours. Come by when I have cloth to sell.', 'At dusk the fireflies come up out of the grass. Do not go in before that.'] },
  { name: 'Corin', trade: 'Smith', lines: ['My forge is cold for now. Give me time and I will have steel for you.', 'You carry that like you mean to use it. Good. North is not as gentle as this.'] },
  { name: 'Hale', trade: 'Lamplighter', lines: ['One lamp for every house, and one for whoever is still out there.', 'They say the old sun is dead. I say it is being held.'] },
  { name: 'Wren', trade: 'Gardener', lines: ['Mind the tufts by the wall, there is a cat asleep in one of them.', 'The great oaks were here before the town. We built round their shade.'] },
  { name: 'Oswin', trade: 'Old traveller', lines: ['I came for one night, thirty years ago.', 'Follow the north road and the hills will open. You will know the valley when you see it.'] },
  { name: 'Lys', trade: 'Fisher', lines: ['Go to the lake before the wind wakes. The Bearer looks back at you from under the water.', 'Nothing biting today. I do not mind.'] },
];
