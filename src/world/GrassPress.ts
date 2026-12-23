/**
 * #128: where skills have laid the grass down. A toroidal 1 m grid of pressure
 * over the same window as `BladeGrass`: effects near the ground press the cells
 * they cover, the blades there lie flat and outward, hold for a moment and rise
 * again. Pure; the grass uploads `bytes` as a texture while anything is pressed.
 */
export const PRESS_SIZE = 128;
/** Pressure over 1 is the time the blades stay down once the effect has passed. */
const MOST = 1.8;
/** Pressure lost per second: down for ~0.7 s, then up over ~0.9 s. */
const RISE = 1.1;
/** An effect this far over the ground (m) leaves the grass alone; full strength below the first. */
const REACH: readonly [number, number] = [1.2, 3.4];

export class GrassPress {
  private readonly value = new Float32Array(PRESS_SIZE * PRESS_SIZE);
  readonly bytes = new Uint8Array(PRESS_SIZE * PRESS_SIZE);
  /** Cells still down after the last update. */
  pressed = 0;
  private fresh = false;

  /** `above`: the effect's height over the ground there. */
  press(x: number, z: number, radius: number, above: number, strength = 1): void {
    const t = Math.min(1, Math.max(0, (above - radius * 0.35 - REACH[0]) / (REACH[1] - REACH[0])));
    const amount = strength * MOST * (1 - t * t * (3 - 2 * t));
    if (amount < 0.05 || !(radius > 0)) return;
    // A cell's centre stands for its square: even a thin effect reaches one.
    const r = Math.min(24, radius + 0.7);
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) {
      for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) {
        const d = Math.hypot(i + 0.5 - x, j + 0.5 - z) / r;
        if (d >= 1) continue;
        const soft = d < 0.6 ? 1 : 1 - (d - 0.6) / 0.4;
        const at = cell(i, j);
        const v = amount * soft;
        if (v > this.value[at]) {
          this.value[at] = v;
          this.fresh = true;
        }
      }
    }
  }

  /** How flat the grass lies at a point, 0..1. */
  at(x: number, z: number): number {
    return Math.min(1, this.value[cell(Math.floor(x), Math.floor(z))]);
  }

  /** Let the blades rise. True when `bytes` changed. */
  update(dt: number): boolean {
    if (!this.fresh && this.pressed === 0) return false;
    this.fresh = false;
    let n = 0;
    for (let i = 0; i < this.value.length; i++) {
      const v = this.value[i];
      if (v <= 0) {
        this.bytes[i] = 0;
        continue;
      }
      const next = Math.max(0, v - RISE * dt);
      this.value[i] = next;
      const down = Math.min(1, next);
      this.bytes[i] = Math.round(down * down * (3 - 2 * down) * 255);
      if (next > 0) n++;
    }
    this.pressed = n;
    return true;
  }

  clear(): void {
    this.value.fill(0);
    this.fresh = true;
  }
}

function cell(i: number, j: number): number {
  const x = ((i % PRESS_SIZE) + PRESS_SIZE) % PRESS_SIZE;
  const z = ((j % PRESS_SIZE) + PRESS_SIZE) % PRESS_SIZE;
  return z * PRESS_SIZE + x;
}
