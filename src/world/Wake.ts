/**
 * #238: who walks through grass and bushes parts them. A square of springs that goes with the hero: a body pushes
 * the ones it passes aside and along with it, and each swings back by itself once the body is gone, so a run leaves
 * a trail that closes behind it. Pure; `BladeGrass` hands `bytes` to the card for everything that grows.
 */
export const WAKE_SIZE = 128;
/** Metres a cell. */
export const WAKE_CELL = 0.3;
/** Stiffness and damping: back past upright once, still after about a second and a half. */
const STIFF = 34;
const DAMP = 4.6;
const REACH = (WAKE_SIZE / 2 - 3) * WAKE_CELL;

export class Wake {
  /** Lean per cell, x and z, −1…1. */
  private readonly lean = new Float32Array(WAKE_SIZE * WAKE_SIZE * 2);
  private readonly speed = new Float32Array(WAKE_SIZE * WAKE_SIZE * 2);
  readonly bytes = new Uint8Array(WAKE_SIZE * WAKE_SIZE * 2).fill(128);
  private stirred = false;
  private x = 0;
  private z = 0;

  /** The square's middle; what it leaves behind stands upright. */
  centre(x: number, z: number): void {
    if (Math.hypot(x - this.x, z - this.z) > REACH) this.clear();
    this.x = x;
    this.z = z;
  }

  /** A body of `radius` at (x, z) going (vx, vz) m/s; `weight` 0…1 as it leaves the ground. */
  push(x: number, z: number, vx: number, vz: number, radius: number, weight = 1): void {
    if (weight <= 0.02 || Math.abs(x - this.x) > REACH || Math.abs(z - this.z) > REACH) return;
    const speed = Math.hypot(vx, vz);
    const go = Math.min(1, speed / 6);
    const r = radius * (1 + 0.35 * go);
    const [dx, dz] = speed > 0.05 ? [vx / speed, vz / speed] : [0, 0];
    for (let i = Math.floor((x - r) / WAKE_CELL); i <= Math.floor((x + r) / WAKE_CELL); i++) {
      for (let j = Math.floor((z - r) / WAKE_CELL); j <= Math.floor((z + r) / WAKE_CELL); j++) {
        const ox = (i + 0.5) * WAKE_CELL - x;
        const oz = (j + 0.5) * WAKE_CELL - z;
        const d = Math.hypot(ox, oz);
        if (d >= r) continue;
        const k = 1 - d / r;
        const soft = Math.min(1, k * 1.7) * weight;
        const at = cell(i, j);
        const out = d > 0.02 ? 1 / d : 0;
        // Aside, and along with the one who runs.
        const tx = (ox * out * (1 - 0.35 * go) + dx * 0.75 * go) * soft;
        const tz = (oz * out * (1 - 0.35 * go) + dz * 0.75 * go) * soft;
        if (Math.hypot(tx, tz) < Math.hypot(this.lean[at], this.lean[at + 1]) * 0.6) continue;
        this.lean[at] += (tx - this.lean[at]) * 0.45;
        this.lean[at + 1] += (tz - this.lean[at + 1]) * 0.45;
        this.speed[at] = this.speed[at + 1] = 0;
        this.stirred = true;
      }
    }
  }

  /** Let everything swing. True when `bytes` changed. */
  update(dt: number): boolean {
    if (!this.stirred) return false;
    const h = Math.min(dt, 1 / 20);
    const { lean, speed, bytes } = this;
    let left = false;
    for (let i = 0; i < lean.length; i++) {
      if (lean[i] === 0 && speed[i] === 0) continue;
      speed[i] += (-STIFF * lean[i] - DAMP * speed[i]) * h;
      lean[i] += speed[i] * h;
      if (Math.abs(lean[i]) < 0.004 && Math.abs(speed[i]) < 0.03) lean[i] = speed[i] = 0;
      else left = true;
      bytes[i] = Math.round(Math.min(1, Math.max(-1, lean[i])) * 127) + 128;
    }
    this.stirred = left;
    return true;
  }

  /** The lean at a point. */
  at(x: number, z: number): { x: number; z: number } {
    const o = cell(Math.floor(x / WAKE_CELL), Math.floor(z / WAKE_CELL));
    return { x: this.lean[o], z: this.lean[o + 1] };
  }

  clear(): void {
    this.lean.fill(0);
    this.speed.fill(0);
    this.bytes.fill(128);
    this.stirred = true;
  }
}

function cell(i: number, j: number): number {
  return ((((j % WAKE_SIZE) + WAKE_SIZE) % WAKE_SIZE) * WAKE_SIZE + (((i % WAKE_SIZE) + WAKE_SIZE) % WAKE_SIZE)) * 2;
}
