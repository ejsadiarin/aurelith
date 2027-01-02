import * as THREE from 'three';
import { noise2, smoothstep } from '../noise';
import { regionAt, sectorAt, type RegionId } from '../regions';

/**
 * What the ground of each place is painted with (#128). Two small textures
 * cover the land, read by the terrain and by the blade grass, so blades start
 * in exactly the colour of the ground they stand on:
 *
 * - `turf`: the meadow's colour, and in alpha how much snow lies there;
 * - `bare`: the colour of roads and worn earth, and in alpha how strongly
 *   blades grow (0 bare … 1).
 */
interface Land {
  turf: number;
  bare: number;
  rock: number;
  /** Blade tips against their roots (×). */
  tip: [number, number, number];
  /** Blade height × and share of blades kept. */
  tall: number;
  thick: number;
  snow: number;
  flowers: [number, number, number, number];
  /** Share of the meadow in flower (0–1). */
  bloom: number;
}

export const LANDS: Record<RegionId, Land> = {
  'halo-fields': { turf: 0x719b4a, bare: 0xd9bf95, rock: 0xc9b49c, tip: [1.32, 1.2, 0.85], tall: 1.28, thick: 1, snow: 0, flowers: [0xffffff, 0xffe486, 0xffffff, 0xff9c80], bloom: 0.62 },
  // #233: tall grass in the wind, golden where it has gone to seed.
  'long-green': { turf: 0x759e49, bare: 0xd2bb92, rock: 0xb9ab98, tip: [1.32, 1.2, 0.85], tall: 1.6, thick: 1, snow: 0, flowers: [0xffffff, 0xffe486, 0xffffff, 0xff9c80], bloom: 0.42 },
  'sundered-spires': { turf: 0x88b04c, bare: 0xd2b48c, rock: 0xcdb096, tip: [1.32, 1.15, 0.82], tall: 0.85, thick: 0.75, snow: 0, flowers: [0xffffff, 0xffc94f, 0xffa27a, 0xffe9a0], bloom: 0.35 },
  glasswater: { turf: 0x80bd52, bare: 0xe6d8c6, rock: 0xa9afd8, tip: [1.3, 1.2, 0.9], tall: 0.9, thick: 1, snow: 0, flowers: [0xffffff, 0xffe27a, 0xffb7d2, 0xc9b8ff], bloom: 0.55 },
  emberwick: { turf: 0xd2a566, bare: 0xc9a274, rock: 0xa89290, tip: [1.32, 1.12, 0.8], tall: 1.1, thick: 0.95, snow: 0, flowers: [0xfff4ee, 0xffffff, 0xd8b8ff, 0xffb08a], bloom: 0.6 },
  whisperwood: { turf: 0x3fc4b0, bare: 0x6fa9a4, rock: 0x5784a0, tip: [1.2, 1.32, 1.4], tall: 0.8, thick: 0.85, snow: 0, flowers: [0xff9ce0, 0xb8fff0, 0xe8d0ff, 0x9ce8ff], bloom: 0.7 },
  'pale-steppe': { turf: 0xeff5ff, bare: 0xc9d8ee, rock: 0x7f95c4, tip: [0.86, 0.96, 1.1], tall: 0.7, thick: 0.1, snow: 1, flowers: [0xffffff, 0xbfe0ff, 0x9fd0ff, 0xe6f2ff], bloom: 0.05 },
  beach: { turf: 0xfff0e0, bare: 0xefdcb4, rock: 0xcbb49c, tip: [1.2, 1.15, 0.9], tall: 0.8, thick: 0, snow: 0.45, flowers: [0xffffff, 0xffd94f, 0xff9ab0, 0xffb6c8], bloom: 0 },
  // #239: the bright meadows of the Bell Coast, yellow-green in the sun.
  'flower-hills': { turf: 0x729a50, bare: 0xcfc4b8, rock: 0xb9b2b4, tip: [1.44, 1.34, 0.7], tall: 1.3, thick: 1, snow: 0, flowers: [0xffffff, 0xffe486, 0xffffff, 0xffc94f], bloom: 0.6 },
  'hot-springs': { turf: 0x6fb257, bare: 0xd8c4a8, rock: 0xa8a2a0, tip: [1.25, 1.2, 0.9], tall: 0.9, thick: 0.9, snow: 0, flowers: [0xffffff, 0xffb7d2, 0xffe27a, 0xffd0a0], bloom: 0.45 },
  'cloudsea-peaks': { turf: 0xa9b456, bare: 0xd8b88c, rock: 0xc4a184, tip: [1.32, 1.15, 0.82], tall: 0.85, thick: 0.85, snow: 0, flowers: [0xffffff, 0xffc94f, 0xffa27a, 0xffe9a0], bloom: 0.45 },
  // #299: long silky grass, straw-pale where the sun lies on it, deep olive under the trees.
  amberfall: { turf: 0x6f7838, bare: 0x5c4a36, rock: 0x5a5852, tip: [1.5, 1.32, 0.72], tall: 2.5, thick: 1, snow: 0, flowers: [0xfff3d0, 0xffd34a, 0xff8a4a, 0xc9a2ff], bloom: 0.28 },
  mountains: { turf: 0x74a856, bare: 0xb9ad9c, rock: 0x98a4d2, tip: [1.25, 1.15, 0.9], tall: 0.8, thick: 0.6, snow: 0, flowers: [0xffffff, 0xffe27a, 0xc9b8ff, 0xffffff], bloom: 0.3 },
};

/** Texels a side, over ±`HALF` metres. */
const SIZE = 512;
const HALF = 1440;

/**
 * West of the paint its last column goes on over the kingdom, whose coast lies up to a hundred metres farther out: read so
 * much nearer (m), the sand stays by the water. In Caldrath's harbour (#279) the green reaches the quay. `coastShift` of the shader.
 */
export function coastShift(x: number, z: number): number {
  if (x > -HALF) return 0;
  const coast = 102 * smoothstep(-HALF, -1800, x) * (1 - smoothstep(-1880, -2560, x));
  return (coast + 80 * smoothstep(-1812, -1772, x) * (1 - smoothstep(-1612, -1578, x))) * smoothstep(760, 900, z);
}

/** Whose ground lies at a point; the mountain wall belongs to the land before it. */
export function landAt(x: number, z: number): RegionId {
  const id = regionAt(x, z).id;
  // Beyond the paint's edge its last column goes on: blades follow that, not the region's line.
  if (id === 'beach' && x < -HALF) return regionAt(-HALF + 1, z - coastShift(x, z)).id;
  if (id !== 'mountains') return id;
  const sector = sectorAt(x, z);
  return sector === 'pale-steppe' || sector === 'whisperwood' ? sector : 'mountains';
}


export interface GroundPaint {
  turf: THREE.DataTexture;
  bare: THREE.DataTexture;
  rock: THREE.DataTexture;
  /** xz of the corner, then 1 / size. */
  transform: THREE.Vector4;
}

let shared: GroundPaint | null = null;

/** The valley's paint, built once: regions run into each other over ~25 m along broken edges. */
export function groundPaint(): GroundPaint {
  if (shared) return shared;
  const ids = Object.keys(LANDS) as RegionId[];
  const color = new THREE.Color();
  const rows = new Map(
    ids.map((id) => {
      const l = LANDS[id];
      const lin = (hex: number): number[] => {
        color.set(hex);
        return [color.r, color.g, color.b];
      };
      return [id, [...lin(l.turf), l.snow, ...lin(l.bare), l.thick, ...lin(l.rock), l.tall]] as const;
    }),
  );
  const n = SIZE + 8;
  const step = (HALF * 2) / SIZE;
  let field = new Float32Array(n * n * 12);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -HALF + (i - 3.5) * step;
      const z = -HALF + (j - 3.5) * step;
      const wx = x + (noise2(x * 0.045 + 5, z * 0.045) - 0.5) * 20;
      const wz = z + (noise2(x * 0.045, z * 0.045 + 9) - 0.5) * 20;
      field.set(rows.get(landAt(wx, wz))!, (j * n + i) * 12);
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(field.length);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const i0 = Math.max(0, i - 1) , i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1);
        for (let c = 0; c < 12; c++) {
          out[(j * n + i) * 12 + c] =
            (field[(j * n + i) * 12 + c] * 2 + field[(j * n + i0) * 12 + c] + field[(j * n + i1) * 12 + c] + field[(j0 * n + i) * 12 + c] + field[(j1 * n + i) * 12 + c]) / 6;
        }
      }
    }
    field = out;
  }
  const make = (offset: number): THREE.DataTexture => {
    const data = new Uint16Array(SIZE * SIZE * 4);
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) for (let c = 0; c < 4; c++) data[(j * SIZE + i) * 4 + c] = THREE.DataUtils.toHalfFloat(field[((j + 4) * n + i + 4) * 12 + offset + c]);
    const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  shared = { turf: make(0), bare: make(4), rock: make(8), transform: new THREE.Vector4(-HALF, -HALF, 1 / (HALF * 2), 0) };
  return shared;
}

/** The Training Grounds: one plain land. */
export function plainPaint(id: RegionId): GroundPaint {
  const l = LANDS[id];
  const c = new THREE.Color();
  const one = (hex: number, a: number): THREE.DataTexture => {
    c.set(hex);
    const t = new THREE.DataTexture(new Uint16Array([c.r, c.g, c.b, a].map((v) => THREE.DataUtils.toHalfFloat(v))), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    t.needsUpdate = true;
    return t;
  };
  return { turf: one(l.turf, l.snow), bare: one(l.bare, l.thick), rock: one(l.rock, l.tall), transform: new THREE.Vector4(-HALF, -HALF, 1 / (HALF * 2), 0) };
}

/** `vary` from the Blender scenes: broad warm and cool drifts over a colour. */
export const GROUND_PAINT_GLSL = /* glsl */ `
  uniform sampler2D uTurf;
  uniform vec4 uTurfT;
  float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float gNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y) * 2.0 - 1.0;
  }
  /** Where the paint of a place lies (\`coastShift\`). */
  vec2 landUv(vec2 xz) {
    if (xz.x < -1440.0) {
      float coast = 102.0 * smoothstep(1440.0, 1800.0, -xz.x) * (1.0 - smoothstep(1880.0, 2560.0, -xz.x));
      xz.y -= (coast + 80.0 * smoothstep(-1812.0, -1772.0, xz.x) * (1.0 - smoothstep(-1612.0, -1578.0, xz.x))) * smoothstep(760.0, 900.0, xz.y);
    }
    return (xz - uTurfT.xy) * uTurfT.z;
  }
  vec4 turfAt(vec2 xz) {
    vec4 c = texture(uTurf, landUv(xz));
    float k = gNoise(xz * 0.09) * 0.6 + gNoise(xz * 0.19 + 7.0) * 0.4;
    float h = gNoise(xz * 0.035 + 31.0);
    float calm = 1.0 - 0.8 * c.a;
    c.rgb *= (1.0 + 0.2 * k * calm) * (1.0 + h * vec3(0.2, 0.04, -0.12) * calm);
    return c;
  }
  /** #240: drifts of violet flowers in the coast's meadows, broad as a house: seen from afar as specks of colour. 0…1. */
  float driftAt(vec2 xz) {
    vec2 q = (xz - vec2(-370.0, 640.0)) / vec2(190.0, 130.0);
    float here = 1.0 - smoothstep(0.8, 1.0, dot(q, q));
    if (here <= 0.0) return 0.0;
    return here * smoothstep(0.22, 0.5, gNoise(xz * 0.052 + 63.0) + 0.35 * gNoise(xz * 0.17 + 4.0));
  }
`;
