import * as THREE from 'three';

/**
 * Data textures behind the terrain splat shader (#18):
 *  - layer arrays: albedo detail + normal for the six ground layers (meadow,
 *    dry grass, path dirt, rock, sand, fresh earth). Procedural here; CC0
 *    photo textures replace them when assets load (`TerrainMaterial.setLayers`).
 *  - `WorldField`: an RGBA byte grid in world space (static path/water masks,
 *    the dynamic damage channel, the layout's authored paint), sampled with a
 *    `(minX, minZ, 1/width, 1/depth)` transform and uploaded by row ranges.
 */

export const LAYER_COUNT = 6;
export const LAYER = { meadow: 0, dry: 1, path: 2, rock: 3, sand: 4, earth: 5 } as const;
const PROC_SIZE = 128;

function hashI(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Periodic value noise (period in lattice cells) for seamless tiles. */
function tileNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hashI(x0, y0, seed);
  const b = hashI(x1, y0, seed);
  const c = hashI(x0, y1, seed);
  const d = hashI(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u: number, v: number, period: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = period;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, p, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

/** Height-like detail per layer, mean ≈ 0.5. */
function layerDetail(layer: number, u: number, v: number): number {
  switch (layer) {
    case LAYER.meadow: {
      const blades = tileNoise(u * 1.0, v * 0.25, 64, 11);
      return 0.35 + 0.3 * tileFbm(u, v, 8, 3, 3) + 0.3 * blades;
    }
    case LAYER.dry: {
      const streak = tileNoise(u * 0.2, v, 48, 21);
      return 0.3 + 0.25 * tileFbm(u, v, 6, 5, 3) + 0.4 * streak;
    }
    case LAYER.path: {
      const pebble = tileNoise(u, v, 24, 31);
      const stones = pebble > 0.62 ? 0.25 + (pebble - 0.62) * 1.2 : 0;
      return 0.38 + 0.25 * tileFbm(u, v, 8, 7, 3) + stones;
    }
    case LAYER.rock: {
      const strata = 0.5 + 0.5 * Math.sin((v + tileFbm(u, v, 4, 9, 2) * 0.35) * Math.PI * 2 * 6);
      const crack = Math.abs(tileFbm(u, v, 6, 13, 3) - 0.5) < 0.025 ? -0.3 : 0;
      return 0.3 + 0.3 * tileFbm(u, v, 6, 17, 4) + 0.25 * strata + crack;
    }
    case LAYER.sand: {
      const ripple = 0.5 + 0.5 * Math.sin((u * 10 + tileFbm(u, v, 4, 19, 2) * 1.5) * Math.PI * 2);
      return 0.4 + 0.15 * tileFbm(u, v, 16, 23, 2) + 0.2 * ripple;
    }
    default: {
      const clod = tileNoise(u, v, 20, 41);
      return 0.3 + 0.35 * tileFbm(u, v, 10, 37, 3) + (clod > 0.66 ? 0.2 : 0);
    }
  }
}

/** Procedural fallback layer arrays (neutral luminance detail + normals). */
export function createProceduralLayers(): { albedo: THREE.DataArrayTexture; normal: THREE.DataArrayTexture } {
  const n = PROC_SIZE;
  const albedo = new Uint8Array(n * n * 4 * LAYER_COUNT);
  const normal = new Uint8Array(n * n * 4 * LAYER_COUNT);
  const height = new Float32Array(n * n);
  for (let layer = 0; layer < LAYER_COUNT; layer++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) height[y * n + x] = Math.min(1, Math.max(0, layerDetail(layer, x / n, y / n)));
    }
    const base = layer * n * n * 4;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const h = height[y * n + x];
        const o = base + (y * n + x) * 4;
        const g = Math.round(h * 255);
        albedo[o] = g;
        albedo[o + 1] = g;
        albedo[o + 2] = g;
        albedo[o + 3] = 255;
        const dx = height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)];
        const dy = height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x];
        const strength = 2.2;
        let nx = -dx * strength;
        let ny = -dy * strength;
        const nz = 1;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx /= len;
        ny /= len;
        normal[o] = Math.round((nx * 0.5 + 0.5) * 255);
        normal[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        normal[o + 2] = Math.round((nz / len) * 0.5 * 255 + 127.5);
        normal[o + 3] = 255;
      }
    }
  }
  return {
    albedo: arrayTexture(albedo, n, true),
    normal: arrayTexture(normal, n, false),
  };
}

export function arrayTexture(data: Uint8Array, size: number, srgb: boolean): THREE.DataArrayTexture {
  const texture = new THREE.DataArrayTexture(data, size, size, LAYER_COUNT);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** An RGBA8 grid laid over a world rectangle. */
export class WorldField {
  readonly texture: THREE.DataTexture;
  readonly data: Uint8Array;
  readonly width: number;
  readonly depth: number;
  /** (minX, minZ, 1 / widthMetres, 1 / depthMetres) for the shader. */
  readonly transform: THREE.Vector4;
  /** Bytes queued for upload by `commitRows` since the last read. */
  uploadBytes = 0;

  constructor(
    readonly minX: number,
    readonly minZ: number,
    readonly maxX: number,
    readonly maxZ: number,
    readonly texel: number,
  ) {
    this.width = Math.max(1, Math.round((maxX - minX) / texel));
    this.depth = Math.max(1, Math.round((maxZ - minZ) / texel));
    this.data = new Uint8Array(this.width * this.depth * 4);
    this.texture = new THREE.DataTexture(this.data, this.width, this.depth, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.needsUpdate = true;
    this.transform = new THREE.Vector4(minX, minZ, 1 / (this.width * texel), 1 / (this.depth * texel));
  }

  /** World centre of texel (i, j). */
  x(i: number): number {
    return this.minX + (i + 0.5) * this.texel;
  }

  z(j: number): number {
    return this.minZ + (j + 0.5) * this.texel;
  }

  /** Texel range covering a world rectangle, clamped; null when outside. */
  range(minX: number, minZ: number, maxX: number, maxZ: number): [number, number, number, number] | null {
    const i0 = Math.max(0, Math.floor((minX - this.minX) / this.texel));
    const i1 = Math.min(this.width - 1, Math.ceil((maxX - this.minX) / this.texel));
    const j0 = Math.max(0, Math.floor((minZ - this.minZ) / this.texel));
    const j1 = Math.min(this.depth - 1, Math.ceil((maxZ - this.minZ) / this.texel));
    if (i0 > i1 || j0 > j1) return null;
    return [i0, j0, i1, j1];
  }

  /**
   * Queue rows j0..j1 for upload. three uploads each range as a single row
   * (`texSubImage2D` of height 1), so every row is its own range.
   */
  commitRows(j0: number, j1: number): void {
    const row = this.width * 4;
    for (let j = j0; j <= j1; j++) this.texture.addUpdateRange(j * row, row);
    this.texture.needsUpdate = true;
    this.uploadBytes += (j1 - j0 + 1) * row;
  }

  clear(): void {
    this.data.fill(0);
    this.texture.clearUpdateRanges();
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

/** 1 × 1 transparent stand-in when a layout has no mask or paint. */
export function emptyField(): WorldField {
  return new WorldField(-1, -1, 1, 1, 2);
}
