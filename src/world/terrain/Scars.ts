import * as THREE from 'three';
import { patchTexture } from '../patchTexture';
import { clamp, smoothstep } from '../noise';

/**
 * The healing world (owner decision, 2026-12-24): in the open world a skill
 * opens the ground for the eye only. A wound is a stamp in a window of the
 * land round the viewer (a texel is a world cell modulo the window); the
 * terrain and the grass read it and close it by its age on the GPU, so a scar
 * costs nothing after the frame it was made. Heights, colliders and saves
 * never hear of it.
 *
 * Channels: R depth (m, down; the lip is negative) · G bare earth · B when it
 * was made (s, `now`'s clock) · A soot.
 */
const SIZE = 512;
const CELL = 0.25;
export const SCAR_WINDOW = SIZE * CELL;
/** Seconds a wound stays open, then takes to close; the grass is back a little later. */
export const SCAR_HOLD = 2.2;
export const SCAR_CLOSE = 2.4;
const GRASS_LAG = 0.9;
/** Everything has healed by then. */
export const SCAR_LIFE = SCAR_HOLD + SCAR_CLOSE + GRASS_LAG;
/** The deepest a wound is ever shown (m): feet stay near the ground. */
const DEEPEST = 0.95;

const texture = new THREE.DataTexture(new Float32Array(SIZE * SIZE * 4), SIZE, SIZE, THREE.RGBAFormat, THREE.FloatType);
texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
texture.magFilter = texture.minFilter = THREE.LinearFilter;
texture.generateMipmaps = false;
texture.needsUpdate = true;

export const scarUniforms = {
  uScar: { value: texture as THREE.Texture },
  /** Centre xz · 1 / window · now (0: nothing is open). */
  uScarT: { value: new THREE.Vector4(0, 0, 1 / SCAR_WINDOW, 0) },
};

/** `scarAt(xz)`: depth now (m), bare earth, age (s), soot. */
export const SCAR_GLSL = /* glsl */ `
uniform highp sampler2D uScar;
uniform vec4 uScarT;
vec4 scarAt(vec2 at) {
  if (uScarT.w <= 0.0) return vec4(0.0);
  vec2 rel = abs(at - uScarT.xy) * uScarT.z;
  if (max(rel.x, rel.y) > 0.485) return vec4(0.0);
  vec4 s = texture(uScar, at * uScarT.z);
  float age = max(0.0, uScarT.w - s.b);
  float open = 1.0 - smoothstep(${SCAR_HOLD.toFixed(2)}, ${(SCAR_HOLD + SCAR_CLOSE).toFixed(2)}, age);
  // Bare earth closes from its rim inward: what is deepest heals last.
  float bare = 1.0 - smoothstep(0.0, 0.35, (age - ${SCAR_HOLD.toFixed(2)}) / ${(SCAR_CLOSE + GRASS_LAG).toFixed(2)} * 1.35 - s.g * 0.9);
  return vec4(s.r * open, s.g * bare, age, s.a * bare);
}
`;

/** How deep a wound of real depth `d` is shown (m). */
export function shownDepth(d: number): number {
  return DEEPEST * (1 - Math.exp(-d * 0.85));
}

/** How much of a wound's depth is left at an age (CPU mirror of the shader). */
export function openness(age: number): number {
  return 1 - smoothstep(SCAR_HOLD, SCAR_HOLD + SCAR_CLOSE, age);
}

/** Six-metre runs of a cut painted in one frame. */
export const RUNS_AT_ONCE = 3;

/** What a stamp leaves in one cell: depth (m), bare earth, soot. False: not touched. */
export type ScarBrush = (x: number, z: number, out: [number, number, number]) => boolean;

export class Scars {
  private readonly data = texture.image.data as unknown as Float32Array;
  /** Starts above zero: 0 in the shader means nothing is open. */
  private now = 100;
  private openUntil = 0;
  private cx = 0;
  private cz = 0;
  /** Stamps made since the start (HUD, checks). */
  count = 0;
  private readonly cell: [number, number, number] = [0, 0, 0];

  private readonly waiting: Array<() => boolean> = [];

  /** Paint this in one of the next frames (`RUNS_AT_ONCE` each), in the order given (#40). */
  later(run: () => boolean): void {
    this.waiting.push(run);
  }

  /** Paint the cells of a rectangle. True when any was opened. */
  stamp(minX: number, minZ: number, maxX: number, maxZ: number, brush: ScarBrush): boolean {
    const half = SCAR_WINDOW / 2 - CELL * 2;
    const i0 = Math.floor(Math.max(minX, this.cx - half) / CELL);
    const i1 = Math.ceil(Math.min(maxX, this.cx + half) / CELL);
    const j0 = Math.floor(Math.max(minZ, this.cz - half) / CELL);
    const j1 = Math.ceil(Math.min(maxZ, this.cz + half) / CELL);
    if (i1 < i0 || j1 < j0) return false;
    const { data, now, cell } = this;
    let any = false;
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) * CELL;
      for (let i = i0; i <= i1; i++) {
        if (!brush((i + 0.5) * CELL, z, cell)) continue;
        const o = ((j & (SIZE - 1)) * SIZE + (i & (SIZE - 1))) * 4;
        const age = now - data[o + 2];
        const old = data[o] * openness(age);
        const live = age < SCAR_LIFE;
        // The new wound joins what is still open of older ones.
        data[o] = cell[0] >= 0 ? Math.max(old, cell[0]) : old > 0 ? old : Math.min(old, cell[0]);
        data[o + 1] = live ? Math.max(data[o + 1], cell[1]) : cell[1];
        data[o + 2] = now;
        data[o + 3] = live ? Math.max(data[o + 3], cell[2]) : cell[2];
        any = true;
      }
    }
    if (!any) return false;
    this.send(i0, j0, i1, j1);
    this.openUntil = now + SCAR_LIFE + 0.2;
    scarUniforms.uScarT.value.w = now;
    this.count++;
    return true;
  }

  /** The cells of a rectangle to the card: up to four pieces where the window wraps. */
  private send(i0: number, j0: number, i1: number, j1: number): void {
    const last = SIZE - 1;
    if (i1 - i0 >= last || j1 - j0 >= last) return patchTexture(texture, 0, 0, last, last);
    const [x0, x1, y0, y1] = [i0 & last, i1 & last, j0 & last, j1 & last];
    for (const [a, b] of x0 <= x1 ? [[x0, x1]] : [[x0, last], [0, x1]]) for (const [c, d] of y0 <= y1 ? [[y0, y1]] : [[y0, last], [0, y1]]) patchTexture(texture, a, c, b, d);
  }

  /** Depth shown at a point now (m, down): characters stand in what they see. */
  depthAt(x: number, z: number): number {
    if (this.now > this.openUntil || Math.abs(x - this.cx) > SCAR_WINDOW * 0.48 || Math.abs(z - this.cz) > SCAR_WINDOW * 0.48) return 0;
    const fx = x / CELL - 0.5;
    const fz = z / CELL - 0.5;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const at = (a: number, b: number): number => {
      const o = ((b & (SIZE - 1)) * SIZE + (a & (SIZE - 1))) * 4;
      return this.data[o] === 0 ? 0 : this.data[o] * openness(this.now - this.data[o + 2]);
    };
    const u = fx - i;
    const v = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }

  /** Is anything still open? */
  get open(): boolean {
    return this.now < this.openUntil;
  }

  update(dt: number, x: number, z: number): void {
    for (let n = 0; n < RUNS_AT_ONCE && this.waiting.length > 0; n++) this.waiting.shift()!();
    this.now += clamp(dt, 0, 0.1);
    if (this.open) scarUniforms.uScarT.value.w = this.now;
    else if (scarUniforms.uScarT.value.w !== 0) this.clear();
    this.recentre(x, z);
  }

  /** The window follows the viewer; cells coming in are whole ground. */
  private recentre(x: number, z: number): void {
    if (Math.abs(x - this.cx) + Math.abs(z - this.cz) < 10) return;
    const h = SIZE / 2;
    const ox = Math.round(this.cx / CELL);
    const oz = Math.round(this.cz / CELL);
    const nx = Math.round(x / CELL);
    const nz = Math.round(z / CELL);
    this.cx = nx * CELL;
    this.cz = nz * CELL;
    scarUniforms.uScarT.value.x = this.cx;
    scarUniforms.uScarT.value.y = this.cz;
    if (!this.open) return;
    for (let j = nz - h; j < nz + h; j++) {
      const fresh = j < oz - h || j >= oz + h;
      const row = (j & (SIZE - 1)) * SIZE;
      for (let i = nx - h; i < nx + h; i++) {
        if (!fresh && i >= ox - h && i < ox + h) continue;
        const o = (row + (i & (SIZE - 1))) * 4;
        this.data[o] = this.data[o + 1] = this.data[o + 2] = this.data[o + 3] = 0;
      }
    }
    texture.needsUpdate = true;
  }

  /** Whole again at once (reset, a new journey, everything healed). */
  clear(): void {
    this.waiting.length = 0;
    this.data.fill(0);
    this.openUntil = 0;
    scarUniforms.uScarT.value.w = 0;
    texture.needsUpdate = true;
  }
}
