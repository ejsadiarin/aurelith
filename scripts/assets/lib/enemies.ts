/**
 * The Hollow as anime characters (#124): the CC0 VRoid bases reshaped into
 * walking dead, knights, brutes and wraiths, dressed by `Tailor`, on one small
 * sheet each. `build-vrm.ts` turns these into `public/assets/models/enemies/`.
 *
 * What they share: ashen skin with dark veins, ember (or teal) eyes that glow,
 * clothes that were good once.
 */
import type { Grade, Joints, Recipe, Rgb, Stop, Suit, Tile } from '../build-vrm';
import type { Shape, V3 } from './reshape';
import type { Tailor, UvRect, Weights } from './tailor';
import { caldrathRecipes } from './caldrath';

export interface Paint {
  ramp: (stops: Stop[], keep?: number) => Grade;
  multiply: (color: string) => Grade;
  swatches: (...colors: string[]) => Grade;
  coatCloth: (dark: string, mid: string, light: string, trim: string, lining?: string) => Grade;
}
export type Rect = (x: number, y: number, w: number, h: number) => UvRect;

const SRC = '.cache/assets-src/vrm/x';
export const M_HAIR = `${SRC}/hairsample_male/HairSample_Male.vrm`;
export const M_BASE = `${SRC}/base_male/Base_Male.vrm`;
export const F_COAT = `${SRC}/avatarsample_d_darkness/AvatarSample_D_Darkness.vrm`;
export const F_DRESS = `${SRC}/hairsample_female/HairSample_Female.vrm`;

/** Smooth noise over a tile, 0..1. */
function noise(x: number, y: number): number {
  const h = (i: number, j: number): number => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

/** A grade, then stains (`dirt`) and branching veins (`veins`) painted over it in `ink`. */
/** The game's own light and grade darken cloth: lift every tone toward the middle. */
const lift = (grade: Grade, gamma = 0.7): Grade => (data, w, h) => {
  grade(data, w, h);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round(255 * Math.pow(data[i + c] / 255, gamma));
};

function stained(grade: Grade, ink: [number, number, number], dirt: number, veins = 0): Grade {
  return (data, w, h) => {
    grade(data, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [u, v] = [(x / w) * 16, (y / h) * 16];
      const stain = Math.max(0, noise(u * 0.7 + 3, v * 0.7) * 0.65 + noise(u * 2.3, v * 2.3 + 9) * 0.35 - 0.52) * 3.2 * dirt;
      const line = Math.abs(noise(u * 0.9 + 40, v * 0.9) + noise(u * 2.6, v * 2.6 + 70) * 0.35 - 0.68);
      const vein = veins * Math.max(0, 1 - line / 0.022) * (noise(u * 0.4, v * 0.4 + 20) > 0.45 ? 1 : 0);
      const k = Math.min(0.85, (stain > 0.35 ? 0.42 : stain > 0.12 ? 0.18 : 0) * Math.min(1, dirt * 1.5) + vein * 0.7);
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - k) + ink[c] * k);
    }
  };
}

/**
 * #277: brows drawn as one dark stroke each, strong at the nose and running out at the temple. They follow the sample's own,
 * smoothed and half as arched; those fade out so thinly that little of them passes the cut.
 */
const browed = (color: string, strong = 1): Grade => (data, w, h) => {
  const c = rgb(color);
  const top = Array.from({ length: w }, (_, x) => {
    for (let y = 0; y < h; y++) if (data[(y * w + x) * 4 + 3] > 40) return y;
    return -1;
  });
  for (let i = 0; i < data.length; i += 4) data.set([...c, 0], i);
  for (const left of [true, false]) {
    const columns = top.flatMap((y, x) => (y >= 0 && x < w / 2 === left ? [x] : []));
    if (columns.length === 0) continue;
    const [from, to] = [columns[0], columns[columns.length - 1]];
    const edges = columns.map((x) => {
      const near = top.slice(Math.max(from, x - 60), Math.min(to, x + 60) + 1).filter((y) => y >= 0);
      return near.reduce((a, b) => a + b, 0) / near.length;
    });
    const high = Math.min(...edges);
    columns.forEach((x, k) => {
      const out = left ? (to - x) / (to - from) : (x - from) / (to - from);
      // Round where it begins, a point where it ends; h / 256: the samples' brows are 256 px high.
      const thick = (h / 256) * BROW * strong * Math.min(1, 0.55 + out * 6) * (1 - out) ** 0.45;
      const edge = high + (edges[k] - high) * 0.5;
      for (let y = Math.floor(edge); y <= Math.min(h - 1, edge + thick); y++) data[(y * w + x) * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, y + 1 - edge, edge + thick - y)));
    });
  }
};
/** The line of the eyes: how much of the sample's faint fringe passes the cut as well. The Hollow's eyes lie in black. */
const lined = (strong: number): Grade => (data) => {
  for (let i = 0; i < data.length; i += 4) data.set([18, 10, 20, Math.min(255, data[i + 3] * strong)], i);
};
/** Their strength at the nose, px of the sample's 256. */
const BROW = 40;

const INK: [number, number, number] = [30, 20, 38];

export interface Look {
  skin: string;
  eyes: [string, string];
  hair: Stop[];
  tops?: Grade;
  /** #130: clothes cut from the body itself, in place of the sample's. */
  suit?: Suit;
  bottoms?: Grade;
  shoes: Grade;
  coat: Grade;
  /** Swatches: 0 cloth, 1 trim, 2 plate, 3 dark plate, 4 bone, 5 leather, 6 inner dark, 7 accent. */
  parts: [string, string, string, string, string, string, string, string];
  veins?: number;
  /** Living people: clean clothes, white eyes, drawn brows, a sheet of 2048 px (#277). */
  folk?: boolean;
}

/** One 1024 sheet for the whole body. The glow of the eyes is read from the rectangle 640..768 × 0..128. */
export function sheet(p: Paint, name: string, look: Look): Recipe['sheets'] {
  const worn = (grade: Grade, ink: [number, number, number], dirt: number, veins = 0): Grade => (look.folk ? grade : stained(grade, ink, dirt, veins));
  const skin = worn(p.multiply(look.skin), INK, 0.8, look.veins ?? 1);
  const cloth = look.tops ?? look.shoes;
  const tiles: Tile[] = [
    { material: /_Body_00_SKIN/, rect: [0, 0, 384, 384], grade: skin },
    { material: /_Face_00_SKIN/, rect: [384, 0, 256, 256], grade: worn(p.multiply(look.skin), INK, 0.35, (look.veins ?? 1) * 0.9) },
    { paint: p.swatches(...new Array<string>(8).fill(look.eyes[1])), rect: [640, 0, 128, 64], outline: 0 },
    { material: /EyeIris/, rect: [640, 64, 128, 64], outline: 0, grade: p.ramp([[0, look.eyes[0]], [0.35, look.eyes[1]], [1, '#fff4d8']]) },
    { material: /EyeWhite/, rect: [768, 0, 128, 64], outline: 0, grade: p.multiply(look.folk ? '#fff6ee' : '#4a3440') },
    { material: /FaceEyeline/, rect: [768, 64, 128, 64], outline: 0, grade: lined(look.folk ? 3 : 6) },
    { material: /FaceBrow/, rect: [640, 128, 128, 64], outline: 0, grade: look.folk ? browed(look.hair[0][1]) : browed('#17111c', 1.25) },
    { material: /FaceMouth/, rect: [896, 0, 128, 128], outline: 0, grade: p.multiply(look.folk ? '#ffe2d6' : '#7a5a68') },
    { material: /HairBack/, rect: [640, 192, 128, 192], grade: lift(p.ramp(look.hair), 0.85) },
    { material: /Hair_00_HAIR(_01)?$/, rect: [768, 128, 256, 256], grade: lift(p.ramp(look.hair), 0.85) },
    look.suit ? { suit: look.suit, rect: [0, 384, 640, 448] } : { material: /_Tops_01_CLOTH/, rect: [0, 384, 640, 448], grade: worn(lift(cloth, 0.62), INK, 0.9) },
    { material: /_Bottoms_01_CLOTH/, rect: [640, 384, 384, 448], grade: worn(lift(look.bottoms ?? cloth), INK, 0.9) },
    { material: /_Shoes_01_CLOTH/, rect: [0, 832, 192, 192], grade: worn(lift(look.shoes), INK, 0.7) },
    { paint: worn(lift(look.coat, 0.74), INK, 0.8), rect: [192, 832, 832, 160] },
    { paint: lift(p.swatches(...look.parts), 0.82), rect: [192, 992, 832, 32] },
  ];
  return [{ name: `${name}_01_CLOTH`, size: [1024, 1024], doubleSided: true, shade: [0.56, 0.48, 0.68], shadeShift: -0.05, outlineWidth: 0.075, quality: 86, tiles, ...(look.folk ? { fine: 2 } : {}) }];
}

export const COAT_UV = (rect: Rect): UvRect => rect(194, 834, 828, 156);
export const swatch = (rect: Rect, k: number): UvRect => rect(192 + 104 * k + 16, 998, 72, 20);
const GLOW = (rect: Rect): UvRect => rect(656, 16, 96, 32);

export const keep = (body: number, hair = 0.4) => ({ keep: (m: string): number => (/HAIR/.test(m) ? hair : /Face_00|FaceMouth/.test(m) ? 0.6 : /EYE|FACE/.test(m) ? 1 : body) });
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ---- pieces ------------------------------------------------------------ */

/** Where the skull is: its middle and half sizes after the reshape by `s`. */
export function skull(t: Tailor, s = 0.93): { c: V3; r: V3; w: Weights } {
  const head = t.joint('C_Head');
  return { c: [0, head.at[1] + 0.092 * s, head.at[2] - 0.012 * s], r: [0.099 * s, 0.128 * s, 0.121 * s], w: [[head.node, 1]] };
}

/** A face plate with glowing slits. `drop` is how far it wraps round the head (radians). */
function mask(t: Tailor, rect: Rect, s: number, color: number, drop = 1.15, slits = true): void {
  const { c, r, w } = skull(t, s);
  const m: V3 = [c[0], c[1] - 0.018 * s, c[2] - 0.004];
  t.plate(m, [r[0] * 1.06, r[1] * 1.04, r[2] * 1.08], [0, -0.06, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, drop], w, swatch(rect, color), 9);
  // A brow ridge and a chin point give it a face.
  t.spike([[0, m[1] + 0.062 * s, m[2] - r[2] * 1.02], [0, m[1] + 0.005 * s, m[2] - r[2] * 1.2], [0, m[1] - 0.085 * s, m[2] - r[2] * 0.96]], (u) => 0.011 * s * (1 - Math.abs(u - 0.4)), w, swatch(rect, color), 5);
  if (!slits) return;
  t.both((_side, f) => {
    const at = (x: number, y: number, z: number): V3 => f([m[0] - x * s, m[1] + y * s, m[2] - z * s]);
    t.spike([at(0.016, 0.008, 0.129), at(0.036, 0.016, 0.124), at(0.062, 0.031, 0.104)], (u) => 0.0085 * s * Math.sin(Math.PI * (0.15 + u * 0.75)), w, GLOW(rect), 5);
  });
}

function horns(t: Tailor, rect: Rect, s: number, path: Array<[number, number, number]>, thick: number, color = 4): void {
  const { c, w } = skull(t, s);
  t.both((_side, f) => t.spike(path.map(([x, y, z]) => f([c[0] - x, c[1] + y, c[2] + z])), (u) => thick * Math.pow(1 - u, 0.8) + 0.002, w, swatch(rect, color), 7));
}

/** Stacked shoulder plates, larger as `size` grows, with an optional spike. */
function pauldrons(t: Tailor, rect: Rect, size: number, color: number, layers = 2, spike = 0): void {
  t.both((side, f) => {
    const arm = t.joint(`${side}_UpperArm`);
    const clav = t.joint(`${side}_Shoulder`);
    const w: Weights = [[arm.node, 0.55], [clav.node, 0.45]];
    const x = Math.abs(arm.at[0]);
    for (let k = layers - 1; k >= 0; k--) {
      const c = f([-(x + 0.045 * k * size + 0.012), arm.at[1] - 0.03 * k * size - 0.012, arm.at[2]]);
      t.plate(c, [0.118 * size, 0.1 * size, 0.112 * size], f([-0.5, 0.86, 0]), [0, 0, 1], [0, Math.PI * 2], [0.02, 1.25], w, swatch(rect, k % 2 ? 3 : color), 7);
      t.plate(c, [0.121 * size, 0.1025 * size, 0.115 * size], f([-0.5, 0.86, 0]), [0, 0, 1], [0, Math.PI * 2], [1.12, 1.27], w, swatch(rect, 1), 4);
    }
    if (spike > 0) t.spike([f([-(x + 0.01), arm.at[1] + 0.07 * size, arm.at[2]]), f([-(x + 0.06), arm.at[1] + 0.07 * size + spike * 0.6, arm.at[2]]), f([-(x + 0.05), arm.at[1] + 0.07 * size + spike, arm.at[2] + 0.02])], (u) => 0.03 * size * (1 - u) + 0.002, w, swatch(rect, 4), 6);
  });
}

function breastplate(t: Tailor, rect: Rect, size: [number, number], color: number, gem = false): void {
  const chest = t.joint('C_UpperChest');
  const spine = t.joint('C_Chest');
  const w: Weights = [[chest.node, 0.7], [spine.node, 0.3]];
  const c: V3 = [0, chest.at[1] + 0.02, chest.at[2] - 0.004];
  const r: V3 = [0.172 * size[0], 0.215, 0.15 * size[1]];
  t.plate(c, r, [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.32], w, swatch(rect, color), 10);
  t.plate(c, [r[0] * 1.02, r[1] * 1.02, r[2] * 1.02], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [1.2, 1.34], w, swatch(rect, 1), 4);
  t.plate([c[0], c[1], c[2] + 0.01], [r[0], r[1], r[2] * 0.95], [0, 0, 1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.32], w, swatch(rect, 3), 8);
  t.spike([[0, c[1] + 0.15, c[2] - r[2] * 0.82], [0, c[1], c[2] - r[2] * 1.05], [0, c[1] - 0.16, c[2] - r[2] * 0.72]], (u) => 0.016 * (1 - Math.abs(u - 0.5)), w, swatch(rect, 1), 5);
  if (gem) t.plate([0, c[1] + 0.03, c[2] - r[2]], [0.034, 0.05, 0.03], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.57], w, GLOW(rect), 6);
}

/** A sleeve of plate round a limb between two fractions of it. */
function guard(t: Tailor, rect: Rect, from: string, to: string, span: [number, number], radius: [number, number], color: number, trim = true): void {
  t.both((side, f) => {
    const a = t.joint(`${side}_${from}`);
    const b = t.joint(`${side}_${to}`);
    const legs = /Leg|Foot/.test(from + to);
    const ring = (u: number, r: number): { at: V3; a: V3; b: V3 } => ({ at: mix(a.at, b.at, u), a: legs ? [r, 0, 0] : [0, r, 0], b: [0, 0, r * 1.06] });
    const w: Weights = [[a.node, 1]];
    const [u0, u1] = span;
    const [r0, r1] = radius;
    t.loft([ring(u0, r0 * 0.94), ring(u0 + 0.03, r0), ring((u0 + u1) / 2, (r0 + r1) / 2 + 0.004), ring(u1, r1)], w, swatch(rect, color), { cols: 13 });
    if (trim) t.loft([ring(u0 - 0.005, r0 * 1.05), ring(u0 + 0.05, r0 * 1.06)], w, swatch(rect, 1), { cols: 13 });
    void f;
  });
}

function belt(t: Tailor, rect: Rect, r: [number, number]): void {
  const hips = t.joint('C_Hips');
  const spine = t.joint('C_Spine');
  const ring = (dy: number, k: number): { at: V3; a: V3; b: V3 } => ({ at: [0, hips.at[1] + 0.075 + dy, hips.at[2]], a: [r[0] * k, 0, 0], b: [0, 0, r[1] * k] });
  t.loft([ring(0.028, 0.99), ring(0.022, 1.02), ring(-0.022, 1.03), ring(-0.028, 1)], [[hips.node, 0.7], [spine.node, 0.3]], swatch(rect, 5), { cols: 21 });
  t.plate([0, hips.at[1] + 0.075, hips.at[2] - r[1] * 1.0], [0.042, 0.034, 0.018], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.5], [[hips.node, 1]], swatch(rect, 1), 5);
}

/** A raised cowl: open in front, falling onto the shoulders. */
function cowl(t: Tailor, rect: Rect, s: number, point = 0.05): void {
  const { c, r, w } = skull(t, s);
  const neck = t.joint('C_Neck');
  const chest = t.joint('C_UpperChest');
  const head = w[0][0];
  const ring = (y: number, rx: number, rz: number, dz: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y, c[2] + dz], a: [rx, 0, 0], b: [0, 0, rz] });
  const open = 0.72;
  // θ: a·cos + b·sin; the front (−Z) is −π/2.
  const range = { from: -Math.PI / 2 + open, to: Math.PI * 1.5 - open, cols: 21 };
  const skin = (p: V3): Weights => {
    const h = Math.min(1, Math.max(0, (p[1] - neck.at[1] + 0.02) / 0.12));
    return [[head, h], [neck.node, (1 - h) * 0.4], [chest.node, (1 - h) * 0.6]];
  };
  t.loft([
    ring(chest.at[1] + 0.1, 0.2, 0.15, 0.02),
    ring(neck.at[1] - 0.03, 0.135, 0.125, 0.012),
    ring(neck.at[1] + 0.05, 0.112 * s + 0.01, 0.13, 0.006),
    ring(c[1], r[0] * 1.22, r[2] * 1.24, 0.004),
    ring(c[1] + r[1] * 0.62, r[0] * 1.08, r[2] * 1.16, 0.012),
    ring(c[1] + r[1] * 1.02, r[0] * 0.66, r[2] * 0.78, 0.03),
    ring(c[1] + r[1] * 1.22, 0.012, 0.02, 0.03 + point),
  ], skin, swatch(rect, 0), range);
}

/** Tattered wings on two bones a side (`wing_a_*`, `wing_b_*`), flapped by the game. */
function wings(t: Tailor, rect: Rect, span: number): void {
  const chest = t.joint('C_UpperChest');
  t.both((side, f) => {
    const s = side.toLowerCase();
    const root: V3 = f([-0.07, chest.at[1] + 0.08, chest.at[2] + 0.09]);
    const elbow: V3 = f([-0.07 - span * 0.42, chest.at[1] + 0.08 + span * 0.24, chest.at[2] + 0.2]);
    const a = t.bone(`wing_a_${s}`, chest.node, root);
    const b = t.bone(`wing_b_${s}`, a, elbow);
    const tip: V3 = f([-0.07 - span, chest.at[1] + 0.08 + span * 0.12, chest.at[2] + 0.26]);
    const lead = (u: number): V3 => (u < 0.42 ? mix(root, elbow, u / 0.42) : mix(elbow, tip, (u - 0.42) / 0.58));
    const w = (u: number): Weights => {
      const k = Math.min(1, Math.max(0, (u - 0.36) / 0.12));
      return [[a, 1 - k], [b, k]];
    };
    const cols = 25;
    const rows = 5;
    t.grid(rows, cols, (r, c) => {
      const u = c / (cols - 1);
      const p = lead(u);
      const feather = 0.72 + 0.28 * Math.abs(Math.sin(u * Math.PI * 6));
      const drop = (r / (rows - 1)) * span * (0.62 - 0.36 * u) * feather;
      return [p[0] - (f([1, 0, 0])[0] > 0 ? 1 : -1) * drop * 0.16, p[1] - drop, p[2] + drop * 0.12 + Math.sin((r / (rows - 1)) * 2) * 0.03];
    }, (r, c) => { const [x, y, ww, h] = COAT_UV(rect); return [x + (c / (cols - 1)) * ww, y + (r / (rows - 1)) * h]; }, (_r, c) => w(c / (cols - 1)), () => [0, chest.at[1], chest.at[2] - 3]);
    t.spike([root, mix(root, elbow, 0.5), elbow], () => 0.02, [[a, 1]], swatch(rect, 4), 6);
    t.spike([elbow, mix(elbow, tip, 0.5), tip], (u) => 0.018 * (1 - u) + 0.002, [[b, 1]], swatch(rect, 4), 6);
    t.spike([elbow, [elbow[0], elbow[1] + 0.05, elbow[2] - 0.03], [elbow[0], elbow[1] + 0.11, elbow[2] - 0.05]], (u) => 0.016 * (1 - u) + 0.001, [[b, 1]], swatch(rect, 4), 5);
  });
}

/** A ragged cloak from the shoulders down the back; it follows chest and hips. */
function cloak(t: Tailor, rect: Rect, hem: number, width: number, torn: number): void {
  const chest = t.joint('C_UpperChest');
  const hips = t.joint('C_Hips');
  const top = chest.at[1] + 0.12;
  const [rows, cols] = [9, 21];
  t.grid(rows, cols, (i, k) => {
    const v = i / (rows - 1);
    const u = k / (cols - 1) - 0.5;
    const tear = torn * v * Math.max(0, Math.sin(k * 1.9) * 0.6 + Math.sin(k * 3.7) * 0.5);
    return [u * width * (0.85 + 0.4 * v), top + (hem - top) * v + tear, chest.at[2] + 0.125 + v * 0.1 - Math.abs(u) ** 2 * 0.42 + Math.sin(u * 22) * 0.015 * v];
  }, (i, k) => { const [x, y, w, h] = COAT_UV(rect); return [x + (k / (cols - 1)) * w, y + (i / (rows - 1)) * h]; }, (i) => { const v = Math.min(1, (i / (rows - 1)) * 1.8); return [[chest.node, 1 - v], [hips.node, v]]; }, () => [0, hips.at[1], hips.at[2] - 2]);
}

/* ---- cuts (#130) ----------------------------------------------------------- */

const rgb = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;

/** Where a point lies: along an arm or leg (0 at its root, 1 at the wrist or ankle), or on the trunk. */
export function place(joint: Joints): (p: V3) => { part: 'arm' | 'leg' | 'trunk' | 'hand'; u: number; round: number } {
  const [arm, hand] = [Math.abs(joint('L_UpperArm')[0]), Math.abs(joint('L_Hand')[0])];
  const [armY, armZ] = [joint('L_LowerArm')[1], joint('L_LowerArm')[2]];
  const chest = joint('C_Chest')[1];
  const [leg, foot] = [joint('L_UpperLeg'), joint('L_Foot')];
  return (p) => {
    const x = Math.abs(p[0]);
    if (x > arm && p[1] > chest) return { part: x > hand ? 'hand' : 'arm', u: (x - arm) / (hand - arm), round: Math.atan2(p[1] - armY, p[2] - armZ) };
    if (p[1] < leg[1] - 0.05) return { part: 'leg', u: (leg[1] - p[1]) / (leg[1] - foot[1]), round: Math.atan2(x - Math.abs(leg[0]), p[2] - leg[2]) };
    return { part: 'trunk', u: 0, round: Math.atan2(p[0], -p[2]) };
  };
}

/** Strips of cloth wound over each other: tone by strip, inked edges; `gap` leaves some of them missing. */
const wound = (along: number, round: number, tones: [Rgb, Rgb, Rgb], gap: number): Rgb | null => {
  const a = along + Math.sin(round) * 0.35 + Math.sin(round * 2 + Math.floor(along) * 1.7) * 0.16;
  const strip = Math.floor(a);
  const f = a - strip;
  if (gap > 0 && noise(strip * 3.7 + 11, round * 1.1 + 5) < gap) return null;
  if (f < 0.13) return tones[0];
  return noise(strip * 5.1, 3) > 0.5 ? tones[1] : tones[2];
};

/** Grave wrappings that have come loose, over bare grey skin. */
const wrappings = (dark: string, mid: string, light: string): Suit => (joint) => {
  const tones: [Rgb, Rgb, Rgb] = [rgb(dark), rgb(mid), rgb(light)];
  const at = place(joint);
  const [hips, neck] = [joint('C_Hips')[1], joint('C_Neck')[1]];
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || part === 'leg' || p[1] < hips - 0.03 || p[1] > neck + 0.02) return null;
    if (part === 'arm') return u > 0.5 || (p[0] > 0 && u > 0.12) ? wound(u * 11, round, tones, 0.16) : null;
    // One sash from the left shoulder to the right hip, and turns round the belly.
    const sash = p[1] - (joint('C_Chest')[1] + 0.03) - p[0] * (p[2] < 0 ? 0.95 : -0.95);
    if (Math.abs(sash) < 0.055) return Math.abs(sash) > 0.049 || Math.abs(sash) < 0.003 ? tones[0] : sash > 0 ? tones[2] : tones[1];
    return p[1] < joint('C_Chest')[1] + 0.01 ? wound((p[1] - hips) * 26, round, tones, 0.1) : null;
  };
};

/** A burial shroud wound from throat to ankle. */
const shroud = (dark: string, mid: string, light: string, cord: string): Suit => (joint) => {
  const tones: [Rgb, Rgb, Rgb] = [rgb(dark), rgb(mid), rgb(light)];
  const tie = rgb(cord);
  const at = place(joint);
  const [neck, waist, hip] = [joint('C_Neck')[1], joint('C_Spine')[1] + 0.05, joint('C_Hips')[1]];
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || p[1] > neck + 0.05) return null;
    if (part === 'arm') return wound(u * 10, round, tones, 0);
    if (part === 'leg') return u > 1 ? null : wound(u * 13, round, tones, 0);
    // Cords crossed over the breast, as the dead are bound.
    const cross = Math.abs(Math.abs(p[0]) - Math.abs(p[1] - (waist + 0.13)) * 0.75);
    if (p[1] > waist && cross < 0.007) return tie;
    return wound((p[1] - hip) * 20, round * 0.5, tones, 0);
  };
};

/** A hunter's leathers: a laced vest of scales over wrapped arms. */
const leathers = (dark: string, hide: string, edge: string, wrap: string): Suit => (joint) => {
  const [d, h, e, w] = [dark, hide, edge, wrap].map(rgb);
  const at = place(joint);
  const [hips, neck] = [joint('C_Hips')[1], joint('C_Neck')[1]];
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || part === 'leg' || p[1] < hips - 0.03 || p[1] > neck + 0.02) return null;
    if (part === 'arm') return u < 0.05 ? e : wound(u * 9, round, [d, w, w], u < 0.45 ? 0.1 : 0);
    const x = Math.abs(p[0]);
    if (p[2] < 0 && x < 0.018) return Math.abs(Math.sin(p[1] * 120 + p[0] * 90)) < 0.35 ? e : d;
    // Overlapping scales of hide.
    const row = p[1] * 24;
    const k = Math.floor(row);
    const s = round * 4.2 + (k % 2) * 0.5;
    const f = s - Math.floor(s) - 0.5;
    const bottom = row - k - f * f * 1.6;
    return bottom < 0.12 ? d : bottom < 0.24 ? e : h;
  };
};

/** Feathers laid over the whole body, dark at the root and rust at the tip. */
const plumage = (dark: string, mid: string, light: string, tip: string): Suit => (joint) => {
  const [d, m, l, r] = [dark, mid, light, tip].map(rgb);
  const at = place(joint);
  const neck = joint('C_Neck')[1];
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || p[1] > neck + 0.05 || (part === 'leg' && u > 1)) return null;
    const row = part === 'arm' ? (1 - u) * 6 : part === 'leg' ? (1 - u) * 8 : p[1] * 12;
    const k = Math.floor(row);
    const s = round * (part === 'trunk' ? 2.2 : 1.12) + (k % 2) * 0.5;
    const f = s - Math.floor(s) - 0.5;
    // Pointed tips, each with its quill.
    const v = row - k - Math.abs(f) * 1.15;
    if (v < 0.07) return d;
    if (Math.abs(f) < 0.035) return l;
    return v < 0.2 ? r : noise(k * 2.3, Math.floor(s) * 1.7) > 0.45 ? m : l;
  };
};

/** Village clothes: a linen shirt, with a waistcoat or braces over it. */
const shirt = (linen: string, fold: string, vest: string, edge: string, waistcoat: boolean): Suit => (joint) => {
  const [n, f, v, e] = [linen, fold, vest, edge].map(rgb);
  const at = place(joint);
  const [hips, chest, neck] = [joint('C_Hips')[1], joint('C_UpperChest')[1], joint('C_Neck')[1]];
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || part === 'leg' || p[1] < hips - 0.03 || p[1] > neck + 0.015) return null;
    if (part === 'arm') return u > 0.62 ? null : u > 0.55 ? f : Math.sin(u * 40 + Math.sin(round * 2) * 1.5) > 0.86 ? f : n;
    const x = Math.abs(p[0]);
    if (waistcoat) {
      const open = p[2] < 0 ? 0.012 + 0.09 * Math.max(0, (p[1] - chest + 0.04) / 0.14) : 0;
      if (x < open) return x < 0.002 ? f : n;
      if (p[2] < 0 && x < open + 0.008) return e;
      return p[2] < 0 && Math.abs(x - 0.03) < 0.005 && Math.abs(Math.sin(p[1] * 60)) > 0.96 ? e : v;
    }
    if (Math.abs(x - 0.075) < 0.014) return Math.abs(x - 0.075) > 0.011 ? e : v;
    return p[2] < 0 && x < 0.002 ? f : Math.sin(p[1] * 45 + round * 3) > 0.93 ? f : n;
  };
};

/* ---- shapes -------------------------------------------------------------- */

const MAN_FACE = { eyeY: 1.602, eyeX: 0.046, eyes: [1.02, 0.86] as [number, number], jaw: 1.16, chin: 0.94, cheeks: 0.96 };
const WOMAN_FACE = { eyeY: 1.566, eyeX: 0.044, eyes: [0.98, 0.88] as [number, number], jaw: 1.13, chin: 0.92, cheeks: 0.96 };

/** Starved: narrow, with long arms and hands. */
const GAUNT: Shape = {
  parts: {
    Hips: { scale: [0.94, 1.02, 0.92] }, Spine: { scale: [0.9, 1.05, 0.88] }, Chest: { scale: [0.98, 1.04, 0.95] }, UpperChest: { scale: [1.05, 1.03, 1] },
    Neck: { scale: [0.9, 1.2, 0.9] }, Head: { scale: [0.9, 0.95, 0.93] }, Shoulder: { scale: [1.12, 1, 1] },
    UpperArm: { scale: [1.14, 0.88, 0.9] }, LowerArm: { scale: [1.18, 0.86, 0.88] }, Hand: { scale: [1.32, 1.05, 1.12] },
    UpperLeg: { scale: [0.96, 1.1, 0.95] }, LowerLeg: { scale: [0.95, 1.12, 0.95] }, Foot: { scale: [1.05, 1, 1.1] },
  },
  face: MAN_FACE,
};
const knight = (bulk: number, head = 0.9): Shape => ({
  parts: {
    Hips: { scale: [1.04 * bulk, 1.03, 1.06 * bulk] }, Spine: { scale: [1.04 * bulk, 1.05, 1.08 * bulk] }, Chest: { scale: [1.12 * bulk, 1.06, 1.14 * bulk] }, UpperChest: { scale: [1.2 * bulk, 1.06, 1.18 * bulk] },
    Neck: { scale: [1.2, 0.95, 1.2] }, Head: { scale: [head, head, head] }, Shoulder: { scale: [1.24 * bulk, 1.02, 1.1] },
    UpperArm: { scale: [1.1, 1.24 * bulk, 1.26 * bulk] }, LowerArm: { scale: [1.12, 1.22 * bulk, 1.24 * bulk] }, Hand: { scale: [1.22, 1.24, 1.24] },
    UpperLeg: { scale: [1.12, 1.14, 1.16] }, LowerLeg: { scale: [1.12, 1.16, 1.14] }, Foot: { scale: [1.16, 1, 1.2] },
  },
  face: MAN_FACE,
});
/** A mountain on short legs: arms to the knees, the head sunk between the shoulders. */
const BRUTE: Shape = {
  parts: {
    Hips: { scale: [1.45, 0.95, 1.5] }, Spine: { scale: [1.6, 1.05, 1.7] }, Chest: { scale: [1.75, 1.1, 1.75] }, UpperChest: { scale: [1.95, 1.12, 1.85] },
    Neck: { scale: [1.7, 0.4, 1.6], move: [0, -0.02, -0.05] }, Head: { scale: [0.92, 0.88, 0.95], move: [0, 0, -0.05] }, Shoulder: { scale: [1.7, 1.05, 1.2] },
    UpperArm: { scale: [1.35, 2.1, 2.1] }, LowerArm: { scale: [1.4, 2.4, 2.4] }, Hand: { scale: [2, 2.2, 2.2] },
    UpperLeg: { scale: [1.75, 0.92, 1.75] }, LowerLeg: { scale: [1.8, 0.9, 1.75] }, Foot: { scale: [1.6, 1, 1.5] },
  },
};
const LADY: Shape = {
  parts: {
    Hips: { scale: [0.96, 1.02, 0.95] }, Spine: { scale: [0.92, 1.05, 0.92] }, Chest: { scale: [0.98, 1.03, 0.96] }, UpperChest: { scale: [1.03, 1.03, 1] },
    Neck: { scale: [0.9, 1.25, 0.9] }, Head: { scale: [0.87, 0.92, 0.9] }, Shoulder: { scale: [1.1, 1, 1] },
    UpperArm: { scale: [1.14, 0.9, 0.9] }, LowerArm: { scale: [1.16, 0.9, 0.9] }, Hand: { scale: [1.28, 1, 1.06] },
    UpperLeg: { scale: [1, 1.1, 1] }, LowerLeg: { scale: [1, 1.12, 1] }, Foot: { scale: [1.04, 1, 1.08] },
    'J_Sec_*Skirt*': { scale: [1.02, 1.34, 1.02] },
  },
  face: WOMAN_FACE,
};

/* ---- recipes --------------------------------------------------------------- */

export function enemyRecipes(p: Paint): Record<string, Recipe> {
  const out = (id: string): Pick<Recipe, 'out' | 'title' | 'hairTriangles'> => ({ out: `public/assets/models/enemies/${id}.vrm`, title: `AURELITH Hollow ${id} (reshaped VRoid sample, CC0)`, hairTriangles: 99999 });
  /** The samples' own tops, which the heroes wore too. */
  const tops = (material: string): boolean => /Tops/.test(material);
  /** The sample's bunches, left and right of the head. */
  const tails = (m: string, at: V3): boolean => /HAIR/.test(m) && Math.abs(at[0]) > 0.108;
  const ash: Stop[] = [[0.05, '#2c2834'], [0.2, '#5a5464'], [0.45, '#948da0'], [1, '#d8d2e0']];
  const ink: Stop[] = [[0.05, '#0d0a12'], [0.2, '#1a1522'], [0.45, '#322a3e'], [1, '#6a5f7c']];
  const EMBER: [string, string] = ['#5a1606', '#ff8a3c'];
  const TEAL: [string, string] = ['#063a40', '#5ff0dc'];
  const hipCoat = (t: Tailor, rect: Rect, o: { hem: number; flare: number; front: number; torn: number; w?: [number, number] }): void => {
    const hips = t.joint('C_Hips');
    const w = o.w ?? [0.136, 0.113];
    t.coat({ name: 'Rag', top: hips.at[1] + 0.07, hem: hips.at[1] * o.hem, waist: w, skirt: [w[0] + o.flare, w[1] + o.flare], z: hips.at[2], front: o.front, torn: o.torn, still: true, uv: COAT_UV(rect) });
  };
  const FOLK_MAN: Shape = { ...knight(0.98, 0.93), face: { ...MAN_FACE, eyes: [0.97, 0.88], chin: 1.05 } };
  const FOLK_WOMAN: Shape = { ...LADY, parts: { ...LADY.parts, Hips: { scale: [1.05, 1.02, 1.04] }, UpperArm: { scale: [1.07, 1, 1] }, LowerArm: { scale: [1.07, 1, 1] }, Hand: { scale: [1.08, 1.04, 1.04] }, Head: { scale: [0.9, 0.91, 0.9] }, 'J_Sec_*Skirt*': { scale: [1, 1.45, 1] } }, face: { eyeY: 1.478, eyeX: 0.044, eyes: [0.93, 0.86], jaw: 1.12, chin: 0.98, cheeks: 1 } };
  const brown: Stop[] = [[0.05, '#24160f'], [0.2, '#4a2f1f'], [0.45, '#7c553a'], [1, '#d2a67c']];
  const straw: Stop[] = [[0.05, '#5c4020'], [0.2, '#8f6b36'], [0.45, '#c79f5c'], [1, '#f6e2ae']];
  const dress = (a: string, b: string, c: string): Grade => p.ramp([[0, a], [0.6, a], [0.85, b], [1, c]]);
  const man = (id: string, hair: Stop[], skin: string, cloth: [string, string, string], trousers: [string, string], coatOver: boolean): Recipe => ({
    ...out(id), source: M_HAIR, shape: FOLK_MAN, enemy: keep(0.42, 0.35), drop: tops,
    sheets: sheet(p, id, {
      folk: true, skin, eyes: ['#2a1c12', '#6b4a2e'], hair,
      suit: coatOver ? shirt('#d5dce2', '#b4bec8', cloth[1], '#d8b26a', true) : shirt('#8fa9bd', '#7b95aa', '#5a3a26', '#3e281a', false),
      bottoms: p.ramp([[0, trousers[0]], [0.4, trousers[1]], [1, '#cbb89a']]),
      shoes: p.ramp([[0, '#20140e'], [0.3, '#5a3a24'], [1, '#b58a5c']]),
      coat: p.coatCloth(cloth[0], cloth[0], cloth[0], cloth[2]),
      parts: [cloth[1], '#d8b26a', '#8a8f98', '#4a3a30', '#e8dcc4', '#5a3a26', '#2a1e18', '#a04a3a'],
    }),
    tailor: (t, rect) => {
      hipCoat(t, rect, { hem: coatOver ? 0.5 : 0.7, flare: coatOver ? 0.1 : 0.04, front: coatOver ? 0.3 : 0.12, torn: 0, w: [0.156, 0.134] });
      belt(t, rect, [0.164, 0.142]);
    },
  });
  const woman = (id: string, hair: Stop[], skin: string, cloth: [string, string, string]): Recipe => ({
    ...out(id), source: F_DRESS, shape: FOLK_WOMAN, enemy: keep(0.42, 0.45),
    // The sample's cat ears go.
    drop: (m, _bone, at) => (/HAIR/.test(m) && at[1] > 1.632) || tails(m, at),
    sheets: sheet(p, id, {
      folk: true, skin, eyes: ['#1c2a1c', '#5c7a4a'], hair,
      tops: dress(...cloth), shoes: p.ramp([[0, '#2a1a12'], [0.7, '#6a4630'], [1, '#a87c54']]),
      coat: p.coatCloth(cloth[1], cloth[1], cloth[2], '#f4ead4'),
      parts: [cloth[1], '#d8b26a', '#8a8f98', '#4a3a30', '#f0e6d0', '#5a3a26', '#2a1e18', '#a04a3a'],
    }),
    // A long skirt over the sample's short one.
    tailor: (t, rect) => hipCoat(t, rect, { hem: 0.13, flare: 0.17, front: 0.001, torn: 0, w: [0.128, 0.112] }),
  });
  return {
    ...caldrathRecipes(p),
    man: man('man', brown, '#ffe4d0', ['#4a3322', '#8a6a48', '#d2b88c'], ['#2e2620', '#5c4c3e'], true),
    man2: man('man2', ash, '#f0cdb0', ['#26382e', '#4e6b5c', '#a8bc9c'], ['#2c241e', '#54463a'], false),
    woman: woman('woman', brown, '#ffe6d6', ['#5c2a2c', '#a85850', '#e8b8a0']),
    woman2: woman('woman2', straw, '#f6d2b8', ['#2c3e5a', '#5a7ea2', '#c4d8e4']),
    husk: {
      ...out('husk'), source: M_HAIR, shape: GAUNT, enemy: keep(0.42, 0.35), drop: tops,
      sheets: sheet(p, 'Husk', {
        skin: '#9d9aa8', eyes: EMBER, hair: ash,
        suit: wrappings('#5d5148', '#a3937c', '#c2b397'),
        bottoms: p.ramp([[0, '#121016'], [0.2, '#2a2529'], [0.5, '#463d3f'], [1, '#7a6d68']]),
        shoes: p.ramp([[0, '#0f0d12'], [0.3, '#30282a'], [1, '#6b5c54']]),
        coat: p.coatCloth('#2a2322', '#3a302d', '#4a3e39', '#2a2322'),
        parts: ['#3a302d', '#5c4a3a', '#5a5462', '#2f2a34', '#b9ab98', '#4a3426', '#1a1518', '#7a3020'],
      }),
      tailor: (t, rect) => {
        // A loincloth's worth of rag over the trousers.
        hipCoat(t, rect, { hem: 0.66, flare: 0.03, front: 0.75, torn: 0.3 });
        belt(t, rect, [0.138, 0.116]);
      },
    },
    huskf: {
      ...out('huskf'), source: F_COAT, shape: LADY, enemy: keep(0.42, 0.22), drop: tops,
      sheets: sheet(p, 'HuskF', {
        skin: '#a3a4ad', eyes: EMBER, hair: ink,
        suit: shroud('#6f7470', '#b3b5a6', '#cfcdb9', '#5a3a30'),
        shoes: p.ramp([[0, '#0f0d12'], [0.4, '#2c2a2e'], [1, '#6a645e']]),
        coat: p.coatCloth('#6f7468', '#8f9284', '#a9a999', '#6f7468'),
        parts: ['#33403f', '#5c5a4a', '#5a5462', '#2f2a34', '#b9ab98', '#3a3026', '#15181a', '#7a3020'],
      }),
      tailor: (t, rect) => {
        // The shroud's loose end trails round her legs, and lies over her shoulders.
        hipCoat(t, rect, { hem: 0.2, flare: 0.075, front: 0.32, torn: 0.34, w: [0.124, 0.108] });
        cloak(t, rect, t.joint('C_Hips').at[1] + 0.02, 0.34, 0.2);
      },
    },
    vanguard: {
      ...out('vanguard'), source: M_BASE, shape: knight(1.06), enemy: keep(0.4, 0.5),
      drop: (m) => /Tie|FaceBrow/.test(m),
      sheets: sheet(p, 'Vanguard', {
        skin: '#8f8c9c', eyes: EMBER, hair: ink,
        tops: p.ramp([[0, '#121118'], [0.3, '#23212b'], [0.7, '#3a3742'], [1, '#55515e']]),
        bottoms: p.ramp([[0, '#0f0e14'], [0.3, '#201e28'], [1, '#4a4652']]),
        shoes: p.ramp([[0, '#121118'], [0.4, '#34313c'], [1, '#6c6776']]),
        coat: p.coatCloth('#33101a', '#471622', '#5a1d2b', '#8a6a3a'),
        parts: ['#471622', '#a07c42', '#565264', '#312e3b', '#cbbca4', '#2e2224', '#15121a', '#8a2c22'],
      }),
      tailor: (t, rect) => {
        breastplate(t, rect, [1.16, 1.18], 2, true);
        pauldrons(t, rect, 1.32, 2, 3, 0.13);
        guard(t, rect, 'LowerArm', 'Hand', [0.1, 0.96], [0.075, 0.056], 2);
        guard(t, rect, 'LowerLeg', 'Foot', [0.08, 0.9], [0.09, 0.062], 2);
        mask(t, rect, 0.9, 3, 1.75);
        const { c, r, w } = skull(t, 0.9);
        t.plate([c[0], c[1] + 0.004, c[2] + 0.004], [r[0] * 1.14, r[1] * 1.1, r[2] * 1.12], [0, 1, 0.25], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.75], w, swatch(rect, 2), 10);
        horns(t, rect, 0.9, [[0.09, 0.05, 0], [0.16, 0.085, -0.02], [0.2, 0.17, -0.05], [0.175, 0.27, -0.08]], 0.028);
        hipCoat(t, rect, { hem: 0.36, flare: 0.13, front: 0.5, torn: 0.2, w: [0.176, 0.146] });
        belt(t, rect, [0.182, 0.152]);
      },
    },
    archer: {
      ...out('archer'), source: M_HAIR, shape: { ...GAUNT, parts: { ...GAUNT.parts, UpperChest: { scale: [1.08, 1.03, 1.04] } } }, enemy: keep(0.42, 0.25),
      drop: (m) => tops(m) || /HAIR/.test(m),
      sheets: sheet(p, 'Archer', {
        skin: '#94939f', eyes: EMBER, hair: ink,
        suit: leathers('#2a1e18', '#6f5038', '#a07c50', '#8f8a76'),
        bottoms: p.ramp([[0, '#101114'], [0.3, '#26262a'], [1, '#5a5654']]),
        shoes: p.ramp([[0, '#120f10'], [0.4, '#3a2c24'], [1, '#7a6250']]),
        coat: p.coatCloth('#1b2524', '#263230', '#31403c', '#5a4a34'),
        parts: ['#263230', '#6a5638', '#4e5058', '#2a2c34', '#c4b69e', '#3e2c20', '#101214', '#7a3020'],
      }),
      tailor: (t, rect) => {
        cowl(t, rect, 0.93);
        mask(t, rect, 0.9, 4, 0.95);
        cloak(t, rect, 0.42, 0.42, 0.3);
        hipCoat(t, rect, { hem: 0.74, flare: 0.03, front: 0.3, torn: 0.08 });
        belt(t, rect, [0.138, 0.116]);
        guard(t, rect, 'LowerArm', 'Hand', [0.25, 0.92], [0.056, 0.044], 5);
        pauldrons(t, rect, 0.9, 5, 1);
      },
    },
    golem: {
      ...out('golem'), source: M_BASE, shape: BRUTE, enemy: keep(0.4, 0.5),
      drop: (m) => /Tie|FaceBrow|HairBack/.test(m),
      sheets: sheet(p, 'Golem', {
        skin: '#7d7a86', eyes: EMBER, hair: ink, veins: 1.4,
        tops: p.ramp([[0, '#1d1b22'], [0.4, '#3a3740'], [1, '#6a6670']]),
        bottoms: p.ramp([[0, '#17151a'], [0.4, '#332e30'], [1, '#64595a']]),
        shoes: p.ramp([[0, '#1a181d'], [0.4, '#45424c'], [1, '#7c7884']]),
        coat: p.coatCloth('#2a211c', '#3c3028', '#4c3e34', '#6a5232'),
        parts: ['#3c3028', '#8a6c3c', '#7a7786', '#4f4c5a', '#d0c2a8', '#3a281e', '#16141a', '#8a2c22'],
      }),
      tailor: (t, rect) => {
        breastplate(t, rect, [1.86, 1.95], 2, true);
        pauldrons(t, rect, 2.15, 2, 2, 0.22);
        guard(t, rect, 'LowerArm', 'Hand', [0.08, 0.98], [0.138, 0.118], 2);
        guard(t, rect, 'LowerLeg', 'Foot', [0.1, 0.92], [0.146, 0.108], 2);
        mask(t, rect, 0.96, 3, 1.5);
        const { c, r, w } = skull(t, 0.95);
        t.plate(c, [r[0] * 1.16, r[1] * 1.08, r[2] * 1.16], [0, 1, 0.3], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.7], w, swatch(rect, 2), 8);
        horns(t, rect, 0.95, [[0.08, 0.02, -0.02], [0.17, 0.02, -0.06], [0.2, 0.08, -0.14], [0.16, 0.15, -0.2]], 0.036);
        hipCoat(t, rect, { hem: 0.5, flare: 0.1, front: 0.4, torn: 0.18, w: [0.25, 0.215] });
        belt(t, rect, [0.262, 0.226]);
      },
    },
    warden: {
      ...out('warden'), source: M_BASE, shape: knight(1.22, 0.78), enemy: keep(0.55, 0.5),
      drop: (m) => /Tie|FaceBrow|HairBack/.test(m),
      sheets: sheet(p, 'Warden', {
        skin: '#6e6b7c', eyes: EMBER, hair: ink, veins: 1.4,
        tops: p.ramp([[0, '#0e0d13'], [0.4, '#211f29'], [1, '#46424f']]),
        bottoms: p.ramp([[0, '#0e0d13'], [0.4, '#211f29'], [1, '#46424f']]),
        shoes: p.ramp([[0, '#121118'], [0.4, '#302d38'], [1, '#6a6474']]),
        coat: p.coatCloth('#161226', '#201a36', '#2a2246', '#c89a4a'),
        parts: ['#201a36', '#d0a050', '#3c394a', '#24222e', '#d8cbb2', '#2a1e22', '#0f0d14', '#a03a24'],
      }),
      tailor: (t, rect) => {
        breastplate(t, rect, [1.36, 1.4], 2, true);
        pauldrons(t, rect, 1.75, 2, 3, 0.2);
        guard(t, rect, 'LowerArm', 'Hand', [0.06, 0.96], [0.088, 0.064], 2);
        guard(t, rect, 'LowerLeg', 'Foot', [0.06, 0.92], [0.102, 0.07], 2);
        // A stag's skull for a face, antlers for the crown he lost.
        mask(t, rect, 0.82, 4, 1.7);
        const { c, r, w } = skull(t, 0.8);
        t.plate(c, [r[0] * 1.15, r[1] * 1.1, r[2] * 1.14], [0, 1, 0.3], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.7], w, swatch(rect, 3), 9);
        const main: Array<[number, number, number]> = [[0.05, 0.08, 0], [0.13, 0.17, 0.03], [0.25, 0.25, 0.04], [0.31, 0.38, 0.0], [0.3, 0.52, -0.06]];
        horns(t, rect, 0.8, main, 0.024);
        horns(t, rect, 0.8, [[0.13, 0.17, 0.03], [0.15, 0.27, -0.04], [0.13, 0.36, -0.1]], 0.014);
        horns(t, rect, 0.8, [[0.24, 0.245, 0.04], [0.23, 0.36, 0.0], [0.19, 0.46, -0.03]], 0.014);
        horns(t, rect, 0.8, [[0.25, 0.25, 0.04], [0.36, 0.28, 0.02], [0.43, 0.36, -0.02]], 0.014);
        hipCoat(t, rect, { hem: 0.16, flare: 0.24, front: 0.42, torn: 0.16, w: [0.202, 0.17] });
        belt(t, rect, [0.21, 0.178]);
        // A mantle down the back from the shoulders.
        const chest = t.joint('C_UpperChest');
        const hips = t.joint('C_Hips');
        const top = chest.at[1] + 0.13;
        const cols = 21;
        const rows = 10;
        t.grid(rows, cols, (i, k) => {
          const v = i / (rows - 1);
          const u = k / (cols - 1) - 0.5;
          const tear = v * Math.max(0, Math.sin(k * 1.7) * 0.6 + Math.sin(k * 3.1) * 0.5) * 0.22;
          return [u * (0.5 + 0.5 * v), top + (0.12 - top) * v + tear, chest.at[2] + 0.17 + v * 0.16 - Math.abs(u) * 0.2 + Math.sin(u * 24) * 0.018 * v];
        }, (i, k) => { const [x, y, ww, h] = COAT_UV(rect); return [x + (k / (cols - 1)) * ww, y + (i / (rows - 1)) * h]; }, (i) => { const v = Math.min(1, (i / (rows - 1)) * 1.8); return [[chest.node, 1 - v], [hips.node, v]]; }, () => [0, hips.at[1], hips.at[2] - 2]);
      },
    },
    wisp: {
      ...out('wisp'), source: F_DRESS, shape: { ...LADY, parts: { ...LADY.parts, 'J_Sec_*Skirt*': { scale: [1, 1.2, 1] } } }, enemy: keep(0.4, 0.4),
      // No legs: the robe trails off into nothing. The cat ears of the sample go too.
      drop: (m, bone, at) => /UpperLeg|LowerLeg|Foot|Toe/.test(bone) && /SKIN|Shoes/.test(m) || (/HAIR/.test(m) && at[1] > 1.632) || tails(m, at),
      sheets: sheet(p, 'Wisp', {
        skin: '#b4cfd2', eyes: TEAL, hair: [[0.05, '#1c4a52'], [0.2, '#357680'], [0.45, '#7fc4c4'], [1, '#e2fff8']], veins: 0.5,
        tops: p.ramp([[0, '#2a5058'], [0.5, '#5c9298'], [0.85, '#a5d2cf'], [1, '#e4f8f0']]),
        shoes: p.ramp([[0, '#2a5058'], [1, '#a5d2cf']]),
        coat: p.coatCloth('#3f737b', '#5c9298', '#8cc0bf', '#d8f4ea'),
        parts: ['#5c9298', '#d8f4ea', '#8cc0bf', '#3f737b', '#eafcf4', '#4a6a70', '#1c3a40', '#5ff0dc'],
      }),
      tailor: (t, rect) => {
        hipCoat(t, rect, { hem: 0.1, flare: -0.02, front: 0.02, torn: 0.34, w: [0.16, 0.135] });
        const { c, r, w } = skull(t, 0.9);
        // A broken halo behind the head.
        for (const [a, b] of [[0.35, 1.5], [1.75, 2.7], [2.95, 3.9], [4.3, 5.6]]) {
          const path = Array.from({ length: 7 }, (_, i): V3 => {
            const q = a + ((b - a) * i) / 6;
            return [Math.cos(q) * r[0] * 2.05, c[1] + 0.03 + Math.sin(q) * r[1] * 1.6, c[2] + r[2] * 1.15];
          });
          t.spike(path, (u) => 0.0085 * Math.sin(Math.PI * (0.12 + 0.76 * u)), w, GLOW(rect), 5);
        }
      },
    },
    flyer: {
      ...out('flyer'), source: F_COAT, shape: { ...LADY, parts: { ...LADY.parts, Hand: { scale: [1.55, 1.05, 1.15] }, Foot: { scale: [1.1, 1, 1.35] }, 'J_Sec_*Skirt*': { scale: [0.94, 0.92, 0.94] } } }, enemy: keep(0.42, 0.22), drop: tops,
      sheets: sheet(p, 'Flyer', {
        skin: '#9a95a6', eyes: EMBER, hair: [[0.05, '#2a0f14'], [0.2, '#4a1a20'], [0.45, '#7c3230'], [1, '#d08a6a']],
        suit: plumage('#33293f', '#4a3d58', '#584a68', '#7d4a48'),
        shoes: p.ramp([[0, '#120e18'], [0.4, '#2c2636'], [1, '#6a6076']]),
        coat: p.coatCloth('#1c1626', '#2c2338', '#40334e', '#7a3a34'),
        parts: ['#2c2338', '#8a6a42', '#4c465a', '#2a2634', '#c8b8a2', '#2e2028', '#120e16', '#a03a24'],
      }),
      tailor: (t, rect) => {
        wings(t, rect, 1.5);
        // Tail feathers.
        hipCoat(t, rect, { hem: 0.55, flare: 0.05, front: 1.7, torn: 0.3, w: [0.128, 0.112] });
        mask(t, rect, 0.86, 4, 0.8);
        horns(t, rect, 0.88, [[0.07, 0.07, 0], [0.12, 0.13, 0.05], [0.13, 0.17, 0.13]], 0.016);
      },
    },
  };
}
