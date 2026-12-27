/**
 * Zoltraak's kin (#112): the barrage and the shots from the sky. Numbers and
 * layouts, pure. Damage is in units of spell power.
 */
export const ARCANE = {
  /** Circles open round the shoulders and fire one after another, each beam to its own place in a fan that ends `least`–`range` m away, at most `wide` m across. One enemy is struck by `most` of them. */
  zoltrain: { shots: 12, open: 0.035, first: 0.3, every: 0.075, damage: 0.32, most: 5, halfWidth: 0.75, range: 26, least: 6, wide: 7, half: 0.4 },
  /** Circles open high over the mark; each shot comes straight down. */
  zolrain: { shots: 5, height: 17, open: 0.06, first: 0.6, every: 0.11, damage: 0.45, radius: 1.5, bore: 0.8, spread: 5 },
  /** What Zoltraak writes on whoever it strikes: `every` seconds at most one (a charged shot `long`), up to `most`, gone after `life`. */
  runes: { most: 5, life: 8, every: 0.25, long: 2 },
  /** Convergence: a circle per rune round each of them, all firing inward; at `runes.most` one more from above. */
  zolring: { range: 30, radius: 6, ring: 3.1, opens: 0.03, fires: 0.55, damage: 0.28, last: 0.7, /** #214: whoever it strikes stays where they are, so long for every rune (s), at most `rootMost`. */ root: 0.25, rootMost: 1.2, lastAfter: 0.16, height: 9, shots: 16, bare: 3 },
  /**
   * The Grand Circle, an Ultimate: written over `gather` seconds in front of and
   * above the caster, then one beam as wide as a house wall for `pour` seconds.
   * In the air (`air`) it opens round the caster's own middle, just ahead of them.
   */
  zolgrand: { gather: 1.25, pour: 1.7, up: 2.9, ahead: 1.8, air: { up: 1, ahead: 1.15, clear: 3.3 }, radius: 2.1, halfWidth: 2.5, every: 0.17, ticks: 10, damage: 1.25, dig: { radius: 2.8, width: 3, depth: 1.5, bore: 2.4, steps: 14, seconds: 0.7, clearance: 4.4, ahead: 5 } },
} as const;

export interface CirclePlace {
  /** To the caster's right, up from the feet, and ahead (m). */
  right: number;
  up: number;
  ahead: number;
}

/** Shot `i` of a Barrage takes this place in the fan (0 the left edge … `shots` − 1 the right): now here, now there, every place once. */
export const barrageOrder = (i: number): number => (i * 5 + 5) % ARCANE.zoltrain.shots;

/** Where the circle of place `k` in the fan hangs: two arcs behind the shoulders, by turns. */
export function barragePlace(k: number, out: CirclePlace = { right: 0, up: 0, ahead: 0 }): CirclePlace {
  const row = k % 2;
  const a = ((k / (ARCANE.zoltrain.shots - 1)) * 2 - 1) * 1.5;
  const r = row ? 3.2 : 2.2;
  // To the caster's right is where the fan's last beam goes: no two of them cross.
  out.right = Math.sin(a) * r;
  out.up = 1.5 + Math.cos(a) * r * 0.66;
  out.ahead = -0.6 - row * 0.35;
  return out;
}

/** Half the angle of a fan `length` m long that may be `wide` m across at its end. */
export function fanHalf(length: number, half: number, wide = Infinity): number {
  return Math.min(half, Math.atan(wide / 2 / length));
}

/** How far to the side (radians, right positive) the beam of place `k` goes. */
export function barrageTurn(k: number, length: number): number {
  const c = ARCANE.zoltrain;
  return ((k / (c.shots - 1)) * 2 - 1) * fanHalf(length, c.half, c.wide);
}

/** How near (m, level) a point comes to the line from `a` to `b`, and how high the line is there. */
export function besideBeam(px: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, out: { gap: number; y: number }): { gap: number; y: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
  out.gap = Math.hypot(px - ax - dx * t, pz - az - dz * t);
  out.y = ay + (by - ay) * t;
  return out;
}

/** Seconds Convergence holds somebody's feet who carried `runes` of them. */
export const rootOf = (runes: number): number => Math.min(ARCANE.zolring.rootMost, runes * ARCANE.zolring.root);

/** The runes one enemy carries. */
export interface Runes { count: number; left: number; /** Seconds until another can be written. */ wait: number }

/** A strike of Zoltraak's kin writes; true when a rune was added. */
export function writeRune(runes: Runes, n = 1): boolean {
  const c = ARCANE.runes;
  if (runes.wait > 0) return false;
  runes.wait = c.every;
  runes.left = c.life;
  const before = runes.count;
  runes.count = Math.min(c.most, runes.count + n);
  return runes.count > before;
}

/** How many circles each of them gets, the nearest first: one per rune, at least one, `ARCANE.zolring.shots` in all. */
export function shareCircles(runes: readonly number[]): number[] {
  let left: number = ARCANE.zolring.shots;
  // Everyone gets one before anyone gets a second.
  const out = runes.map(() => (left > 0 ? (left--, 1) : 0));
  runes.forEach((n, i) => {
    const more = Math.min(left, Math.max(0, n - 1), out[i] ? Infinity : 0);
    out[i] += more;
    left -= more;
  });
  return out;
}

/** Where shot `i` of Skyfall lands when nobody stands under it: an even scatter over the circle. */
export function skyfallPlace(i: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  const { shots, spread } = ARCANE.zolrain;
  const a = i * 2.39996;
  const r = spread * 0.85 * Math.sqrt((i + 0.35) / shots);
  out.x = Math.cos(a) * r;
  out.z = Math.sin(a) * r;
  return out;
}
