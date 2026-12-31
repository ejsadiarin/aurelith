import { mulberry32, noise2 } from '../noise';
import { AXIS, KINGDOM, LOT, onAxis, type Paving, type Stand } from './plan';

type P2 = readonly [number, number];
/** One vertex to the metre round the great market, and what counts as a lawn there: at least so wide (half, metres). */
const REACH = 122;
const SIDE = REACH * 2 + 1;
const ROUND = 2.8;
const FAR = 6;

export interface Lawns {
  /** Corners and slivers too small for a lawn, as convex pieces to pave. */
  paved: P2[][];
  /** Where a lawn meets the stones: from, to, and at both ends the way toward the stones. */
  kerbs: Array<[P2, P2, P2, P2]>;
  /** What grows and stands along their edges. */
  stands: Stand[];
}

/**
 * The lawns round Caldrath's great market (#274). Between streets, square and houses the plan leaves whatever is left
 * over, down to sharp green corners. Here every lawn is what a disc of `ROUND` metres can reach, so its corners are
 * round; the rest is paved, a kerb runs along it, bushes and a few benches stand at its edge.
 */
export function lawnsOf(paving: readonly Paving[], city: readonly Stand[], g: (x: number, z: number) => number): Lawns {
  const [mx, mz] = onAxis(330);
  const { x: cx, z: cz, r: wall, moat } = KINGDOM.capital;
  // The slope between the city's terraces is green down to the last corner.
  const { terrace } = KINGDOM;
  const at = (i: number): P2 => [mx - REACH + (i % SIDE), mz - REACH + Math.floor(i / SIDE)];
  const stones = new Float32Array(SIDE * SIDE).fill(FAR);
  const walls = new Float32Array(SIDE * SIDE).fill(FAR);
  /** The nearer of what is there and a shape within this box, whose edge lies `far` away (less than nothing inside). */
  const near = (into: Float32Array, x0: number, x1: number, z0: number, z1: number, far: (x: number, z: number) => number): void => {
    const cut = (v: number, m: number): number => Math.min(SIDE - 1, Math.max(0, Math.round(v - m + REACH)));
    if (x1 + FAR < mx - REACH || x0 - FAR > mx + REACH || z1 + FAR < mz - REACH || z0 - FAR > mz + REACH) return;
    for (let k = cut(z0 - FAR, mz); k <= cut(z1 + FAR, mz); k++) {
      for (let i = cut(x0 - FAR, mx); i <= cut(x1 + FAR, mx); i++) {
        const n = k * SIDE + i;
        into[n] = Math.min(into[n], far(mx - REACH + i, mz - REACH + k));
      }
    }
  };
  for (const p of paving) {
    if ('r' in p) {
      near(stones, p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r, (x, z) => {
        const r = Math.hypot(x - p.x, z - p.z);
        return Math.max(r - p.r, (p.hole ?? 0) - r);
      });
      continue;
    }
    for (let k = 1; k < p.pts.length; k++) {
      const [[ax, az], [bx, bz]] = [p.pts[k - 1], p.pts[k]];
      const [dx, dz] = [bx - ax, bz - az];
      const long = dx * dx + dz * dz;
      near(stones, Math.min(ax, bx) - p.half, Math.max(ax, bx) + p.half, Math.min(az, bz) - p.half, Math.max(az, bz) + p.half, (x, z) => {
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / long));
        return Math.hypot(x - ax - dx * t, z - az - dz * t) - p.half;
      });
    }
  }
  const box = (x: number, z: number, yaw: number, w: number, front: number, back: number): void => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const r = Math.hypot(w / 2, Math.max(front, back));
    near(walls, x - r, x + r, z - r, z + r, (px, pz) => {
      const [u, v] = [(px - x) * c - (pz - z) * s, (px - x) * s + (pz - z) * c];
      const [a, b] = [Math.abs(u) - w / 2, Math.max(v - front, -back - v)];
      return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
    });
  };
  for (const s of city) if (LOT[s.name]) box(s.x, s.z, s.yaw, LOT[s.name].w, LOT[s.name].front, LOT[s.name].back);
  // The first stretch of the King's Way, whose houses `CapitalScene` sets.
  const [kx, kz] = onAxis(388);
  box(kx, kz, Math.atan2(AXIS.x, AXIS.z), 54, 34, 34);

  const lawn = new Float32Array(SIDE * SIDE).fill(-FAR);
  for (let n = 0; n < lawn.length; n++) {
    const wide = Math.min(stones[n], walls[n]);
    if (wide < ROUND) continue;
    lawn[n] = Math.max(lawn[n], wide);
    // This disc is lawn. Of the wider ones the narrower beside them already tell the edge.
    if (wide > ROUND + 1.5) continue;
    const [i, k] = [n % SIDE, Math.floor(n / SIDE)];
    const reach = Math.ceil(wide + 1.5);
    for (let dz = -Math.min(reach, k); dz <= Math.min(reach, SIDE - 1 - k); dz++) {
      for (let dx = -Math.min(reach, i); dx <= Math.min(reach, SIDE - 1 - i); dx++) {
        const m = n + dz * SIDE + dx;
        lawn[m] = Math.max(lawn[m], wide - Math.hypot(dx, dz));
      }
    }
  }
  /** Toward the stones. */
  const out = (n: number): P2 => {
    const [x, z] = [lawn[n - 1] - lawn[n + 1], lawn[n - SIDE] - lawn[n + SIDE]];
    const long = Math.hypot(x, z) || 1;
    return [x / long, z / long];
  };
  const made: Lawns = { paved: [], kerbs: [], stands: [] };
  const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  type Corner = { p: P2; lawn: number; stone: number };
  const keep = (shape: Corner[], side: (c: Corner) => number): Corner[] =>
    shape.flatMap((a, i) => {
      const b = shape[(i + 1) % shape.length];
      const [m, n] = [side(a), side(b)];
      const t = m / (m - n);
      const edge = m < 0 !== n < 0 ? [{ p: mix(a.p, b.p, t), lawn: a.lawn + (b.lawn - a.lawn) * t, stone: a.stone + (b.stone - a.stone) * t }] : [];
      return m < 0 ? edge : [a, ...edge];
    });
  const inside = (x: number, z: number): boolean => {
    const r = Math.hypot(x - cx, z - cz);
    return Math.hypot(x - mx, z - mz) < REACH - 2 && r > moat.to + 9 && r < wall - 16 && (r < terrace.from - 0.5 || r > terrace.to + 0.5);
  };
  /** A square metre wholly to be paved. */
  const bare = (a: number): boolean => [a, a + 1, a + SIDE, a + SIDE + 1].every((n) => lawn[n] <= 0 && stones[n] > -0.15 && walls[n] > -1.2);
  for (let k = 1; k < SIDE - 2; k++) {
    for (let i = 1; i < SIDE - 2; i++) {
      const a = k * SIDE + i;
      if (!inside(...at(a))) continue;
      let run = 0;
      while (run < 4 && i + run < SIDE - 2 && bare(a + run)) run++;
      if (run) {
        made.paved.push([at(a), at(a + run), at(a + run + SIDE), at(a + SIDE)]);
        i += run - 1;
        continue;
      }
      for (const three of [[a, a + 1, a + SIDE + 1], [a, a + SIDE + 1, a + SIDE]]) {
        if (three.every((n) => lawn[n] > 0)) continue;
        const shape = three.map((n): Corner => ({ p: at(n), lawn: lawn[n], stone: stones[n] }));
        // A hand under the stones that lie there already, so that no seam opens; under a house nobody looks.
        if (three.some((n) => stones[n] > -0.15) && three.some((n) => walls[n] > -1.2)) {
          const piece = keep(keep(shape, (c) => -c.lawn), (c) => c.stone + 0.15);
          if (piece.length > 2) made.paved.push(piece.map((c) => c.p));
        }
        const ends: Array<[P2, P2]> = [];
        let house = false;
        for (let e = 0; e < 3; e++) {
          const [m, n] = [three[e], three[(e + 1) % 3]];
          if (lawn[m] > 0 === lawn[n] > 0) continue;
          const t = lawn[m] / (lawn[m] - lawn[n]);
          ends.push([mix(at(m), at(n), t), mix(out(m), out(n), t)]);
          house ||= walls[m] < Math.min(stones[m], 1);
        }
        if (ends.length === 2 && !house) made.kerbs.push([ends[0][0], ends[1][0], ends[0][1], ends[1][1]]);
      }
    }
  }
  // Bushes in drifts behind the kerb and along the backs of the houses, now and then a bench that looks to the street.
  const rnd = mulberry32(2745);
  const stood: P2[] = city.filter((s) => /tree|lamp|yard/.test(s.name) && Math.hypot(s.x - mx, s.z - mz) < REACH + 5).map((s) => [s.x, s.z]);
  const free = (p: P2, room: number): boolean => stood.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > room);
  const put = (name: string, [x, z]: P2, yaw: number, size: number, sink: number): void => {
    stood.push([x, z]);
    made.stands.push({ name, x, y: g(x, z) - sink, z, yaw, size });
  };
  let benches = 0;
  for (let i = 0; i < 16000 && made.stands.length < 330; i++) {
    const n = Math.floor(1 + rnd() * (SIDE - 2)) * SIDE + Math.floor(1 + rnd() * (SIDE - 3));
    const p = at(n);
    if (!inside(...p) || lawn[n] < 0.9) continue;
    const [ox, oz] = out(n);
    if (benches < 12 && lawn[n] < 1.7 && stones[n] < 2 && walls[n] > 4 && free(p, benches ? 5 : 3) && made.stands.every((s) => s.name !== 'cd-yard-bench' || Math.hypot(s.x - p[0], s.z - p[1]) > 24)) {
      put('cd-yard-bench', p, Math.atan2(ox, oz), 1, 0);
      benches++;
    } else if (lawn[n] < (walls[n] < stones[n] ? 2.4 : 1.8) && noise2(p[0] * 0.13, p[1] * 0.13 + 40) > 0.42 && free(p, 1.05)) put(rnd() < 0.6 ? 'cd-bush-a' : 'cd-bush-b', p, rnd() * 6, 0.5 + rnd() * 0.45, 0.12);
  }
  return made;
}
