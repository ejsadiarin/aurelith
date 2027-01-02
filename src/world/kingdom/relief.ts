import { MARCH_PACE, type Duty, type March, type Person } from './people';

/**
 * #283: the change of the guard. A captain and three pairs keep two posts on the King's Way, the foot of the great stair and the
 * gate over the moat: one pair stands at each, the third marches behind the captain to the other post, salutes, and takes over
 * from the pair there, which marches on with him. A pure function of the time like every walk. Metres along the way (`f`, from the castle)
 * and to its side (`s`); `onAxis` of `plan.ts` turns them into places (handed in: the plan itself calls this file).
 */
export type OnWay = (f: number, s?: number) => readonly [number, number];
export const POSTS = [{ f: 157.8, s: 5.2 }, { f: 223, s: 6 }] as const;
const PAIRS = 3;
/** Seconds: from one setting out to the next, and within that the first salute, the change, the second salute. */
export const RELIEF = { step: 88, salute: 58, change: 61.4, again: 71 } as const;
/** After so many steps everybody is where they began. */
const STEPS = 6;
export const RELIEF_ROUND = RELIEF.step * STEPS;
/** Before a post: where the pair halts, and the captain, who has gone before them, at the stair and at the gate. */
const HALT = { f: 3.6, s: 1.4 };
const CAPTAIN = [1, 5] as const;

type FS = readonly [number, number];
/** Looking away from the castle. */
const outward = (onAxis: OnWay): number => Math.atan2(onAxis(1)[0] - onAxis(0)[0], onAxis(1)[1] - onAxis(0)[1]);

function duty(onAxis: OnWay): { add: (at: number, pts: FS[], face: number) => void; done: () => Duty } {
  const marches: March[] = [];
  let gone = 0;
  return {
    add: (at, line, face) => {
      const pts = line.map(([f, s]) => onAxis(f, s));
      const sums = [0];
      for (let i = 1; i < pts.length; i++) sums.push(sums[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      marches.push({ at, pts, sums, face, gone });
      gone += sums[sums.length - 1];
    },
    done: () => ({ round: RELIEF_ROUND, marches, salutes: Array.from({ length: STEPS }, (_, k) => [k * RELIEF.step + RELIEF.salute, k * RELIEF.step + RELIEF.again]).flat() }),
  };
}

/** Who stands where when step `k` begins: the pairs at the stair, at the gate, and with the captain. */
export function order(k: number): [number, number, number] {
  let now: [number, number, number] = [0, 1, 2];
  for (let i = 0; i < k; i++) now = i % 2 === 0 ? [now[0], now[2], now[1]] : [now[2], now[1], now[0]];
  return now;
}

/** The rounds of the captain and of each of the six; the first four stand at their posts as the day begins. */
export function reliefDuties(onAxis: OnWay): { captain: Duty; knights: Duty[] } {
  const OUT = outward(onAxis);
  const BACK = OUT + Math.PI;
  const [stair, gate] = POSTS;
  const captain = duty(onAxis);
  const knights = Array.from({ length: PAIRS * 2 }, () => duty(onAxis));
  for (let k = 0; k < STEPS; k++) {
    const at = k * RELIEF.step;
    const out = k % 2 === 0;
    const post = out ? gate : stair;
    const [from, to]: FS = out ? [stair.f + CAPTAIN[0], gate.f + CAPTAIN[1]] : [gate.f + CAPTAIN[1], stair.f + CAPTAIN[0]];
    captain.add(at, [[from, 0], [to, 0]], out ? BACK : OUT);
    const [atStair, atGate, along] = order(k);
    const relieved = out ? atGate : atStair;
    for (const [i, side] of [-1, 1].entries()) {
      const [a, b] = out ? [stair.f + HALT.f, gate.f + HALT.f] : [gate.f + HALT.f, stair.f + HALT.f];
      const way = Math.sign(b - a);
      // The captain steps through between them and leads; then they follow side by side.
      const wait = (Math.abs(from - a) + 1.3) / MARCH_PACE;
      const comes = knights[along * 2 + i];
      comes.add(at + wait, [[a, side * HALT.s], [a + way * 2.4, side * 0.7], [b - way * 2.1, side * 0.7], [b, side * HALT.s]], BACK);
      // Past each other: who comes goes round outside, who leaves takes the short way inside.
      const { f, s } = post;
      comes.add(at + RELIEF.change, [[f + HALT.f, side * HALT.s], [f + 3.4, side * (s - 1.5)], [f + 2.2, side * (s + 0.8)], [f + 0.7, side * (s + 0.9)], [f, side * s]], OUT);
      knights[relieved * 2 + i].add(at + RELIEF.change, [[f, side * s], [f + 1.1, side * (s - 1.4)], [f + 2.2, side * 2], [f + HALT.f, side * HALT.s]], BACK);
    }
  }
  return { captain: captain.done(), knights: knights.map((d) => d.done()) };
}

/** Puts the relief into the city: the four who keep those posts belong to it, three more come with it. Nobody stands about in its way. */
export function relieve(people: Person[], onAxis: OnWay, level: number): Person[] {
  const { captain, knights } = reliefDuties(onAxis);
  const spots = POSTS.flatMap(({ f, s }) => [onAxis(f, -s), onAxis(f, s)]);
  const keepers = spots.map(([x, z]) => people.find((p) => p.who === 'ranked' && !p.walk && Math.hypot(p.x - x, p.z - z) < 0.8));
  if (keepers.some((p) => !p)) throw new Error('the change of the guard: a post has no guard');
  const [ax, az] = onAxis(0);
  const [ux, uz] = [onAxis(1)[0] - ax, onAxis(1)[1] - az];
  const clear = people.filter((p) => {
    if (p.walk || p.who === 'ranked') return true;
    const [f, s] = [(p.x - ax) * ux + (p.z - az) * uz, -(p.x - ax) * uz + (p.z - az) * ux];
    return f < POSTS[0].f - 1 || f > POSTS[1].f + 7 || Math.abs(s) > 1.9;
  });
  const y = keepers[2]!.y ?? level;
  const common = { who: 'ranked', y, yaw: outward(onAxis), march: true, company: 6000 } as const;
  const [first, last] = [onAxis(POSTS[0].f + CAPTAIN[0]), [-1, 1].map((side) => onAxis(POSTS[0].f + HALT.f, side * HALT.s))];
  for (const [i, p] of (keepers as Person[]).entries()) Object.assign(p, common, { rank: i < 2 ? 'blue' : 'grey', watch: 'sword', duty: knights[i] } satisfies Partial<Person>);
  clear.push({ ...common, rank: 'purple', watch: 'hand', x: first[0], z: first[1], duty: captain, seed: 6001 });
  for (const [i, [x, z]] of last.entries()) clear.push({ ...common, rank: 'grey', watch: 'sword', x, z, duty: knights[4 + i], seed: 6002 + i });
  return clear;
}
