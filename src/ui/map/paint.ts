/**
 * The painted ground of the world map (#137), from the same numbers the world
 * is built of: heights (hill shading), the coast, the lands, the mountain rim,
 * the Hollow Court's ash. Rivers, lakes and roads are drawn over it live
 * (`draw.ts`), so they stay crisp at any zoom.
 *
 * Every job is a generator that yields after a slice of about a millisecond:
 * `Painter` runs them in idle time, so painting never costs a frame.
 */
import { inland, landBox, landDistance, rimAt, SAND, type LandId } from '../../world/atlas';
import { COURT, courtDistance } from '../../world/court';
import { PILLARS } from '../../world/anime/sites';
import { MESA_SITES, SPIRE_SITES } from '../../world/Crags';
import { fbm2, hash3, noise2, smoothstep } from '../../world/noise';
import { marginColour } from './margin';
import { past, type Sheet } from './sheets';
import { firstAt, type Crown, type TreeKind } from './woods';
import { VALLEY_LAYOUT } from '../../world/Terrain';

export type Rgb = readonly [number, number, number];

/** Spacing of the sampled heights and coast (m). */
export const GRID = 4;
/** Spacing of the sampled ground colours (m). */
const TINT = 8;

const hex = (n: number): Rgb => [(n >> 16) & 255, (n >> 8) & 255, n & 255];

const MEADOW = hex(0xaecb78);
const LANDS: ReadonlyArray<readonly [LandId, Rgb, Rgb]> = [
  // land, its ground, its second wash
  ['halo', hex(0xa9c972), hex(0xc7d684)],
  ['green', hex(0xa4cc6a), hex(0xd3cf7e)],
  ['glasswater', hex(0x98c487), hex(0xb9d595)],
  ['peaks', hex(0xc4ad8b), hex(0xaf9779)],
  ['steppe', hex(0xe7ecea), hex(0xc6d0c2)],
  ['whisper', hex(0x659d7d), hex(0x4f8a75)],
  ['ember', hex(0xd9b566), hex(0xc99a55)],
  ['springs', hex(0x94c08b), hex(0xb2cf9a)],
  ['flowers', hex(0xd3abc0), hex(0xe2c1b8)],
];
const SAND_LIGHT = hex(0xf0dfae);
const ROCK = hex(0xac9d8d);
const SNOW = hex(0xf3f5f4);
const ASH = hex(0x968a81);
const ASH_DARK = hex(0x71665f);

const mix = (out: number[], c: Rgb, t: number): void => {
  out[0] += (c[0] - out[0]) * t;
  out[1] += (c[1] - out[1]) * t;
  out[2] += (c[2] - out[2]) * t;
};

/** The sampled world: what every picture of it is painted from. */
export interface Fields {
  sheet: Sheet;
  /** Heights, `n` across and `rows` down, every `GRID` metres. */
  height: Float32Array;
  /** Metres inland of the waterline (negative at sea). */
  coast: Float32Array;
  n: number;
  rows: number;
  /** Ground colour (rgb), `m` across and `lines` down, every `TINT` metres. */
  tint: Float32Array;
  m: number;
  lines: number;
}

export function makeFields(sheet: Sheet): Fields {
  const along = (from: number, to: number, step: number): number => Math.round((to - from) / step) + 1;
  const [n, rows] = [along(sheet.x0, sheet.x1, GRID), along(sheet.z0, sheet.z1, GRID)];
  const [m, lines] = [along(sheet.x0, sheet.x1, TINT), along(sheet.z0, sheet.z1, TINT)];
  return { sheet, n, rows, m, lines, height: new Float32Array(n * rows), coast: new Float32Array(n * rows), tint: new Float32Array(m * lines * 3) };
}

function bilinear(data: Float32Array, f: Fields, x: number, z: number): number {
  const { n, rows, sheet } = f;
  const gx = Math.min(n - 1.001, Math.max(0, (x - sheet.x0) / GRID));
  const gz = Math.min(rows - 1.001, Math.max(0, (z - sheet.z0) / GRID));
  const i = gx | 0;
  const j = gz | 0;
  const fx = gx - i;
  const fz = gz - j;
  const o = j * n + i;
  const a = data[o] + (data[o + 1] - data[o]) * fx;
  const b = data[o + n] + (data[o + n + 1] - data[o + n]) * fx;
  return a + (b - a) * fz;
}

export const heightAt = (f: Fields, x: number, z: number): number => bilinear(f.height, f, x, z);
export const coastAt = (f: Fields, x: number, z: number): number => bilinear(f.coast, f, x, z);

const _c = [0, 0, 0];

/** The colour of the ground at a point, before light and water. */
export function groundColour(x: number, z: number, h: number, d: number, out: number[] = [0, 0, 0], sheet?: Sheet): number[] {
  // Borders wander as the lands' own do.
  const wx = x + (noise2(x * 0.011 + 5, z * 0.011) - 0.5) * 130;
  const wz = z + (noise2(x * 0.011, z * 0.011 + 9) - 0.5) * 130;
  const patch = smoothstep(0.38, 0.66, fbm2(x * 0.006 - 3.7, z * 0.006 + 8.2, 3));
  let total = 0.12;
  let r = MEADOW[0] * total;
  let g = MEADOW[1] * total;
  let b = MEADOW[2] * total;
  for (const [id, first, second] of LANDS) {
    const q = landDistance(id, wx, wz);
    if (q >= 1.2) continue;
    const w = (1 - smoothstep(0.68, 1.2, q)) ** 2;
    total += w;
    r += w * (first[0] + (second[0] - first[0]) * patch);
    g += w * (first[1] + (second[1] - first[1]) * patch);
    b += w * (first[2] + (second[2] - first[2]) * patch);
  }
  out[0] = r / total;
  out[1] = g / total;
  out[2] = b / total;
  sheet?.wash?.(out, x, z);
  const wild = sheet?.smooth ? 1 - sheet.smooth(x, z) : 1;
  // Bare rock on the high ground of the peaks, snow above it.
  const rim = rimAt(x, z);
  if (rim > 0) mix(out, ROCK, smoothstep(0, 0.22, rim));
  mix(out, ROCK, smoothstep(34, 70, h) * 0.75 * wild);
  mix(out, SNOW, smoothstep(96, 150, h + (noise2(x * 0.02, z * 0.02) - 0.5) * 50));
  // The islands keep a green heart.
  const sand = z > 955 ? SAND * 0.3 : SAND;
  if (z > 300 && d < sand * 1.5) mix(out, SAND_LIGHT, 1 - smoothstep(sand * 0.7, sand * 1.5, d + (noise2(x * 0.03, z * 0.03) - 0.5) * 30));
  // The dead land round the Hollow Court.
  const cd = courtDistance(x, z);
  if (cd < COURT.floor + 90) {
    const wander = (fbm2(x * 0.035 + 40, z * 0.035 + 40, 3) - 0.5) * 46;
    mix(out, ASH, 1 - smoothstep(COURT.floor + 20, COURT.floor + 58, cd + wander));
    mix(out, ASH_DARK, 1 - smoothstep(COURT.floor - 8, COURT.floor + 12, cd + wander * 0.3));
  }
  return out;
}

/** Sample heights, coast and ground colour. */
export function* sampleWorld(f: Fields): Generator<void, void> {
  const height = VALLEY_LAYOUT.rawHeight;
  const { x0, z0 } = f.sheet;
  for (let j = 0; j < f.rows; j++) {
    const z = z0 + j * GRID;
    for (let i = 0; i < f.n; i++) {
      const x = x0 + i * GRID;
      f.height[j * f.n + i] = height(x, z);
      f.coast[j * f.n + i] = Math.max(-500, Math.min(500, inland(x, z, f.sheet.isles)));
      if ((i & 127) === 127) yield;
    }
  }
  for (let j = 0; j < f.lines; j++) {
    const z = z0 + j * TINT;
    for (let i = 0; i < f.m; i++) {
      const x = x0 + i * TINT;
      groundColour(x, z, heightAt(f, x, z), coastAt(f, x, z), _c, f.sheet);
      f.tint.set(_c, (j * f.m + i) * 3);
      if ((i & 63) === 63) yield;
    }
  }
}

const SHALLOW = hex(0xaadfce);
const OPEN = hex(0x66b0b4);
const DEEP = hex(0x4a86a0);
const FOAM = hex(0xf2f8ee);
const INK = hex(0x46483a);
/** The sun of the map stands north-west. */
const LIGHT = ((): Rgb => {
  const v = [-0.62, 0.66, -0.44];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

/**
 * Paint a `width`×`height` piece of the world whose top left is (x0, z0) at
 * `mpp` metres a pixel, into `data` (RGBA).
 */
export function* paintGround(f: Fields, data: Uint8ClampedArray, width: number, height: number, x0: number, z0: number, mpp: number): Generator<void, void> {
  const t = [0, 0, 0];
  const beyond = [0, 0, 0];
  const { sheet } = f;
  const soft = Math.max(1.6, mpp);
  for (let py = 0; py < height; py++) {
    const z = z0 + (py + 0.5) * mpp;
    for (let px = 0; px < width; px++) {
      const x = x0 + (px + 0.5) * mpp;
      const d = coastAt(f, x, z);
      // Watercolour: broad uneven washes, and the tooth of the paper.
      const wash = noise2(x * 0.0075 + 3.1, z * 0.0075 - 1.7) * 0.6 + noise2(x * 0.026 - 8, z * 0.026 + 4) * 0.4;
      const grain = hash3(Math.round(x / mpp), Math.round(z / mpp), 0, 11) - 0.5;
      if (d < 0) {
        const deep = -d;
        t[0] = SHALLOW[0];
        t[1] = SHALLOW[1];
        t[2] = SHALLOW[2];
        mix(t, OPEN, smoothstep(4, 90, deep + (wash - 0.5) * 30));
        mix(t, DEEP, smoothstep(90, 380, deep + (wash - 0.5) * 120));
        // Water lining: two fine lines that follow the shore.
        const wob = deep + (noise2(x * 0.045, z * 0.045) - 0.5) * 7;
        mix(t, FOAM, 0.55 * Math.max(0, 1 - Math.abs(wob - 13) / (mpp * 1.1)));
        mix(t, FOAM, 0.3 * Math.max(0, 1 - Math.abs(wob - 30) / (mpp * 1.1)));
        mix(t, FOAM, 0.6 * (1 - smoothstep(1, 7, deep)));
      } else {
        const gm = TINT;
        const gx = Math.min(f.m - 1.001, Math.max(0, (x - sheet.x0) / gm));
        const gz = Math.min(f.lines - 1.001, Math.max(0, (z - sheet.z0) / gm));
        const i = gx | 0;
        const j = gz | 0;
        const fx = gx - i;
        const fz = gz - j;
        const o = (j * f.m + i) * 3;
        const row = f.m * 3;
        for (let k = 0; k < 3; k++) {
          const a = f.tint[o + k] + (f.tint[o + 3 + k] - f.tint[o + k]) * fx;
          const b = f.tint[o + row + k] + (f.tint[o + row + 3 + k] - f.tint[o + row + k]) * fx;
          t[k] = a + (b - a) * fz;
        }
        const h = heightAt(f, x, z);
        const hx = (heightAt(f, x + 6, z) - heightAt(f, x - 6, z)) / 12;
        const hz = (heightAt(f, x, z + 6) - heightAt(f, x, z - 6)) / 12;
        const grade = Math.hypot(hx, hz);
        // Steep ground shows its rock.
        const wild = grade > 0.07 && sheet.smooth ? 1 - sheet.smooth(x, z) : 1;
        const rocky = smoothstep(0.34, 0.85, grade) * wild;
        if (rocky > 0) mix(t, ROCK, rocky * 0.7);
        const steep = 1.5;
        const len = Math.sqrt(hx * hx * steep * steep + 1 + hz * hz * steep * steep);
        const lit = (-hx * steep * LIGHT[0] + LIGHT[1] - hz * steep * LIGHT[2]) / len - LIGHT[1];
        // Painted light: a cool violet-free shade and a warm crest, mostly in two tones.
        if (lit < 0) {
          const s = Math.min(1, -lit * 0.9 + smoothstep(0.02, 0.09, -lit) * 0.42);
          t[0] *= 1 - (0.48 - 0.1 * rocky) * s;
          t[1] *= 1 - 0.37 * s;
          t[2] *= 1 - (0.24 + 0.08 * rocky) * s;
        } else {
          const s = Math.min(1, lit * 1.5 + smoothstep(0.02, 0.24, lit) * 0.35);
          t[0] += (255 - t[0]) * 0.46 * s;
          t[1] += (250 - t[1]) * 0.4 * s;
          t[2] += (222 - t[2]) * 0.26 * s;
        }
        // Fine ink contour lines, closer set near in.
        const step = mpp < 0.9 ? 6 : 18;
        if (grade > 0.07 && h > 4) {
          const off = Math.abs(h / step - Math.round(h / step)) * step;
          const line = Math.max(0, 1 - off / (grade * mpp * 1.25));
          mix(t, INK, 0.2 * line * smoothstep(0.07, 0.16, grade) * wild);
        }
        // The wet edge, then the ink of the shore.
        if (d < 22) {
          const k = 1 - d / 22;
          t[0] *= 1 - 0.07 * k;
          t[1] *= 1 - 0.07 * k;
          t[2] *= 1 - 0.07 * k;
        }
      }
      mix(t, INK, 0.72 * Math.max(0, 1 - Math.abs(d) / soft));
      // The edge of the known world gives way to what lies past it, wholly by the rim.
      const edge = past(sheet, x, z) + noise2(x * 0.011, z * 0.011) * 70;
      const gone = edge > -150 ? smoothstep(-150, -8, edge) : 0;
      if (gone > 0) mix(t, marginColour(sheet, x, z, beyond) as unknown as Rgb, gone);
      const tone = 1 + (wash * 0.11 + grain * 0.045 - 0.055) * (1 - gone);
      const q = (py * width + px) * 4;
      data[q] = t[0] * tone;
      data[q + 1] = t[1] * tone;
      data[q + 2] = t[2] * tone;
      data[q + 3] = 255;
      if ((px & 255) === 255) yield;
    }
    yield;
  }
}

/* Flowers ------------------------------------------------------------------ */

const CELL = 25;
const FLOWERS = landBox('flowers');

/** The flower hills carry drifts of bloom, a cell of the grid at a time. */
function bloomAt(f: Fields, i: number, j: number, offset: number): { x: number; z: number; size: number; shade: number } | null {
  const x = (i + offset + 0.18 + 0.64 * hash3(i, j, 1, 37)) * CELL;
  const z = (j + offset + 0.18 + 0.64 * hash3(i, j, 2, 37)) * CELL;
  if (x < FLOWERS[0] || x > FLOWERS[1] || z < FLOWERS[2] || z > FLOWERS[3]) return null;
  const q = landDistance('flowers', x, z);
  const grove = smoothstep(0.36, 0.64, fbm2(x * 0.008 + 17, z * 0.008 - 5, 3));
  if (q >= 1.05 || hash3(i, j, offset ? 8 : 3, 37) > 0.55 * grove || coastAt(f, x, z) < 20) return null;
  return { x, z, size: 7.5 + 4.5 * hash3(i, j, 4, 37), shade: hash3(i, j, 5, 37) };
}

/** Crowns thinned for the whole chart, near in and nearest (`woods.ts`). */
export type Woods = readonly [readonly Crown[], readonly Crown[], readonly Crown[]];

const CROWN: Readonly<Record<TreeKind | 'bloom', readonly [string, string, string]>> = {
  // body, second body, light
  leaf: ['#4f8660', '#5d9568', '#94c088'],
  deep: ['#3f7558', '#4a8260', '#7fb07e'],
  blossom: ['#d997a3', '#e3a9b4', '#f9dce0'],
  autumn: ['#c9832f', '#d79a3c', '#f4cc7a'],
  maple: ['#b8583c', '#c56a42', '#eb9c6c'],
  gold: ['#c99a34', '#d8ad45', '#f4d98c'],
  pine: ['#47705f', '#557d68', '#8fb29a'],
  snowpine: ['#5f8490', '#6d919b', '#f2f7f4'],
  mystic: ['#2f675f', '#3a756b', '#74b39c'],
  glow: ['#4a9ea3', '#57aeb0', '#cdf6e6'],
  palm: ['#5e9460', '#6fa268', '#a9ca86'],
  elder: ['#c8912f', '#d6a23c', '#ffe6a0'],
  bloom: ['#c9849f', '#d8a0b0', '#f4d5d8'],
};

/** Mountains are drawn as peaks on this grid (m). */
const RANGE = 78;

/** A peak of the rim, if one stands in this cell. */
export function peakAt(f: Fields, i: number, j: number): { x: number; z: number; w: number; h: number; seed: number } | null {
  const x = (i + 0.2 + 0.6 * hash3(i, j, 1, 53) + (j & 1) * 0.45) * RANGE;
  const z = (j + 0.2 + 0.6 * hash3(i, j, 2, 53)) * RANGE;
  if (past(f.sheet, x, z) > -90) return null;
  const rim = rimAt(x, z);
  const height = heightAt(f, x, z);
  // The kingdom's western range runs out into the sea: no peaks stand there.
  if ((rim < 0.28 && height < 100) || coastAt(f, x, z) < 20) return null;
  const size = smoothstep(40, 230, height) * 0.7 + hash3(i, j, 3, 53) * 0.3;
  const w = 58 + 62 * size;
  return { x, z, w, h: w * (0.5 + 0.3 * hash3(i, j, 4, 53)), seed: i * 911 + j };
}

type Line = ReadonlyArray<readonly [number, number]>;

function trace(ctx: CanvasRenderingContext2D, points: Line, close = true): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
}

function face(ctx: CanvasRenderingContext2D, points: Line, fill: string): void {
  trace(ctx, points);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A drawn mountain: broken ridges, a lit west face, a shaded and hatched east face, a ragged cap of snow. */
function drawPeak(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, snow: boolean): void {
  const rnd = (k: number): number => hash3(seed, k, 0, 59);
  const tip: readonly [number, number] = [x + (rnd(1) - 0.5) * w * 0.2, y - h];
  const at = (u: number, v: number): readonly [number, number] => [tip[0] + u * w, tip[1] + v * h];
  // Down each side from the summit: each with a lower crag of its own.
  const west: Array<readonly [number, number]> = [tip, at(-0.1 - rnd(2) * 0.03, 0.32 + rnd(3) * 0.08), at(-0.19, 0.22 + rnd(4) * 0.16), at(-0.27 - rnd(5) * 0.05, 0.58 + rnd(6) * 0.1), at(-0.38, 0.66), [x - w * 0.54, y]];
  const east: Array<readonly [number, number]> = [tip, at(0.09 + rnd(7) * 0.03, 0.3), at(0.19, 0.24 + rnd(8) * 0.18), at(0.25 + rnd(9) * 0.06, 0.56), at(0.36, 0.6 + rnd(10) * 0.14), [x + w * 0.54, y]];
  const spine: Array<readonly [number, number]> = [tip, at(0.035 - rnd(11) * 0.08, 0.3), at(0.07 + rnd(12) * 0.06, 0.56), [x + (rnd(13) - 0.3) * w * 0.18, y]];
  face(ctx, [...west, ...east.slice().reverse()], '#d3c4a8');
  face(ctx, [...spine, ...east.slice().reverse()], '#948579');
  if (snow) {
    face(ctx, [tip, west[1], west[2], at(-0.23, 0.46), at(-0.14, 0.4), at(-0.08, 0.55), at(-0.03, 0.38), spine[1]], '#fdfdf9');
    face(ctx, [tip, spine[1], at(0.07, 0.52), at(0.12, 0.38), at(0.2, 0.5), east[2], east[1]], '#cbd8e0');
  }
  // Engraver's hatching down the shaded face.
  ctx.strokeStyle = 'rgba(52, 40, 30, 0.5)';
  ctx.lineWidth = Math.max(0.5, w * 0.012);
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const u = 0.1 + k * 0.075;
    ctx.moveTo(...at(u, 0.52 + k * 0.08));
    ctx.lineTo(...at(u - 0.05, 0.78 + k * 0.05));
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(66, 52, 38, 0.78)';
  ctx.lineWidth = Math.max(0.65, w * 0.018);
  trace(ctx, [...west.slice().reverse(), ...east.slice(1)], false);
  ctx.stroke();
  ctx.lineWidth = Math.max(0.5, w * 0.01);
  trace(ctx, spine.slice(0, 3), false);
  ctx.stroke();
}

/** A spire or a column of rock, broken and banded; `flat` ones carry trees on their crowns. */
function drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, h: number, seed: number, flat: boolean, warm: boolean): void {
  const rnd = (k: number): number => hash3(seed, k, 1, 61);
  const at = (u: number, v: number): readonly [number, number] => [x + u * r, y - v * h];
  const lean = (rnd(0) - 0.5) * 0.3;
  ctx.fillStyle = 'rgba(48, 46, 34, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.75, y + r * 0.12, r * 1.25, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const west = [at(-1.08, 0), at(-0.86 - rnd(1) * 0.14, 0.16), at(-0.66, 0.24 + rnd(2) * 0.1), at(-0.72 + lean, 0.48), at(-0.52 + lean, 0.56 + rnd(3) * 0.08), at(-0.5 + lean, flat ? 0.92 : 0.76)];
  const crown = flat
    ? [at(-0.36 + lean, 1), at(-0.02 + lean, 0.95 + rnd(4) * 0.08), at(0.34 + lean, 1.02), at(0.58 + lean, 0.9)]
    : [at(-0.24 + lean, 0.9 + rnd(4) * 0.06), at(-0.12 + lean, 0.82), at(0.06 + lean, 1), at(0.2 + lean, 0.78 + rnd(5) * 0.06), at(0.36 + lean, 0.84), at(0.44 + lean, 0.66)];
  const east = [at(0.6 + lean, 0.56), at(0.54 + lean, 0.4), at(0.8, 0.3 + rnd(6) * 0.08), at(0.82 + rnd(7) * 0.16, 0.12), at(1.02, 0)];
  const outline = [...west, ...crown, ...east, at(0.2, -0.04), at(-0.5, -0.03)];
  face(ctx, outline, warm ? '#e0c796' : '#cbbca6');
  // The shaded side, along a broken arris.
  ctx.save();
  trace(ctx, outline);
  ctx.clip();
  face(ctx, [at(0.02 + lean, 1.2), at(0.16 + lean, 0.72), at(-0.02, 0.5), at(0.24, 0.28), at(0.1, -0.2), at(1.4, -0.2), at(1.4, 1.2)], warm ? '#a98a63' : '#8d8078');
  // Beds of stone.
  ctx.strokeStyle = 'rgba(92, 68, 44, 0.42)';
  ctx.lineWidth = Math.max(0.45, r * 0.07);
  ctx.beginPath();
  for (const [v, from, to] of [[0.2, -0.9, -0.2], [0.37, -0.3, 0.5], [0.56, -0.7, -0.05], [0.7, 0.05, 0.6]] as const) {
    ctx.moveTo(...at(from + lean * v, v + 0.015));
    ctx.lineTo(...at((from + to) / 2 + lean * v, v - 0.02));
    ctx.lineTo(...at(to + lean * v, v));
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(70, 52, 36, 0.8)';
  ctx.lineWidth = Math.max(0.6, r * 0.09);
  trace(ctx, [...west, ...crown, ...east], false);
  ctx.stroke();
  if (!flat) return;
  // Maples on the peaks' columns, grass and a pine or two on the valley's buttes.
  const leaves = warm ? ['#7fa45c', '#96b566'] : ['#d27b45', '#e2a04c'];
  for (const [u, v, s, k] of [[-0.24, 1.02, 0.3, 0], [0.22, 1.06, 0.36, 1], [0.48, 0.96, 0.22, 0]] as const) {
    const [px, py] = at(u + lean, v);
    ctx.fillStyle = leaves[k];
    ctx.beginPath();
    ctx.arc(px, py, r * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(0.45, r * 0.05);
    ctx.stroke();
  }
}

/** Every standing rock of the data: the valley's spires and buttes, the peaks' pillars; north first. */
const ROCKS = [
  ...SPIRE_SITES.map((s) => ({ x: s.x, z: s.z, r: s.radius * 1.05, h: s.height * 0.46, seed: s.seed, flat: false, warm: true })),
  ...MESA_SITES.map((s) => ({ x: s.x, z: s.z, r: s.radius * 1.1, h: s.height * 0.32 + 6, seed: s.seed, flat: true, warm: true })),
  ...PILLARS.map((p, i) => ({ x: p.x, z: p.z, r: p.r, h: p.r * (1.7 + 0.6 * p.scale), seed: 3000 + i, flat: true, warm: false })),
].sort((a, b) => a.z - b.z);

/** Stamp the mountains, trees and rocks that touch the piece (same frame as `paintGround`). */
export function* paintStamps(f: Fields, woods: Woods, ctx: CanvasRenderingContext2D, width: number, height: number, x0: number, z0: number, mpp: number): Generator<void, void> {
  const x1 = x0 + width * mpp;
  const z1 = z0 + height * mpp;
  let done = 0;
  ctx.lineJoin = 'round';
  // Row by row from the north, so each laps the one behind it.
  for (let j = Math.floor((z0 - 20) / RANGE) - 1; j <= Math.floor((z1 + 110) / RANGE); j++) {
    for (let i = Math.floor((x0 - 80) / RANGE) - 1; i <= Math.floor((x1 + 80) / RANGE); i++) {
      const peak = peakAt(f, i, j);
      if (!peak) continue;
      drawPeak(ctx, (peak.x - x0) / mpp, (peak.z - z0) / mpp, peak.w / mpp, peak.h / mpp, peak.seed, heightAt(f, peak.x, peak.z) > 105);
      yield;
    }
  }
  // Near in the flowers are drawn smaller, and more of them.
  const fine = mpp < 0.9;
  const shrink = fine ? 0.66 : 1;
  const reach = 18;
  for (let j = Math.floor((z0 - reach) / CELL) - 1; j <= Math.floor((z1 + reach) / CELL); j++) {
    for (let pass = 0; pass < (fine ? 2 : 1); pass++) {
      for (let i = Math.floor((x0 - reach) / CELL) - 1; i <= Math.floor((x1 + reach) / CELL); i++) {
        if (++done % 40 === 0) yield;
        const bloom = bloomAt(f, i, j, pass * 0.5);
        if (bloom) drawTree(ctx, (bloom.x - x0) / mpp, (bloom.z - z0) / mpp, (bloom.size * 0.95 * shrink) / mpp, 'bloom', bloom.shade);
      }
    }
  }
  // The trees, each where one stands; thinned less the nearer the look.
  const crowns = woods[mpp > 1.2 ? 0 : mpp > 0.6 ? 1 : 2];
  for (let k = firstAt(crowns, z0 - reach); k < crowns.length && crowns[k].z <= z1 + reach; k++) {
    const tree = crowns[k];
    if (tree.x < x0 - reach || tree.x > x1 + reach) continue;
    // Under the drawn mountains nothing more is shown.
    if (rimAt(tree.x, tree.z) > 0.45 || past(f.sheet, tree.x, tree.z) > -130) continue;
    drawTree(ctx, (tree.x - x0) / mpp, (tree.z - z0) / mpp, tree.r / mpp, tree.kind, tree.shade);
    if (++done % 40 === 0) yield;
  }
  for (const rock of ROCKS) {
    if (rock.x + rock.r * 2 < x0 || rock.x - rock.r * 2 > x1 || rock.z + rock.r < z0 || rock.z - rock.h - rock.r > z1) continue;
    drawRock(ctx, (rock.x - x0) / mpp, (rock.z - z0) / mpp, rock.r / mpp, rock.h / mpp, rock.seed, rock.flat, rock.warm);
    yield;
  }
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, kind: TreeKind | 'bloom', shade: number): void {
  const [first, second, light] = CROWN[kind];
  const body = shade < 0.5 ? first : second;
  const blob = (cx: number, cy: number, radius: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  // Its shadow falls south-east.
  ctx.fillStyle = 'rgba(38, 58, 50, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.42, y + r * 0.45, r * 0.95, r * 0.6, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(38, 48, 36, 0.55)';
  ctx.lineWidth = Math.max(0.55, r * 0.11);
  if (kind === 'pine' || kind === 'snowpine') {
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.35);
    ctx.lineTo(x + r * 0.78, y + r * 0.6);
    ctx.lineTo(x - r * 0.78, y + r * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.15);
    ctx.lineTo(x - r * 0.52, y + r * 0.42);
    ctx.lineTo(x - r * 0.06, y + r * 0.42);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (kind === 'palm') {
    ctx.strokeStyle = body;
    ctx.lineWidth = Math.max(0.8, r * 0.2);
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) {
      ctx.moveTo(x + k * r * 0.4, y + r * 0.6);
      ctx.quadraticCurveTo(x + k * r * 0.45, y - r * 0.2, x + k * r * 0.85, y - r * (0.95 - Math.abs(k) * 0.25));
    }
    ctx.stroke();
    blob(x - r * 0.3, y - r * 0.7, r * 0.26, light);
    blob(x + r * 0.45, y - r * 0.55, r * 0.22, light);
    return;
  }
  if (kind === 'bloom') {
    // Drifts of flowers rather than crowns.
    for (const [dx, dy, s] of [[-0.6, 0.1, 0.32], [0.15, -0.35, 0.36], [0.5, 0.3, 0.27]] as const) blob(x + dx * r, y + dy * r, s * r, body);
    blob(x + 0.1 * r, y - 0.42 * r, r * 0.16, light);
    return;
  }
  ctx.beginPath();
  ctx.arc(x - r * 0.36, y + r * 0.14, r * 0.62, 0, Math.PI * 2);
  ctx.arc(x + r * 0.4, y + r * 0.18, r * 0.56, 0, Math.PI * 2);
  ctx.arc(x + r * 0.02, y - r * 0.26, r * 0.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = body;
  ctx.fill();
  blob(x - r * 0.22, y - r * 0.42, r * 0.34, light);
  // The great tree is broad enough to show its clumps.
  if (kind === 'elder') for (const [dx, dy, s] of [[0.38, -0.12, 0.24], [-0.5, 0.16, 0.2], [0.05, 0.22, 0.18]] as const) blob(x + dx * r, y + dy * r, s * r, light);
}
