/**
 * Seeded, deterministic randomness for gameplay.
 *
 * Cosmetic VFX may keep `Math.random`; anything that can alter game state
 * (damage, crits, loot, AI, spawns) must use `rand()` so a run is reproducible
 * from `?seed=...` or `__aurelith.setSeed(n)`.
 */

const DEFAULT_SEED = 0x51f15e;

let state = DEFAULT_SEED >>> 0;
let seed = DEFAULT_SEED;

/** Mulberry32: tiny, fast, good enough for game decisions. */
export function rand(): number {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function setSeed(next: number): void {
  const normalized = Number.isFinite(next) ? Math.floor(next) : DEFAULT_SEED;
  seed = normalized >>> 0;
  state = seed;
}

export function getSeed(): number {
  return seed;
}

/** Rolls of their own from `from`: the run's own sequence goes on as if nothing had been asked. */
export function withSeed<T>(from: number, roll: () => T): T {
  const kept = state;
  state = from >>> 0;
  try {
    return roll();
  } finally {
    state = kept;
  }
}

export function randRange(min: number, max: number): number {
  return min + rand() * (max - min);
}

export function randInt(min: number, maxInclusive: number): number {
  return Math.floor(randRange(min, maxInclusive + 1));
}

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

/** Chance roll in the [0, 1) space. */
export function chance(probability: number): boolean {
  return rand() < probability;
}
