import type { SpellId } from '../game/types';

/**
 * #178: what a dash gets for free, and what it has to earn. Pure, so a Rival
 * (#82) or a server can run the same rules.
 *
 * A dash goes where it was aimed. If that was nearly at somebody, it goes at
 * them: the hand slips, the eye did not. It meets somebody walking where their
 * way takes them. It is decided once, when the dash is cast: whoever stops,
 * turns or steps aside afterwards is missed.
 */
export const LAST_STEP = {
  /** How far off the aim may be and still be helped (radians). */
  angle: (15 * Math.PI) / 180,
  /** How near its end somebody has to stand (m), past their own girth. Leaps pick within it too. */
  beside: 1.5,
  /** What is left of a dash's rest once it has landed (s). A miss rests in full. */
  earned: 1.2,
} as const;

/** Ground dashes that are helped onto their line, and how far each goes (m). */
export const STEERED: Partial<Record<SpellId, number>> = { flashcut: 12, shieldrush: 7, thunderstep: 8, swallow: 9.6, wake: 15 };

/** How many of a dash that comes back may follow one another before it rests in full, hits or not. */
export const IN_A_ROW: Partial<Record<SpellId, number>> = { thunderstep: 3, shieldrush: 3, petal: 3, heron: 3, skyclap: 3 };

/** Dashes and leaps that come back when they land. (Flashcut is one long step: it never does.) (Swallow Chain and Wake of Blades have runs of their own.) */
export const EARNING: ReadonlySet<SpellId> = new Set<SpellId>(['shieldrush', 'thunderstep', 'petal', 'heron', 'skyclap']);

/** Seconds from the press until a dash is on its way to them: they are met where they walk to, not where they were (#214). */
export const ON_THE_WAY: Partial<Record<SpellId, number>> = { flashcut: 0.31, shieldrush: 0.24, thunderstep: 0.23, swallow: 0.12, wake: 0.34 };
/** No faster than a run: whoever dashes just then is not followed (m/s). */
export const WALKS = 7.5;

export interface StepTarget {
  x: number;
  z: number;
  radius: number;
}

/** The way a dash aimed along `yaw` really goes: at the one nearest its line, or as it was aimed. */
export function lastStep(x: number, z: number, yaw: number, reach: number, targets: Iterable<StepTarget>): number {
  let best = LAST_STEP.angle;
  let out = yaw;
  for (const t of targets) {
    const dx = t.x - x;
    const dz = t.z - z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3 || d - t.radius > reach + LAST_STEP.beside) continue;
    const at = Math.atan2(dx, dz);
    const off = Math.abs(Math.atan2(Math.sin(at - yaw), Math.cos(at - yaw)));
    if (off > best) continue;
    best = off;
    out = at;
  }
  return out;
}
