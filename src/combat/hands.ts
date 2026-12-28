/**
 * How fast the hanging Lodestone draws someone `d` m away (m/s), `t` seconds after it opened: next to nothing at first,
 * then more and more, and the more the nearer they are.
 */
export function stonePull(d: number, t: number): number {
  const h = HANDS.lodestone;
  const near = Math.max(0, 1 - d / h.radius);
  const u = Math.min(1, t / h.ramp);
  return d >= h.radius ? 0 : h.pull * u * u * (3 - 2 * u) * (0.38 + 0.62 * near);
}

/**
 * Who gets out of the hanging stone's reach. A dash skill always does. The evade everybody has does not: begun within
 * its reach, it ends no farther from the stone than it began. Returns the share of the way it goes (0–1).
 */
export function stoneLets(kind: 'evade' | 'skill', sx: number, sz: number, x: number, z: number, tx: number, tz: number): number {
  if (kind === 'skill') return 1;
  const ax = x - sx;
  const az = z - sz;
  const from = Math.hypot(ax, az);
  if (from >= HANDS.lodestone.radius || Math.hypot(tx - sx, tz - sz) <= from) return 1;
  // Where the way leaves the circle it began on: across the stone and round it is free, straight out is not.
  const dx = tx - x;
  const dz = tz - z;
  const along = -2 * (ax * dx + az * dz);
  return along <= 0 ? 0 : Math.min(1, along / (dx * dx + dz * dz));
}

/** Bare hands (#119): numbers. Damage in units of spell power, metres and seconds. */
export const HANDS = {
  /** `pick`: this near the cursor and it is them it goes behind; `lost`: how long they look for the hero. */
  elsewhere: { range: 14, pick: 2.6, behind: 1.5, lost: 0.55 },
  lodestone: {
    range: 18, height: 1.7, radius: 7.5, every: 0.25, tickDamage: 0.075, shut: 1.3, shutRadius: 3.6,
    /** #225: short of what makes a hero reel (`DUEL.reelFrom`): it throws them off, it is no stun. */
    hold: 0.6,
    /** It hangs this long. They are slowed to `slow` at once; the pull (m/s, at its heart) takes `ramp` seconds to grow. Nearer than `core` nobody gets away. */
    seconds: 3, slow: 0.35, ramp: 1.6, pull: 9, core: 1.5,
    /** Cast again: it flies this fast and far, and whoever is within `grip` goes with it. */
    speed: 9, reach: 14, grip: 3.4, drag: 11,
    /** Elsewhere takes it away, with the cursor within `pick` m of its middle; it `waits` this long (s) to be set down; then it comes back `gather` seconds before it shuts, drawing them in at `rush` m/s. */
    pick: 1.35, waits: 4.6, gather: 0.6, rush: 15, away: 2.4,
  },
  recoil: { tell: 0.3, length: 18, half: 0.8, damage: 2.7, knock: 3.8, hold: 0.7 },
} as const;
