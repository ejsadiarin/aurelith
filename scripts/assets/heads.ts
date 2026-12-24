/**
 * Heads of their own for the cat and the shiba (#140). A fox's face pulled
 * short never reads as either, so these are sculpted: soft shapes melted
 * together as a distance field, turned into a mesh, on the fox's head bone.
 * The jaw is part of the skull: whatever the clip does, the mouth stays shut.
 */
import { surfaceNets } from '../../src/world/voxel/SurfaceNets';

export type V3 = [number, number, number];
/** Where a point of the head hangs: shares by bone name. */
export type Hang = Record<string, number>;

/** An eye: a low dome with lids, iris, pupil and two glints. */
export interface Eye {
  at: V3;
  r: number;
  /** Turned outward and up (rad), and the outer corner lifted (rad). */
  turn: number;
  up: number;
  tilt?: number;
  /** Pupil: 1 round … 0.3 slit, and its size. */
  slit: number;
  pupil?: number;
  /** Height against width. */
  tall?: number;
  /** How far the upper lid comes down: 0 wide open … 1 shut. */
  lid?: number;
  /** How far the dome stands out, against its radius. */
  dome?: number;
}

/** A small thing set on the face: an ellipsoid or a line. */
export type Trim =
  | { kind: 'ball'; at: V3; r: V3; part: 'nose' | 'pink' | 'mouth'; wedge?: number }
  | { kind: 'line'; points: V3[]; r: number; part: 'mouth' | 'whisker' | 'mane' };

export interface HeadPaint {
  dark: number;
  light: number;
  mark: number;
  fur: number;
  fold: number;
  /** The bare inside of the ear. */
  skin: boolean;
}

export interface HeadStyle {
  field(p: V3): number;
  paint(p: V3): HeadPaint;
  hang(p: V3): Hang;
  eye: Eye;
  trims: Trim[];
  /** The space it is sculpted in, where it is not the fox's. */
  box?: [V3, V3];
}

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const step = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const melt = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const ball = (p: V3, c: V3, r: V3): number => {
  const k = Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]);
  const g = Math.hypot((p[0] - c[0]) / r[0] ** 2, (p[1] - c[1]) / r[1] ** 2, (p[2] - c[2]) / r[2] ** 2);
  return g < 1e-6 ? -Math.min(...r) : (k * (k - 1)) / g;
};
/** A capsule that tapers from a to b. */
export const taper = (p: V3, a: V3, b: V3, ra: number, rb: number): number => {
  const d = [0, 1, 2].map((i) => b[i] - a[i]);
  const t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
  return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t) - ra - (rb - ra) * t;
};

interface Ear {
  base: V3;
  tip: V3;
  wide: number;
  thick: number;
  /** Which way it opens (rad outward from straight ahead). */
  open: number;
}
/** Place of a point in the left ear: along it 0…1, across, and toward its opening. */
function inEar(p: V3, e: Ear): { t: number; u: number; d: number } {
  const axis = [0, 1, 2].map((i) => e.tip[i] - e.base[i]);
  const l = Math.hypot(...axis);
  const q = [Math.abs(p[0]) - e.base[0], p[1] - e.base[1], p[2] - e.base[2]];
  const t = (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) / l / l;
  const r = [0, 1, 2].map((i) => q[i] - axis[i] * t);
  return { t, u: r[0] * Math.cos(e.open) - r[2] * Math.sin(e.open), d: r[0] * Math.sin(e.open) + r[2] * Math.cos(e.open) };
}
/** A soft triangle, hollow toward its opening. */
function ear(p: V3, e: Ear): number {
  const { t, u, d } = inEar(p, e);
  const s = clamp(t, -0.4, 1);
  const w = e.wide * Math.sqrt(Math.max(0.012, 1 - s)) * (1 - 0.35 * s);
  const k = e.thick * (1 - 0.55 * Math.max(0, s));
  const l = Math.hypot(e.tip[0] - e.base[0], e.tip[1] - e.base[1], e.tip[2] - e.base[2]);
  const out = Math.max((Math.hypot(u / w, d / k) - 1) * Math.min(w, k), (t - 1) * l, (-0.4 - t) * l);
  const dish = (Math.hypot(u / (w * 0.7), (d - k * 1.05) / (k * 1.15)) - 1) * k;
  return Math.max(out, -Math.max(dish, (0.02 - t) * l, (t - 0.86) * l));
}
const dished = (p: V3, e: Ear): boolean => {
  const { t, u, d } = inEar(p, e);
  const s = clamp(t);
  const w = e.wide * Math.sqrt(1 - s) * (1 - 0.35 * s);
  return t > 0.06 && t < 0.84 && Math.abs(u) < w * 0.66 && d > -e.thick * 0.3;
};
const hangWith = (e: Ear, neck: number) => (p: V3): Hang => {
  const back = step(neck, neck - 0.16, p[2]) * step(1.5, 1.3, p[1]);
  const { t } = inEar(p, e);
  const up = Math.abs(p[0]) > e.base[0] * 0.45 ? step(0.05, 0.5, t) : 0;
  const side = p[0] < 0 ? 'r' : 'l';
  const throat = Math.max(back * 0.6, step(1.24, 1.08, p[1]) * step(1.16, 1.02, p[2]));
  return { head: (1 - up) * (1 - throat), spine_5: (1 - up) * throat, [`ear_1_${side}`]: up };
};

/** The front of the face at x, y. */
export function faceZ(field: (p: V3) => number, x: number, y: number): number {
  let z = 1.75;
  for (let i = 0; i < 400 && z > 0.8; i++) {
    const d = field([x, y, z]);
    if (d < 0.0008) return z;
    z -= Math.max(0.001, d * 0.5);
  }
  return z;
}

const CAT_EAR: Ear = { base: [0.165, 1.525, 1.03], tip: [0.24, 1.79, 1.02], wide: 0.118, thick: 0.05, open: 0.35 };
const catField = (p: V3): number => {
  const x: V3 = [Math.abs(p[0]), p[1], p[2]];
  let d = ball(x, [0, 1.4, 1.04], [0.292, 0.25, 0.262]);
  d = melt(d, ball(x, [0.135, 1.31, 1.09], [0.155, 0.13, 0.155]), 0.09);
  d = melt(d, ball(x, [0, 1.345, 1.235], [0.075, 0.06, 0.09]), 0.08);
  d = melt(d, ball(x, [0, 1.245, 1.21], [0.062, 0.045, 0.07]), 0.05);
  d = melt(d, ball(x, [0.044, 1.292, 1.272], [0.062, 0.05, 0.06]), 0.022);
  d = melt(d, taper(x, [0, 1.3, 1.0], [0, 1.1, 0.78], 0.14, 0.165), 0.07);
  return melt(d, ear(x, CAT_EAR), 0.045);
};
const SHIBA_EAR: Ear = { base: [0.178, 1.53, 1.02], tip: [0.24, 1.775, 1.05], wide: 0.115, thick: 0.058, open: 0.3 };
const shibaField = (p: V3): number => {
  const x: V3 = [Math.abs(p[0]), p[1], p[2]];
  let d = ball(x, [0, 1.41, 1.02], [0.298, 0.242, 0.262]);
  d = melt(d, ball(x, [0.172, 1.31, 1.03], [0.168, 0.15, 0.16]), 0.1);
  d = melt(d, taper(x, [0, 1.315, 1.18], [0, 1.3, 1.375], 0.118, 0.074), 0.075);
  d = melt(d, ball(x, [0, 1.235, 1.27], [0.07, 0.04, 0.09]), 0.04);
  d = melt(d, taper(x, [0, 1.3, 1.0], [0, 1.1, 0.78], 0.18, 0.21), 0.08);
  return melt(d, ear(x, SHIBA_EAR), 0.05);
};

const FOX_EAR: Ear = { base: [0.158, 1.51, 1.02], tip: [0.236, 1.8, 1.04], wide: 0.108, thick: 0.05, open: 0.35 };
const foxField = (p: V3): number => {
  const x: V3 = [Math.abs(p[0]), p[1], p[2]];
  let d = ball(x, [0, 1.395, 1.02], [0.25, 0.212, 0.25]);
  d = melt(d, ball(x, [0.15, 1.305, 1.05], [0.15, 0.125, 0.15]), 0.09);
  d = melt(d, taper(x, [0, 1.32, 1.17], [0, 1.262, 1.445], 0.1, 0.042), 0.09);
  d = melt(d, ball(x, [0, 1.222, 1.3], [0.045, 0.03, 0.1]), 0.04);
  d = melt(d, taper(x, [0, 1.3, 1.0], [0, 1.1, 0.78], 0.145, 0.18), 0.08);
  return melt(d, ear(x, FOX_EAR), 0.045);
};

const WOLF_EAR: Ear = { base: [0.155, 1.53, 0.99], tip: [0.215, 1.78, 1.0], wide: 0.13, thick: 0.056, open: 0.32 };
const wolfField = (p: V3): number => {
  const x: V3 = [Math.abs(p[0]), p[1], p[2]];
  let d = ball(x, [0, 1.405, 1.0], [0.262, 0.215, 0.262]);
  d = melt(d, ball(x, [0.175, 1.29, 0.97], [0.165, 0.17, 0.16]), 0.1);
  d = melt(d, taper(x, [0, 1.345, 1.17], [0, 1.285, 1.47], 0.115, 0.066), 0.08);
  d = melt(d, ball(x, [0, 1.232, 1.33], [0.056, 0.036, 0.13]), 0.04);
  d = melt(d, taper(x, [0, 1.3, 0.98], [0, 1.08, 0.74], 0.2, 0.25), 0.09);
  return melt(d, ear(x, WOLF_EAR), 0.045);
};
const DEER_EAR: Ear = { base: [0.088, 1.885, 1.105], tip: [0.3, 2.02, 1.07], wide: 0.074, thick: 0.034, open: 0.25 };
const deerField = (p: V3): number => {
  const x: V3 = [Math.abs(p[0]), p[1], p[2]];
  let d = ball(x, [0, 1.81, 1.17], [0.108, 0.115, 0.145]);
  d = melt(d, taper(x, [0, 1.775, 1.25], [0, 1.655, 1.475], 0.082, 0.05), 0.07);
  d = melt(d, ball(x, [0, 1.655, 1.49], [0.052, 0.045, 0.04]), 0.03);
  d = melt(d, ball(x, [0.055, 1.755, 1.2], [0.055, 0.07, 0.085]), 0.05);
  d = melt(d, taper(x, [0, 1.77, 1.1], [0, 1.54, 0.86], 0.094, 0.104), 0.07);
  return melt(d, ear(x, DEER_EAR), 0.03);
};

/** A line laid on the face through x, y. */
const laid = (field: (p: V3) => number, list: Array<[number, number]>, sink = 0.002): V3[] => list.map(([x, y]) => [x, y, faceZ(field, x, y) - sink]);
const mirrored = (list: Array<[number, number]>): Array<[number, number]> => list.map(([x, y]) => [-x, y]);

const CAT_EYE: Eye = { at: [0.128, 1.402, 0], r: 0.073, turn: 0.42, up: 0.02, tilt: 0.24, slit: 0.8, pupil: 0.68, tall: 0.9, dome: 0.34, lid: 0.3 };
CAT_EYE.at[2] = faceZ(catField, CAT_EYE.at[0], CAT_EYE.at[1]);
const SHIBA_EYE: Eye = { at: [0.122, 1.42, 0], r: 0.052, turn: 0.4, up: 0.06, tilt: 0.24, slit: 1, pupil: 0.66, tall: 0.94, dome: 0.42, lid: 0.18 };
SHIBA_EYE.at[2] = faceZ(shibaField, SHIBA_EYE.at[0], SHIBA_EYE.at[1]);

const FOX_EYE: Eye = { at: [0.112, 1.402, 0], r: 0.054, turn: 0.55, up: 0.05, tilt: 0.38, slit: 0.7, pupil: 0.62, tall: 0.84, dome: 0.38, lid: 0.3 };
FOX_EYE.at[2] = faceZ(foxField, FOX_EYE.at[0], FOX_EYE.at[1]);

const WOLF_EYE: Eye = { at: [0.11, 1.412, 0], r: 0.045, turn: 0.52, up: 0.04, tilt: 0.42, slit: 1, pupil: 0.46, tall: 0.78, dome: 0.38, lid: 0.42 };
WOLF_EYE.at[2] = faceZ(wolfField, WOLF_EYE.at[0], WOLF_EYE.at[1]);
/** A deer's eyes sit at the side: found along x, not from the front. */
const DEER_EYE: Eye = { at: [0.2, 1.822, 1.215], r: 0.036, turn: 1.05, up: 0.06, slit: 1, pupil: 0.72, tall: 0.92, dome: 0.5, lid: 0.22 };
while (deerField(DEER_EYE.at) > 0) DEER_EYE.at[0] -= 0.001;
DEER_EYE.at[0] -= 0.008;

const toEye = (p: V3, e: Eye): number => Math.hypot(Math.abs(p[0]) - e.at[0], p[1] - e.at[1], p[2] - e.at[2]) / e.r;

const CAT_MOUTH: Array<[number, number]> = [[0, 1.302], [0.003, 1.28], [0.018, 1.263], [0.04, 1.258], [0.062, 1.266], [0.078, 1.281]];
const FOX_MOUTH: Array<[number, number]> = [[0, 1.236], [0.014, 1.23], [0.034, 1.236], [0.055, 1.247], [0.076, 1.262], [0.092, 1.279]];
const WOLF_MOUTH: Array<[number, number]> = [[0, 1.262], [0.018, 1.25], [0.042, 1.252], [0.066, 1.264], [0.088, 1.283], [0.104, 1.302]];
/** Antlers: a beam that sweeps up and back, with three points. */
const ANTLER: V3[][] = [
  [[0.055, 1.9, 1.13], [0.085, 2.0, 1.07], [0.17, 2.12, 0.98], [0.255, 2.27, 0.95], [0.285, 2.42, 1.0], [0.26, 2.54, 1.07]],
  [[0.08, 1.98, 1.08], [0.09, 2.03, 1.18], [0.075, 2.11, 1.27]],
  [[0.19, 2.15, 0.97], [0.21, 2.25, 1.06], [0.19, 2.35, 1.15]],
  [[0.27, 2.3, 0.95], [0.33, 2.4, 0.9], [0.36, 2.5, 0.89]],
];
const antlers = (): Trim[] => [1, -1].flatMap((side) => ANTLER.map((line, i): Trim => ({ kind: 'line', part: 'mane', r: i ? 0.015 : 0.024, points: line.map(([x, y, z]): V3 => [x * side, y, z]) })));
const DOG_MOUTH: Array<[number, number]> = [[0, 1.29], [0.002, 1.272], [0.02, 1.256], [0.045, 1.254], [0.07, 1.264], [0.094, 1.284], [0.108, 1.303]];

const deer = (buck: boolean): HeadStyle => ({
  field: deerField,
  box: [[-0.36, 1.34, 0.66], [0.36, 2.12, 1.6]],
  eye: DEER_EYE,
  hang: (p) => {
    const back = step(1.12, 0.94, p[2]) * step(1.86, 1.7, p[1]);
    const { t } = inEar(p, DEER_EAR);
    const up = Math.abs(p[0]) > 0.06 ? step(0.05, 0.4, t) : 0;
    return { head: (1 - up) * (1 - back), spine_6: (1 - up) * back * 0.6, spine_5: (1 - up) * back * 0.4, [`ear_1_${p[0] < 0 ? 'r' : 'l'}`]: up };
  },
  trims: [{ kind: 'ball', at: [0, 1.672, 1.524], r: [0.036, 0.026, 0.016], part: 'nose', wedge: 0.3 }, ...(buck ? antlers() : [])],
  paint(p) {
    const x = Math.abs(p[0]);
    const { t } = inEar(p, DEER_EAR);
    const onEar = x > 0.07 ? step(0.02, 0.2, t) : 0;
    const eye = toEye(p, DEER_EYE);
    const muzzle = step(1.43, 1.47, p[2]) * step(1.7, 1.66, p[1]);
    const jaw = step(1.72, 1.68, p[1] + (p[2] - 1.2) * 0.5) * step(1.14, 1.24, p[2]);
    const light = clamp(Math.max(jaw, muzzle, step(1.7, 1.2, eye) * 0.8, dished(p, DEER_EAR) && t > 0.16 ? 0.9 : 0));
    return { light, dark: onEar * step(0.8, 0.95, t), mark: 0.5 * step(0.05, 0.02, x) * step(1.24, 1.3, p[2]) * (1 - light), skin: false, fold: 0, fur: (0.25 - 0.1 * step(1.2, 1.35, p[2])) * step(1, 1.8, eye) };
  },
});

export const HEADS: Record<string, HeadStyle> = {
  deer: deer(true),
  doe: deer(false),
  wolf: {
    field: wolfField,
    box: [[-0.42, 0.82, 0.44], [0.42, 1.86, 1.6]],
    eye: WOLF_EYE,
    hang: hangWith(WOLF_EAR, 0.94),
    trims: [
      { kind: 'ball', at: [0, 1.318, faceZ(wolfField, 0, 1.318) + 0.002], r: [0.043, 0.031, 0.026], part: 'nose', wedge: 0.3 },
      { kind: 'line', points: laid(wolfField, WOLF_MOUTH), r: 0.0058, part: 'mouth' },
      { kind: 'line', points: laid(wolfField, mirrored(WOLF_MOUTH)), r: 0.0058, part: 'mouth' },
    ],
    paint(p) {
      const x = Math.abs(p[0]);
      const { t, d } = inEar(p, WOLF_EAR);
      const onEar = x > 0.08 ? step(0.02, 0.2, t) : 0;
      const eye = toEye(p, WOLF_EYE);
      // A dark brow and bridge over pale cheeks, and a pale spot over each eye.
      const cheek = step(0.02, -0.02, p[1] - 1.318 - 0.28 * Math.max(0, x - 0.09) + 0.06 * step(1.1, 1.4, p[2])) * step(0.86, 0.98, p[2]);
      const dot = step(1.2, 0.75, Math.hypot((x - 0.08) / 0.036, (p[1] - 1.488) / 0.026)) * step(1.08, 1.14, p[2]);
      const light = clamp(Math.max(cheek, dot, step(1.24, 1.16, p[1]) * step(0.8, 0.94, p[2]))) * (1 - onEar);
      return {
        light, dark: Math.max(onEar * step(0.55, 0.85, t) * step(0.01, -0.01, d) * 0.8, 0.5 * step(1.5, 1.2, eye)), mark: clamp(step(0.1, 0.03, x) * step(1.33, 1.38, p[1]) + 0.7 * step(1.44, 1.52, p[1])) * (1 - light), skin: false, fold: 0,
        fur: (0.32 + 0.6 * step(0.17, 0.28, x) * step(1.44, 1.32, p[1])) * (1 - 0.82 * step(1.16, 1.27, p[2])) * (1 - 0.72 * onEar) * step(1.0, 1.8, eye),
        ...(dished(p, WOLF_EAR) && t > 0.24 ? { light: 0.6, dark: 0, fur: 0.22 } : {}),
      };
    },
  },
  fox: {
    field: foxField,
    eye: FOX_EYE,
    hang: hangWith(FOX_EAR, 0.98),
    trims: [
      { kind: 'ball', at: [0, 1.285, faceZ(foxField, 0, 1.285) + 0.004], r: [0.032, 0.025, 0.024], part: 'nose', wedge: 0.35 },
      { kind: 'line', points: laid(foxField, FOX_MOUTH), r: 0.005, part: 'mouth' },
      { kind: 'line', points: laid(foxField, mirrored(FOX_MOUTH)), r: 0.005, part: 'mouth' },
    ],
    paint(p) {
      const x = Math.abs(p[0]);
      const { t, d } = inEar(p, FOX_EAR);
      const onEar = x > 0.08 ? step(0.02, 0.2, t) : 0;
      const eye = toEye(p, FOX_EYE);
      // White cheeks that sweep up beside the red bridge of the nose; black backs of the ears.
      const cheek = step(0.015, -0.015, p[1] - 1.325 - 0.22 * Math.max(0, x - 0.07) + 0.12 * step(1.1, 1.4, p[2])) * step(0.9, 1.0, p[2]);
      const light = clamp(Math.max(cheek, step(1.24, 1.18, p[1]) * step(0.82, 0.94, p[2]))) * (1 - onEar);
      return {
        light, dark: onEar * step(0.45, 0.62, t) * step(0.01, -0.01, d), mark: 0.45 * step(1.36, 1.3, eye) * step(1.1, 1.2, p[2]) * (1 - light), skin: false, fold: 0,
        fur: (0.3 + 0.5 * step(0.17, 0.27, x) * step(1.42, 1.32, p[1])) * (1 - 0.8 * step(1.18, 1.27, p[2])) * (1 - 0.5 * onEar) * step(1.0, 1.8, eye),
        ...(dished(p, FOX_EAR) ? { light: 0.85, dark: 0, fur: 0.25 } : {}),
      };
    },
  },
  cat: {
    field: catField,
    eye: CAT_EYE,
    hang: hangWith(CAT_EAR, 1.0),
    trims: [
      { kind: 'ball', at: [0, 1.327, faceZ(catField, 0, 1.327) + 0.002], r: [0.027, 0.018, 0.016], part: 'pink', wedge: 0.55 },
      { kind: 'line', points: laid(catField, CAT_MOUTH), r: 0.0048, part: 'mouth' },
      { kind: 'line', points: laid(catField, mirrored(CAT_MOUTH)), r: 0.0048, part: 'mouth' },
      ...[1, -1].flatMap((side) => [0, 1, 2].map((k): Trim => {
        const y = 1.306 - k * 0.016;
        const z = faceZ(catField, 0.078, y) - 0.004;
        return { kind: 'line', part: 'whisker', r: 0.0034, points: [0, 0.33, 0.66, 1].map((t): V3 => [side * (0.078 + t * 0.235), y + (0.035 - k * 0.033) * t - 0.028 * t * t, z - 0.03 * t - 0.05 * t * t]) };
      })),
    ],
    paint(p) {
      const x = Math.abs(p[0]);
      const { t } = inEar(p, CAT_EAR);
      const onEar = x > 0.08 ? step(0.02, 0.2, t) : 0;
      const eye = toEye(p, CAT_EYE);
      const front = step(1.06, 1.16, p[2]);
      // White round nose, mouth and chin; a soft pale spot over each eye.
      const muzzle = step(1, 0.78, Math.hypot(x / 0.125, (p[1] - 1.272) / 0.085)) * front;
      const bib = step(1.25, 1.18, p[1]) * step(0.84, 0.96, p[2]);
      const rim = step(1.75, 1.3, eye) * 0.75;
      // The tabby's M, and two bars across the cheek.
      const em = step(1.475, 1.5, p[1]) * step(0.35, 0.8, Math.cos(x * 78)) * step(0.16, 0.13, x) * step(0.86, 0.94, p[2]);
      const bar = step(0.15, 0.185, x) * step(0.35, 0.8, Math.sin((p[1] + p[2] * 0.35) * 74)) * step(1.45, 1.4, p[1]) * step(0.94, 1.0, p[2]);
      const light = clamp(Math.max(muzzle, bib, rim)) * (1 - onEar);
      return {
        light, dark: 0, mark: Math.max(em, bar * 0.8, onEar * 0.35) * (1 - light), skin: dished(p, CAT_EAR), fold: 0.25 * step(0.03, 0, Math.abs(t)) * onEar,
        fur: (0.34 + 0.4 * step(0.18, 0.27, x) * step(1.42, 1.32, p[1])) * (1 - 0.8 * muzzle) * (1 - 0.6 * onEar) * step(1.0, 1.7, eye) * step(1.0, 2.4, Math.hypot(x, p[1] - 1.327, p[2] - 1.32) / 0.03),
      };
    },
  },
  dog: {
    field: shibaField,
    eye: SHIBA_EYE,
    hang: hangWith(SHIBA_EAR, 0.98),
    trims: [
      { kind: 'ball', at: [0, 1.345, faceZ(shibaField, 0, 1.345) + 0.002], r: [0.042, 0.03, 0.026], part: 'nose', wedge: 0.3 },
      { kind: 'line', points: laid(shibaField, DOG_MOUTH), r: 0.0058, part: 'mouth' },
      { kind: 'line', points: laid(shibaField, mirrored(DOG_MOUTH)), r: 0.0058, part: 'mouth' },
    ],
    paint(p) {
      const x = Math.abs(p[0]);
      const { t } = inEar(p, SHIBA_EAR);
      const onEar = x > 0.08 ? step(0.02, 0.2, t) : 0;
      const eye = toEye(p, SHIBA_EYE);
      // A shiba's white: muzzle, cheeks and throat, and a dot over each eye.
      const cheek = step(1.375, 1.33, p[1] + 0.12 * step(0.1, 0, x) * step(1.36, 1.2, p[2])) * step(0.93, 1.03, p[2]);
      const muzzle = step(1.24, 1.3, p[2]) * step(1.375, 1.35, p[1] + 0.03 * step(0.05, 0, x));
      const dot = step(1.15, 0.7, Math.hypot((x - 0.088) / 0.036, (p[1] - 1.508) / 0.026)) * step(1.1, 1.16, p[2]);
      const light = clamp(Math.max(cheek, muzzle, dot, step(1.25, 1.18, p[1]) * step(0.82, 0.94, p[2]))) * (1 - onEar);
      return {
        light, dark: 0, mark: (0.3 * step(1.5, 1.6, p[1]) + 0.2 * onEar) * (1 - light), skin: dished(p, SHIBA_EAR), fold: 0,
        fur: (0.24 + 0.3 * step(0.2, 0.31, x) * step(1.42, 1.32, p[1])) * (1 - 0.82 * step(1.14, 1.24, p[2])) * (1 - 0.5 * onEar) * step(1.0, 1.8, eye),
      };
    },
  },
};

/** Short hair where a nose or a mouth has to show: 0 on it … 1 clear of it. */
export function clearOf(trims: readonly Trim[], p: V3): number {
  let near = 1;
  for (const t of trims) {
    if (t.kind === 'line' && t.part !== 'mouth') continue;
    for (const q of t.kind === 'ball' ? [t.at] : t.points) near = Math.min(near, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - (t.kind === 'ball' ? t.r[0] : 0));
  }
  return step(0.006, 0.05, near);
}

/** The head as a mesh. */
export function sculpt(style: Pick<HeadStyle, 'field' | 'box'>, [lo, hi]: [V3, V3] = style.box ?? [[-0.4, 0.86, 0.52], [0.4, 1.86, 1.52]], scale = 0.0165): { positions: Float32Array; indices: Uint32Array } {
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / scale) + 1);
  const sdf = new Float32Array(nx * ny * nz);
  for (let z = 0, k = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, k++) sdf[k] = style.field([lo[0] + x * scale, lo[1] + y * scale, lo[2] + z * scale]);
  return surfaceNets({ sdf, nx, ny, nz, scale, ox: lo[0], oy: lo[1], oz: lo[2] });
}
