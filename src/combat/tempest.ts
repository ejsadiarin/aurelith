/**
 * Storm, Gale and Solar magic (#101): the numbers and the rules of Chain
 * Lightning, Storm Cloud, Cyclone, Updraft and Wildfire. Pure and clock-free,
 * like `stone.ts`: randomness comes in as a function. Damage is in units of
 * spell power, strength in clash power.
 */
export type TempestId = 'chainbolt' | 'stormcloud' | 'cyclone' | 'updraft' | 'wildfire';

export const TEMPEST = {
  chainbolt: {
    range: 24,
    /** The first target is the one nearest the aim within this (m). */
    seek: 4,
    /** A leap: how far, and how much further out of water. */
    jump: 6,
    wetJump: 5,
    /** Targets on dry ground, and at most through water. */
    targets: 4,
    wetTargets: 8,
    /** Seconds from one target to the next: the eye can follow it. */
    hop: 0.09,
    damage: 2.4,
    /** Each leap keeps this share; out of a soaked target it loses nothing. */
    keep: 0.86,
  },
  stormcloud: {
    range: 20,
    radius: 5,
    height: 7.2,
    /** It gathers this long before it can strike (s). */
    gather: 0.9,
    life: 7,
    every: 0.8,
    /** The feeler that comes down before a strike (s). */
    tell: 0.28,
    /** Slower than this is standing still (m/s). */
    still: 0.7,
    blast: 1.5,
    damage: 0.68,
    /** A strike into a waterspout reaches everyone it holds, this much harder. */
    spout: 1.5,
  },
  cyclone: {
    range: 18,
    from: 2.6,
    /** It gathers on the spot, then walks (s, m/s). */
    gather: 0.35,
    speed: 4.6,
    life: 4.4,
    core: 1.9,
    pull: 5,
    height: 6.6,
    /** How fast it drags someone toward its middle (m/s), and how high it holds them. */
    drag: 7.5,
    lift: 0.9,
    tick: 0.35,
    damage: 0.3,
    /** What it has taken on lasts at least this long (s). */
    hold: 0.6,
    /** It looks this far ahead of its middle for something to take on (m). */
    ahead: 1.5,
  },
  updraft: {
    range: 18,
    radius: 2.7,
    height: 8.5,
    /** Air rushes in along the ground before it rises (s). */
    tell: 0.45,
    life: 5,
    damage: 0.85,
    /** An enemy is held up this long, then let go (s). */
    carry: 1.5,
    lift: 3.6,
    fall: 1.45,
    fallRadius: 1.8,
    rise: 9.5,
  },
  wildfire: {
    range: 16,
    radius: 2.2,
    /** The fire runs along the ground to where it was thrown (m/s). */
    run: 34,
    damage: 2.4,
    /** Damage per second of the ground it burns. */
    burn: 0.12,
    /** Never more ground than this (m²), and never longer (s). */
    most: 130,
    life: 12,
    /** A burning metre tries to pass it on this often (s), this many times. */
    every: 0.4,
    tries: 5,
    calm: 0.13,
    /** Wind: how long a gust drives it (s). */
    gust: 3,
  },
} as const;

/** #120: the same numbers in hands that cast wider. */
export type Tempest = { readonly [K in keyof typeof TEMPEST]: { readonly [P in keyof (typeof TEMPEST)[K]]: number } };
const WIDER = new Map<number, Tempest>([[1, TEMPEST]]);
export function tempestFor(area: number): Tempest {
  let t = WIDER.get(area);
  if (!t) {
    const { chainbolt, stormcloud, cyclone, updraft, wildfire } = TEMPEST;
    t = {
      chainbolt,
      stormcloud: { ...stormcloud, radius: stormcloud.radius * area, blast: stormcloud.blast * area, damage: stormcloud.damage * 1.1 },
      cyclone: { ...cyclone, core: cyclone.core * area, pull: cyclone.pull * area, height: cyclone.height * area, damage: cyclone.damage * 1.1 },
      updraft: { ...updraft, radius: updraft.radius * area },
      wildfire: { ...wildfire, radius: wildfire.radius * area, most: wildfire.most * area * area },
    };
    WIDER.set(area, t);
  }
  return t;
}

/* ---- lightning ------------------------------------------------------------ */

export interface ChainTarget {
  x: number;
  z: number;
  /** Soaked, or standing in water. */
  wet: boolean;
}

/** How far lightning leaps out of a target. */
export function leapOf(wet: boolean): number {
  return TEMPEST.chainbolt.jump + (wet ? TEMPEST.chainbolt.wetJump : 0);
}

/** May it leap once more, after `struck` targets of which `wet` were in water? Each wet one buys another. */
export function leapsOn(struck: number, wet: number): boolean {
  const c = TEMPEST.chainbolt;
  return struck < Math.min(c.wetTargets, c.targets + wet);
}

/** The next target: the nearest it can reach, a wet one as if it stood 3 m nearer. −1: none. */
export function nextLeap(from: ChainTarget, all: readonly ChainTarget[], taken: ReadonlySet<number>): number {
  const reach = leapOf(from.wet);
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < all.length; i++) {
    if (taken.has(i)) continue;
    const t = all[i];
    const d = Math.hypot(t.x - from.x, t.z - from.z);
    if (d > reach) continue;
    const weighed = d - (t.wet ? 3 : 0);
    if (weighed < least) {
      least = weighed;
      best = i;
    }
  }
  return best;
}

/** Who a Storm Cloud strikes: the fastest under it; the soaked draw it even standing still. −1: nobody. */
export function cloudPick(under: ReadonlyArray<{ speed: number; wet: boolean }>): number {
  let best = -1;
  let most = 0;
  for (let i = 0; i < under.length; i++) {
    const { speed, wet } = under[i];
    if (speed < TEMPEST.stormcloud.still && !wet) continue;
    const draw = speed + (wet ? 2.5 : 0);
    if (draw > most) {
      most = draw;
      best = i;
    }
  }
  return best;
}

/* ---- wind ----------------------------------------------------------------- */

/** What a column of wind is made of. */
export type WindLoad = 'air' | 'dust' | 'fire' | 'water';

export interface WindGround {
  burning: number;
  wet: number;
  /** 0 bare … 1 grass. */
  fuel: number;
}

/**
 * What the column is made of after crossing this ground. Fire and water it
 * keeps until the other one meets it: then both go up in steam and it is wind
 * again.
 */
export function takeOn(now: WindLoad, g: WindGround): { load: WindLoad; steam: boolean } {
  const fire = g.burning >= 0.35;
  const water = g.wet >= 0.35;
  if ((now === 'fire' && water) || (now === 'water' && fire)) return { load: 'air', steam: true };
  if (now === 'fire' || now === 'water') return { load: now, steam: false };
  if (fire) return { load: 'fire', steam: false };
  if (water) return { load: 'water', steam: false };
  return { load: g.fuel < 0.35 ? 'dust' : 'air', steam: false };
}

/** The art (`table.ts`) a Cyclone's blows count as. */
export function cycloneArt(load: WindLoad): 'cyclone' | 'firestorm' | 'waterspout' {
  return load === 'fire' ? 'firestorm' : load === 'water' ? 'waterspout' : 'cyclone';
}

/** Upward speed that brings something at `height` to `top` and holds it there. */
export function liftSpeed(height: number, top: number, rise: number): number {
  return Math.max(-2, Math.min(rise, (top - height) * 3.2));
}

/* ---- wildfire ------------------------------------------------------------- */

export interface FireGround {
  /** 0 bare … 1 grass. */
  fuel(x: number, z: number): number;
  /** Nothing in the way: no water, ice or raised stone. */
  open(x: number, z: number): boolean;
  /** Still alight (rain, a wave or earth may have put it out). */
  burning(x: number, z: number): boolean;
}

interface Ember {
  ix: number;
  iz: number;
  next: number;
  tries: number;
}

const STEPS: ReadonlyArray<readonly [number, number]> = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const key = (ix: number, iz: number): number => (iz + 4096) * 8192 + ix + 4096;

/**
 * A fire that goes on by itself over a 1 m grid. Each burning metre tries its
 * neighbours a few times: slowly and to all sides in calm air, fast and one way
 * in the wind. Bare ground, water, ice and stone don't take it, ground that has
 * burned doesn't burn again, and it ends at `most` metres or `life` seconds.
 */
export class Wildfire {
  private readonly embers: Ember[] = [];
  private readonly burned = new Set<number>();
  private t = 0;
  private gust = 0;
  private wx = 0;
  private wz = 0;

  constructor(
    x: number,
    z: number,
    radius: number,
    private readonly random: () => number,
    private readonly most: number = TEMPEST.wildfire.most,
  ) {
    const r = Math.ceil(radius);
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) if (Math.hypot(cx + dx + 0.5 - x, cz + dz + 0.5 - z) <= radius) this.light(cx + dx, cz + dz);
    }
  }

  /** Square metres it has burned. */
  get area(): number {
    return this.burned.size;
  }

  get done(): boolean {
    return this.embers.length === 0 || this.t >= TEMPEST.wildfire.life || this.burned.size >= this.most;
  }

  /** The way it is driven, 0–1 strong. */
  get wind(): { x: number; z: number; strength: number } {
    return { x: this.wx, z: this.wz, strength: Math.max(0, this.gust / TEMPEST.wildfire.gust) };
  }

  /** Is any of its fire within `reach` of a point? */
  near(x: number, z: number, reach: number): boolean {
    for (const e of this.embers) if (Math.hypot(e.ix + 0.5 - x, e.iz + 0.5 - z) <= reach) return true;
    return false;
  }

  /** Wind going (dx, dz): drives it that way for a while. */
  blow(dx: number, dz: number): void {
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    this.wx = dx / l;
    this.wz = dz / l;
    this.gust = TEMPEST.wildfire.gust;
    // It answers at once, not at the next round.
    for (const e of this.embers) {
      e.next = Math.min(e.next, 0.12);
      e.tries = Math.max(e.tries, 3);
    }
  }

  /** `lit` is called for every metre that catches, with the way the fire came. */
  step(dt: number, ground: FireGround, lit: (x: number, z: number, dx: number, dz: number) => void): void {
    if (this.done) return;
    const w = TEMPEST.wildfire;
    this.t += dt;
    this.gust = Math.max(0, this.gust - dt);
    const windy = this.gust > 0;
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.next -= dt;
      if (e.next > 0) continue;
      e.next += w.every * (windy ? 0.42 : 1) * (0.7 + this.random() * 0.6);
      if (--e.tries < 0 || !ground.burning(e.ix + 0.5, e.iz + 0.5)) {
        this.embers.splice(i, 1);
        continue;
      }
      for (const [dx, dz] of STEPS) {
        if (this.burned.size >= w.most) return;
        const ix = e.ix + dx;
        const iz = e.iz + dz;
        if (this.burned.has(key(ix, iz))) continue;
        const x = ix + 0.5;
        const z = iz + 0.5;
        const fuel = ground.fuel(x, z);
        if (fuel < 0.35) continue;
        const l = Math.hypot(dx, dz);
        const along = (dx * this.wx + dz * this.wz) / l;
        const chance = (windy ? (along > 0.6 ? 0.8 : along > 0.2 ? 0.16 : 0) : w.calm / l) * fuel;
        if (this.random() >= chance || !ground.open(x, z)) continue;
        this.light(ix, iz);
        lit(x, z, dx / l, dz / l);
      }
    }
  }

  private light(ix: number, iz: number): void {
    this.burned.add(key(ix, iz));
    this.embers.push({ ix, iz, next: TEMPEST.wildfire.every * (0.6 + this.random() * 0.8), tries: TEMPEST.wildfire.tries });
  }
}
