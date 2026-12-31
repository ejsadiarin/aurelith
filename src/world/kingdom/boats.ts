import { clamp, lerp, smoothstep } from '../noise';
import { HARBOUR } from './harbour';

/**
 * The harbour's fishing boats (#279), pure: where each one is follows from the hour alone. They cast off in the morning,
 * fish in slow rounds out at sea and are home with their lanterns lit when the market is fullest.
 */
export interface Afloat {
  x: number;
  z: number;
  /** 0: the bow looks out to sea (+z). */
  yaw: number;
  /** m a second, for the wake and the sail. */
  speed: number;
  berthed: boolean;
}

interface Trip {
  /** Metres along the way: x, z every step. */
  out: Way;
  home: Way;
  /** The rounds it fishes in: middle, radius; they begin and end at the ground, bow to sea. */
  round: { x: number; z: number; r: number; side: 1 | -1 };
  berth: readonly [number, number];
  /** Hours: casts off, is there, turns home, is moored. */
  hours: readonly [number, number, number, number];
}

interface Way {
  at: Float32Array;
  sums: Float32Array;
  long: number;
}

/** Hours a boat needs for the way; one hour of the game is a minute. */
const [OUT, HOME] = [1.6, 1.9];
const ROUNDS = 2;
const TURN = 6;

function wayOf(points: ReadonlyArray<readonly [number, number]>): Way {
  const at = new Float32Array(points.length * 2);
  const sums = new Float32Array(points.length);
  points.forEach(([x, z], i) => {
    at.set([x, z], i * 2);
    if (i) sums[i] = sums[i - 1] + Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
  });
  return { at, sums, long: sums[sums.length - 1] };
}

const { x: HX, z: HZ, piers } = HARBOUR;

function tripOf(i: number): Trip {
  const pier = Math.floor(i / 2);
  const side = i % 2 ? 1 : -1;
  const [bx, bz] = [piers[pier] + side * 4.9, 140];
  // Fanned out by their berths, so that no way crosses another.
  const [gx, gz] = [-210 + i * 78, 370 + ((i * 53) % 90)];
  const out: Array<[number, number]> = [];
  for (let k = 0; k <= 120; k++) {
    const t = k / 120;
    // First clear of the pier's head, which is wider than the pier.
    out.push([lerp(bx + side * 3.4 * smoothstep(0, 0.055, t), gx, smoothstep(0.14, 0.96, t)), lerp(bz, gz, t)]);
  }
  // Home: a wide turn off the ground, in beside the berth, and round into it with the bow to the sea again.
  const home: Array<[number, number]> = [];
  const wide = 18;
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI;
    home.push([gx + side * wide * (1 - Math.cos(a)), gz + wide * Math.sin(a)]);
  }
  const mouth = 130;
  // It comes round clear of the pier and slides alongside.
  const clear = bx + side * 3;
  const [fx, lx] = [gx + side * wide * 2, clear + side * TURN * 2];
  for (let k = 1; k <= 60; k++) {
    const t = k / 60;
    home.push([lerp(fx, lx, smoothstep(0.05, 0.86, t)), lerp(gz, mouth, t)]);
  }
  for (let k = 1; k <= 16; k++) {
    const a = (k / 16) * Math.PI;
    home.push([clear + side * TURN * (1 + Math.cos(a)), mouth - TURN * Math.sin(a)]);
  }
  for (let k = 1; k <= 8; k++) home.push([lerp(clear, bx, smoothstep(0, 1, k / 8)), lerp(mouth, bz, k / 8)]);
  const [cast, back] = [5.6 + ((i * 5) % 6) * 0.3, 15.3 + ((i * 5) % 6) * 0.5];
  return { out: wayOf(out), home: wayOf(home), round: { x: gx - side * 22, z: gz, r: 22, side }, berth: [bx, bz], hours: [cast, cast + OUT, back, back + HOME] };
}

const TRIPS: readonly Trip[] = Array.from({ length: piers.length * 2 }, (_, i) => tripOf(i));
export const BOATS = TRIPS.length;

/** Rowing boats that never leave: from the town's middle, by the quay's two water stairs and along the wall. */
export const ROWERS: ReadonlyArray<readonly [dx: number, dz: number, yaw: number]> = [
  [-28.6, 120.2, 1.62], [-15.4, 120.3, 1.5], [19.6, 120.2, 1.52], [28.4, 120.3, 1.6], [-58, 120.2, 1.66], [-6, 120.2, 1.54],
];

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

function along(way: Way, s: number, out: Afloat): void {
  const { at, sums } = way;
  let [a, b] = [0, sums.length - 1];
  while (b - a > 1) {
    const mid = (a + b) >> 1;
    if (sums[mid] <= s) a = mid;
    else b = mid;
  }
  const k = clamp((s - sums[a]) / (sums[b] - sums[a]), 0, 1);
  out.x = lerp(at[a * 2], at[b * 2], k);
  out.z = lerp(at[a * 2 + 1], at[b * 2 + 1], k);
  // The bow turns evenly from one piece into the next.
  const heads = (j: number): number => {
    // Every way begins and ends with the bow straight out to sea.
    if (j < 0 || j > sums.length - 2) return -heads(clamp(j, 0, sums.length - 2));
    return Math.atan2(at[j * 2 + 2] - at[j * 2], at[j * 2 + 3] - at[j * 2 + 1]);
  };
  const own = heads(a);
  out.yaw = k > 0.5 ? own + wrap(heads(a + 1) - own) * (k - 0.5) : own + wrap(heads(a - 1) - own) * (0.5 - k);
}

/** From rest to rest, or from rest on: the share of the way after the share `t` of the time. */
const pushOff = (t: number): number => (t < 0.12 ? (t * t) / 0.24 : t - 0.06) / 0.94;

/** Where boat `i` is in the world at that hour (0 to 24). */
export function boatAt(i: number, hour: number, out: Afloat): Afloat {
  const { out: there, home, round, berth, hours: [cast, ground, turn, moored] } = TRIPS[i];
  if (hour <= cast || hour >= moored) {
    [out.x, out.z] = berth;
    out.yaw = 0;
    out.speed = 0;
    out.berthed = true;
  } else if (hour < ground) {
    along(there, pushOff((hour - cast) / OUT) * there.long, out);
    out.speed = there.long / (OUT * 60);
    out.berthed = false;
  } else if (hour < turn) {
    const a = ((hour - ground) / (turn - ground)) * ROUNDS * Math.PI * 2;
    out.x = round.x + round.side * round.r * Math.cos(a);
    out.z = round.z + round.r * Math.sin(a);
    out.yaw = wrap(-round.side * a);
    out.speed = (ROUNDS * Math.PI * 2 * round.r) / ((turn - ground) * 60);
    out.berthed = false;
  } else {
    const gone = (1 - pushOff(1 - (hour - turn) / HOME)) * home.long;
    along(home, gone, out);
    // The last metres it is hauled in sideways by its ropes.
    out.yaw *= 1 - 0.6 * smoothstep(home.long - 10.4, home.long - 7, gone);
    out.speed = home.long / (HOME * 60);
    out.berthed = false;
  }
  out.x += HX;
  out.z += HZ;
  return out;
}
