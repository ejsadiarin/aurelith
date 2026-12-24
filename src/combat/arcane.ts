/**
 * Zoltraak's kin (#112): the barrage and the shots from the sky. Numbers and
 * layouts, pure. Damage is in units of spell power.
 */
export const ARCANE = {
  /** Circles open round the caster and fire one after another, each shot on a curve of its own. */
  zoltrain: { shots: 12, open: 0.035, first: 0.34, every: 0.065, damage: 0.3, bend: 1.9, halfWidth: 0.5 },
  /** Circles open high over the mark; each shot comes straight down. */
  zolrain: { shots: 8, height: 17, open: 0.06, first: 0.6, every: 0.11, damage: 0.45, radius: 1.5, bore: 0.8, spread: 5 },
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

/** Where circle `i` of the barrage hangs: two arcs behind the shoulders, opening outwards from the middle. */
export function barragePlace(i: number, out: CirclePlace = { right: 0, up: 0, ahead: 0 }): CirclePlace {
  const row = i % 2;
  const n = ARCANE.zoltrain.shots / 2;
  const k = Math.floor(i / 2);
  // 0, 1, −1, 2, −2 … from the middle out.
  const step = k % 2 ? (k + 1) / 2 : -k / 2;
  const a = (step / n) * 2.3;
  const r = row ? 3.3 : 2.3;
  out.right = Math.sin(a) * r;
  out.up = 1.5 + Math.cos(a) * r * 0.72;
  out.ahead = -0.7 - row * 0.35;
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
