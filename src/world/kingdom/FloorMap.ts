import { clamp } from '../noise';
import type { Lawns } from './lawns';
import { AXIS, HILL_FOOT, hillGreen, inSchool, KINGDOM, LOT, onAscent, onAxis, onSteps, schoolGreen, stadiumAt, type KingdomPlan } from './plan';

/** Quarter metres in a byte, up to `FAR` metres. */
const FAR = 6;
const STEP = 0.25;

/** A rectangle of land with one number a metre: how far the nearest of what was drawn into it is. */
class Distances {
  private readonly wide: number;
  private readonly deep: number;
  private readonly data: Uint8Array;

  constructor(private readonly x0: number, private readonly z0: number, x1: number, z1: number) {
    this.wide = Math.ceil(x1 - x0) + 1;
    this.deep = Math.ceil(z1 - z0) + 1;
    // Stored half a metre up, so that a little of the inside is known too.
    this.data = new Uint8Array(this.wide * this.deep).fill((FAR + 0.5) / STEP);
  }

  /** `far`: metres from the shape's edge, less than nothing inside it. */
  draw(x0: number, x1: number, z0: number, z1: number, far: (x: number, z: number) => number): void {
    const cut = (v: number, m: number): number => clamp(v, 0, m - 1);
    const [i0, i1] = [cut(Math.floor(x0 - FAR - this.x0), this.wide), cut(Math.ceil(x1 + FAR - this.x0), this.wide)];
    const [k0, k1] = [cut(Math.floor(z0 - FAR - this.z0), this.deep), cut(Math.ceil(z1 + FAR - this.z0), this.deep)];
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        const n = k * this.wide + i;
        const v = clamp((far(this.x0 + i, this.z0 + k) + 0.5) / STEP, 0, 255);
        if (v < this.data[n]) this.data[n] = v;
      }
    }
  }

  /** Metres, between the four numbers round (x, z). */
  at(x: number, z: number): number {
    const [u, v] = [x - this.x0, z - this.z0];
    if (u < 0 || v < 0 || u >= this.wide - 1 || v >= this.deep - 1) return FAR;
    const [i, k] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - k];
    const n = k * this.wide + i;
    const { data, wide } = this;
    return ((data[n] * (1 - a) + data[n + 1] * a) * (1 - b) + (data[n + wide] * (1 - a) + data[n + wide + 1] * a) * b) * STEP - 0.5;
  }
}

/**
 * Where Caldrath's stones lie and where its green is (#280), one number a metre. The paving is as high as the land one stands on;
 * the land's own picture is drawn a hand lower under it (`sunk`), so that no shoe and no lamp's foot stands in the stones.
 */
export class FloorMap {
  /** The kingdom's land this map knows. */
  readonly rect: readonly [x0: number, z0: number, x1: number, z1: number];
  private readonly stones: Distances;
  private readonly walls: Distances;

  constructor(plan: Pick<KingdomPlan, 'paving' | 'city' | 'stairs'>, lawns: Lawns) {
    const { land, capital: c } = KINGDOM;
    this.rect = [land.x0, land.z0, land.x1 + 10, land.z1 + 20];
    this.stones = new Distances(...this.rect);
    this.walls = new Distances(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r);
    const line = (a: readonly [number, number], b: readonly [number, number], half: number): void => {
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const long = dx * dx + dz * dz || 1;
      this.stones.draw(Math.min(a[0], b[0]) - half, Math.max(a[0], b[0]) + half, Math.min(a[1], b[1]) - half, Math.max(a[1], b[1]) + half, (x, z) => {
        const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / long, 0, 1);
        // Square ends, as it is paved.
        const [ex, ez] = [x - a[0] - dx * t, z - a[1] - dz * t];
        return Math.hypot(ex, ez) - half + (t === 0 || t === 1 ? Math.min(half, Math.abs(ex * dx + ez * dz) / Math.sqrt(long)) * 0.4 : 0);
      });
    };
    for (const p of plan.paving) {
      if ('r' in p) {
        this.stones.draw(p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r, (x, z) => {
          const r = Math.hypot(x - p.x, z - p.z);
          return Math.max(r - p.r, (p.hole ?? 0) - r);
        });
      } else {
        for (let k = 1; k < p.pts.length; k++) {
          const [a, b] = [p.pts[k - 1], p.pts[k]];
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40));
          for (let i = 0; i < n; i++) line([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n], p.half);
        }
      }
    }
    for (const piece of lawns.paved) {
      const [xs, zs] = [piece.map((p) => p[0]), piece.map((p) => p[1])];
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      this.stones.draw(x0 + FAR - 1, x1 - FAR + 1, z0 + FAR - 1, z1 - FAR + 1, (x, z) => Math.max(x0 - x, x - x1, z0 - z, z - z1));
    }
    for (const s of plan.city) {
      const lot = LOT[s.name];
      if (!lot || Math.hypot(s.x - c.x, s.z - c.z) > c.r) continue;
      const [cos, sin] = [Math.cos(s.yaw), Math.sin(s.yaw)];
      const r = Math.hypot(lot.w / 2, Math.max(lot.front, lot.back));
      this.walls.draw(s.x - r, s.x + r, s.z - r, s.z + r, (x, z) => {
        const [u, v] = [(x - s.x) * cos - (z - s.z) * sin, (x - s.x) * sin + (z - s.z) * cos];
        return Math.max(Math.abs(u) - lot.w / 2, v - lot.front, -lot.back - v);
      });
    }
    // The first stretch of the King's Way, whose houses `CapitalScene` sets.
    const [kx, kz] = onAxis(393);
    this.walls.draw(kx - 40, kx + 40, kz - 40, kz + 40, (x, z) => {
      const [f, q] = [(x - kx) * AXIS.x + (z - kz) * AXIS.z, -(x - kx) * AXIS.z + (z - kz) * AXIS.x];
      return Math.max(Math.abs(f) - 30, Math.abs(q) - 22);
    });
  }

  /** Metres to the nearest stone of a street or square. */
  toStones(x: number, z: number): number {
    return this.stones.at(x, z);
  }

  /** How much lower the land is drawn there than it is; the farther versions of it more, they are coarse. */
  sunk(x: number, z: number, level: number): number {
    const d = this.stones.at(x, z);
    return d > 0.35 ? 0 : 0.1 + level * 0.08;
  }

  /** How thickly grass grows between the capital's houses and along the kingdom's roads, 0 to 1; null where this map has nothing to say. */
  lawn(x: number, z: number): number | null {
    const { capital: c } = KINGDOM;
    const r = Math.hypot(x - c.x, z - c.z);
    const d = this.stones.at(x, z);
    // Beside a road out in the country grass leans over the first stones; farther off the land has its own.
    if (r > c.r + 6) return d < 3 ? clamp((d + 0.15) / 0.4, 0, 1) : null;
    if (r < HILL_FOOT + 1) return hillGreen(x, z) ? 1 : 0;
    if (r > c.r - 3.4 || (r > c.moat.from - 1.5 && r < c.moat.to + 2)) return 0;
    if (schoolGreen(x, z)) return 0.6;
    if (inSchool(x, z, 1) || stadiumAt(x, z, 15) < 1 || onAscent(x, z, 0.6) || onSteps(x, z, 0.5)) return 0;
    const free = Math.min(d + 0.1, this.walls.at(x, z) - 0.2);
    return clamp(free / 0.4, 0, 1) * 0.85;
  }
}

