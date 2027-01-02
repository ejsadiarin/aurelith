import { SEAT, type RoomPose } from '../../visuals/hollow/roomClips';
import { mulberry32 } from '../noise';
import { clearOf, walkOf, wayTime, type Person, type Role, type Who } from './people';
import type { Stand } from './plan';
import { roomData, toWorld, type Place, type RoomKind } from './rooms';

/**
 * Who is behind Caldrath's doors, and when (#286, #278). Pure and seeded like the people of the street: the tavern fills when the
 * lamps are lit and has two early birds in the morning, the café is for the day, the shops keep the market's hours. Nobody is
 * given every seat of a table: there is always one for whoever comes in.
 */
const FOLK: readonly Who[] = ['man', 'woman', 'man2', 'woman2', 'rover', 'roverf', 'man', 'woman2'];
const DAY: readonly Who[] = ['woman', 'woman2', 'noblef', 'man', 'pupilf', 'noble'];

/** Who keeps each of them; at the smith's an apprentice, for the great smith himself stands at his fire (#285). */
const KEEPERS: Readonly<Record<RoomKind, readonly [Role, Who]>> = {
  tavern: ['innkeeper', 'man2'], cafe: ['cafekeeper', 'woman2'], baker: ['baker', 'man'], flowers: ['florist', 'woman'], tailor: ['tailor', 'woman2'], jeweller: ['jeweller', 'noble'], smith: ['apprentice', 'man'],
};
export const SHOP_HOURS = [7, 20.5] as const;
export const TAVERN_HOURS = [6, 26] as const;
export const CAFE_HOURS = [7, 22] as const;
/** At most so many of a tavern's guests at once. */
export const FULL = 15;

/** #291: customers of a shop, in seconds: how long one looks at the wares, and how long until the next round; two share a place by turns. */
const CALL = { looks: 26, away: 46, pace: 1.05 } as const;

/** How a customer walks in a house's own frame: along the front, before the door, over the sill, a step into the room, and to their place. */
export function wayIn(p: Place, spot: readonly number[], side: number, far: number, row = 0): Array<[number, number]> {
  const { door } = p.house;
  const x = door!.x;
  return [[x + side * far, 3.1 + row], [x + side * 1.2, 2.5], [x, 1.2], [x, door!.front], [x, door!.through - 1], [spot[0], spot[2]]];
}

export function lodgers(places: readonly Place[], city: readonly Stand[] = []): Person[] {
  const people: Person[] = [];
  const clear = clearOf(city);
  for (const p of places) {
    const rnd = mulberry32(2860 + p.id * 17);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    const { kind } = p.house;
    const { seats, spots } = roomData(kind);
    const add = (who: Who, role: Role, [x, y, z, look]: readonly number[], hours: Person['hours'], more: Partial<Person> = {}): void => {
      const [wx, wz] = toWorld(p, x, z);
      people.push({ who, role, x: wx, y: p.y + y, z: wz, yaw: p.yaw + look, hours, room: p.id, seed: 40_000 + p.id * 40 + people.length, ...more });
    };
    /** On a seat: high ones are the bar's stools. */
    const sit = (who: Who, role: Role, seat: readonly number[], hours: Person['hours'], holds: string): void => {
      const { box } = roomData(kind);
      // A gallery has a floor of its own: a stool is high only where the floor is the room's.
      const high = seat[1] - box[1] > 0.6 && seat[1] - box[1] < 0.9;
      const pose: RoomPose = high ? 'perch' : pick(['talk', 'talk', 'drink', 'drink', 'lean']);
      add(who, role, [seat[0], seat[1] - (high ? SEAT.high : SEAT.low), seat[2], seat[3]], hours, { pose, ...(pose === 'drink' || pose === 'perch' ? { holds } : {}) });
    };
    const order = [...seats];
    for (let i = order.length - 1; i > 0; i--) {
      const k = Math.floor(rnd() * (i + 1));
      [order[i], order[k]] = [order[k], order[i]];
    }
    const keeper = KEEPERS[kind];
    const hours = kind === 'tavern' ? TAVERN_HOURS : kind === 'cafe' ? CAFE_HOURS : SHOP_HOURS;
    if (spots.keeper) add(keeper[1], keeper[0], spots.keeper[0], hours, { pose: 'serve', holds: kind === 'tavern' || kind === 'cafe' ? 'cloth' : undefined });
    if (kind === 'tavern') {
      const [a, b] = spots.serve;
      const [from, to] = [toWorld(p, a[0], a[2]), toWorld(p, b[0], b[2])];
      add(rnd() < 0.5 ? 'woman' : 'woman2', 'maid', a, [10, 25.5], { walk: walkOf([from, to], 0.95, 8 + rnd() * 5, rnd() * 60) });
      const evening = FULL - 4 + Math.floor(rnd() * 5);
      order.slice(0, evening).forEach((seat, i) => {
        sit(pick(FOLK), 'drinker', seat, [16.5 + rnd() * 2.2, 23 + rnd() * 2.6], 'mug');
        // At noon some of the same seats have others on them.
        if (i % 3 === 0) sit(pick(FOLK), 'drinker', seat, [11.3 + rnd() * 0.8, 13.5 + rnd() * 1.3], 'mug');
      });
      order.slice(evening, evening + 2).forEach((seat) => sit(pick(FOLK), 'drinker', seat, [6.5 + rnd(), 9 + rnd()], 'mug'));
    } else if (kind === 'cafe') {
      order.slice(0, 5).forEach((seat, i) => sit(pick(DAY), 'guest', seat, i < 2 ? [8 + rnd(), 12 + rnd()] : i < 4 ? [13 + rnd(), 18 + rnd()] : [17.5, 21.5], 'cup'));
    } else for (const [i, spot] of (spots.guest ?? []).entries()) {
      // Two customers for each place, half a round apart: one leaves, and a little later the other comes.
      const start = rnd() * 90;
      for (const turn of [0, 1]) {
        const side = (i + turn) % 2 ? 1 : -1;
        const options = [7.5, 6.3, 5.2, 4.1, 3].map((far) => wayIn(p, spot, side, far, i * 0.9).map(([x, z]): [number, number] => toWorld(p, x, z)));
        const way = options.find(([from, by]) => [0, 0.25, 0.5, 0.75, 1].every((k) => clear(from[0] + (by[0] - from[0]) * k, from[1] + (by[1] - from[1]) * k))) ?? options[options.length - 1];
        const walk = walkOf(way, CALL.pace, CALL.looks, 0);
        const round = 2 * wayTime(walk.sums[walk.sums.length - 1], walk.speed) + CALL.looks + CALL.away;
        Object.assign(walk, { rest: CALL.away, face: p.yaw + spot[3], from: start + (turn * round) / 2 });
        const { door } = p.house;
        const [x, z] = toWorld(p, door!.x, door!.back);
        add(pick([...FOLK, 'noble', 'noblef']), 'buyer', spot, [SHOP_HOURS[0] + 1 + rnd(), SHOP_HOURS[1] - 1 - rnd()], { walk, room: undefined, calls: { room: p.id, x, z, inX: -Math.sin(p.yaw), inZ: -Math.cos(p.yaw), floor: p.y + spot[1] } });
      }
    }
  }
  return people;
}
