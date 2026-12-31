import { SEAT, type RoomPose } from '../../visuals/hollow/roomClips';
import { mulberry32 } from '../noise';
import { walkOf, type Person, type Role, type Who } from './people';
import { roomData, toWorld, type Place, type RoomKind } from './rooms';

/**
 * Who is behind Caldrath's doors, and when (#286, #278). Pure and seeded like the people of the street: the tavern fills when the
 * lamps are lit and has two early birds in the morning, the café is for the day, the shops keep the market's hours. Nobody is
 * given every seat of a table: there is always one for whoever comes in.
 */
const FOLK: readonly Who[] = ['man', 'woman', 'man2', 'woman2', 'rover', 'roverf', 'man', 'woman2'];
const DAY: readonly Who[] = ['woman', 'woman2', 'noblef', 'man', 'pupilf', 'noble'];

/** Who keeps each of them; the smith's own man is the city's great smith, and he stands at his fire (#285). */
const KEEPERS: Readonly<Record<RoomKind, readonly [Role, Who] | null>> = {
  tavern: ['innkeeper', 'man2'], cafe: ['cafekeeper', 'woman2'], baker: ['baker', 'man'], flowers: ['florist', 'woman'], tailor: ['tailor', 'woman2'], jeweller: ['jeweller', 'noble'], smith: null,
};
export const SHOP_HOURS = [7, 20.5] as const;
export const TAVERN_HOURS = [6, 26] as const;
export const CAFE_HOURS = [7, 22] as const;
/** At most so many of a tavern's guests at once. */
export const FULL = 15;

export function lodgers(places: readonly Place[]): Person[] {
  const people: Person[] = [];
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
    if (keeper && spots.keeper) add(keeper[1], keeper[0], spots.keeper[0], hours, { pose: 'serve', holds: kind === 'tavern' || kind === 'cafe' ? 'cloth' : undefined });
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
      add(pick([...FOLK, 'noble', 'noblef']), 'buyer', spot, i ? [13.5 + rnd(), 18.5 + rnd()] : [8.5 + rnd(), 12 + rnd()]);
    }
  }
  return people;
}
