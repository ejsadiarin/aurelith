import { mulberry32 } from '../noise';
import type { Rank } from '../../visuals/hollow/dye';
import type { Paving, Stand } from './plan';

/**
 * The people of Caldrath (#266): who they are, and where each one is at any moment. Pure and seeded: a place on a walk is
 * a function of the time alone, so near and far, and one day several players, see the same person at the same spot.
 */
export type Who = 'man' | 'man2' | 'woman' | 'woman2' | 'guard' | 'knight' | 'pupil' | 'pupilf' | 'noble' | 'noblef' | 'ranked' | 'rover' | 'roverf';

type P2 = readonly [number, number];

/** A way there and back: points, metres walked up to each, and the pause at both ends (s). */
export interface Walk {
  pts: P2[];
  sums: number[];
  speed: number;
  pause: number;
  /** Seconds this one is ahead of the others. */
  from: number;
}

export interface Person {
  who: Who;
  x: number;
  z: number;
  /** Height over the sea where it is not simply the ground's. */
  y?: number;
  yaw: number;
  walk?: Walk;
  /** On the street from one hour to another; without: always. */
  hours?: readonly [number, number];
  /** Practises a stroke all day, everybody in the yard at once. */
  drills?: true;
  /** Stands behind a stall. */
  sells?: true;
  /** #277: of a `ranked` knight. */
  rank?: Rank;
  seed: number;
}

export interface Moment {
  x: number;
  z: number;
  yaw: number;
  /** Metres walked so far on this way, for the feet; standing: unchanged. */
  gone: number;
  moving: boolean;
}

export function walkOf(pts: P2[], speed: number, pause: number, from: number): Walk {
  const sums = [0];
  for (let i = 1; i < pts.length; i++) sums.push(sums[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, sums, speed, pause, from };
}

const TURN = 1.1;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

function along(w: Walk, s: number, out: Moment): void {
  const { pts, sums } = w;
  let [a, b] = [0, sums.length - 1];
  while (b - a > 1) {
    const mid = (a + b) >> 1;
    if (sums[mid] <= s) a = mid;
    else b = mid;
  }
  const k = (s - sums[a]) / Math.max(1e-6, sums[b] - sums[a]);
  const [p, q] = [pts[a], pts[b]];
  out.x = p[0] + (q[0] - p[0]) * k;
  out.z = p[1] + (q[1] - p[1]) * k;
  // Round a bend one turns little by little: the direction between two pieces, eased toward the next.
  const own = Math.atan2(q[0] - p[0], q[1] - p[1]);
  const beside = k > 0.5 ? b : a;
  const other = k > 0.5 ? pts[b + 1] : pts[a - 1];
  if (!other) out.yaw = own;
  else {
    const o = k > 0.5 ? Math.atan2(other[0] - pts[beside][0], other[1] - pts[beside][1]) : Math.atan2(pts[beside][0] - other[0], pts[beside][1] - other[1]);
    out.yaw = own + wrap(o - own) * Math.abs(k - 0.5);
  }
}

/** Where they are at `t` seconds. */
export function momentOf(p: Person, t: number, out: Moment): Moment {
  out.gone = 0;
  out.moving = false;
  if (!p.walk) {
    out.x = p.x;
    out.z = p.z;
    out.yaw = p.yaw;
    return out;
  }
  const w = p.walk;
  const long = w.sums[w.sums.length - 1];
  const leg = long / w.speed;
  const round = 2 * (leg + w.pause);
  const time = (((t + w.from) % round) + round) % round;
  const back = time >= leg + w.pause;
  const at = back ? time - leg - w.pause : time;
  const gone = Math.min(long, at * w.speed);
  along(w, back ? long - gone : gone, out);
  if (back) out.yaw += Math.PI;
  out.gone = gone;
  out.moving = at < leg;
  // They turn round just before they set out again.
  if (!out.moving) out.yaw += Math.PI * Math.min(1, Math.max(0, (at - leg - w.pause + TURN) / TURN));
  return out;
}

export const outNow = (p: Person, hour: number): boolean => !p.hours || (hour >= p.hours[0] && hour < p.hours[1]);

/** What one walks round: lamps, trees, stalls, statues. Metres from its middle. */
const roomOf = (name: string): number => (/lamp/.test(name) ? 0.7 : /tree|standard/.test(name) ? 0.9 : /stall/.test(name) ? 2.3 : /yard/.test(name) ? 2.2 : /fountain-great/.test(name) ? 8.7 : /fountain/.test(name) ? 7.2 : /column|knight/.test(name) ? 2.4 : 0);

const TOWN: readonly Who[] = ['man', 'woman', 'man2', 'woman2'];
const RICH: readonly Who[] = ['noble', 'noblef'];
const ROAD: readonly Who[] = ['rover', 'roverf'];

/**
 * #277: who of `n` knights on their rounds has which rank: grey and blue are common, purple is met now and then, one single red one is
 * in the city. A black one never walks the streets: there are ten in the world (#170).
 */
export function ranksOf(n: number): Rank[] {
  const purple = Math.max(1, Math.round(n * 0.08));
  const blue = Math.round(n * 0.34);
  return Array.from({ length: n }, (_, i): Rank => (i < 1 ? 'red' : i < 1 + purple ? 'purple' : i < 1 + purple + blue ? 'blue' : 'grey'));
}

/** Everybody on the capital's streets. `middle`: the castle; within `inner` metres of it live the nobles, round them runs the moat. */
export function townsfolk(city: readonly Stand[], paving: readonly Paving[], squares: ReadonlyArray<{ x: number; z: number; r: number; groups: number }>, middle: { x: number; z: number; inner: number; moat: { from: number; to: number } }): Person[] {
  const rnd = mulberry32(266);
  const people: Person[] = [];
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const things = city.map((s) => ({ x: s.x, z: s.z, r: roomOf(s.name) * (/fountain/.test(s.name) ? s.size : 1) })).filter((s) => s.r > 0);
  const cells = new Map<string, typeof things>();
  for (const s of things) {
    const key = `${Math.floor(s.x / 12)},${Math.floor(s.z / 12)}`;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(s);
  }
  const free = (x: number, z: number): boolean => {
    // Nobody walks on the moat.
    const r = Math.hypot(x - middle.x, z - middle.z);
    if (r > middle.moat.from - 0.5 && r < middle.moat.to + 0.5) return false;
    const [i, k] = [Math.floor(x / 12), Math.floor(z / 12)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = k - 1; b <= k + 1; b++) for (const s of cells.get(`${a},${b}`) ?? []) if (Math.hypot(s.x - x, s.z - z) < s.r) return false;
    return true;
  };
  const seed = (): number => people.length + 1;
  /** Early birds, day people, and a few who love the evening. */
  const hours = (): readonly [number, number] => pick([[5.5, 19], [7, 21], [7, 20], [8, 23], [9, 24]] as const);

  // Along the streets, alone or two together, there and back.
  for (const p of paving) {
    if (!('pts' in p) || !p.stroll) continue;
    // Points close enough together to walk round what stands there.
    const fine: P2[] = [];
    for (let i = 1; i < p.pts.length; i++) {
      const [a, b] = [p.pts[i - 1], p.pts[i]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
      for (let k = 0; k < n; k++) fine.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    fine.push(p.pts[p.pts.length - 1]);
    const lane = (from: number, to: number, side: number): P2[] | null => {
      const out: P2[] = [];
      for (let i = from; i <= to; i++) {
        const [a, b] = [fine[Math.max(0, i - 1)], fine[Math.min(fine.length - 1, i + 1)]];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const at: P2 = [fine[i][0] - ((b[1] - a[1]) / d) * side, fine[i][1] + ((b[0] - a[0]) / d) * side];
        if (!free(...at)) return null;
        out.push(at);
      }
      return out;
    };
    for (let i = 6; i < fine.length - 26; i += Math.round(p.stroll / 1.5 * (0.7 + rnd() * 0.6))) {
      const to = Math.min(fine.length - 3, i + 24 + Math.floor(rnd() * 50));
      const side = (rnd() > 0.5 ? 1 : -1) * p.half * (0.2 + rnd() * 0.3);
      const [mx, mz] = fine[i];
      const noble = Math.hypot(mx - middle.x, mz - middle.z) < middle.inner;
      const watch = rnd() < 0.09;
      const kind = watch ? 1 : rnd();
      const knightly = kind < 0.075;
      const abroad = !knightly && kind < 0.165;
      const two = watch || rnd() < (knightly ? 0.5 : 0.34);
      const speed = watch || knightly ? 1.15 : 1 + rnd() * 0.4;
      const [pause, from, out] = [3 + rnd() * 12, rnd() * 400, hours()];
      const crew: Who[] = watch ? ['guard', 'guard'] : knightly ? ['ranked', 'ranked'] : abroad ? [pick(ROAD), pick(ROAD)] : noble && rnd() < 0.7 ? [pick(RICH), pick(RICH)] : [pick(TOWN), pick(TOWN)];
      const ways = (two ? [side, side + (side > 0 ? -0.95 : 0.95)] : [side]).map((s) => lane(i, to, s));
      if (ways.some((w) => !w)) continue;
      ways.forEach((way, n) => {
        const [x, z] = way![0];
        const walk = walkOf(way!, speed, pause, from);
        // Two together keep step: the outer way is a little longer.
        if (n > 0) walk.speed *= walk.sums[walk.sums.length - 1] / (people[people.length - 1].walk!.sums.at(-1) ?? 1);
        people.push({ who: crew[n], x, z, yaw: 0, walk, hours: watch || knightly ? undefined : out, seed: seed() });
      });
    }
  }

  // Behind every stall somebody who sells, before most of them somebody who looks.
  for (const s of city) {
    if (!/^cd-(stall|armoury|feast|regalia)/.test(s.name)) continue;
    const big = !s.name.startsWith('cd-stall');
    const [fx, fz] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const stand = (ahead: number, side: number, turn: number, who: Who): void => {
      people.push({ who, x: s.x + fx * ahead - fz * side, z: s.z + fz * ahead + fx * side, yaw: s.yaw + turn, hours: [7, 20.5], seed: seed() });
    };
    if (!big) {
      stand(-0.75, (rnd() - 0.5) * 0.8, 0, pick(TOWN));
      people[people.length - 1].sells = true;
    }
    if (rnd() < (big ? 0.9 : 0.62)) {
      const ahead = big ? 4.2 : 2;
      const side = (rnd() - 0.5) * 1.4;
      stand(ahead, side, Math.PI + (rnd() - 0.5) * 0.5, pick(big ? [...TOWN, ...RICH, 'pupil', 'pupilf'] : TOWN));
      if (rnd() < 0.45) stand(ahead + 0.25, side + (side > 0 ? -1 : 1), Math.PI + (rnd() - 0.5) * 0.7, pick([...TOWN, ...ROAD]));
    }
  }

  // Little rounds of people who have stopped to talk, on the squares.
  for (const market of squares) for (let n = 0, tries = 0; n < market.groups && tries < 600; tries++) {
    const [a, r] = [rnd() * Math.PI * 2, 6 + rnd() * (market.r - 8)];
    const [x, z] = [market.x + Math.cos(a) * r, market.z + Math.sin(a) * r];
    const many = 2 + Math.floor(rnd() * 2.6);
    const spots = Array.from({ length: many }, (_, i) => {
      const b = (i / many) * Math.PI * 2 + rnd() * 0.5;
      const wide = many === 2 ? 0.55 : 0.8;
      return { x: x + Math.cos(b) * wide, z: z + Math.sin(b) * wide, yaw: Math.atan2(-Math.cos(b), -Math.sin(b)) };
    });
    if (spots.some((s) => !free(s.x, s.z)) || people.some((p) => !p.walk && Math.hypot(p.x - x, p.z - z) < 2.6)) continue;
    const out = hours();
    // Now and then a company from the road compares maps.
    const abroad = rnd() < 0.16;
    for (const s of spots) people.push({ who: abroad ? pick(ROAD) : pick([...TOWN, ...TOWN, ...RICH]), ...s, hours: out, seed: seed() });
    n++;
  }
  // Two on one round are of one rank.
  const knights = people.filter((p) => p.who === 'ranked');
  const rounds = [...new Set(knights.map((p) => p.walk!.from))];
  const ranks = ranksOf(rounds.length);
  for (let i = ranks.length - 1; i > 0; i--) {
    const k = Math.floor(rnd() * (i + 1));
    [ranks[i], ranks[k]] = [ranks[k], ranks[i]];
  }
  for (const p of knights) p.rank = ranks[rounds.indexOf(p.walk!.from)];
  return people;
}
