import { mulberry32 } from '../noise';
import type { Rank } from '../../visuals/hollow/dye';
import type { Watch } from '../../visuals/hollow/guardClips';
import type { RoomPose } from '../../visuals/hollow/roomClips';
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
  /** Seconds at the start before they set out again, if not as long as `pause` at the far end; and where they look there. */
  rest?: number;
  face?: number;
}

/** One way of a duty: from `at` seconds along `pts`, then facing `face`; `gone`: metres walked before it. */
export interface March {
  at: number;
  pts: P2[];
  sums: number[];
  face: number;
  gone: number;
}

/** #283: what somebody does by the second, again after `round`: ways at the march's pace, standing between them, salutes. */
export interface Duty {
  round: number;
  marches: March[];
  salutes: number[];
}

export interface Person {
  who: Who;
  x: number;
  z: number;
  /** Height over the sea where it is not simply the ground's. */
  y?: number;
  yaw: number;
  walk?: Walk;
  /** On the street from one hour to another (past 24: into the next day); without: always. */
  hours?: readonly [number, number];
  /** Practises a stroke all day, everybody in the yard at once. */
  drills?: true;
  /** Stands behind a stall. */
  sells?: true;
  /** #277: of a `ranked` knight. */
  rank?: Rank;
  /** #283: how a knight on duty stands. */
  watch?: Watch;
  /** On their round in step, not strolling. */
  march?: true;
  /** #283: in the change of the guard (`relief.ts`), instead of a walk. */
  duty?: Duty;
  /** Those who go together: they stop and set out as one. */
  company?: number;
  /** #286: in the room of this number (`rooms.ts`): seen only while that is; `y` is the floor they are on. */
  room?: number;
  /** #291: a customer: their way leads off the street, through this door and back. */
  calls?: Call;
  /** What they do there, sitting or at a counter, and what is in their right hand (`cd-hold-…`). */
  pose?: RoomPose;
  holds?: string;
  /** What they are there; their words go with it (`roomVoices.ts`). */
  role?: Role;
  seed: number;
}

/** Who one meets behind a door. */
export type Role = 'innkeeper' | 'apprentice' | 'maid' | 'cafekeeper' | 'baker' | 'florist' | 'tailor' | 'jeweller' | 'drinker' | 'guest' | 'buyer';

/** The door a customer goes through: its room, the middle of its sill, the way in, and the floor behind it. */
export interface Call {
  room: number;
  x: number;
  z: number;
  inX: number;
  inZ: number;
  floor: number;
}

/** Metres past the sill; below 0 on the street. */
export const pastSill = (c: Call, x: number, z: number): number => (x - c.x) * c.inX + (z - c.z) * c.inZ;

export interface Moment {
  x: number;
  z: number;
  yaw: number;
  /** Metres walked so far on this way, for the feet; standing: unchanged. */
  gone: number;
  moving: boolean;
  /** Seconds since they began to salute together; without one: far more than it takes. */
  salute?: number;
}

export function walkOf(pts: P2[], speed: number, pause: number, from: number): Walk {
  const sums = [0];
  for (let i = 1; i < pts.length; i++) sums.push(sums[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, sums, speed, pause, from };
}

const TURN = 1.1;
/** Seconds in which somebody comes up to their pace, and in which they stop. */
const EASE = 0.7;
/** How long a way of `long` metres takes. */
export const wayTime = (long: number, speed: number): number => long / speed + EASE;
/** Metres walked `t` seconds after setting out. */
function walked(t: number, long: number, speed: number): number {
  const left = wayTime(long, speed) - t;
  if (t <= 0) return 0;
  if (left <= 0) return long;
  // A way too short for both is one swing from end to end.
  if (long < speed * EASE) return long * (0.5 - 0.5 * Math.cos((Math.PI * t) / (t + left)));
  return t < EASE ? (speed * t * t) / (2 * EASE) : left < EASE ? long - (speed * left * left) / (2 * EASE) : speed * (t - EASE / 2);
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

function along(w: Pick<Walk, 'pts' | 'sums'>, s: number, out: Moment): void {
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

function onDuty({ round, marches, salutes }: Duty, t: number, out: Moment): Moment {
  const time = ((t % round) + round) % round;
  let i = marches.length - 1;
  while (i > 0 && marches[i].at > time) i--;
  // Before the first of a round they still stand where the last one ended.
  const before = marches[i].at > time;
  const m = before ? marches[marches.length - 1] : marches[i];
  const since = before ? time + round - m.at : time - m.at;
  const long = m.sums[m.sums.length - 1];
  const gone = walked(since, long, MARCH_PACE);
  along(m, gone, out);
  out.gone = m.gone + gone;
  out.moving = since < wayTime(long, MARCH_PACE);
  out.salute = Infinity;
  for (const s of salutes) if (time >= s) out.salute = time - s;
  if (out.moving) return out;
  const came = out.yaw;
  const stands = came + wrap(m.face - came) * Math.min(1, (since - wayTime(long, MARCH_PACE)) / TURN);
  // They turn toward their next way just before they take it.
  const next = before ? marches[0] : marches[(i + 1) % marches.length];
  const left = next.at - time + (next.at < time ? round : 0);
  const ahead = Math.atan2(next.pts[1][0] - next.pts[0][0], next.pts[1][1] - next.pts[0][1]);
  out.yaw = stands + wrap(ahead - stands) * Math.min(1, Math.max(0, 1 - left / TURN));
  return out;
}

/** Where they are at `t` seconds. */
export function momentOf(p: Person, t: number, out: Moment): Moment {
  out.gone = 0;
  out.moving = false;
  if (p.duty) return onDuty(p.duty, t, out);
  if (!p.walk) {
    out.x = p.x;
    out.z = p.z;
    out.yaw = p.yaw;
    return out;
  }
  const w = p.walk;
  const long = w.sums[w.sums.length - 1];
  const leg = wayTime(long, w.speed);
  const rest = w.rest ?? w.pause;
  const round = 2 * leg + w.pause + rest;
  const time = (((t + w.from) % round) + round) % round;
  const back = time >= leg + w.pause;
  const at = back ? time - leg - w.pause : time;
  const gone = walked(at, long, w.speed);
  along(w, back ? long - gone : gone, out);
  if (back) out.yaw += Math.PI;
  out.gone = gone;
  out.moving = at < leg;
  if (out.moving) return out;
  // They turn round just before they set out again; at a counter they turn to it first.
  const turned = Math.min(1, Math.max(0, (at - leg - (back ? rest : w.pause) + TURN) / TURN));
  if (back || w.face === undefined) out.yaw += Math.PI * turned;
  else {
    const came = out.yaw;
    const to = came + wrap(w.face - came) * Math.min(1, (at - leg) / TURN);
    out.yaw = to + wrap(came + Math.PI - to) * turned;
  }
  return out;
}

export const outNow = (p: Person, hour: number): boolean => !p.hours || (hour >= p.hours[0] && hour < p.hours[1]) || hour + 24 < p.hours[1];

/** What one walks round: lamps, trees, stalls, statues. Metres from its middle. */
const roomOf = (name: string): number => (/lamp/.test(name) ? 0.7 : /tree|standard/.test(name) ? 0.9 : /stall/.test(name) ? 2.3 : /yard/.test(name) ? 2.2 : /fountain-great/.test(name) ? 8.7 : /fountain/.test(name) ? 7.2 : /column|knight/.test(name) ? 2.4 : 0);

/** Whether one can stand there without standing in a lamp, a tree, a stall or a fountain. */
export function clearOf(city: readonly Stand[]): (x: number, z: number) => boolean {
  const things = city.map((s) => ({ x: s.x, z: s.z, r: roomOf(s.name) * (/fountain/.test(s.name) ? s.size : 1) })).filter((s) => s.r > 0);
  const cells = new Map<string, typeof things>();
  for (const s of things) {
    const key = `${Math.floor(s.x / 12)},${Math.floor(s.z / 12)}`;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(s);
  }
  return (x, z) => {
    const [i, k] = [Math.floor(x / 12), Math.floor(z / 12)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = k - 1; b <= k + 1; b++) for (const s of cells.get(`${a},${b}`) ?? []) if (Math.hypot(s.x - x, s.z - z) < s.r) return false;
    return true;
  };
}

const TOWN: readonly Who[] = ['man', 'woman', 'man2', 'woman2'];
const RICH: readonly Who[] = ['noble', 'noblef'];
const ROAD: readonly Who[] = ['rover', 'roverf'];

/** So many columns march on the great streets and round the rings. */
const COLUMNS = { great: 4, ring: 3 };
/** How fast a patrol marches, m/s. */
export const MARCH_PACE = 1.25;

/**
 * #277, #283: who of `n` companies on their rounds has which rank: most are grey, fewer blue, purple is met now and then, one single red
 * one is in the city. A black one never walks the streets: there are ten in the world (#170).
 */
export function ranksOf(n: number): Rank[] {
  const purple = Math.max(1, Math.round(n * 0.07));
  const blue = Math.round(n * 0.3);
  return Array.from({ length: n }, (_, i): Rank => (i < 1 ? 'red' : i < 1 + purple ? 'purple' : i < 1 + purple + blue ? 'blue' : 'grey'));
}

/**
 * #283: whoever keeps watch in the kingdom is a knight of rank. Two at one gate or door stand alike; of every sixth pair one is
 * its captain, in purple. Those who only train (`drills`) stay the plain guard they are.
 */
export function knighted(people: Person[]): Person[] {
  let [pairs, last]: [number, Person | null] = [0, null];
  for (const p of people) {
    if (p.who !== 'guard' || p.drills) continue;
    if (p.walk) {
      Object.assign(p, { who: 'ranked', rank: 'grey', watch: 'hand', march: true } satisfies Partial<Person>);
      continue;
    }
    const second: boolean = last !== null && Math.hypot(p.x - last.x, p.z - last.z) < 26;
    if (!second) pairs++;
    const k = (pairs * 7) % 12;
    p.who = 'ranked';
    p.rank = k % 6 === 1 && !second ? 'purple' : k % 3 === 0 ? 'blue' : 'grey';
    p.watch = (['sword', 'hand', 'sword', 'ease'] as const)[pairs % 4];
    last = second ? null : p;
  }
  return people;
}

/** Everybody on the capital's streets. `middle`: the castle; within `inner` metres of it live the nobles, round them runs the moat. */
export function townsfolk(city: readonly Stand[], paving: readonly Paving[], squares: ReadonlyArray<{ x: number; z: number; r: number; groups: number }>, middle: { x: number; z: number; inner: number; moat: { from: number; to: number } }): Person[] {
  const rnd = mulberry32(266);
  const people: Person[] = [];
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const clear = clearOf(city);
  const free = (x: number, z: number): boolean => {
    // Nobody walks on the moat.
    const r = Math.hypot(x - middle.x, z - middle.z);
    if (r > middle.moat.from - 0.5 && r < middle.moat.to + 0.5) return false;
    return clear(x, z);
  };
  const seed = (): number => people.length + 1;
  /** Early birds, day people, and a few who love the evening. */
  const hours = (): readonly [number, number] => pick([[5.5, 19], [7, 21], [7, 20], [8, 23], [9, 24]] as const);

  const columns = { great: 0, ring: 0 };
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
    // On the long streets a column of six in two files behind its captain, there and back.
    const kind = p.half > 8 ? 'great' : 'ring';
    if (p.half > 5 && fine.length > 45 && columns[kind] < COLUMNS[kind]) {
      const file = Math.min(170, fine.length - 14);
      const lead = lane(9, 9 + file - 8, p.half * 0.32);
      const men = [1, 2, 3].flatMap((back) => [-0.6, 0.6].map((q) => lane(9 - back, 9 + file - 8 - back, p.half * 0.32 + q)));
      if (lead && men.every(Boolean)) {
        const company = 5000 + columns.great * 10 + columns.ring;
        columns[kind]++;
        const [pause, from] = [9, rnd() * 400];
        [lead, ...(men as P2[][])].forEach((way, n) => {
          const walk = walkOf(way, MARCH_PACE, pause, from);
          if (n > 0) walk.speed *= walk.sums[walk.sums.length - 1] / lead.reduce((sum, q, k) => sum + (k ? Math.hypot(q[0] - lead[k - 1][0], q[1] - lead[k - 1][1]) : 0), 0);
          people.push({ who: 'ranked', rank: n === 0 ? 'purple' : n < 3 ? 'blue' : 'grey', x: way[0][0], z: way[0][1], yaw: 0, walk, seed: seed(), march: true, watch: 'hand', company });
        });
      }
    }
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
      const speed = watch || knightly ? MARCH_PACE : 1 + rnd() * 0.4;
      const [pause, from, out] = [3 + rnd() * 12, rnd() * 400, hours()];
      const crew: Who[] = watch || knightly ? ['ranked', 'ranked'] : abroad ? [pick(ROAD), pick(ROAD)] : noble && rnd() < 0.7 ? [pick(RICH), pick(RICH)] : [pick(TOWN), pick(TOWN)];
      const ways = (two ? [side, side + (side > 0 ? -0.95 : 0.95)] : [side]).map((s) => lane(i, to, s));
      if (ways.some((w) => !w)) continue;
      ways.forEach((way, n) => {
        const [x, z] = way![0];
        const walk = walkOf(way!, speed, pause, from);
        // Two together keep step: the outer way is a little longer.
        if (n > 0) walk.speed *= walk.sums[walk.sums.length - 1] / (people[people.length - 1].walk!.sums.at(-1) ?? 1);
        people.push({ who: crew[n], x, z, yaw: 0, walk, hours: watch || knightly ? undefined : out, seed: seed(), ...(watch || knightly ? { march: true, watch: 'hand', company: from } : {}) });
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
  const knights = people.filter((p) => p.who === 'ranked' && !p.rank);
  const rounds = [...new Set(knights.map((p) => p.walk!.from))];
  const ranks = ranksOf(rounds.length);
  for (let i = ranks.length - 1; i > 0; i--) {
    const k = Math.floor(rnd() * (i + 1));
    [ranks[i], ranks[k]] = [ranks[k], ranks[i]];
  }
  for (const p of knights) p.rank = ranks[rounds.indexOf(p.walk!.from)];
  // A red one's companion is not another: there is one of them.
  for (const p of knights.filter((q) => q.rank === 'red').slice(1)) p.rank = 'blue';
  return people;
}
