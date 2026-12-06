import * as THREE from 'three';

/**
 * Procedural, tileable noise for the VFX shader library (#16), generated at
 * boot: no external textures. One 128² RGBA8 texture (64 KB):
 *   R  fbm value noise (4 octaves, period 1)
 *   G  inverted cellular (Worley F1) – bright cell centres, dark seams
 *   B  streak noise: fbm stretched 6× along u (flow, slashes, beams)
 *   A  high-frequency fbm (sparkle, erosion detail)
 */
const SIZE = 128;

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Tileable value noise on a `px`×`py`-cell lattice at (u, v) ∈ [0, 1). */
function value(u: number, v: number, px: number, seed: number, py = px): number {
  const x = u * px;
  const y = v * py;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wx = (n: number): number => ((n % px) + px) % px;
  const wy = (n: number): number => ((n % py) + py) % py;
  const a = hash(wx(x0), wy(y0), seed);
  const b = hash(wx(x0 + 1), wy(y0), seed);
  const c = hash(wx(x0), wy(y0 + 1), seed);
  const d = hash(wx(x0 + 1), wy(y0 + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(u: number, v: number, base: number, octaves: number, seed: number, stretch = 1): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = base;
  for (let o = 0; o < octaves; o++) {
    sum += value(u, v, period, seed + o * 17, period * stretch) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function worley(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i;
      const gy = cy + j;
      const wx = ((gx % cells) + cells) % cells;
      const wy = ((gy % cells) + cells) % cells;
      const px = gx + hash(wx, wy, seed);
      const py = gy + hash(wx, wy, seed + 101);
      const d = Math.hypot(px - x, py - y);
      if (d < best) best = d;
    }
  }
  return Math.min(1, best);
}

let shared: THREE.DataTexture | null = null;

/** The shared noise texture (RepeatWrapping, linear, mipmapped). */
export function vfxNoise(): THREE.DataTexture {
  if (shared) return shared;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const v = y / SIZE;
      const i = (y * SIZE + x) * 4;
      // Contrast-stretch the fbm so erosion thresholds sweep the full range.
      const r = Math.min(1, Math.max(0, (fbm(u, v, 4, 4, 3) - 0.2) / 0.6));
      const g = 1 - worley(u, v, 8, 7);
      // Streaks: 2 cells along u, 12 across v (long along u), still tileable.
      const b = Math.min(1, Math.max(0, (fbm(u, v, 2, 3, 11, 6) - 0.2) / 0.6));
      const a = fbm(u, v, 16, 3, 23);
      data[i] = r * 255;
      data[i + 1] = g * 255;
      data[i + 2] = b * 255;
      data[i + 3] = a * 255;
    }
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  shared = texture;
  return texture;
}

export function disposeVfxNoise(): void {
  shared?.dispose();
  shared = null;
}
