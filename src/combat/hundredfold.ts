/**
 * Hundredfold Step (#25): the "you're already cut" timeline, pure so the
 * beat order is unit-tested on the real CombatScheduler.
 *
 *   0 … blinkWindow   blink to each target in turn (afterimages, speed lines)
 *   blinkWindow       reappear where the art began
 *   sheatheAt         the blade is sheathed
 *   cutAt             every cut line appears and every target takes its
 *                     damage in the same scheduler task (one ink frame)
 */
import type { CombatScheduler } from './CombatScheduler';

export const HUNDREDFOLD = {
  range: 25,
  maxTargets: 6,
  blinkWindow: 0.6,
  sheatheAt: 0.86,
  cutAt: 1.22,
  /** Invulnerable from the first blink until the sheathe. */
  invuln: 0.9,
};

export interface HundredfoldBeats {
  blink(index: number): void;
  reappear(): void;
  sheathe(): void;
  /** Called once per target, all inside one scheduler task. */
  cut(index: number): void;
  /** After the cuts: the ink frame, shake and sound, once. */
  afterCut(): void;
}

export function scheduleHundredfold(scheduler: CombatScheduler, count: number, beats: HundredfoldBeats): void {
  const n = Math.max(1, Math.min(HUNDREDFOLD.maxTargets, count));
  const step = HUNDREDFOLD.blinkWindow / n;
  for (let i = 0; i < n; i++) scheduler.schedule(i * step, () => beats.blink(i));
  scheduler.schedule(HUNDREDFOLD.blinkWindow, () => beats.reappear());
  scheduler.schedule(HUNDREDFOLD.sheatheAt, () => beats.sheathe());
  scheduler.schedule(HUNDREDFOLD.cutAt, () => {
    for (let i = 0; i < n; i++) beats.cut(i);
    beats.afterCut();
  });
}

/**
 * Up to six targets within range, visited nearest-neighbour from the hero so
 * the blinks read as one path. `first` (the locked or marked one) comes before
 * all others if it is in reach.
 */
export function pickHundredfoldTargets<T extends { pos: { x: number; z: number }; alive: boolean }>(
  hero: { x: number; z: number },
  candidates: readonly T[],
  first: T | null = null,
): T[] {
  const pool = candidates.filter((e) => e.alive && Math.hypot(e.pos.x - hero.x, e.pos.z - hero.z) <= HUNDREDFOLD.range);
  const out: T[] = [];
  let at = hero;
  const marked = first ? pool.indexOf(first) : -1;
  if (marked >= 0) {
    out.push(pool.splice(marked, 1)[0]);
    at = out[0].pos;
  }
  while (out.length < HUNDREDFOLD.maxTargets && pool.length > 0) {
    let best = 0;
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pool.length; i++) {
      const d = Math.hypot(pool[i].pos.x - at.x, pool[i].pos.z - at.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const next = pool.splice(best, 1)[0];
    out.push(next);
    at = next.pos;
  }
  return out;
}
