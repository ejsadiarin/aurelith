/**
 * The bow (#218): wind, and arrows that stay standing where they went in.
 * Numbers and rules, pure. Damage in units of spell power, metres and seconds.
 */
export type BowSkillId = 'longshot' | 'fivefold' | 'arrowfall' | 'partingshot' | 'homeward' | 'tailwind' | 'featherstep';
export const BOW_SKILLS: readonly BowSkillId[] = ['longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward', 'tailwind', 'featherstep'];

export const BOW = {
  /** An arrow of the hero's can be called home for this long after it went in (s). */
  stands: 9,
  /** One full draw, one arrow through everybody on the line: the farther it flew, the harder. */
  longshot: { tell: 0.55, length: 40, speed: 95, halfWidth: 0.7, near: 1.25, far: 2.7, /** Full strength from here on (m). */ from: 26 },
  /** Five at once, in a fan. `most` of them can go into one body. */
  fivefold: { tell: 0.26, arrows: 5, half: 0.4, length: 16, speed: 62, halfWidth: 0.45, damage: 0.62, most: 3 },
  /** Up, and down again on the circle. */
  arrowfall: { tell: 0.36, falls: 0.7, range: 26, radius: 4.6, waves: 5, every: 0.24, perWave: 4, damage: 0.42, slow: 0.45 },
  /** Back out of reach; the arrow goes where the hero stood. */
  partingshot: { tell: 0.05, length: 7.5, seconds: 0.36, height: 1.5, looses: 0.2, radius: 3.2, damage: 1.15, push: 1.7, hold: 0.45 },
  /** #221, the guard: a light hop back, untouchable, and one arrow on the way that stays standing. */
  featherstep: { length: 4.6, seconds: 0.28, height: 0.7, looses: 0.16, untouched: 0.28, damage: 0.55, reach: 18, speed: 70 },
  /** Everything still standing comes back, through whoever is between. */
  homeward: { tell: 0.3, range: 46, speed: 44, halfWidth: 0.6, damage: 0.5, /** Of a full blow for one body (the rest pass by it). */ most: 6, /** One after the other (s). */ apart: 0.025, arrows: 20, /** Focus back per arrow caught. */ focus: 0.8 },
  /** Every shot looses a second arrow, and the feet are light. */
  tailwind: { seconds: 8, speed: 1.15, second: 0.5, beside: 0.055 },
  /** The Ultimate: one great arrow of wind across the field. */
  horizon: { tell: 1.15, length: 70, speed: 58, halfWidth: 3, damage: 7, dig: { every: 4, radius: 2.6, depth: 1.1 }, launch: 8, stands: 14 },
} as const;

/** Longshot's strength after `d` metres of flight. */
export function longshotDamage(d: number): number {
  const s = BOW.longshot;
  const u = Math.min(1, Math.max(0, d / s.from));
  return s.near + (s.far - s.near) * u;
}

/** The turn of arrow `i` of a Fivefold off the aim (radians). */
export const fanTurn = (i: number): number => (BOW.fivefold.arrows < 2 ? 0 : (i / (BOW.fivefold.arrows - 1)) * 2 - 1) * BOW.fivefold.half;

/** Where arrow `k` of Arrowfall comes down, from the middle: spread evenly over the whole circle, the same every time. */
export function fallPlace(k: number, out: { x: number; z: number }): { x: number; z: number } {
  const n = BOW.arrowfall.waves * BOW.arrowfall.perWave;
  // Waves reach all over: neighbours in time are far apart in place.
  const i = (k * 7) % n;
  const r = Math.sqrt((i + 0.5) / n) * BOW.arrowfall.radius * 0.94;
  const a = i * 2.399963;
  out.x = Math.cos(a) * r;
  out.z = Math.sin(a) * r;
  return out;
}

/** How near (x, z) is to the way from a to b on the ground, and how far along (0–1). */
export function besideWay(x: number, z: number, ax: number, az: number, bx: number, bz: number): { gap: number; u: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const u = l2 < 1e-6 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
  return { gap: Math.hypot(x - ax - dx * u, z - az - dz * u), u };
}
